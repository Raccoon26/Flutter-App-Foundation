import 'dart:io';

import 'package:flutter/services.dart';

typedef RecordingClip = ({File file, int durationMs});

class FoundationRecorder {
  FoundationRecorder(String namespace)
    : _channel = MethodChannel('$namespace/audio');
  final MethodChannel _channel;

  Future<void> start({
    int quality = 96,
    Duration limit = const Duration(minutes: 24),
  }) => _channel.invokeMethod<void>('start', {
    'quality': quality,
    'limitMs': limit.inMilliseconds,
  });

  Future<void> pause() => _channel.invokeMethod<void>('pause');
  Future<void> resume() => _channel.invokeMethod<void>('resume');
  Future<void> discard() => _channel.invokeMethod<void>('discard');

  Future<RecordingClip> stop() async {
    final clip = await _channel.invokeMapMethod<String, Object?>('stop');
    return _clip(clip);
  }

  Future<List<RecordingClip>> importAudio({
    int quality = 96,
    Duration limit = const Duration(minutes: 90),
  }) async {
    final clips = await _channel.invokeListMethod<Object?>('pick', {
      'quality': quality,
      'limitMs': limit.inMilliseconds,
    });
    return [for (final item in clips ?? []) _clip(item as Map?)];
  }

  RecordingClip _clip(Map? result) {
    final path = result?['path'], duration = result?['durationMs'];
    if (path is! String || path.isEmpty || duration is! int || duration < 0) {
      throw const FormatException('Invalid recording result');
    }
    return (file: File(path), durationMs: duration);
  }
}
