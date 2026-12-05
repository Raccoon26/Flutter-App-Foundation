import 'dart:math';

import 'package:flutter/services.dart';

import 'downloads.dart';
import 'protected_playback.dart';

class NativeProtectedAudio {
  NativeProtectedAudio(String namespace)
    : _channel = MethodChannel('$namespace/protected-audio');

  final MethodChannel _channel;
  final String _owner = _newOwner();

  static String _newOwner() {
    final random = Random.secure();
    return List.generate(
      24,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
  }

  ProtectedPlayback controller(ProtectedDownloads downloads) =>
      ProtectedPlayback(
        downloads: downloads,
        openLeasedBuffer: play,
        renewBuffer: renew,
        stopBuffer: stop,
      );

  Future<void> play(Uint8List bytes, Duration lease) =>
      _channel.invokeMethod<void>('play', {
        'owner': _owner,
        'bytes': bytes,
        'leaseMs': lease.inMilliseconds,
      });

  Future<void> renew(Duration lease) => _channel.invokeMethod<void>('renew', {
    'owner': _owner,
    'leaseMs': lease.inMilliseconds,
  });

  Future<void> stop() => _channel.invokeMethod<void>('stop', {'owner': _owner});

  Future<bool> isPlaying() async =>
      await _channel.invokeMethod<bool>('isPlaying', {'owner': _owner}) ??
      false;
}
