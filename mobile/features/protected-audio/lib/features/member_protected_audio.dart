import 'dart:async';

import 'package:flutter/widgets.dart';

import 'downloads.dart';
import 'member_session.dart';
import 'native_protected_audio.dart';
import 'protected_playback.dart';

/// Binds playback and its cached parts to one authenticated account context.
class MemberProtectedAudio {
  MemberProtectedAudio({
    required MemberSession session,
    required this.downloads,
    required this.audio,
    this.recheckInterval = const Duration(seconds: 20),
    required this.onError,
  }) : playback = audio.controller(downloads) {
    final context = (member: downloads.member, session: downloads.session);
    if (session.context != context || recheckInterval <= Duration.zero) {
      throw StateError('Protected audio requires the matching member session');
    }
    _subscription = session.changes.listen((active) {
      if (active != context) _observe(close());
    }, onDone: () => _observe(close()));
    _lifecycle = AppLifecycleListener(onResume: onReconnect);
  }

  final ProtectedDownloads downloads;
  final NativeProtectedAudio audio;
  final ProtectedPlayback playback;
  final Duration recheckInterval;
  final void Function(Object error, StackTrace stack) onError;
  late final StreamSubscription<MemberContext?> _subscription;
  late final AppLifecycleListener _lifecycle;
  Timer? _recheck;
  Future<void>? _closing, _checking;
  bool _online = false;

  Future<void> open(String track, {required bool online}) async {
    await playback.open(track, online: online);
    if (_closing != null) return;
    _online = online;
    _recheck?.cancel();
    _recheck = Timer.periodic(recheckInterval, (_) {
      _observe(_verify());
    });
  }

  /// Call when connectivity returns, in addition to the foreground check.
  void onReconnect() {
    _online = true;
    _observe(_verify());
  }

  Future<void> _verify() async {
    if (_closing != null || _checking != null) return;
    if (!await audio.isPlaying()) {
      _recheck?.cancel();
      return;
    }
    if (_closing != null || _checking != null) return;
    final pending = playback.revalidate(online: _online);
    _checking = pending;
    try {
      await pending;
    } finally {
      _checking = null;
    }
  }

  void _observe(Future<void> action) => unawaited(action.catchError(onError));

  Future<void> close() => _closing ??= _close();

  Future<void> _close() async {
    _recheck?.cancel();
    _lifecycle.dispose();
    try {
      // Stop the platform sink without waiting for an in-flight HTTP request.
      await audio.stop();
    } finally {
      await _subscription.cancel();
      await playback.endSession();
    }
  }
}
