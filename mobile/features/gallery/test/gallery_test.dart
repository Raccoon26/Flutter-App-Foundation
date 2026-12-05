// ignore_for_file: avoid_relative_lib_imports

import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as image;

import '../lib/features/local_gallery.dart';
import '../lib/features/photo_processing.dart';

void main() {
  test(
    'album keeps public derivatives apart from optional private original',
    () async {
      final directory = await Directory.systemTemp.createTemp(
        'foundation-gallery-',
      );
      addTearDown(() => directory.delete(recursive: true));
      final gallery = LocalGallery(directory);
      final original = Uint8List.fromList(
        image.encodePng(image.Image(width: 24, height: 16)),
      );
      final processed = await processPhotoBytes(
        original,
        namespace: 'dev.example.gallery',
      );
      final photo = await gallery.save(
        'Sky',
        processed,
        privateOriginal: original,
      );
      expect(await gallery.list('Sky'), [photo]);
      expect(await gallery.list('Profile'), isEmpty);
      expect(await gallery.readPrivateOriginal(photo), original);
      expect(await gallery.preview(photo).readAsBytes(), processed.full);
      expect(
        await gallery.preview(photo, thumbnail: true).readAsBytes(),
        processed.thumb,
      );
      expect(
        () => gallery.preview((album: '..', id: photo.id)),
        throwsArgumentError,
      );
      await gallery.delete(photo);
      expect(await gallery.list('Sky'), isEmpty);
    },
  );
}
