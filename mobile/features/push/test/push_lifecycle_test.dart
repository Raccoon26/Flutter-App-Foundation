// ignore_for_file: avoid_relative_lib_imports
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';

import '../lib/features/push_lifecycle.dart';

class FakePush implements PushPlatform {
  final registrations = StreamController<String>.broadcast();
  final unregistered = StreamController<void>.broadcast();
  final links = StreamController<String>.broadcast();
  bool allowed = true;
  int starts = 0, requests = 0, disables = 0;

  @override
  Stream<String> get refreshes => registrations.stream;
  @override
  Stream<String> get routes => links.stream;
  @override
  Stream<void> get invalidations => unregistered.stream;
  @override
  Future<bool> authorized({required bool request}) async {
    if (request) requests++;
    return allowed;
  }

  @override
  Future<void> startRegistration() async {
    starts++;
  }

  @override
  Future<void> disable() async {
    disables++;
  }

  @override
  Future<void> openSettings() async {}
}

void main() {
  test(
    'push refresh, permission revocation, and validated cold start routes',
    () async {
      final platform = FakePush();
      final registered = <String>[], opened = <int>[], errors = <Object>[];
      var removed = 0;
      final lifecycle = PushLifecycle(
        platform: platform,
        register: (id) async {
          registered.add(id);
        },
        remove: () async {
          removed++;
        },
        resolve: (path) async => path == '/posts/5' ? 5 : null,
        onDestination: opened.add,
        onError: (error, _) {
          errors.add(error);
        },
      );
      addTearDown(() async {
        await lifecycle.close();
        await platform.registrations.close();
        await platform.unregistered.close();
        await platform.links.close();
      });
      platform.links.add('/posts/5');
      await Future<void>.delayed(Duration.zero);
      expect(opened, isEmpty);
      await lifecycle.restoreOptIn();
      expect(platform.starts, 1);
      expect(platform.requests, 0);
      expect(opened, [5]);
      platform.registrations.add('synthetic-first');
      platform.registrations.add('synthetic-current');
      platform.links.add('/posts/blocked');
      await Future<void>.delayed(Duration.zero);
      expect(registered, ['synthetic-first', 'synthetic-current']);
      expect(opened, [5]);
      platform.allowed = false;
      await lifecycle.resume();
      expect(removed, 1);
      expect(platform.disables, 1);
      platform.registrations.add('synthetic-inactive');
      await Future<void>.delayed(Duration.zero);
      expect(registered.length, 2);
      expect(errors, isEmpty);
    },
  );
}
