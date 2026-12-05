"""Check optional source composition without downloading or building packages."""
import json
import plistlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class CompositionTest(unittest.TestCase):
    def test_declared_features_can_be_selected_in_either_order(self):
        with tempfile.TemporaryDirectory(prefix='foundation-compose-') as temporary:
            app = Path(temporary) / 'photo_app'
            subprocess.run([
                sys.executable, ROOT / 'tools/create-app.py', app,
                '--name', 'photo_app', '--app-id', 'dev.example.composeprobe',
                '--features', 'photos,community', '--platforms', 'android',
                '--label', 'Budget $5 ${example}',
            ], cwd=ROOT, check=True, capture_output=True, text=True)
            config = json.loads((app / 'foundation.json').read_text(encoding='utf-8'))
            self.assertEqual(config['features'], ['photos', 'community'])
            bridge = (app / 'lib/features/photo_bridge.dart').read_text(encoding='utf-8')
            self.assertIn('const photosEnabled = true;', bridge)
            project = (app / 'lib/project.dart').read_text(encoding='utf-8')
            self.assertIn(r'Budget \$5 \${example}', project)
            dependencies = (app / 'pubspec.yaml').read_text(encoding='utf-8')
            self.assertIn('image_picker:', dependencies)
            self.assertNotIn('just_audio:', dependencies)
            native = (app / 'android/app/src/main/AndroidManifest.xml').read_text(encoding='utf-8')
            self.assertNotIn('android.permission.RECORD_AUDIO', native)
            self.assertFalse((app / 'ios').exists())

    def test_remote_push_native_configuration_is_opt_in(self):
        with tempfile.TemporaryDirectory(prefix='foundation-push-') as temporary:
            app = Path(temporary) / 'Push Fixture'
            subprocess.run([
                sys.executable, ROOT / 'tools/create-app.py', app, '--name', 'push_fixture',
                '--app-id', 'dev.example.pushprobe', '--features', 'push,announcements',
            ], cwd=ROOT, check=True, capture_output=True, text=True)
            info = plistlib.loads((app / 'ios/Runner/Info.plist').read_bytes())
            self.assertEqual(info['UIBackgroundModes'], ['remote-notification'])
            self.assertFalse(info['FirebaseMessagingAutoInitEnabled'])
            entitlements = plistlib.loads((app / 'ios/Runner/Runner.entitlements').read_bytes())
            self.assertEqual(entitlements['aps-environment'], '$(APS_ENVIRONMENT)')
            project = (app / 'ios/Runner.xcodeproj/project.pbxproj').read_text(encoding='utf-8')
            self.assertEqual(project.count('CODE_SIGN_ENTITLEMENTS = Runner/Runner.entitlements;'), 3)
            self.assertIn('APS_ENVIRONMENT = development;', project)
            self.assertIn('APS_ENVIRONMENT = production;', project)
            self.assertIn('android.permission.POST_NOTIFICATIONS',
                          (app / 'android/app/src/main/AndroidManifest.xml').read_text(encoding='utf-8'))
            self.assertIn('firebase_messaging:', (app / 'pubspec.yaml').read_text(encoding='utf-8'))

    def test_app_matrix_has_only_selected_native_capabilities(self):
        cases = [
            ('offline', ['--design', 'custom', '--storage-namespace', 'fixture'],
             set(), False, False, False),
            ('photo', ['--design', 'rail', '--no-camera', '--bundle-id', 'dev.example.photos',
                       '--application-id', 'dev.example.androidphotos', '--ios-min', '16.0', '--android-min', '28'],
             {'photos', 'gallery'}, False, False, False),
            ('community', ['--features', 'community,photos,auth'],
             {'community', 'photos', 'auth', 'network', 'secure'}, True, True, False),
            ('local-media', [], {'audio', 'secure', 'recording'}, False, False, True),
            ('protected', ['--device-tests'],
             {'protected-audio', 'protected-media', 'auth', 'network', 'secure'}, True, False, False),
            ('full-media', ['--features', 'protected-media'],
             {'protected-media', 'auth', 'network', 'secure'}, True, False, False),
        ]
        with tempfile.TemporaryDirectory(prefix='foundation-compose-') as temporary:
            for preset, options, effective, online, camera, microphone in cases:
                with self.subTest(preset=preset):
                    app = Path(temporary) / preset
                    subprocess.run([
                        sys.executable, ROOT / 'tools/create-app.py', app,
                        '--preset', preset, '--name', 'fixture_app',
                        '--app-id', 'dev.example.' + preset.replace('-', ''),
                        *options,
                    ], cwd=ROOT, check=True, capture_output=True, text=True)
                    settings = json.loads((app / 'foundation.json').read_text())
                    self.assertEqual(set(settings['effectiveFeatures']), effective)
                    feature_dir = app / 'lib/features'
                    self.assertEqual((feature_dir / 'firebase_auth.dart').exists(), 'auth' in effective)
                    self.assertEqual((feature_dir / 'downloads.dart').exists(), 'protected-media' in effective)
                    self.assertEqual((feature_dir / 'local_gallery.dart').exists(), 'gallery' in effective)
                    self.assertEqual((feature_dir / 'native_protected_audio.dart').exists(), 'protected-audio' in effective)
                    self.assertEqual((app / 'integration_test/protected_playback_test.dart').exists(), 'protected-audio' in effective)
                    manifest = (app / 'android/app/src/main/AndroidManifest.xml').read_text()
                    self.assertEqual('android.permission.INTERNET' in manifest, online)
                    self.assertEqual('android.permission.RECORD_AUDIO' in manifest, microphone)
                    if not online:
                        for mode in ('debug', 'profile'):
                            source = app / f'android/app/src/{mode}/AndroidManifest.xml'
                            if source.exists():
                                self.assertNotIn('android.permission.INTERNET', source.read_text())
                    info = plistlib.loads((app / 'ios/Runner/Info.plist').read_bytes())
                    self.assertEqual('NSCameraUsageDescription' in info, camera)
                    self.assertEqual('NSMicrophoneUsageDescription' in info, microphone)
                    self.assertEqual('UIBackgroundModes' in info, microphone)
                    self.assertNotIn('aps-environment', info)
                    self.assertNotIn('firebase_', (app / 'pubspec.yaml').read_text())
                    if preset == 'photo':
                        project = (app / 'ios/Runner.xcodeproj/project.pbxproj').read_text()
                        self.assertIn('dev.example.photos.RunnerTests', project)
                        self.assertIn('IPHONEOS_DEPLOYMENT_TARGET = 16.0;', project)
                        gradle = (app / 'android/app/build.gradle.kts').read_text()
                        self.assertIn('applicationId = "dev.example.androidphotos"', gradle)
                        self.assertIn('minSdk = 28', gradle)
                    if preset == 'offline':
                        self.assertNotIn('FoundationApp', (app / 'lib/main.dart').read_text())
                        self.assertEqual(settings['storageNamespace'], 'dev.example.offline.fixture')


if __name__ == '__main__':
    unittest.main()
