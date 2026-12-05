import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import '../app.dart';
import 'local_gallery.dart';
import 'photo_bridge.dart';
import 'photo_processing.dart';

Widget galleryPage(BuildContext context) => const GalleryPage();

class GalleryPage extends ConsumerStatefulWidget {
  const GalleryPage({super.key});

  @override
  ConsumerState<GalleryPage> createState() => _GalleryPageState();
}

class _GalleryPageState extends ConsumerState<GalleryPage> {
  late final _namespace = ref.read(projectProvider).id;
  late final _gallery = getApplicationSupportDirectory().then(
    (directory) =>
        LocalGallery(Directory('${directory.path}/$_namespace/gallery')),
  );
  late var _items = _load();
  bool _busy = false;

  Future<List<GalleryPhoto>> _load() async => (await _gallery).list('local');

  Future<void> _pick(bool camera) async {
    setState(() => _busy = true);
    try {
      final gallery = await _gallery;
      final selected = camera ? await capturePhoto() : null;
      final items = camera ? [?selected] : await selectPhotos(12);
      for (final item in items) {
        final photo = await processPicked(item.file, namespace: _namespace);
        await gallery.save('local', photo);
      }
    } on Object {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not add the selected photo.')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _items = _load();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Wrap(
        children: [
          TextButton(
            onPressed: _busy ? null : () => _pick(false),
            child: const Text('Add photos'),
          ),
          if (cameraEnabled)
            TextButton(
              onPressed: _busy ? null : () => _pick(true),
              child: const Text('Take photo'),
            ),
        ],
      ),
      Expanded(
        child: FutureBuilder<List<GalleryPhoto>>(
          future: _items,
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return const Center(child: Text('Gallery unavailable'));
            }
            final photos = snapshot.data;
            if (photos == null) {
              return const Center(child: CircularProgressIndicator());
            }
            return GridView.builder(
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 160,
              ),
              itemCount: photos.length,
              itemBuilder: (context, index) => FutureBuilder<LocalGallery>(
                future: _gallery,
                builder: (context, snapshot) {
                  final gallery = snapshot.data;
                  if (gallery == null) return const SizedBox.shrink();
                  final photo = photos[index];
                  return IconButton(
                    tooltip: 'View photo',
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (context) => Scaffold(
                          appBar: AppBar(),
                          body: Center(
                            child: InteractiveViewer(
                              child: Image.file(gallery.preview(photo)),
                            ),
                          ),
                        ),
                      ),
                    ),
                    icon: Image.file(
                      gallery.preview(photo, thumbnail: true),
                      cacheWidth: 400,
                      fit: BoxFit.cover,
                    ),
                  );
                },
              ),
            );
          },
        ),
      ),
    ],
  );
}
