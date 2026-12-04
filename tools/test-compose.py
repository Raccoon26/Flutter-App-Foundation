"""Check optional source composition without downloading or building packages."""
import json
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


if __name__ == '__main__':
    unittest.main()
