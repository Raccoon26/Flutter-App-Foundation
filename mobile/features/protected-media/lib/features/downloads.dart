import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';

import 'network.dart';
import 'rights.dart';
import 'vault.dart';

typedef LeaseSource = Future<OfflineLease> Function(
  String track,
  String install,
);
typedef RangeSource = Future<Uint8List> Function(
  OfflineLease,
  int start,
  int end,
  TransferCancel?,
);

/// One instance per signed-in account, session and installation. Uses a
/// dedicated vault. Completed and partial files are encrypted at rest.
class ProtectedDownloads {
  ProtectedDownloads({
    required this.vault,
    required this.member,
    required this.session,
    required this.install,
    required this.issuer,
    required this.policy,
    required this.publicKeys,
    required this.clock,
    required this.fetchLease,
    required this.fetchRange,
    this.maxStorageBytes = 100 * 1024 * 1024,
  }) {
    if (![member, session, install].every(offlineId.hasMatch) ||
        maxStorageBytes < 1) {
      throw ArgumentError('Invalid protected cache configuration');
    }
  }

  factory ProtectedDownloads.api({
    required ApiClient client,
    required PrivateDocuments vault,
    required String member,
    required String session,
    required String install,
    required String issuer,
    required String policy,
    required Map<String, String> publicKeys,
    required OfflineClock clock,
    int maxStorageBytes = 100 * 1024 * 1024,
  }) => ProtectedDownloads(
    vault: vault,
    member: member,
    session: session,
    install: install,
    issuer: issuer,
    policy: policy,
    publicKeys: publicKeys,
    clock: clock,
    maxStorageBytes: maxStorageBytes,
    fetchLease: (track, install) async => OfflineLease(
      await client.write(
        'POST',
        '/v1/protected/$track/lease',
        body: {'install': install},
      ),
    ),
    fetchRange: (lease, start, end, cancel) async => (await client.readRange(
      '/v1/protected/${lease.track}/bytes',
      start: start,
      end: end,
      total: lease.bytes,
      sha256: lease.sha,
      cancel: cancel,
    )).body,
  );

  final PrivateDocuments vault;
  final String member, session, install, issuer, policy;
  final Map<String, String> publicKeys;
  final OfflineClock clock;
  final LeaseSource fetchLease;
  final RangeSource fetchRange;
  final int maxStorageBytes;
  static const _chunk = 512 * 1024;
  Future<void> _pending = Future.value();

  String get _owner => 'protected.$member.$install';
  String _part(String track, int index) => '$track.part.$index';

  Future<T> _serial<T>(Future<T> Function() action) {
    final operation = _pending.then((_) => action());
    _pending = operation.then<void>(
      (_) {},
      onError: (Object _, StackTrace _) {},
    );
    return operation;
  }

  Future<Map<String, Object?>> _manifest() async {
    final stored = await vault.read(_owner, 'manifest');
    if (stored == null) return {};
    return jsonDecode(utf8.decode(stored)) as Map<String, Object?>;
  }

  Future<void> _writeManifest(Map<String, Object?> manifest) =>
      vault.save(_owner, 'manifest', utf8.encode(jsonEncode(manifest)));

  OfflineLease? _entry(Map<String, Object?> manifest, String track) {
    final value = manifest[track];
    return value == null ? null : OfflineLease(value as Json);
  }

  Future<void> _remove(Map<String, Object?> manifest, String track) async {
    final old = _entry(manifest, track);
    if (old == null) return;
    final count = (old.bytes + _chunk - 1) ~/ _chunk;
    for (var index = 0; index < count; index++) {
      await vault.database.remove(_owner, _part(track, index));
    }
    manifest.remove(track);
    await _writeManifest(manifest);
  }

  Future<bool> _verify(OfflineLease lease, int now) async {
    final key = publicKeys[lease.kid];
    if (key == null) return false;
    return lease.verify(
      memberId: member,
      sessionId: session,
      install: install,
      publicKey: key,
      issuer: issuer,
      policy: policy,
      now: now,
    );
  }

  Future<OfflineLease> _online(
    Map<String, Object?> manifest,
    String track,
  ) async {
    if (!offlineId.hasMatch(track)) throw ArgumentError.value(track);
    try {
      final lease = await fetchLease(track, install);
      if (lease.track != track || !await _verify(lease, lease.issued)) {
        throw const ApiFailure(ApiIssue.invalidResponse);
      }
      clock.acceptOnline(lease.issued);
      await _saveClock();
      return lease;
    } on ApiFailure catch (error) {
      if ({
        ApiIssue.signIn,
        ApiIssue.forbidden,
        ApiIssue.notFound,
      }.contains(error.issue)) {
        await _remove(manifest, track);
      }
      rethrow;
    }
  }

  Future<void> _saveClock() =>
      vault.save(_owner, 'clock', utf8.encode(jsonEncode(clock.checkpoint)));

  Future<void> download(
    String track, {
    TransferCancel? cancel,
    void Function(int received, int total)? onProgress,
  }) => _serial(() async {
    final entries = await _manifest();
    final lease = await _online(entries, track);
    final old = _entry(entries, track);
    if (old != null && (old.sha != lease.sha || old.version != lease.version)) {
      await _remove(entries, track);
    }
    final reserved = entries.keys
        .where((id) => id != track)
        .fold<int>(lease.bytes, (sum, id) => sum + _entry(entries, id)!.bytes);
    if (reserved > maxStorageBytes) throw const ApiFailure(ApiIssue.budget);
    entries[track] = lease.envelope;
    await _writeManifest(entries);
    try {
      for (var start = 0; start < lease.bytes; start += _chunk) {
        if (cancel?.cancelled == true) {
          throw const ApiFailure(ApiIssue.cancelled);
        }
        final end = min(start + _chunk, lease.bytes) - 1;
        final slot = _part(track, start ~/ _chunk);
        final previous = await vault.read(_owner, slot);
        if (previous?.length != end - start + 1) {
          final part = await fetchRange(lease, start, end, cancel);
          if (cancel?.cancelled == true) {
            throw const ApiFailure(ApiIssue.cancelled);
          }
          if (part.length != end - start + 1) {
            throw const ApiFailure(ApiIssue.invalidResponse);
          }
          await vault.save(_owner, slot, part);
        }
        onProgress?.call(end + 1, lease.bytes);
      }
      await _complete(lease);
    } on ApiFailure catch (error) {
      if ({
        ApiIssue.signIn,
        ApiIssue.forbidden,
        ApiIssue.notFound,
        ApiIssue.invalidResponse,
      }.contains(error.issue)) {
        await _remove(entries, track);
      }
      rethrow;
    }
  });

  Future<Uint8List> _complete(OfflineLease lease) async {
    final output = BytesBuilder(copy: false);
    for (var start = 0; start < lease.bytes; start += _chunk) {
      final part = await vault.read(
        _owner,
        _part(lease.track, start ~/ _chunk),
      );
      if (part == null || part.length != min(_chunk, lease.bytes - start)) {
        throw const ApiFailure(ApiIssue.unavailable);
      }
      output.add(part);
    }
    final result = output.takeBytes();
    final hash = await Sha256().hash(result);
    final digest = hash.bytes
        .map((v) => v.toRadixString(16).padLeft(2, '0'))
        .join();
    if (digest != lease.sha) throw const ApiFailure(ApiIssue.invalidResponse);
    return result;
  }

  Future<Uint8List> playbackBytes(String track, {required bool online}) =>
      _serial(() async {
        final access = await _authorize(track, online: online);
        return _complete(access.lease);
      });

  Future<Duration> playbackTimeRemaining(
    String track, {
    required bool online,
  }) =>
      _serial(() async => (await _authorize(track, online: online)).remaining);

  Future<({OfflineLease lease, Duration remaining})> _authorize(
    String track, {
    required bool online,
  }) async {
    final entries = await _manifest();
    var lease = _entry(entries, track);
    if (lease == null) throw const ApiFailure(ApiIssue.notFound);
    if (online) {
      final fresh = await _online(entries, track);
      if (fresh.sha != lease.sha || fresh.version != lease.version) {
        await _remove(entries, track);
        throw const ApiFailure(ApiIssue.notFound);
      }
      lease = fresh;
      entries[track] = fresh.envelope;
      await _writeManifest(entries);
    } else if (clock.checkpoint == null) {
      final saved = await vault.read(_owner, 'clock');
      if (saved != null) {
        clock.restore(jsonDecode(utf8.decode(saved)) as Json);
      }
    }
    final now = clock.current();
    if (now == null || !await _verify(lease, now)) {
      if (now != null && lease.expires <= now) await _remove(entries, track);
      throw const ApiFailure(ApiIssue.forbidden);
    }
    await _saveClock();
    return (
      lease: lease,
      remaining: Duration(milliseconds: lease.expires - now),
    );
  }

  Future<void> delete(String track) =>
      _serial(() async => _remove(await _manifest(), track));

  Future<void> purge() => _serial(() => vault.purge(_owner));
}
