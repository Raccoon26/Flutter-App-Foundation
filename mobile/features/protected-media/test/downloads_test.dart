// ignore_for_file: avoid_relative_lib_imports

import 'dart:convert';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';
import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/features/downloads.dart';
import '../lib/features/network.dart';
import '../lib/features/protected_playback.dart';
import '../lib/features/rights.dart';
import '../lib/features/vault.dart';
import '../lib/store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('protected cache resumes encrypted parts and enforces offline and online rights', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final db = FoundationDatabase(NativeDatabase.memory());
    addTearDown(db.close);
    final vault = PrivateDocuments(db, 'dev.fixture.protected');
    const member = 'aaaaaaaa-0000-0000-0000-000000000001';
    const session = 'aaaaaaaa-0000-0000-0000-000000000002';
    const install = 'aaaaaaaa-0000-0000-0000-000000000003';
    const track = 'aaaaaaaa-0000-0000-0000-000000000004';
    final crypto = Ed25519();
    final keyPair = await crypto.newKeyPair();
    final publicKey = base64Url.encode(
      (await keyPair.extractPublicKey()).bytes,
    );
    final content = Uint8List.fromList(
      List.generate(512 * 1024 + 64, (n) => n % 251),
    );
    final hash = await Sha256().hash(content);
    final sha = hash.bytes
        .map((v) => v.toRadixString(16).padLeft(2, '0'))
        .join();
    const issued = 1000000;
    var wall = issued;
    var revoked = false;
    final requests = <int>[];
    final claims = utf8.encode(
      jsonEncode({
        'iss': 'fixture',
        'policy': 'v1',
        'kid': 'fixture',
        'scope': 'audio-download',
        'member': member,
        'session': session,
        'install': install,
        'trackId': track,
        'contentId': track,
        'mediaId': track,
        'version': 1,
        'sha256': sha,
        'bytes': content.length,
        'mime': 'audio/mp4',
        'issuedAt': issued,
        'expiresAt': issued + 60000,
        'rightsExpiresAt': issued + 60000,
      }),
    );
    final lease = OfflineLease({
      'payload': base64Url.encode(claims),
      'signature': base64Url.encode(
        (await crypto.sign(claims, keyPair: keyPair)).bytes,
      ),
    });
    ProtectedDownloads build({String account = member}) => ProtectedDownloads(
      vault: vault,
      member: account,
      session: session,
      install: install,
      issuer: 'fixture',
      policy: 'v1',
      publicKeys: {'fixture': publicKey},
      clock: OfflineClock(() => wall),
      fetchLease: (_, _) async {
        if (revoked) throw const ApiFailure(ApiIssue.notFound);
        return lease;
      },
      fetchRange: (_, start, end, _) async {
        requests.add(start);
        return Uint8List.sublistView(content, start, end + 1);
      },
    );
    final cancel = TransferCancel();
    await expectLater(
      build().download(
        track,
        cancel: cancel,
        onProgress: (_, _) => cancel.cancel(),
      ),
      throwsA(
        isA<ApiFailure>().having((e) => e.issue, 'issue', ApiIssue.cancelled),
      ),
    );
    await build().download(track);
    expect(requests, [0, 512 * 1024]);
    final sealed = await db.read('protected.$member.$install', '$track.part.0');
    expect(sealed, isNotNull);
    expect(sealed, isNot(base64Encode(content.sublist(0, 512 * 1024))));
    expect(await build().playbackBytes(track, online: false), content);
    await expectLater(
      build(account: session).playbackBytes(track, online: false),
      throwsA(isA<ApiFailure>()),
    );
    wall = issued - 40000;
    await expectLater(
      build().playbackBytes(track, online: false),
      throwsA(isA<ApiFailure>()),
    );
    wall = issued + 60000;
    await expectLater(
      build().playbackBytes(track, online: false),
      throwsA(isA<ApiFailure>()),
    );
    wall = issued;
    await build().download(track);
    var playing = false;
    final playback = ProtectedPlayback(
      downloads: build(),
      openBuffer: (_) async {
        playing = true;
      },
      stopBuffer: () async {
        playing = false;
      },
    );
    addTearDown(playback.close);
    await playback.open(track, online: false);
    expect(playing, isTrue);
    revoked = true;
    await expectLater(
      playback.revalidate(online: true),
      throwsA(isA<ApiFailure>()),
    );
    expect(playing, isFalse);
    expect(
      await db.read('protected.$member.$install', '$track.part.0'),
      isNull,
    );
  });
}
