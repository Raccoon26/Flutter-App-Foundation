// ignore_for_file: avoid_relative_lib_imports
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

import '../lib/features/photo_processing.dart';
import '../lib/project.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets(
    'generated namespace decodes a synthetic HEIF through the platform channel',
    (tester) async {
      final bytes = base64Decode(
        const String.fromEnvironment('FOUNDATION_HEIF_FIXTURE'),
      );
      final converted = await processPhotoBytes(bytes, namespace: project.id);
      expect(converted.width, 64);
      expect(converted.height, 48);
      expect(converted.full.take(2), [0xff, 0xd8]);
    },
  );
}
