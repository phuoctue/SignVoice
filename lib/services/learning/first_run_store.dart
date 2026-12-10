import 'package:shared_preferences/shared_preferences.dart';

String firstRunKey(String id) => 'signvoice.first-run.v1:$id';

bool needsFirstRun(SharedPreferences prefs, String id) =>
    prefs.getString(firstRunKey(id)) == 'pending';

/// Call only after a confirmed registration/conversion; absent means returning.
Future<void> markFirstRun(String id) async {
  final prefs = await SharedPreferences.getInstance();
  if (!prefs.containsKey(firstRunKey(id))) {
    await prefs.setString(firstRunKey(id), 'pending');
  }
}

class StarterTopicSuggestion {
  const StarterTopicSuggestion({
    required this.id,
    required this.name,
    required this.wordCount,
  });

  final String id;
  final String name;
  final int wordCount;
}

StarterTopicSuggestion? pickStarterTopicRecord(
  Iterable<Map<String, dynamic>> items,
) {
  StarterTopicSuggestion? fallback;
  for (final row in items) {
    final id = (row['_id'] ?? row['id'] ?? '').toString().trim();
    final name = (row['name'] ?? '').toString().trim();
    final wordCount = (row['wordCount'] as num?)?.toInt() ?? 0;
    if (id.isEmpty || name.isEmpty || wordCount <= 0) continue;
    final suggestion = StarterTopicSuggestion(
      id: id,
      name: name,
      wordCount: wordCount,
    );
    if (row['enrolled'] != true) return suggestion;
    fallback ??= suggestion;
  }
  return fallback;
}
