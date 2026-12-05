import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'photo_processing.dart';

typedef GalleryPhoto = ({String album, String id});

/// Store under an app-controlled directory. Original files remain private and
/// can only be read by an explicit request from the caller.
class LocalGallery {
  LocalGallery(this.root);
  final Directory root;
  final _random = Random.secure();

  String _segment(String value) {
    if (!RegExp(r'^[a-zA-Z0-9_-]{1,80}$').hasMatch(value)) {
      throw ArgumentError.value(value, 'album or photo ID');
    }
    return value;
  }

  Directory _album(String name) => Directory('${root.path}/${_segment(name)}');

  Directory _entry(GalleryPhoto photo) =>
      Directory('${_album(photo.album).path}/${_segment(photo.id)}');

  File preview(GalleryPhoto photo, {bool thumbnail = false}) =>
      File('${_entry(photo).path}/${thumbnail ? 'thumbnail' : 'display'}.jpg');

  Future<Uint8List?> readPrivateOriginal(GalleryPhoto photo) async {
    final original = File('${_entry(photo).path}/original.bin');
    return await original.exists() ? original.readAsBytes() : null;
  }

  Future<GalleryPhoto> save(
    String album,
    ProcessedPhoto transformed, {
    Uint8List? privateOriginal,
  }) async {
    if (transformed.thumb.isEmpty ||
        transformed.full.isEmpty ||
        (privateOriginal?.length ?? 0) > sourceLimit) {
      throw ArgumentError('Expected a bounded gallery photo');
    }
    final directory = await _album(album).create(recursive: true);
    final id = List.generate(
      16,
      (_) => _random.nextInt(256),
    ).map((value) => value.toRadixString(16).padLeft(2, '0')).join();
    final incoming = await directory.createTemp('.incoming-');
    try {
      await File('${incoming.path}/display.jpg')
          .writeAsBytes(transformed.full, flush: true);
      await File('${incoming.path}/thumbnail.jpg')
          .writeAsBytes(transformed.thumb, flush: true);
      if (privateOriginal != null) {
        await File('${incoming.path}/original.bin')
            .writeAsBytes(privateOriginal, flush: true);
      }
      await incoming.rename('${directory.path}/$id');
      return (album: album, id: id);
    } finally {
      if (await incoming.exists()) await incoming.delete(recursive: true);
    }
  }

  Future<List<GalleryPhoto>> list(String album) async {
    final directory = _album(album);
    if (!await directory.exists()) return [];
    final records = <GalleryPhoto>[];
    await for (final entity in directory.list(followLinks: false)) {
      final id = entity.uri.pathSegments.where((part) => part.isNotEmpty).last;
      if (entity is Directory && RegExp(r'^[0-9a-f]{32}$').hasMatch(id)) {
        records.add((album: album, id: id));
      }
    }
    records.sort((a, b) => a.id.compareTo(b.id));
    return records;
  }

  Future<void> delete(GalleryPhoto photo) async {
    final entry = _entry(photo);
    if (await entry.exists()) await entry.delete(recursive: true);
  }
}
