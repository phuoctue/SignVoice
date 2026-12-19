import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../api/api_client.dart';
import '../api/api_exception.dart';

class SignCandidate {
  const SignCandidate(this.label, this.score);
  final String label;
  final double? score;
}

/// Keep each shortlist together. A suggestion is never a confirmation.
class CameraRecognition {
  CameraRecognition(this.confirmed, List<SignCandidate> candidates)
    : candidates = List.unmodifiable(candidates);
  final String? confirmed;
  String get label => candidates.first.label;
  final List<SignCandidate> candidates;

  bool preferredOver(CameraRecognition? previous) {
    if (previous == null) return true;
    if ((confirmed == null) != (previous.confirmed == null)) {
      return confirmed != null;
    }
    return (candidates.first.score ?? 0) >
        (previous.candidates.first.score ?? 0);
  }

  bool sameDecision(CameraRecognition? other) {
    if (other == null ||
        confirmed != other.confirmed ||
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
    final rawLabel = message['confirmed'];
    final label = rawLabel is String ? rawLabel.trim() : '';
    if (label.length > 120) return null;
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
    candidates.sort((a, b) => (b.score ?? 0).compareTo(a.score ?? 0));
    if (label.isEmpty) {
      return candidates.isEmpty
          ? null
          : CameraRecognition(null, candidates.take(3).toList());
    }
    final index = candidates.indexWhere((c) => c.label == label);
    candidates.insert(
      0,
      index < 0
          ? SignCandidate(label, _score(message['score']))
          : candidates.removeAt(index),
    );
    return CameraRecognition(label, candidates);
  }

  static double? _score(dynamic value) =>
      value is num && value.isFinite && value >= 0 && value <= 1
      ? value.toDouble()
      : null;
}

/// Same corpus and last-word/count ranking as website/lib/sign-suggestions.ts.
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
    if (words.isEmpty) return const [];
    final last = normalize(words.last);
    final counts = <String, int>{};
    for (final sentence in sentences) {
      for (var at = 1; at < sentence.length; at++) {
        if (normalize(sentence[at - 1]) != last) continue;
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
    // Edited text and voice previews can occupy one chip. The API accepts
    // up to 40 glosses of 40 characters each, including multi-word signs.
    final items = <String>[];
    for (final word in words) {
      var item = word.trim().replaceAll(RegExp(r'\s+'), ' ');
      while (item.length > 40) {
        final split = item.lastIndexOf(' ', 40);
        if (split < 1 || items.length >= 39) throw ValidationException();
        items.add(item.substring(0, split));
        item = item.substring(split + 1);
      }
      if (item.isEmpty || items.length >= 40) throw ValidationException();
      items.add(item);
    }
    final response = await _api.post(
      '/sign-translate',
      body: {'words': items, 'from': from, 'to': to},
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

enum TranslationFailure { invalid, network, auth, limited, unavailable }

class CameraSentenceTranslation extends ChangeNotifier {
  CameraSentenceTranslation(this.translate);
  final TranslateSignSentence translate;
  List<String> words = const [];
  String source = 'vi';
  String target = 'vi';
  String? text;
  TranslationFailure? error;
  bool busy = false;
  int revision = 0;

  bool setInput(List<String> next, {
    String from = 'vi',
    String? to,
    bool notify = true,
  }) {
    if (source == from && listEquals(words, next) && (to == null || to == target)) {
      return false;
    }
    source = from;
    words = List.unmodifiable(next);
    target = to ?? target;
    revision++;
    text = null;
    error = null;
    busy = false;
    if (notify) notifyListeners();
    return true;
  }

  Future<void> run() async {
    if (busy || words.isEmpty) return;
    if (words.length > 40) {
      error = TranslationFailure.invalid;
      notifyListeners();
      return;
    }
    final request = ++revision;
    busy = true;
    text = null;
    error = null;
    notifyListeners();
    try {
      final result = await translate(words, source, target);
      if (request != revision) return;
      text = result;
    } catch (failure) {
      if (request != revision) return;
      error = switch (failure) {
        ApiException(statusCode: 400) => TranslationFailure.invalid,
        ApiException(statusCode: 401 || 403) => TranslationFailure.auth,
        ApiException(statusCode: 429) => TranslationFailure.limited,
        NetworkException() => TranslationFailure.network,
        _ => TranslationFailure.unavailable,
      };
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
