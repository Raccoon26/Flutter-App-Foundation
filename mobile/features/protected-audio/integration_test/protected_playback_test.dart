// ignore_for_file: avoid_relative_lib_imports

import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import '../lib/features/native_protected_audio.dart';
import '../lib/features/downloads.dart';
import '../lib/features/network.dart';
import '../lib/features/rights.dart';
import '../lib/features/vault.dart';
import '../lib/project.dart';
import '../lib/store.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'AAC stops and cache is removed when the Worker revokes a live grant',
    (tester) async {
      const origin = String.fromEnvironment('PROTECTED_FIXTURE_API');
      const control = String.fromEnvironment('PROTECTED_FIXTURE_CONTROL');
      const publicKey = String.fromEnvironment('PROTECTED_FIXTURE_KEY');
      const track = String.fromEnvironment('PROTECTED_FIXTURE_TRACK');
      const install = '12345678-9999-4444-8888-123456789abc';
      String? accessToken;
      final api = ApiClient(
        Uri.parse(origin),
        tokenSource: () async => accessToken,
      );
      addTearDown(api.close);
      final service = ApiClient(Uri.parse(control));
      addTearDown(service.close);
      final signedIn = await api.write(
        'POST',
        '/v1/session/synthetic',
        body: {'email': 'audio-fixture@example.invalid'},
      );
      accessToken = signedIn['access'] as String;
      final member = signedIn['id'] as String;
      await service.write('POST', '/allow', body: {'member': member});
      final db = FoundationDatabase.local(project.id);
      addTearDown(db.close);
      final cache = ProtectedDownloads.api(
        client: api,
        vault: PrivateDocuments(db, project.id),
        member: member,
        session: signedIn['sessionId'] as String,
        install: install,
        issuer: 'fixture',
        policy: 'fixture',
        publicKeys: {'fixture': publicKey},
        clock: OfflineClock(() => DateTime.now().millisecondsSinceEpoch),
      );
      final audio = NativeProtectedAudio(project.id);
      final playback = audio.controller(cache);
      addTearDown(playback.endSession);
      await cache.download(track);
      await playback.open(track, online: true);
      expect(await audio.isPlaying(), isTrue);
      await service.write('POST', '/revoke');
      expect(await audio.isPlaying(), isTrue);
      await expectLater(
        playback.revalidate(online: true),
        throwsA(isA<ApiFailure>()),
      );
      expect(await audio.isPlaying(), isFalse);
      expect(
        await db.read('protected.$member.$install', '$track.part.0'),
        isNull,
      );

      await service.write('POST', '/allow', body: {'member': member});
      await cache.download(track);
      final bytes = await cache.playbackBytes(track, online: false);
      // Allow native decoder startup on a loaded host while keeping the
      // lease shorter than the twelve-second fixture.
      await audio.play(bytes, const Duration(seconds: 4));
      expect(await audio.isPlaying(), isTrue);
      await Future<void>.delayed(const Duration(seconds: 5));
      expect(await audio.isPlaying(), isFalse);

      await playback.open(track, online: false);
      expect(await audio.isPlaying(), isTrue);
      final separate = NativeProtectedAudio(project.id);
      await separate.play(bytes, const Duration(seconds: 8));
      await playback.endSession();
      expect(await separate.isPlaying(), isTrue);
      await separate.stop();
      expect(await audio.isPlaying(), isFalse);
      expect(await db.read('protected.$member.$install', 'manifest'), isNull);
    },
  );
}
