"""Exercise a generated Foundation app on an explicitly selected emulator."""
import argparse
import re
import subprocess
import time
import xml.etree.ElementTree as xml


class Emulator:
    def __init__(self, adb, serial, package):
        if not re.fullmatch(r'emulator-\d+', serial):
            raise ValueError('Use the serial of a local Android emulator')
        if not re.fullmatch(r'[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}', package):
            raise ValueError('Invalid generated application ID')
        self.args = [adb, '-s', serial]
        self.package = package

    def shell(self, *args):
        return subprocess.check_output(
            [*self.args, 'shell', *args], stderr=subprocess.PIPE, text=True, timeout=35,
        )

    def launch(self):
        self.shell('input', 'keyevent', 'KEYCODE_WAKEUP')
        self.shell('wm', 'dismiss-keyguard')
        result = self.shell('am', 'start', '-W', '-n', self.package + '/.MainActivity')
        if 'Status: ok' not in result:
            raise RuntimeError('The Foundation activity could not be launched')

    def _lookup(self, label):
        suffix = self.package.replace('.', '-') + '.xml'
        path = '/data/local/tmp/foundation-smoke-' + suffix
        try:
            self.shell('uiautomator', 'dump', path)
            root = xml.fromstring(self.shell('cat', path))
        except (subprocess.CalledProcessError, xml.ParseError):
            # The accessibility root is transiently absent during activity transitions.
            return None
        finally:
            self.shell('rm', '-f', path)
        for node in root.iter('node'):
            values = (node.get('text', ''), node.get('content-desc', ''), node.get('resource-id', ''))
            if node.get('package') == self.package and any(
                value == label or label in value.splitlines() or value.endswith('/' + label) for value in values
            ):
                return node
        return None

    def find(self, label):
        for _ in range(12):
            node = self._lookup(label)
            if node is not None:
                return node
            time.sleep(0.5)
        raise RuntimeError(f'Missing Foundation element {label}')

    def tap(self, label):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', self.find(label).get('bounds')))
        self.shell('input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--adb', default='adb')
    parser.add_argument('--serial', required=True)
    parser.add_argument('--app-id', required=True)
    parser.add_argument('--preset', required=True, choices=('offline', 'community', 'media'))
    args = parser.parse_args()
    app = Emulator(args.adb, args.serial, args.app_id)
    app.launch()
    app.tap('foundation.tab.home')
    app.find('foundation.note')
    if args.preset == 'community':
        app.tap('foundation.tab.community')
        app.tap('foundation.auth.email')
        app.shell('input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_A')
        app.shell('input', 'keyevent', 'KEYCODE_DEL')
        app.shell('input', 'text', 'emulator')
        app.shell('input', 'keyevent', 'KEYCODE_AT')
        app.shell('input', 'text', 'example')
        app.shell('input', 'keyevent', 'KEYCODE_PERIOD')
        app.shell('input', 'text', 'invalid')
        app.shell('input', 'keyevent', 'KEYCODE_BACK')
        app.tap('Sign in locally')
        app.find('Write post')
        app.find('Notifications')
    elif args.preset == 'media':
        app.tap('foundation.tab.audio')
        app.tap('Horizon')
        app.find('Repeat track')
    else:
        app.tap('foundation.tab.settings')
        app.find('English')
    app.tap('foundation.tab.home')
    app.find('foundation.note')
    print(f'PASS Android {args.preset} app smoke')


if __name__ == '__main__':
    main()
