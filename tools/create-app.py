"""Compose an independent Flutter application from selected source modules."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FEATURES = {
    'community': ('community', 'photos'),
    'media': ('audio',),
    'offline': (),
}
VERSIONS = {
    'flutter_riverpod': '3.5.0', 'go_router': '18.1.4',
    'drift': '2.35.4', 'path_provider': '2.1.6',
    'flutter_secure_storage': '11.2.0', 'cryptography': '2.9.0',
    'material_ui': '1.11.1', 'image': '4.13.1', 'image_picker': '1.2.4', 'just_audio': '0.10.6',
    'audio_service': '0.18.19', 'audio_session': '0.2.4',
}
DEPENDENCIES = {
    'core': ('flutter_riverpod', 'go_router', 'drift', 'path_provider', 'material_ui'),
    'community': ('flutter_secure_storage', 'cryptography'),
    'photos': ('image', 'image_picker', 'cryptography'),
    'audio': ('just_audio', 'audio_service', 'audio_session', 'flutter_secure_storage', 'cryptography'),
}


def run(args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def patch(file, old, new):
    contents = file.read_text(encoding='utf-8')
    if contents.count(old) != 1:
        raise RuntimeError(f'Unexpected generated template: {file.name}')
    file.write_text(contents.replace(old, new), encoding='utf-8')


def configure_native(path, app_id, label, platforms, features):
    import xml.etree.ElementTree as xml
    import plistlib
    channel = app_id
    # Flutter's --org derives the Android namespace from the last application ID segment.
    if 'ios' in platforms:
        plist = path / 'ios/Runner/Info.plist'
        info = plistlib.loads(plist.read_bytes())
        info['CFBundleDisplayName'] = label
        info['CFBundleURLTypes'] = [{'CFBundleURLSchemes': [app_id]}]
        if 'photos' in features:
            info.update(NSCameraUsageDescription='Attach a photo to a post.',
                        NSPhotoLibraryUsageDescription='Choose a photo to attach.')
        if 'audio' in features:
            info['NSMicrophoneUsageDescription'] = 'Record audio when you start a recording.'
            info['UIBackgroundModes'] = ['audio']
        plist.write_bytes(plistlib.dumps(info))
        manifest = {
            'NSPrivacyTracking': False, 'NSPrivacyTrackingDomains': [],
            'NSPrivacyCollectedDataTypes': [], 'NSPrivacyAccessedAPITypes': [],
        }
        (path / 'ios/Runner/PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps(manifest))
        pbx = path / 'ios/Runner.xcodeproj/project.pbxproj'
        pbx.write_text(re.sub(r'^\s*DEVELOPMENT_TEAM = [^;]+;[ \t]*\n', '\n', pbx.read_text(), flags=re.M), encoding='utf-8')
        privacy_ref = 'F014DA710000000000000001'
        privacy_resource = 'F014DA710000000000000002'
        patch(pbx, '/* Begin PBXFileReference section */',
              '/* Begin PBXFileReference section */\n'
              f'\t\t{privacy_ref} /* PrivacyInfo.xcprivacy */ = '
              '{isa = PBXFileReference; lastKnownFileType = text.xml; '
              'path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };')
        patch(pbx, '/* Begin PBXBuildFile section */', '/* Begin PBXBuildFile section */\n'
              f'\t\t{privacy_resource} /* PrivacyInfo.xcprivacy in Resources */ = '
              f'{{isa = PBXBuildFile; fileRef = {privacy_ref} /* PrivacyInfo.xcprivacy */; }};')
        patch(pbx, '97C147021CF9000F007C117D /* Info.plist */,',
              f'{privacy_ref} /* PrivacyInfo.xcprivacy */,\n'
              '\t\t\t\t97C147021CF9000F007C117D /* Info.plist */,')
        patch(pbx, '97C146FE1CF9000F007C117D /* Assets.xcassets in Resources */,',
              f'{privacy_resource} /* PrivacyInfo.xcprivacy in Resources */,\n'
              '\t\t\t\t97C146FE1CF9000F007C117D /* Assets.xcassets in Resources */,')
        delegate = path / 'ios/Runner/AppDelegate.swift'
        if 'photos' in features or 'audio' in features:
            code = (ROOT / 'native/ios/AppDelegate.swift').read_text()
            flags = ('photos' in features, 'audio' in features)
            # Optional source sections are selected before the native build.
            code = select_sections(code, flags).replace('@CHANNEL@', channel)
            delegate.write_text(code, encoding='utf-8')
    if 'android' in platforms:
        file = path / 'android/app/src/main/AndroidManifest.xml'
        ns = 'http://schemas.android.com/apk/res/android'
        xml.register_namespace('android', ns)
        tag = lambda name: f'{{{ns}}}{name}'
        tree = xml.parse(file)
        root = tree.getroot()
        app = root.find('application')
        app.set(tag('label'), label)
        activity = app.find('activity')
        links = xml.SubElement(activity, 'intent-filter')
        xml.SubElement(links, 'action', {tag('name'): 'android.intent.action.VIEW'})
        for category in ('DEFAULT', 'BROWSABLE'):
            xml.SubElement(links, 'category', {tag('name'): 'android.intent.category.' + category})
        xml.SubElement(links, 'data', {tag('scheme'): app_id})
        if 'audio' in features:
            for permission in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK', 'RECORD_AUDIO'):
                root.insert(0, xml.Element('uses-permission', {tag('name'): 'android.permission.' + permission}))
            service = xml.SubElement(app, 'service', {
                tag('name'): 'com.ryanheise.audioservice.AudioService',
                tag('foregroundServiceType'): 'mediaPlayback', tag('exported'): 'true',
            })
            filt = xml.SubElement(service, 'intent-filter')
            xml.SubElement(filt, 'action', {tag('name'): 'android.media.browse.MediaBrowserService'})
            receiver = xml.SubElement(app, 'receiver', {
                tag('name'): 'com.ryanheise.audioservice.MediaButtonReceiver', tag('exported'): 'true',
            })
            filt = xml.SubElement(receiver, 'intent-filter')
            xml.SubElement(filt, 'action', {tag('name'): 'android.intent.action.MEDIA_BUTTON'})
        if 'community' in features:
            root.insert(0, xml.Element('uses-permission', {tag('name'): 'android.permission.INTERNET'}))
        tree.write(file, encoding='unicode')
        if 'photos' in features or 'audio' in features:
            source = next((path / 'android/app/src/main/kotlin').rglob('MainActivity.kt'))
            source.write_text(select_sections((ROOT / 'native/android/MainActivity.kt').read_text(),
                                              ('photos' in features, 'audio' in features, 'audio' not in features))
                              .replace('@CHANNEL@', channel), encoding='utf-8')
            if 'audio' in features:
                recorder = (ROOT / 'native/android/StudioAudio.kt').read_text().replace('@CHANNEL@', channel)
                source.with_name('StudioAudio.kt').write_text(recorder, encoding='utf-8')
                gradle = path / 'android/app/build.gradle.kts'
                with gradle.open('a', encoding='utf-8') as handle:
                    handle.write('\ndependencies {\n implementation("androidx.media3:media3-transformer:1.4.1")\n'
                                 ' constraints { implementation("com.google.guava:guava:33.7.2-android") }\n}\n')


def select_sections(code, flags):
    for module, enabled in zip(('PHOTOS', 'AUDIO', 'CORE_ACTIVITY'), flags):
        code = re.sub(rf'^// BEGIN {module}\n(.*?)^// END {module}\n',
                      lambda match: match[1] if enabled else '', code, flags=re.MULTILINE | re.DOTALL)
    return code


def compose(args):
    dest = args.destination.resolve()
    if dest.exists() or dest == ROOT or ROOT.is_relative_to(dest):
        raise ValueError('Choose a new destination directory')
    if not re.fullmatch(r'[a-z][a-z0-9_]*', args.name):
        raise ValueError('Invalid Dart package name')
    if not re.fullmatch(r'[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}', args.app_id):
        raise ValueError('Use a reverse-DNS app identifier with at least three segments')
    if not re.fullmatch(r'#[a-fA-F0-9]{6}', args.color) or not args.label.strip():
        raise ValueError('Provide a display name and a #RRGGBB color')
    platforms = args.platforms.split(',')
    if not platforms or not set(platforms) <= {'ios', 'android'}:
        raise ValueError('Supported generated platforms are ios and android')
    features = tuple(dict.fromkeys(args.features.split(','))) if args.features else FEATURES[args.preset]
    if not set(features) <= {'community', 'photos', 'audio'} or ('photos' in features and 'community' not in features):
        raise ValueError('Select community,photos,audio. Photo attachments require Community.')
    locales = args.locales.split(',')
    if args.language not in locales or not set(locales) <= {'en', 'ja', 'ko'}:
        raise ValueError('Choose supported locales from en,ja,ko, including the default')
    available = {'home', 'settings'} | (set(features) & {'community', 'audio'})
    tabs = args.tabs.split(',') if args.tabs else ['home', *[m for m in features if m in available], 'settings']
    if not tabs or len(set(tabs)) != len(tabs) or not set(tabs) <= available:
        raise ValueError('Tabs must be unique and enabled by the selected preset')

    org, suffix = args.app_id.rsplit('.', 1)
    flutter = shutil.which(args.flutter) or args.flutter
    run([flutter, '--suppress-analytics', 'create', '--no-pub', '--empty',
         '--project-name', suffix, '--org', org, '--platforms', ','.join(platforms), str(dest)])
    # Generated native identifiers are based on the app ID, Dart imports are relative.
    packages = {dep for feature in ('core', *features) for dep in DEPENDENCIES[feature]}
    deps = '\n'.join(f'  {name}: {VERSIONS[name]}' for name in sorted(packages))
    (dest / 'pubspec.yaml').write_text(
        f'name: {args.name}\npublish_to: none\nversion: 0.1.0+1\n'
        'environment:\n  sdk: ">=3.14.0 <4.0.0"\n  flutter: ">=3.50.1"\n'
        'dependencies:\n  flutter:\n    sdk: flutter\n  flutter_localizations:\n    sdk: flutter\n'
        f'{deps}\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n  flutter_lints: 6.0.0\n'
        'flutter:\n  uses-material-design: true\n',
        encoding='utf-8')
    (dest / 'analysis_options.yaml').write_text('include: package:flutter_lints/flutter.yaml\n')
    generated_test = dest / 'test'
    if generated_test.exists():
        shutil.rmtree(generated_test)
    secure = (ROOT / 'mobile/secure',) if 'community' in features or 'audio' in features else ()
    # Apply Photo after Community so its bridge always replaces the stub.
    selected_sources = (ROOT / 'mobile/features' / f for f in DEPENDENCIES if f in features)
    for component in (ROOT / 'mobile/core', *secure, *selected_sources):
        for directory in ('lib', 'test'):
            source = component / directory
            if source.exists():
                shutil.copytree(source, dest / directory, dirs_exist_ok=True)
    if 'community' in features and 'android' in platforms:
        debug = dest / 'android/app/src/debug'
        config = debug / 'AndroidManifest.xml'
        patch(config, '</manifest>',
              '    <application android:networkSecurityConfig="@xml/foundation_debug_network"/>\n</manifest>')
        resources = debug / 'res/xml'
        resources.mkdir(parents=True, exist_ok=True)
        (resources / 'foundation_debug_network.xml').write_text(
            '<network-security-config>\n'
            '  <base-config cleartextTrafficPermitted="false"/>\n'
            '  <domain-config cleartextTrafficPermitted="true">\n'
            '    <domain>127.0.0.1</domain><domain>10.0.2.2</domain>\n'
            '  </domain-config>\n'
            '</network-security-config>\n', encoding='utf-8')
    imports = ''.join(f"import 'features/{feature}.dart';\n" for feature in features if feature in ('community', 'audio'))
    routes = ', '.join(f"'{feature}': {feature}Page" for feature in features if feature in ('community', 'audio'))
    dart_label = json.dumps(args.label).replace('$', r'\$')
    (dest / 'lib/project.dart').write_text(
        f"import 'app.dart';\n{imports}\nfinal project = FoundationConfig("
        f"id: {json.dumps(args.app_id)}, title: {dart_label}, seed: 0xff{args.color[1:]}, "
        f"language: '{args.language}', locales: {json.dumps(locales)}, tabs: {json.dumps(tabs)}, "
        f"pages: {{{routes}}});\n",
        encoding='utf-8')
    (dest / 'foundation.json').write_text(json.dumps({
        'name':args.name, 'id':args.app_id, 'preset':args.preset, 'features':features, 'platforms':platforms,
    }, indent=2)+'\n')
    configure_native(dest, args.app_id, args.label, platforms, features)
    lock = ROOT / 'mobile/locks' / f'{args.preset}.lock'
    if lock.is_file() and not args.features:
        shutil.copyfile(lock, dest / 'pubspec.lock')
    print(f'Generated {args.preset}: {dest}')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('destination', type=Path)
    p.add_argument('--name', required=True)
    p.add_argument('--label', default='Foundation Demo')
    p.add_argument('--app-id', required=True)
    p.add_argument('--preset', choices=FEATURES, default='offline')
    p.add_argument('--platforms', default='ios,android')
    p.add_argument('--language', default='en')
    p.add_argument('--locales', default='en,ja,ko')
    p.add_argument('--color', default='#546AA9')
    p.add_argument('--tabs')
    p.add_argument('--features', help='override using comma separated community,photos,audio')
    p.add_argument('--flutter', default=os.environ.get('FLUTTER_BIN','flutter'))
    args = p.parse_args()
    try:
        compose(args)
    except ValueError as error:
        p.error(str(error))


if __name__ == '__main__':
    main()
