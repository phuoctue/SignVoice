import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../api/api_client.dart';

class SignCandidate {
  const SignCandidate(this.label, this.score);
  final String label;
  final double? score;
}

/// A label and its shortlist always come from the same confirmed result.
class CameraRecognition {
  CameraRecognition(this.label, List<SignCandidate> candidates)
    : candidates = List.unmodifiable(candidates);
  final String label;
  final List<SignCandidate> candidates;

  bool sameDecision(CameraRecognition? other) {
    if (other == null ||
        label != other.label ||
        candidates.length != other.candidates.length) {
      return false;
    }
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].label != other.candidates[i].label ||
          candidates[i].score != other.candidates[i].score) {
        return false;
      }
    }
    return true;
  }

  static CameraRecognition? read(Map<String, dynamic> message) {
    final confirmed = message['confirmed'];
    if (confirmed is! String || confirmed.trim().isEmpty) return null;
    final label = confirmed.trim();
    final candidates = <SignCandidate>[];
    final raw = message['candidates'];
    if (raw is List) {
      for (final item in raw.take(10).whereType<Map>()) {
        final name = item['label'];
        final score = _score(item['score']);
        if (name is! String || name.trim().isEmpty || score == null) continue;
        final text = name.trim();
        if (text.length > 120 || candidates.any((c) => c.label == text)) {
          continue;
        }
        candidates.add(SignCandidate(text, score));
      }
    }
    if (candidates.isEmpty) {
      candidates.add(SignCandidate(label, _score(message['score'])));
    }
    candidates.sort((a, b) => (b.score ?? 0).compareTo(a.score ?? 0));
    return CameraRecognition(label, candidates);
  }

  static double? _score(dynamic value) =>
      value is num && value.isFinite && value >= 0 && value <= 1
      ? value.toDouble()
      : null;
}

/// Same corpus and longest-suffix/count ranking as website/lib/sign-suggestions.ts.
class SignSuggestions {
  SignSuggestions(this.sentences);
  final List<List<String>> sentences;

  static Future<SignSuggestions> load() async {
    final raw = jsonDecode(
      await rootBundle.loadString('assets/sign_ai/sign-sentences.json'),
    ) as List;
    return SignSuggestions([
      for (final sentence in raw) List<String>.from(sentence as List),
    ]);
  }

  List<String> next(List<String> words) {
    String normalize(String word) => word.trim().toLowerCase();
    final context = words.map(normalize).toList();
    final counts = <String, int>{};
    var longest = 0;
    for (final sentence in sentences) {
      for (var at = 0; at < sentence.length; at++) {
        var matched = 0;
        for (
          var length = 1;
          length <= at && length <= context.length;
          length++
        ) {
          if (listEquals(
            sentence.sublist(at - length, at).map(normalize).toList(),
            context.sublist(context.length - length),
          )) {
            matched = length;
          }
        }
        if (matched < longest || (context.isEmpty && at != 0)) continue;
        if (matched > longest) {
          longest = matched;
          counts.clear();
        }
        counts.update(sentence[at], (count) => count + 1, ifAbsent: () => 1);
      }
    }
    final ranked = counts.keys.toList()
      ..sort((a, b) {
        final count = counts[b]!.compareTo(counts[a]!);
        return count != 0 ? count : a.compareTo(b);
      });
    return ranked.take(8).toList();
  }
}

class SignSentenceTranslator {
  SignSentenceTranslator({ApiClient? api}) : _api = api ?? ApiClient.instance;
  final ApiClient _api;

  Future<String> translate(List<String> words, String from, String to) async {
    final response = await _api.post(
      '/sign-translate',
      body: {'words': words, 'from': from, 'to': to},
      requiresAuth: true,
      timeout: const Duration(seconds: 20),
    );
    final data = response is Map ? response['data'] : null;
    final text = data is Map ? data['text'] : null;
    if (text is! String || text.trim().isEmpty || text.length > 3000) {
      throw const FormatException('Invalid translation');
    }
    return text.trim();
  }
}

typedef TranslateSignSentence = Future<String> Function(
  List<String> words,
  String from,
  String to,
);

class CameraSentenceTranslation extends ChangeNotifier {
  CameraSentenceTranslation(this.translate);
  final TranslateSignSentence translate;
  List<String> words = const [];
  String target = 'vi';
  String? text, error;
  bool busy = false;
  int revision = 0;

  bool setInput(List<String> next, {String? to, bool notify = true}) {
    if (listEquals(words, next) && (to == null || to == target)) return false;
    words = List.unmodifiable(next);
    target = to ?? target;
    revision++;
    text = error = null;
    busy = false;
    if (notify) notifyListeners();
    return true;
  }

  Future<void> run() async {
    if (busy || words.isEmpty || words.length > 40) return;
    final request = ++revision;
    busy = true;
    text = error = null;
    notifyListeners();
    try {
      final result = await translate(words, 'vi', target);
      if (request != revision) return;
      text = result;
    } catch (_) {
      if (request != revision) return;
      error = 'Chưa dịch được câu. Các từ gốc vẫn được giữ; hãy thử lại.';
    } finally {
      if (request == revision) {
        busy = false;
        notifyListeners();
      }
    }
  }

  @override
  void dispose() {
    revision++;
    super.dispose();
  }
}
