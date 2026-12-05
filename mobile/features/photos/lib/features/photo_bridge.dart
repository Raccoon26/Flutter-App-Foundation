import 'dart:typed_data';

import 'package:image_picker/image_picker.dart';

import 'photo_processing.dart';

const photosEnabled = true;
const cameraEnabled = true;

class Attachment {
  const Attachment(this.file);
  final XFile file;
}

Future<List<Attachment>> selectPhotos(int limit) async {
  if (limit < 1) return [];
  if (limit == 1) {
    final one = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      requestFullMetadata: false,
    );
    return [if (one != null) Attachment(one)];
  }
  return (await ImagePicker().pickMultiImage(
    limit: limit,
    requestFullMetadata: false,
  )).map(Attachment.new).toList();
}

Future<Attachment?> capturePhoto() async {
  if (!cameraEnabled) return null;
  final file = await ImagePicker().pickImage(
    source: ImageSource.camera,
    requestFullMetadata: false,
  );
  return file == null ? null : Attachment(file);
}

Future<Uint8List> prepareAttachment(Attachment input, String namespace) async =>
    (await processPicked(input.file, namespace: namespace)).full;
