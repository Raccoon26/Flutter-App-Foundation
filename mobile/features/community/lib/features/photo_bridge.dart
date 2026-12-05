import 'dart:typed_data';

const photosEnabled = false;
const cameraEnabled = false;

class Attachment {
  const Attachment();
}

Future<List<Attachment>> selectPhotos(int limit) async => const [];
Future<Attachment?> capturePhoto() async => null;
Future<Uint8List> prepareAttachment(Attachment input, String namespace) async =>
    throw UnsupportedError('The app excludes photo processing');
