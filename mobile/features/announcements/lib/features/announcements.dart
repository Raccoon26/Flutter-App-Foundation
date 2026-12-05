import 'network.dart';

typedef Announcement = ({
  String id,
  String title,
  String body,
  DateTime publishedAt,
});

class Announcements {
  const Announcements(this.api);
  final ApiClient api;

  Future<List<Announcement>> list() async {
    final value = await api.read('/v1/announcements', protected: true);
    final rows = value['items'];
    if (rows is! List) throw const ApiFailure(ApiIssue.invalidResponse);
    try {
      return [
        for (final Map row in rows)
          (
            id: row['id'] as String,
            title: row['title'] as String,
            body: row['body'] as String,
            publishedAt: DateTime.fromMillisecondsSinceEpoch(
              row['publish_at'] as int,
              isUtc: true,
            ),
          ),
      ];
    } on TypeError {
      throw const ApiFailure(ApiIssue.invalidResponse);
    }
  }
}
