"""Check the tracked template tree for local artifacts and profile lock drift."""
import json
from pathlib import Path
import re
import subprocess


def check():
    root = Path(__file__).resolve().parents[1]
    files = subprocess.check_output(
        ['git', 'ls-files', '-z'], cwd=root, text=True).split('\0')
    forbidden = {'.local', '.dart_tool', 'build', 'dist', 'node_modules', 'references'}
    credential_ext = {'.key', '.pem', '.p12', '.jks', '.keystore', '.mobileprovision', '.sqlite', '.apk', '.aab'}
    denied = re.compile(r'dev\.soramaru|ぐーもるそらまる|ぐーもる荘', re.IGNORECASE)
    permitted_assets = {'mobile/core/test/goldens/seed.png'}
    asset_ext = {'.wav', '.zip', '.mp4', '.m4a', '.heic', '.jpeg', '.jpg', '.png'}
    assert {'mobile/locks/offline.lock', 'mobile/locks/community.lock', 'mobile/locks/media.lock',
            'mobile/locks/push.lock', 'mobile/locks/photo.lock', 'mobile/locks/protected.lock', 'mobile/locks/full-media.lock',
            'package-lock.json', 'SOURCE_PROVENANCE.md', 'THIRD_PARTY_NOTICES.md'}.issubset(files)
    for filename in filter(None, files):
        file = Path(filename)
        if forbidden.intersection(file.parts) or file.suffix in credential_ext:
            raise ValueError(f'Local artifact in Git: {file}')
        if file.suffix in asset_ext and filename not in permitted_assets:
            raise ValueError(f'Unexpected tracked asset: {file}')
        if (root / file).is_symlink():
            raise ValueError(f'Unexpected tracked link: {file}')
        if file.suffix in {'.dart', '.ts', '.tsx', '.swift', '.kt', '.sql', '.mjs', '.py'}:
            if file != Path('tools/check-repo.py') and denied.search((root / file).read_text()):
                raise ValueError(f'Original branding or ID found in code: {file}')
    lock = (root / 'mobile/locks/offline.lock').read_text()
    assert not re.search(r'^  (firebase_\w+|image_picker|just_audio|audio_service|flutter_secure_storage):', lock, re.M)
    npm_lock = json.loads((root / 'package-lock.json').read_text())
    for name, data in npm_lock['packages'].items():
        if name and not (data.get('resolved', '').startswith('https://registry.npmjs.org/') and data.get('integrity')):
            raise ValueError(f'Unpinned npm source: {name}')
    print(f'PASS repository inventory ({len(files) - 1} tracked paths)')


if __name__ == '__main__':
    check()
