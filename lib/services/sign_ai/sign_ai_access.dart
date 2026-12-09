import '../api/api_client.dart';

Future<String> loadAiStreamTicket() async {
  final result = await ApiClient.instance.post('/ai/stream-ticket', body: {});
  return result['data']['ticket'] as String;
}
