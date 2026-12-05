import 'dart:convert';
import 'dart:typed_data';

import 'network.dart';
import 'vault.dart';

class CommunityRepository {
  const CommunityRepository(this.api, this.drafts);
  final ApiClient api;
  final PrivateDocuments drafts;

  Future<Map<String, Object?>> feed({
    String? query,
    String? tag,
    String? board,
    int? cursor,
    bool oldestFirst = false,
    ApiScope? scope,
  }) => api.read(
    '/v1/posts',
    query: {
      'q': ?query,
      'tag': ?tag,
      'board': ?board,
      if (oldestFirst) 'order': 'oldest',
      if (cursor != null) oldestFirst ? 'after' : 'before': '$cursor',
    },
    scope: scope,
    protected: true,
  );

  Future<int> publish({
    required String text,
    required String requestId,
    List<String> tags = const [],
    String? board,
  }) async {
    final result = await api.write(
      'POST',
      '/v1/posts',
      headers: {'idempotency-key': requestId},
      body: {'body': text, 'tags': tags, 'board': ?board},
    );
    final id = result['id'];
    if (id is! int || id <= 0) throw const ApiFailure(ApiIssue.invalidResponse);
    return id;
  }

  Future<String> uploadPhoto(
    int post,
    Uint8List jpeg, {
    required String requestId,
    TransferCancel? cancel,
    void Function(double)? onProgress,
  }) async {
    final response = await api.write(
      'POST',
      '/v1/posts/$post/photos',
      upload: jpeg,
      uploadMime: 'image/jpeg',
      headers: {'idempotency-key': requestId},
      cancel: cancel,
      onUploadProgress: onProgress,
    );
    final id = response['id'];
    if (id is! String || id.isEmpty) {
      throw const ApiFailure(ApiIssue.invalidResponse);
    }
    return id;
  }

  Future<String?> readDraft(String account, String id) async {
    final value = await drafts.read(account, 'draft.$id');
    return value == null ? null : utf8.decode(value);
  }

  Future<void> saveDraft(String account, String id, String value) =>
      drafts.save(account, 'draft.$id', utf8.encode(value));
}
