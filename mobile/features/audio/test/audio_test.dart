// ignore_for_file: avoid_relative_lib_imports

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../lib/features/audio.dart';

void main() {
  test('synthetic audio is reproducible and in a bounded transport format', () {
    final one = syntheticTone(440), two = syntheticTone(440);
    expect(one, two);
    expect(String.fromCharCodes(one.sublist(0, 4)), 'RIFF');
    expect(one.length, 384044);
  });
  testWidgets('position ticks keep the artwork and playlist out of the build', (
    tester,
  ) async {
    final progress = ValueNotifier<AudioProgress>(
      progressSample(Duration.zero, Duration.zero),
    );
    addTearDown(progress.dispose);
    var siblings = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              Builder(
                builder: (_) {
                  siblings++;
                  return const Text('Stable artwork and playlist');
                },
              ),
              AudioTimeline(
                progress: progress,
                duration: const Duration(seconds: 60),
                seek: (_) {},
              ),
            ],
          ),
        ),
      ),
    );
    for (var i = 1; i <= 10; i++) {
      progress.value = progressSample(
        Duration(seconds: i),
        const Duration(seconds: 42),
      );
      await tester.pump();
    }
    expect(siblings, 1);
    expect(tester.widget<Slider>(find.byType(Slider)).value, 10000);
  });
}
