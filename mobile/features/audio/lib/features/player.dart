import 'dart:async';
import 'dart:typed_data';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter/foundation.dart' show ValueNotifier;
import 'package:just_audio/just_audio.dart';

import 'vault.dart';

const backgroundPlaybackEnabled = true;

AudioProgress progressSample(Duration position, Duration buffered) =>
    (position: position, buffered: buffered);
typedef PlaybackTrack = ({
  String id,
  Uri source,
  String title,
  Map<String, String>? headers,
});

typedef AudioProgress = ({Duration position, Duration buffered});

class FoundationPlayer extends BaseAudioHandler {
  FoundationPlayer(
    this.preferences,
    this.namespace, {
    this.owner = 'local-media',
  }) {
    _subscriptions.add(
      player.currentIndexStream.listen((index) {
        if (index != null && index >= 0 && index < _tracks.length) {
          final track = _tracks[index];
          _id = track.id;
          mediaItem.add(track);
        }
      }),
    );
    _subscriptions.add(player.playbackEventStream.listen((_) => _publish()));
    _subscriptions.add(
      player.positionStream.listen((position) {
        progress.value = progressSample(position, player.bufferedPosition);
      }),
    );
    _subscriptions.add(
      player.bufferedPositionStream.listen((buffered) {
        progress.value = progressSample(player.position, buffered);
      }),
    );
  }

  final String namespace, owner;
  final PrivateDocuments preferences;
  final player = AudioPlayer(useProxyForRequestHeaders: false);
  final progress = ValueNotifier<AudioProgress>(
    progressSample(Duration.zero, Duration.zero),
  );
  final _subscriptions = <StreamSubscription<Object?>>[];
  String? _id;
  List<MediaItem> _tracks = const [];

  Future<void> open(
    String id,
    Uri source,
    String title, {
    Duration? start,
    Map<String, String>? headers,
  }) async {
    await openPlaylist([
      (id: id, source: source, title: title, headers: headers),
    ], position: start);
  }

  Future<void> openPlaylist(
    List<PlaybackTrack> tracks, {
    int index = 0,
    Duration? position,
  }) async {
    if (index < 0 || index >= tracks.length) {
      throw ArgumentError('Invalid playlist');
    }
    for (final track in tracks) {
      final uri = track.source;
      if ((uri.scheme != 'file' && uri.scheme != 'https') ||
          uri.userInfo.isNotEmpty ||
          (uri.scheme == 'https' && uri.host.isEmpty) ||
          (uri.scheme == 'file' && (track.headers?.isNotEmpty ?? false))) {
        throw ArgumentError('Only local files and HTTPS audio are supported');
      }
    }
    await savePosition();
    _tracks = [
      for (final track in tracks) MediaItem(id: track.id, title: track.title),
    ];
    await player.setAudioSources(
      [
        for (final track in tracks)
          AudioSource.uri(track.source, headers: track.headers),
      ],
      initialIndex: index,
      initialPosition: position ?? await startFor(tracks[index].id),
    );
    _id = tracks[index].id;
    queue.add(_tracks);
    mediaItem.add(_tracks[index].copyWith(duration: player.duration));
    _publish();
  }

  @override
  Future<void> skipToNext() async {
    await savePosition();
    await player.seekToNext();
  }

  @override
  Future<void> skipToPrevious() async {
    await savePosition();
    await player.seekToPrevious();
  }

  Future<void> configurePlayback({
    double? speed,
    LoopMode? loop,
    bool? shuffle,
  }) async {
    if (speed != null) await player.setSpeed(speed);
    if (loop != null) await player.setLoopMode(loop);
    if (shuffle != null) {
      if (shuffle) await player.shuffle();
      await player.setShuffleModeEnabled(shuffle);
    }
  }

  Future<void> dispose() async {
    await stop();
    for (final listener in _subscriptions) {
      await listener.cancel();
    }
    progress.dispose();
    await player.dispose();
  }

  void _publish() {
    playbackState.add(
      PlaybackState(
        controls: [
          if (player.playing) MediaControl.pause else MediaControl.play,
          if (player.hasPrevious) MediaControl.skipToPrevious,
          if (player.hasNext) MediaControl.skipToNext,
          MediaControl.stop,
        ],
        systemActions: const {MediaAction.seek},
        androidCompactActionIndices: const [0],
        processingState: switch (player.processingState) {
          ProcessingState.idle => AudioProcessingState.idle,
          ProcessingState.loading => AudioProcessingState.loading,
          ProcessingState.buffering => AudioProcessingState.buffering,
          ProcessingState.ready => AudioProcessingState.ready,
          ProcessingState.completed => AudioProcessingState.completed,
        },
        playing: player.playing,
        updatePosition: player.position,
        bufferedPosition: player.bufferedPosition,
        speed: player.speed,
      ),
    );
  }

  @override
  Future<void> play() async {
    if (player.processingState == ProcessingState.completed) {
      await player.seek(Duration.zero);
    }
    unawaited(player.play());
  }

  @override
  Future<void> pause() async {
    await player.pause();
    await savePosition();
  }

  Future<void> savePosition() async {
    final current = _id;
    if (current == null) return;
    final data = ByteData(8)..setInt64(0, player.position.inMilliseconds);
    await preferences.save(
      owner,
      'position.$current',
      data.buffer.asUint8List(),
    );
  }

  Future<Duration> startFor(String id) async {
    final saved = await preferences.read(owner, 'position.$id');
    if (saved == null || saved.length != 8) return Duration.zero;
    return Duration(milliseconds: ByteData.sublistView(saved).getInt64(0));
  }

  @override
  Future<void> seek(Duration position) async {
    await player.seek(position);
    await savePosition();
  }

  @override
  Future<void> stop() async {
    await savePosition();
    await player.stop();
    await super.stop();
  }
}

Future<FoundationPlayer> startFoundationPlayer(
  PrivateDocuments vault,
  String namespace,
) async {
  final session = await AudioSession.instance;
  await session.configure(const AudioSessionConfiguration.music());
  if (!backgroundPlaybackEnabled) return FoundationPlayer(vault, namespace);
  final handle = await AudioService.init(
    builder: () => FoundationPlayer(vault, namespace),
    config: AudioServiceConfig(
      androidNotificationChannelId: '$namespace.playback',
      androidNotificationChannelName: 'Audio playback',
    ),
  );
  return handle;
}
