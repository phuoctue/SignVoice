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
