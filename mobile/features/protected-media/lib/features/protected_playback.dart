import 'dart:async';
import 'dart:typed_data';

import 'downloads.dart';

/// The app provides a buffer consumer and calls [revalidate] on returning
/// online and on foreground resume. Close the controller on account changes.
class ProtectedPlayback {
  ProtectedPlayback({
    required this.downloads,
    this.openBuffer,
    this.openLeasedBuffer,
    this.renewBuffer,
    required this.stopBuffer,
  }) : assert(openBuffer != null || openLeasedBuffer != null);

  final ProtectedDownloads downloads;
  final Future<void> Function(Uint8List bytes)? openBuffer;
  final Future<void> Function(Uint8List bytes, Duration lease)?
  openLeasedBuffer;
  final Future<void> Function(Duration lease)? renewBuffer;
  final Future<void> Function() stopBuffer;
  Future<void> _pending = Future.value();
  Timer? _expiry;
  String? _track;
  int _revision = 0;
  bool _ended = false;

  Future<void> _serial(Future<void> Function() action) {
    final operation = _pending.then((_) => action());
    _pending = operation.then<void>(
      (_) {},
      onError: (Object _, StackTrace _) {},
    );
    return operation;
  }

  Future<void> open(String track, {required bool online}) => _serial(() async {
    if (_ended) throw StateError('Protected playback session ended');
    await _stop();
    final bytes = await downloads.playbackBytes(track, online: online);
    final remaining = await downloads.playbackTimeRemaining(
      track,
      online: false,
    );
    if (_ended) throw StateError('Protected playback session ended');
    _track = track;
    _schedule(remaining);
    try {
      final leased = openLeasedBuffer;
      if (leased != null) {
        await leased(bytes, remaining);
      } else {
        await openBuffer!(bytes);
      }
    } on Object {
      await _stop();
      rethrow;
    }
  });

  Future<void> revalidate({required bool online}) => _serial(() async {
    final track = _track;
    if (track == null) return;
    try {
      final remaining = await downloads.playbackTimeRemaining(
        track,
        online: online,
      );
      if (_ended) return;
      await renewBuffer?.call(remaining);
      _schedule(remaining);
    } on Object {
      await _stop();
      rethrow;
    }
  });

  void _schedule(Duration remaining) {
    _expiry?.cancel();
    final revision = ++_revision;
    _expiry = Timer(remaining, () {
      unawaited(
        _serial(() async {
          final track = _track;
          if (_revision != revision || track == null) return;
          try {
            await _stop();
          } finally {
            await downloads.delete(track);
          }
        }).catchError((Object error, StackTrace stack) {
          Zone.current.handleUncaughtError(error, stack);
        }),
      );
    });
  }

  Future<void> _stop() async {
    _expiry?.cancel();
    _expiry = null;
    _revision++;
    if (_track == null) return;
    _track = null;
    await stopBuffer();
  }

  Future<void> close() => _serial(_stop);

  /// Called on logout or a change of membership context.
  Future<void> endSession() {
    _ended = true;
    return _serial(() async {
      try {
        await _stop();
      } finally {
        await downloads.purge();
      }
    });
  }
}
