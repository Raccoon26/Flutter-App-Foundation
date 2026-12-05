import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import 'member_session.dart';
import 'push_lifecycle.dart';
import 'push_registration.dart';

class FirebasePushPlatform implements PushPlatform {
  FirebasePushPlatform(this.messaging, String namespace)
    : _settings = MethodChannel('$namespace/push-settings');

  final FirebaseMessaging messaging;
  final MethodChannel _settings;

  /// Provide options for this generated app. No provider is initialized
  /// without an explicit call.
  static Future<FirebasePushPlatform> connect(
    FirebaseOptions options,
    String namespace,
  ) async {
    final app = await Firebase.initializeApp(options: options);
    if (app.options.appId != options.appId ||
        app.options.projectId != options.projectId) {
      throw StateError('Firebase Push project mismatch');
    }
    return FirebasePushPlatform(FirebaseMessaging.instance, namespace);
  }

  @override
  Future<bool> authorized({required bool request}) async {
    final settings = request
        ? await messaging.requestPermission(
            alert: true,
            badge: true,
            sound: true,
          )
        : await messaging.getNotificationSettings();
    return settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
  }

  @override
  Future<void> startRegistration() async {
    if (Platform.isIOS) {
      for (var attempt = 0; attempt < 3; attempt++) {
        if (await messaging.getAPNSToken() != null) {
          await messaging.register();
          return;
        }
        await Future<void>.delayed(const Duration(milliseconds: 500));
      }
      return;
    }
    await messaging.register();
  }

  @override
  Stream<String> get refreshes => messaging.onRegistered;

  @override
  Stream<void> get invalidations => messaging.onUnregistered.map((_) {});

  @override
  Stream<String> get routes async* {
    final initial = (await messaging.getInitialMessage())?.data['route'];
    if (initial is String) yield initial;
    yield* FirebaseMessaging.onMessageOpenedApp
        .map((event) => event.data['route'])
        .where((route) => route is String)
        .cast<String>();
  }

  @override
  Future<void> disable() => messaging.unregister();

  @override
  Future<void> openSettings() => _settings.invokeMethod<void>('open');

  /// The app supplies its persisted installation UUID and records opt-in.
  MemberPush bind({
    required MemberSession session,
    required String installation,
    required void Function(int) onDestination,
    required void Function(Object, StackTrace) onError,
  }) {
    final context = session.context;
    if (context == null) throw StateError('Push registration requires sign-in');
    final registration = PushRegistration(session.client, installation);
    return MemberPush(
      session,
      context,
      PushLifecycle(
        platform: this,
        register: (token) => registration.sync(
          token,
          ios: Platform.isIOS,
          session: context.session,
          firebaseInstallation: true,
        ),
        remove: () async {
          if (session.context == context) await registration.remove();
        },
        resolve: registration.resolve,
        onDestination: onDestination,
        onError: onError,
      ),
      onError,
    );
  }
}

class MemberPush {
  MemberPush(
    MemberSession session,
    MemberContext member,
    this.lifecycle,
    void Function(Object, StackTrace) onError,
  ) {
    _session = session.changes.listen((context) {
      if (context != member) unawaited(close().catchError(onError));
    }, onDone: () => unawaited(close().catchError(onError)));
    _observer = AppLifecycleListener(
      onResume: () => unawaited(lifecycle.resume().catchError(onError)),
    );
  }

  final PushLifecycle lifecycle;
  late final AppLifecycleListener _observer;
  late final StreamSubscription<MemberContext?> _session;
  Future<void>? _closing;

  Future<void> close() => _closing ??= _close();

  Future<void> _close() async {
    _observer.dispose();
    await _session.cancel();
    await lifecycle.close();
  }
}
