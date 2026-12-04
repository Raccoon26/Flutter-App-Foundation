import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart' show ValueListenable, ValueNotifier;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:just_audio/just_audio.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import '../app.dart';
import 'vault.dart';

Widget audioPage(BuildContext context) => const AudioPage();
AudioProgress progressSample(Duration position, Duration buffered) =>
    (position: position, buffered: buffered);
typedef AudioProgress = ({Duration position, Duration buffered});

class FoundationPlayer extends BaseAudioHandler {
  FoundationPlayer(this.preferences, this.namespace) {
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

  final String namespace;
  final PrivateDocuments preferences;
  final player = AudioPlayer();
  final progress = ValueNotifier<AudioProgress>(
    progressSample(Duration.zero, Duration.zero),
  );
  final _subscriptions = <StreamSubscription<Object?>>[];
  String? _id;

  Future<void> open(
    String id,
    Uri source,
    String title, {
    Duration? start,
  }) async {
    if (source.scheme != 'file' && source.scheme != 'https') {
      throw ArgumentError('Only local files and HTTPS are supported');
    }
    await player.setAudioSource(
      AudioSource.uri(source),
      initialPosition: start,
    );
    _id = id;
    mediaItem.add(MediaItem(id: id, title: title, duration: player.duration));
    _publish();
  }

  void _publish() {
    playbackState.add(
      PlaybackState(
        controls: [
          if (player.playing) MediaControl.pause else MediaControl.play,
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
      'local-media',
      'position.$current',
      data.buffer.asUint8List(),
    );
  }

  Future<Duration> startFor(String id) async {
    final saved = await preferences.read('local-media', 'position.$id');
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

Future<FoundationPlayer>? _sharedPlayer;
Future<FoundationPlayer> _startPlayer(
  PrivateDocuments vault,
  String namespace,
) async {
  final session = await AudioSession.instance;
  await session.configure(const AudioSessionConfiguration.music());
  final handle = await AudioService.init(
    builder: () => FoundationPlayer(vault, namespace),
    config: AudioServiceConfig(
      androidNotificationChannelId: '$namespace.playback',
      androidNotificationChannelName: 'Audio playback',
    ),
  );
  return handle;
}

Uint8List syntheticTone(double hz) {
  const rate = 24000, samples = rate * 8;
  final output = ByteData(44 + samples * 2);
  void label(int index, String value) {
    for (var i = 0; i < value.length; i++) {
      output.setUint8(index + i, value.codeUnitAt(i));
    }
  }

  void int16(int index, int value) =>
      output.setInt16(index, value, Endian.little);
  void int32(int index, int value) =>
      output.setInt32(index, value, Endian.little);
  label(0, 'RIFF');
  int32(4, 36 + 2 * samples);
  label(8, 'WAVE');
  label(12, 'fmt ');
  int32(16, 16);
  int16(20, 1);
  int16(22, 1);
  int32(24, rate);
  int32(28, rate * 2);
  int16(32, 2);
  int16(34, 16);
  label(36, 'data');
  int32(40, samples * 2);
  for (var i = 0; i < samples; i++) {
    final fade = min(1.0, min(i / 1200, (samples - i) / 1200));
    int16(44 + 2 * i, (sin(2 * pi * hz * i / rate) * fade * 3800).round());
  }
  return output.buffer.asUint8List();
}

class AudioTimeline extends StatelessWidget {
  const AudioTimeline({
    required this.progress,
    required this.duration,
    required this.seek,
    super.key,
  });
  final ValueListenable<AudioProgress> progress;
  final Duration duration;
  final ValueChanged<Duration> seek;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<AudioProgress>(
    valueListenable: progress,
    builder: (context, value, _) {
      final maximum = max(duration.inMilliseconds, 1).toDouble();
      return Slider(
        semanticFormatterCallback: (ms) => '${(ms / 1000).round()} seconds',
        value: value.position.inMilliseconds.clamp(0, maximum).toDouble(),
        secondaryTrackValue: value.buffered.inMilliseconds
            .clamp(0, maximum)
            .toDouble(),
        max: maximum,
        onChanged: (position) => seek(Duration(milliseconds: position.round())),
      );
    },
  );
}

class AudioPage extends ConsumerStatefulWidget {
  const AudioPage({super.key});
  @override
  ConsumerState<AudioPage> createState() => _AudioPageState();
}

class _AudioPageState extends ConsumerState<AudioPage>
    with WidgetsBindingObserver {
  static const _titles = ['Pulse', 'Horizon', 'Sunrise'];
  static const _tones = [330.0, 440.0, 550.0];
  late final _app = ref.read(projectProvider);
  late final _vault = PrivateDocuments(ref.read(databaseProvider), _app.id);
  late final _native = MethodChannel('${_app.id}/audio');
  FoundationPlayer? _handler;
  String? _message;
  int _selection = 0;
  bool _busy = false, _recording = false, _paused = false;
  final _recordings = <File>[];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused && _handler != null) {
      unawaited(_handler!.savePosition());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (_recording) {
      unawaited(
        _native.invokeMethod<void>('discard').catchError((Object _) {}),
      );
    }
    super.dispose();
  }

  Future<void> _act(Future<void> Function() work) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await work();
    } on Object {
      if (mounted) setState(() => _message = 'Audio operation unavailable');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<FoundationPlayer> _player() async {
    try {
      return _handler ??= await (_sharedPlayer ??= _startPlayer(
        _vault,
        _app.id,
      ));
    } on Object {
      _sharedPlayer = null;
      rethrow;
    }
  }

  Future<void> _open(int index, {bool offline = false}) async {
    final String id = 'tone-$index';
    final data = offline
        ? await _vault.read('local-media', id)
        : syntheticTone(_tones[index]);
    if (data == null) {
      if (mounted) {
        setState(() => _message = 'Save this track for offline use first');
      }
      return;
    }
    final dir = await getTemporaryDirectory();
    final file = await File('${dir.path}/$id.wav')
        .writeAsBytes(data, flush: true);
    final handler = await _player();
    await handler.open(
      id,
      file.uri,
      _titles[index],
      start: await handler.startFor(id),
    );
    await handler.play();
    if (mounted) setState(() => _selection = index);
  }

  Future<void> _record() async {
    if (!_recording) {
      await _native.invokeMethod<void>('start', {
        'quality': 96,
        'limitMs': 120000,
      });
      _recording = true;
      _paused = false;
    } else {
      final result = await _native.invokeMapMethod<String, Object?>('stop');
      _recording = false;
      final file = result?['path'];
      if (file is String) _recordings.add(File(file));
    }
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final handler = _handler;
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        if (_message != null)
          Semantics(liveRegion: true, child: Text(_message!)),
        if (_busy) const LinearProgressIndicator(),
        Text('Playlist', style: Theme.of(context).textTheme.headlineSmall),
        for (var i = 0; i < _titles.length; i++)
          ListTile(
            selected: i == _selection,
            title: Text(_titles[i]),
            leading: const Icon(Icons.audiotrack),
            onTap: _busy ? null : () => _act(() => _open(i)),
            trailing: PopupMenuButton<String>(
              onSelected: (action) => _act(() async {
                if (action == 'save') {
                  await _vault.save(
                    'local-media',
                    'tone-$i',
                    syntheticTone(_tones[i]),
                  );
                  if (mounted) {
                    setState(() => _message = 'Saved for offline playback');
                  }
                } else {
                  await _open(i, offline: true);
                }
              }),
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'save', child: Text('Save offline')),
                PopupMenuItem(value: 'open', child: Text('Play saved copy')),
              ],
            ),
          ),
        if (handler != null) ...[
          AudioTimeline(
            progress: handler.progress,
            duration: handler.player.duration ?? Duration.zero,
            seek: (to) => unawaited(handler.seek(to)),
          ),
          StreamBuilder<PlaybackState>(
            stream: handler.playbackState,
            builder: (context, snapshot) {
              final playing = snapshot.data?.playing ?? false;
              return Wrap(
                spacing: 8,
                children: [
                  IconButton(
                    tooltip: 'Previous',
                    onPressed: _busy
                        ? null
                        : () => _act(() => _open((_selection + 2) % 3)),
                    icon: const Icon(Icons.skip_previous),
                  ),
                  IconButton(
                    tooltip: playing ? 'Pause' : 'Play',
                    onPressed: () =>
                        _act(playing ? handler.pause : handler.play),
                    icon: Icon(playing ? Icons.pause : Icons.play_arrow),
                  ),
                  IconButton(
                    tooltip: 'Next',
                    onPressed: _busy
                        ? null
                        : () => _act(() => _open((_selection + 1) % 3)),
                    icon: const Icon(Icons.skip_next),
                  ),
                  PopupMenuButton<double>(
                    tooltip: 'Speed',
                    onSelected: (speed) =>
                        _act(() => handler.player.setSpeed(speed)),
                    itemBuilder: (_) => [
                      for (final speed in [0.75, 1.0, 1.25, 1.5])
                        PopupMenuItem(value: speed, child: Text('$speed×')),
                    ],
                  ),
                  IconButton(
                    tooltip: 'Repeat track',
                    onPressed: () => _act(
                      () => handler.player.setLoopMode(
                        handler.player.loopMode == LoopMode.one
                            ? LoopMode.off
                            : LoopMode.one,
                      ),
                    ),
                    icon: const Icon(Icons.repeat),
                  ),
                ],
              );
            },
          ),
        ],
        const SizedBox(height: 20),
        Wrap(
          spacing: 8,
          children: [
            FilledButton(
              onPressed: _busy ? null : () => _act(_record),
              child: Text(_recording ? 'Finish recording' : 'Record audio'),
            ),
            if (_recording)
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _act(() async {
                        await _native.invokeMethod<void>(
                          _paused ? 'resume' : 'pause',
                        );
                        if (mounted) setState(() => _paused = !_paused);
                      }),
                child: Text(_paused ? 'Resume' : 'Pause'),
              ),
            if (!_recording)
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _act(() async {
                        final parts = await _native.invokeListMethod<Object?>(
                          'pick',
                          {'quality': 128, 'limitMs': 3600000},
                        );
                        for (final part in parts ?? []) {
                          if (part is Map && part['path'] is String) {
                            _recordings.add(File(part['path'] as String));
                          }
                        }
                        if (mounted) setState(() {});
                      }),
                child: const Text('Import audio'),
              ),
          ],
        ),
        for (var i = 0; i < _recordings.length; i++)
          ListTile(
            title: Text('Local recording ${i + 1}'),
            leading: const Icon(Icons.mic_none),
            onTap: () => _act(() async {
              final current = await _player();
              await current.open(
                'recording-$i',
                _recordings[i].uri,
                'Recording ${i + 1}',
              );
              await current.play();
            }),
          ),
      ],
    );
  }
}
