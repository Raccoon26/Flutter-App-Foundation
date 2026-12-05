import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import 'network.dart';
import 'community_repository.dart';
import 'photo_bridge.dart';
import 'vault.dart';

Widget communityPage(BuildContext context) => const CommunityPage();
typedef ObjectMap = Map<String, Object?>;
List<ObjectMap> entries(ObjectMap result) =>
    (result['items'] as List).cast<ObjectMap>();

typedef CommunityIdentity = ({
  ApiClient api,
  Future<void> Function() restore,
  Future<void> Function(String email, String password) signIn,
  Future<void> Function() logout,
  String? Function() account,
  void Function() close,
});

class CommunityPage extends ConsumerStatefulWidget {
  const CommunityPage({super.key, this.identity});
  final CommunityIdentity? Function(String namespace)? identity;
  @override
  ConsumerState<CommunityPage> createState() => _CommunityPageState();
}

class _CommunityPageState extends ConsumerState<CommunityPage>
    with WidgetsBindingObserver {
  static const _local =
      kDebugMode && bool.fromEnvironment('FOUNDATION_LOCAL_DEMO');
  static const _storage = FlutterSecureStorage();
  late final _config = ref.read(projectProvider);
  late final _vault = PrivateDocuments(ref.read(databaseProvider), _config.id);
  final _email = TextEditingController();
  final _password = TextEditingController();
  CommunityIdentity? _identity;
  final _search = TextEditingController();
  ApiClient? _api;
  String? _token, _owner, _name, _error;
  int? _cursor;
  int _session = 0;
  List<ObjectMap> _posts = [];
  final _scope = ApiScope();
  bool _busy = false, _loadingFeed = false;
  String get _slot => '${_config.id}.access';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    const origin = String.fromEnvironment('FOUNDATION_API_ORIGIN');
    final host = defaultTargetPlatform == TargetPlatform.android
        ? '10.0.2.2'
        : '127.0.0.1';
    _identity = widget.identity?.call(_config.id);
    if (_identity case final identity?) {
      _api = identity.api;
      unawaited(
        _action(() async {
          await identity.restore();
          if (identity.account() != null) {
            await _verify();
            await _feed();
          }
        }),
      );
    } else if (origin.isNotEmpty || _local) {
      _api = ApiClient(
        Uri.parse(origin.isEmpty ? 'http://$host:8787' : origin),
        tokenSource: () async => _token,
      );
      unawaited(_action(_restore));
    }
  }

  Future<void> _restore() async {
    _token = await _storage.read(key: _slot);
    if (_token != null) {
      try {
        await _verify();
        await _feed();
      } on ApiFailure catch (error) {
        if (error.issue == ApiIssue.signIn ||
            error.issue == ApiIssue.forbidden) {
          await _reset();
        } else {
          rethrow;
        }
      }
    }
  }

  Future<void> _verify() async {
    final who = await _api!.read('/v1/me', protected: true);
    if (mounted) {
      setState(() {
        _owner = who['id'] as String;
        _name = who['name'] as String;
      });
    }
  }

  Future<void> _reset() async {
    _session++;
    _scope.invalidate();
    _token = null;
    await _storage.delete(key: _slot);
    if (mounted) {
      setState(() {
        _owner = null;
        _name = null;
        _posts = [];
        _cursor = null;
      });
    }
  }

  Future<void> _action(Future<void> Function() body) async {
    if (_busy || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await body();
    } on ApiFailure catch (error) {
      if (error.issue == ApiIssue.signIn || error.issue == ApiIssue.forbidden) {
        await _reset();
      }
      if (mounted) setState(() => _error = error.issue.name);
    } on Object {
      if (mounted) setState(() => _error = 'Operation unavailable');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _feed({bool more = false}) async {
    if (_loadingFeed || _owner == null || (more && _cursor == null)) return;
    _loadingFeed = true;
    final session = _session;
    try {
      final result = await CommunityRepository(_api!, _vault).feed(
        query: _search.text.trim(),
        cursor: more ? _cursor : null,
        scope: _scope,
      );
      if (mounted && session == _session) {
        setState(() {
          _posts = [if (more) ..._posts, ...entries(result)];
          _cursor = result['next'] as int?;
        });
      }
    } finally {
      _loadingFeed = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _owner != null) {
      unawaited(
        _action(() async {
          // Keep the visible list during the refresh and recheck membership.
          await _verify();
          await _feed();
        }),
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (_identity case final identity?) {
      identity.close();
    } else {
      _api?.close();
    }
    _email.dispose();
    _password.dispose();
    _search.dispose();
    super.dispose();
  }

  Future<void> _signIn() async {
    final result = await _api!.write(
      'POST',
      '/v1/session/synthetic',
      body: {'email': _email.text},
    );
    _token = result['access'] as String;
    await _storage.write(key: _slot, value: _token);
    await _verify();
    await _feed();
  }

  Future<void> _compose() async {
    final owner = _owner!;
    final draft = await _vault.read(owner, 'new-post');
    if (!mounted) return;
    final note = TextEditingController(
      text: draft == null ? '' : utf8.decode(draft),
    );
    final tags = TextEditingController();
    final selected = <Attachment>[];
    Timer? draftTimer;
    var draftWrite = Future<void>.value();
    void keepDraft() {
      draftTimer?.cancel();
      draftTimer = Timer(const Duration(milliseconds: 600), () {
        final value = utf8.encode(note.text);
        draftWrite = draftWrite
            .then((_) => _vault.save(owner, 'new-post', value))
            .catchError((Object error) {
              if (mounted) setState(() => _error = 'Draft could not be saved');
            });
      });
    }

    try {
      final submitted = await showDialog<bool>(
        context: context,
        builder: (context) => StatefulBuilder(
          builder: (context, update) => AlertDialog(
            title: const Text('Write a post'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: note,
                    onChanged: (_) => keepDraft(),
                    maxLength: 3000,
                    decoration: const InputDecoration(labelText: 'Post text'),
                  ),
                  TextField(
                    controller: tags,
                    decoration: const InputDecoration(
                      labelText: 'Tags, separated by commas',
                    ),
                  ),
                  if (photosEnabled)
                    Wrap(
                      spacing: 8,
                      children: [
                        OutlinedButton(
                          onPressed: () async {
                            final files = await selectPhotos(
                              6 - selected.length,
                            );
                            if (context.mounted) {
                              update(() => selected.addAll(files));
                            }
                          },
                          child: Text('Photos (${selected.length})'),
                        ),
                        if (cameraEnabled)
                          OutlinedButton(
                            onPressed: () async {
                              if (selected.length >= 6) return;
                              final file = await capturePhoto();
                              if (file != null && context.mounted) {
                                update(() => selected.add(file));
                              }
                            },
                            child: const Text('Camera'),
                          ),
                      ],
                    ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Save draft'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Publish'),
              ),
            ],
          ),
        ),
      );
      draftTimer?.cancel();
      await draftWrite;
      if (!mounted || _owner != owner) return;
      await _vault.save(owner, 'new-post', utf8.encode(note.text));
      if (submitted != true) return;
      final tagList = tags.text
          .split(',')
          .map((tag) => tag.trim())
          .where((tag) => tag.isNotEmpty)
          .toList();
      final key = _idempotencyKey();
      final prepared = <Uint8List>[];
      for (final file in selected) {
        prepared.add(await prepareAttachment(file, _config.id));
      }
      if (_owner != owner) return;
      final result = await _api!.write(
        'POST',
        '/v1/posts',
        body: {'key': key, 'body': note.text, 'tags': tagList},
      );
      final repository = CommunityRepository(_api!, _vault);
      for (var index = 0; index < prepared.length; index++) {
        if (_owner != owner) return;
        await repository.uploadPhoto(
          result['id'] as int,
          prepared[index],
          requestId: '$key-$index',
        );
      }
      await _vault.save(owner, 'new-post', []);
      await _feed();
    } finally {
      draftTimer?.cancel();
      note.dispose();
      tags.dispose();
    }
  }

  Future<Uint8List> _photo(String id) =>
      _api!.readBytes('/v1/media/$id', maxBytes: 1_000_000);

  Future<void> _details(ObjectMap post) async {
    final id = post['id'];
    final thread = await _api!.read('/v1/posts/$id/comments', protected: true);
    final photos = photosEnabled
        ? await _api!.read('/v1/posts/$id/photos', protected: true)
        : <String, Object?>{'items': <ObjectMap>[]};
    final images = await Future.wait(
      entries(photos).map((r) => _photo(r['id'] as String)),
    );
    if (!mounted) return;
    final input = TextEditingController();
    try {
      final publish = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Post and comments'),
          content: SizedBox(
            width: 480,
            child: ListView(
              shrinkWrap: true,
              children: [
                Text('${post['body']}'),
                for (final image in images)
                  Image.memory(image, cacheWidth: 720),
                for (final comment in entries(thread))
                  ListTile(
                    title: Text('${comment['body']}'),
                    subtitle: Text('${comment['name']}'),
                  ),
                TextField(
                  controller: input,
                  decoration: const InputDecoration(labelText: 'Comment'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Close'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Add comment'),
            ),
          ],
        ),
      );
      if (publish == true) {
        await _api!.write(
          'POST',
          '/v1/posts/$id/comments',
          body: {'body': input.text},
        );
      }
    } finally {
      input.dispose();
    }
  }

  Future<void> _notices() async {
    final inbox = await _api!.read('/v1/inbox', protected: true);
    if (!mounted) return;
    final all = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Notifications'),
        content: SizedBox(
          width: 400,
          child: ListView(
            shrinkWrap: true,
            children: [
              if (entries(inbox).isEmpty)
                const Text('You have no notifications.'),
              for (final row in entries(inbox))
                ListTile(
                  title: Text('${row['kind']}'),
                  subtitle: Text('Post ${row['post']}'),
                  leading: Icon(
                    row['seen'] == 1
                        ? Icons.drafts_outlined
                        : Icons.mail_outline,
                  ),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Mark all read'),
          ),
        ],
      ),
    );
    if (all == true) await _api!.write('POST', '/v1/inbox/read', body: {});
  }

  @override
  Widget build(BuildContext context) {
    if (_api == null) {
      return const Center(
        child: Text('Configure an API endpoint to use Community.'),
      );
    }
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        if (_error != null) Semantics(liveRegion: true, child: Text(_error!)),
        if (_busy) const LinearProgressIndicator(),
        if (_owner == null) ...[
          if (_identity case final identity?) ...[
            TextField(
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email'),
            ),
            TextField(
              controller: _password,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Password'),
            ),
            FilledButton(
              onPressed: _busy
                  ? null
                  : () => _action(() async {
                      try {
                        await identity.signIn(_email.text, _password.text);
                        await _verify();
                        await _feed();
                      } finally {
                        if (mounted) _password.clear();
                      }
                    }),
              child: const Text('Sign in'),
            ),
          ] else if (_local) ...[
            Semantics(
              identifier: 'foundation.auth.email',
              child: TextField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(
                  labelText: 'Synthetic email',
                  hintText: 'me@example.invalid',
                ),
              ),
            ),
            FilledButton(
              onPressed: _busy ? null : () => _action(_signIn),
              child: const Text('Sign in locally'),
            ),
          ] else
            const Text(
              'Connect an approved identity provider before accepting accounts.',
            ),
        ] else ...[
          Text(_name!, style: Theme.of(context).textTheme.titleLarge),
          Wrap(
            spacing: 8,
            children: [
              FilledButton(
                onPressed: _busy ? null : () => _action(_compose),
                child: const Text('Write post'),
              ),
              OutlinedButton(
                onPressed: _busy ? null : () => _action(_notices),
                child: const Text('Notifications'),
              ),
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _action(() async {
                        if (_identity case final identity?) {
                          await identity.logout();
                        } else {
                          await _api!.write('DELETE', '/v1/session');
                        }
                        await _reset();
                      }),
                child: const Text('Sign out'),
              ),
            ],
          ),
          TextField(
            controller: _search,
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _action(_feed),
            decoration: InputDecoration(
              labelText: 'Search posts',
              suffixIcon: IconButton(
                onPressed: _busy ? null : () => _action(_feed),
                icon: const Icon(Icons.search),
              ),
            ),
          ),
          for (final post in _posts)
            Card(
              child: ListTile(
                title: Text('${post['body']}'),
                subtitle: Text('${post['name']}'),
                onTap: _busy ? null : () => _action(() => _details(post)),
                trailing: Wrap(
                  spacing: 0,
                  children: [
                    IconButton(
                      tooltip: 'Like',
                      icon: Icon(
                        post['liked'] == 1
                            ? Icons.favorite
                            : Icons.favorite_border,
                      ),
                      onPressed: _busy
                          ? null
                          : () => _action(() async {
                              await _api!.write(
                                post['liked'] == 1 ? 'DELETE' : 'PUT',
                                '/v1/posts/${post['id']}/like',
                              );
                              await _feed();
                            }),
                    ),
                    PopupMenuButton<String>(
                      onSelected: (choice) => _action(() async {
                        if (choice == 'report') {
                          await _api!.write(
                            'POST',
                            '/v1/posts/${post['id']}/report',
                            body: {'reason': 'Needs a moderation review'},
                          );
                        } else if (choice == 'block') {
                          await _api!.write(
                            'POST',
                            '/v1/blocks',
                            body: {'target': post['member']},
                          );
                          await _feed();
                        } else {
                          await _api!.write(
                            'PUT',
                            '/v1/posts/${post['id']}/save',
                            body: {},
                          );
                        }
                      }),
                      itemBuilder: (_) => [
                        const PopupMenuItem(value: 'save', child: Text('Save')),
                        if (post['member'] != _owner) ...[
                          const PopupMenuItem(
                            value: 'report',
                            child: Text('Report'),
                          ),
                          const PopupMenuItem(
                            value: 'block',
                            child: Text('Block author'),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          if (_cursor != null)
            OutlinedButton(
              onPressed: _busy ? null : () => _action(() => _feed(more: true)),
              child: const Text('Load more'),
            ),
        ],
      ],
    );
  }
}

String _idempotencyKey() {
  final random = Random.secure();
  return List.generate(
    20,
    (_) => random.nextInt(256),
  ).map((n) => n.toRadixString(16).padLeft(2, '0')).join();
}
