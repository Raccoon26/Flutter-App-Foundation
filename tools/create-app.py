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
    'minimal': (),
    'photo': ('photos', 'gallery'),
    'push': ('push', 'announcements'),
    'protected': ('protected-audio',),
    'local-media': ('audio',),
    'full-media': ('community', 'photos', 'gallery', 'audio', 'auth', 'protected-audio'),
    'media': ('audio',),
    'offline': (),
}
VERSIONS = {
    'flutter_riverpod': '3.5.0', 'go_router': '18.1.4',
    'drift': '2.35.4', 'path_provider': '2.1.6',
    'flutter_secure_storage': '11.2.0', 'cryptography': '2.9.0',
    'material_ui': '1.11.1', 'image': '4.13.1', 'image_picker': '1.2.4', 'just_audio': '0.10.6',
    'firebase_core': '5.2.0', 'firebase_messaging': '17.1.0',
    'audio_service': '0.18.19', 'audio_session': '0.2.4',
}
DEPENDENCIES = {
    'core': ('flutter_riverpod', 'go_router', 'drift', 'path_provider', 'material_ui'),
    'network': (),
    'announcements': (),
    'push': ('firebase_core', 'firebase_messaging'),
    'auth': ('flutter_secure_storage', 'cryptography'),
    'community': ('flutter_secure_storage', 'cryptography'),
    'gallery': (),
    'protected-audio': (),
    'protected-media': ('flutter_secure_storage', 'cryptography'),
    'secure': ('flutter_secure_storage', 'cryptography'),
    'photos': ('image', 'image_picker', 'cryptography'),
    'audio': ('just_audio', 'audio_service', 'audio_session', 'flutter_secure_storage', 'cryptography'),
    'recording': (),
    'playback': (),
}


def run(args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def patch(file, old, new):
    contents = file.read_text(encoding='utf-8')
    if contents.count(old) != 1:
        raise RuntimeError(f'Unexpected generated template: {file.name}')
    file.write_text(contents.replace(old, new), encoding='utf-8')


def configure_native(path, args, platforms, features):
    import xml.etree.ElementTree as xml
    import plistlib
    channel = args.app_id
    label = args.label
    background = 'audio' in features and not args.no_background_audio
    recording = 'recording' in features
    protected_audio = 'protected-audio' in features
    push = 'push' in features
    sections = {'PUSH': push, 'PROTECTED_AUDIO': protected_audio, 'LIFECYCLE_OPEN': recording or protected_audio,
                'AUDIO_FRAMEWORK': recording or protected_audio, 'PHOTOS': 'photos' in features, 'RECORDING': recording,
                'PLAYBACK_ACTIVITY': background, 'CORE_ACTIVITY': not background}
    # Flutter's --org derives the Android namespace from the last application ID segment.
    if 'ios' in platforms:
        plist = path / 'ios/Runner/Info.plist'
        info = plistlib.loads(plist.read_bytes())
        info['CFBundleDisplayName'] = label
        info['CFBundleURLTypes'] = [{'CFBundleURLSchemes': [channel]}]
        if 'photos' in features:
            info['NSPhotoLibraryUsageDescription'] = 'Choose photos to use in this app.'
            if not args.no_camera:
                info['NSCameraUsageDescription'] = 'Take a photo when you select the camera.'
        if recording:
            info['NSMicrophoneUsageDescription'] = 'Record audio when you start a recording.'
        if background:
            info['UIBackgroundModes'] = ['audio']
        if push:
            info['FirebaseMessagingAutoInitEnabled'] = False
            info.setdefault('UIBackgroundModes', []).append('remote-notification')
        plist.write_bytes(plistlib.dumps(info))
        manifest = {
            'NSPrivacyTracking': False, 'NSPrivacyTrackingDomains': [],
            'NSPrivacyCollectedDataTypes': [], 'NSPrivacyAccessedAPITypes': [],
        }
        (path / 'ios/Runner/PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps(manifest))
        pbx = path / 'ios/Runner.xcodeproj/project.pbxproj'
        pbx.write_text(re.sub(r'^\s*DEVELOPMENT_TEAM = [^;]+;[ \t]*\n', '\n', pbx.read_text(), flags=re.M), encoding='utf-8')
        if args.bundle_id:
            pbx.write_text(pbx.read_text().replace('PRODUCT_BUNDLE_IDENTIFIER = ' + channel,
                                                   'PRODUCT_BUNDLE_IDENTIFIER = ' + args.bundle_id),
                           encoding='utf-8')
        if args.ios_min:
            pbx.write_text(re.sub(r'IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;',
                                  f'IPHONEOS_DEPLOYMENT_TARGET = {args.ios_min};', pbx.read_text()),
                           encoding='utf-8')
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
        if push:
            (path / 'ios/Runner/Runner.entitlements').write_bytes(plistlib.dumps({
                'aps-environment': '$(APS_ENVIRONMENT)',
            }))
            project = pbx.read_text()
            configs = re.findall(r'buildSettings = \{[^}]+?PRODUCT_BUNDLE_IDENTIFIER = '
                                 + re.escape(args.bundle_id or channel) + r';[^}]+?\};', project)
            if len(configs) != 3:
                raise RuntimeError('Unexpected iOS Runner build settings')
            for block in configs:
                environment = 'development' if 'SWIFT_OPTIMIZATION_LEVEL = "-Onone"' in block or 'ENABLE_TESTABILITY = YES' in block else 'production'
                project = project.replace(block, block.replace(
                    'buildSettings = {', 'buildSettings = {\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = Runner/Runner.entitlements;'
                    + '\n\t\t\t\tAPS_ENVIRONMENT = ' + environment + ';', 1), 1)
            pbx.write_text(project, encoding='utf-8')
        if 'photos' in features or recording or protected_audio or push:
            code = (ROOT / 'native/ios/AppDelegate.swift').read_text()
            # Optional source sections are selected before the native build.
            code = select_sections(code, sections).replace('@CHANNEL@', channel)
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
        xml.SubElement(links, 'data', {tag('scheme'): channel})
        if push:
            root.insert(0, xml.Element('uses-permission', {tag('name'): 'android.permission.POST_NOTIFICATIONS'}))
            xml.SubElement(app, 'meta-data', {tag('name'): 'firebase_messaging_auto_init_enabled', tag('value'): 'false'})
        if recording:
            root.insert(0, xml.Element('uses-permission', {tag('name'): 'android.permission.RECORD_AUDIO'}))
        if background:
            for permission in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'):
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
        if 'network' in features:
            root.insert(0, xml.Element('uses-permission', {tag('name'): 'android.permission.INTERNET'}))
        tree.write(file, encoding='unicode')
        gradle = path / 'android/app/build.gradle.kts'
        if args.application_id:
            patch(gradle, f'applicationId = "{channel}"', f'applicationId = "{args.application_id}"')
        if args.android_min:
            patch(gradle, 'minSdk = flutter.minSdkVersion', f'minSdk = {args.android_min}')
        if 'network' not in features:
            for mode in ('debug', 'profile'):
                manifest = path / f'android/app/src/{mode}/AndroidManifest.xml'
                if manifest.exists():
                    variant = xml.parse(manifest)
                    for permission in variant.getroot().findall('uses-permission'):
                        if permission.get(tag('name')) == 'android.permission.INTERNET':
                            variant.getroot().remove(permission)
                    variant.write(manifest, encoding='unicode')
        if 'photos' in features or recording or background or protected_audio or push:
            source = next((path / 'android/app/src/main/kotlin').rglob('MainActivity.kt'))
            source.write_text(select_sections((ROOT / 'native/android/MainActivity.kt').read_text(),
                                              sections)
                              .replace('@CHANNEL@', channel), encoding='utf-8')
            if protected_audio:
                player = (ROOT / 'native/android/FoundationProtectedAudio.kt').read_text().replace('@CHANNEL@', channel)
                source.with_name('FoundationProtectedAudio.kt').write_text(player, encoding='utf-8')
            if recording:
                recorder = (ROOT / 'native/android/StudioAudio.kt').read_text().replace('@CHANNEL@', channel)
                source.with_name('StudioAudio.kt').write_text(recorder, encoding='utf-8')
                gradle = path / 'android/app/build.gradle.kts'
                with gradle.open('a', encoding='utf-8') as handle:
                    handle.write('\ndependencies {\n implementation("androidx.media3:media3-transformer:1.4.1")\n'
                                 ' constraints { implementation("com.google.guava:guava:33.7.2-android") }\n}\n')


def select_sections(code, sections):
    for module, enabled in sections.items():
        code = re.sub(rf'^// BEGIN {module}\n(.*?)^// END {module}\n',
                      lambda match: match[1] if enabled else '', code, flags=re.MULTILINE | re.DOTALL)
    return code


def compose(args):
    dest = args.destination.resolve()
    if dest.exists() or dest.is_relative_to(ROOT) or ROOT.is_relative_to(dest):
        raise ValueError('Choose a new destination directory')
    if not re.fullmatch(r'[a-z][a-z0-9_]*', args.name):
        raise ValueError('Invalid Dart package name')
    for identifier in (args.app_id, args.bundle_id, args.application_id):
        if identifier and not re.fullmatch(r'[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}', identifier):
            raise ValueError('Use a reverse-DNS app identifier with at least three segments')
    namespace = args.storage_namespace or args.app_id
    if not re.fullmatch(r'[a-z0-9]+(?:\.[a-z0-9]+)*', namespace):
        raise ValueError('Invalid storage namespace')
    namespace = args.app_id if namespace == args.app_id else f'{args.app_id}.{namespace}'
    if args.ios_min and (not re.fullmatch(r'\d{2}\.\d{1,2}', args.ios_min) or int(args.ios_min.split('.')[0]) < 15):
        raise ValueError('iOS deployment target must be at least 15.0')
    if args.android_min and not 24 <= args.android_min <= 36:
        raise ValueError('Android minimum API must be between 24 and 36')
    if not re.fullmatch(r'#[a-fA-F0-9]{6}', args.color) or not args.label.strip():
        raise ValueError('Provide a display name and a #RRGGBB color')
    platforms = args.platforms.split(',')
    if not platforms or not set(platforms) <= {'ios', 'android'}:
        raise ValueError('Supported generated platforms are ios and android')
    features = tuple(dict.fromkeys(args.features.split(','))) if args.features else FEATURES[args.preset]
    if not set(features) <= DEPENDENCIES.keys() - {'core'}:
        raise ValueError('An unknown feature was selected')
    effective = set(features)
    if 'audio' in effective and not args.no_microphone:
        effective.add('recording')
    if 'playback' in effective:
        effective.add('audio')
    if args.no_microphone:
        effective.discard('recording')
    if 'gallery' in effective:
        effective.add('photos')
    if 'push' in effective:
        effective.add('auth')
    if effective & {'push','announcements'}:
        effective.add('network')
    if 'protected-audio' in effective:
        effective.add('protected-media')
    if 'protected-media' in effective:
        effective.add('auth')
    if effective & {'auth', 'community'}:
        effective.add('network')
    if effective & {'audio', 'community', 'auth'}:
        effective.add('secure')
    locales = args.locales.split(',')
    if args.language not in locales or not set(locales) <= {'en', 'ja', 'ko'}:
        raise ValueError('Choose supported locales from en,ja,ko, including the default')
    available = {'home', 'settings'} | (effective & {'community', 'audio', 'gallery'})
    pages = {f: f + 'Page' for f in ('community', 'audio', 'gallery') if f in effective}
    tabs = args.tabs.split(',') if args.tabs else ['home', *pages, 'settings']
    if not tabs or len(set(tabs)) != len(tabs) or not set(tabs) <= available:
        raise ValueError('Tabs must be unique and enabled by the selected preset')

    org, suffix = args.app_id.rsplit('.', 1)
    flutter = shutil.which(args.flutter) or args.flutter
    run([flutter, '--suppress-analytics', 'create', '--no-pub', '--empty',
         '--project-name', suffix, '--org', org, '--platforms', ','.join(platforms), str(dest)])
    # Generated native identifiers are based on the app ID, Dart imports are relative.
    packages = {dep for feature in ('core', *effective) for dep in DEPENDENCIES[feature]}
    deps = '\n'.join(f'  {name}: {VERSIONS[name]}' for name in sorted(packages))
    (dest / 'pubspec.yaml').write_text(
        f'name: {args.name}\npublish_to: none\nversion: 0.1.0+1\n'
        'environment:\n  sdk: ">=3.14.0 <4.0.0"\n  flutter: ">=3.50.1"\n'
        'dependencies:\n  flutter:\n    sdk: flutter\n  flutter_localizations:\n    sdk: flutter\n'
        f'{deps}\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n  flutter_lints: 6.0.0\n'
        + ('  integration_test:\n    sdk: flutter\n' if args.device_tests else '')
        + 'flutter:\n  uses-material-design: true\n',
        encoding='utf-8')
    (dest / 'analysis_options.yaml').write_text('include: package:flutter_lints/flutter.yaml\n')
    generated_test = dest / 'test'
    if generated_test.exists():
        shutil.rmtree(generated_test)
    secure = (ROOT / 'mobile/secure',) if 'secure' in effective else ()
    # Apply Photo after Community so its bridge always replaces the stub.
    selected_sources = (ROOT / 'mobile/features' / f for f in DEPENDENCIES
                        if f in effective and f != 'secure')
    for component in (ROOT / 'mobile/core', *secure, *selected_sources):
        for directory in ('lib', 'test', 'integration', *(['integration_test'] if args.device_tests else [])):
            source = component / directory
            if source.exists():
                shutil.copytree(source, dest / directory, dirs_exist_ok=True)
    if 'network' in effective and 'android' in platforms:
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
    if 'audio' in effective and 'recording' not in effective:
        patch(dest / 'lib/features/audio.dart', 'const recordingEnabled = true;', 'const recordingEnabled = false;')
    if 'audio' in effective and args.no_background_audio:
        patch(dest / 'lib/features/player.dart', 'const backgroundPlaybackEnabled = true;',
              'const backgroundPlaybackEnabled = false;')
    if args.no_camera and 'photos' in effective:
        patch(dest / 'lib/features/photo_bridge.dart', 'const cameraEnabled = true;', 'const cameraEnabled = false;')
    if {'community', 'auth'} <= effective:
        shutil.copyfile(ROOT / 'mobile/integrations/firebase_community.dart',
                        dest / 'lib/features/firebase_community.dart')
        pages['community'] = 'firebaseCommunityPage'
    imports = ''.join(
        f"import 'features/{'firebase_community' if builder == 'firebaseCommunityPage' else feature}.dart';\n"
        for feature, builder in pages.items())
    if args.design == 'rail':
        imports += "import 'design.dart';\n"
    elif args.design == 'custom':
        (dest / 'lib/main.dart').write_text(
            "import 'package:material_ui/material_ui.dart';\n\n"
            "import 'project.dart';\n\n"
            "void main() => runApp(MaterialApp(home: Scaffold(\n"
            "  body: Center(child: Text(project.title)),\n"
            ")));\n", encoding='utf-8')
    routes = ', '.join(f"'{feature}': {builder}" for feature, builder in pages.items())
    design = 'shellBuilder: railShell, ' if args.design == 'rail' else ''
    dart_label = json.dumps(args.label).replace('$', r'\$')
    (dest / 'lib/project.dart').write_text(
        f"import 'app.dart';\n{imports}\nfinal project = FoundationConfig("
        f"id: {json.dumps(args.app_id)}, title: {dart_label}, seed: 0xff{args.color[1:]}, "
        f"language: '{args.language}', locales: {json.dumps(locales)}, tabs: {json.dumps(tabs)}, "
        f"storageNamespace: {json.dumps(namespace)}, {design}pages: {{{routes}}});\n",
        encoding='utf-8')
    (dest / 'foundation.json').write_text(json.dumps({
        'name':args.name, 'id':args.app_id, 'preset':args.preset, 'features':features, 'effectiveFeatures':sorted(effective), 'platforms':platforms,
        'bundleId':args.bundle_id or args.app_id, 'applicationId':args.application_id or args.app_id,
        'storageNamespace':namespace, 'design':args.design,
    }, indent=2)+'\n')
    configure_native(dest, args, platforms, effective)
    lock_preset = {'minimal': 'offline', 'local-media': 'media'}.get(args.preset, args.preset)
    lock = ROOT / 'mobile/locks' / f'{lock_preset}.lock'
    if lock.is_file() and not args.features and not args.device_tests:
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
    p.add_argument('--design', choices=('demo', 'rail', 'custom'), default='demo')
    p.add_argument('--bundle-id')
    p.add_argument('--application-id')
    p.add_argument('--storage-namespace')
    p.add_argument('--ios-min')
    p.add_argument('--android-min', type=int)
    p.add_argument('--no-camera', action='store_true')
    p.add_argument('--no-microphone', action='store_true')
    p.add_argument('--no-background-audio', action='store_true')
    p.add_argument('--device-tests', action='store_true')
    p.add_argument('--features', help='override using comma separated network,auth,community,photos,gallery,audio,playback,recording,protected-media,protected-audio,secure,push,announcements')
    p.add_argument('--flutter', default=os.environ.get('FLUTTER_BIN','flutter'))
    args = p.parse_args()
    try:
        compose(args)
    except ValueError as error:
        p.error(str(error))


if __name__ == '__main__':
    main()
