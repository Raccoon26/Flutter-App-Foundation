import 'network.dart';

/// The app supplies its native FCM token and configures permission prompts.
class PushRegistration {
  const PushRegistration(this.api, this.installation);
  final ApiClient api;
  final String installation;

  String get _path => '/v1/push/devices/$installation';

  Future<void> sync(
    String token, {
    required bool ios,
    String? session,
    bool firebaseInstallation = false,
  }) async {
    await api.write(
      'PUT',
      _path,
      headers: {'x-foundation-session': ?session},
      body: {
        'token': token,
        'platform': ios ? 'ios' : 'android',
        if (firebaseInstallation) 'kind': 'fid',
      },
    );
  }

  Future<void> remove() async {
    await api.write('DELETE', _path);
  }

  /// Always use the protected detail endpoint before navigating.
  Future<int?> resolve(String route) async {
    final value = RegExp(r'^/posts/([0-9]{1,16})$').firstMatch(route);
    if (value == null) return null;
    final id = int.tryParse(value[1]!);
    if (id == null) return null;
    try {
      final result = await api.read('/v1/posts/$id', protected: true);
      return result['id'] == id ? id : null;
    } on ApiFailure {
      return null;
    }
  }
}
