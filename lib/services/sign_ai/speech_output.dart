import 'package:flutter_tts/flutter_tts.dart';
import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart';

class SpeechOutputException implements Exception {
  const SpeechOutputException(this.message);
  final String message;
  @override
  String toString() => message;
}

class MissingVoiceException extends SpeechOutputException {
  const MissingVoiceException(super.message);
}

class MissingVietnameseVoiceException extends MissingVoiceException {
  const MissingVietnameseVoiceException()
    : super(
        'Chưa dùng được giọng tiếng Việt. Kiểm tra bộ đọc đang chọn và dữ liệu giọng Tiếng Việt trong cài đặt, rồi quay lại bấm Phát.',
      );
}

class SpeechOutput {
  final FlutterTts _tts = FlutterTts();
  int _generation = 0;
  bool _refreshEngine = false;
  bool get canOpenVoiceSettings =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  Future<bool> _tryVoice(String code) async {
    for (final language in [code == 'en' ? 'en-US' : 'vi-VN', code]) {
      if (await _tts.isLanguageAvailable(language) == true &&
          (!canOpenVoiceSettings ||
              await _tts.isLanguageInstalled(language) == true) &&
          await _tts.setLanguage(language) == 1) {
        return true;
      }
    }
    // Some engines expose a named voice but reject the locale probe.
    final voices = await _tts.getVoices;
    if (voices is List) {
      for (final voice in voices.whereType<Map>()) {
        final locale = '${voice['locale'] ?? ''}';
        final language = locale.replaceAll('_', '-').toLowerCase();
        final name = '${voice['name'] ?? ''}';
        if ((language == code || language.startsWith('$code-')) &&
            name.isNotEmpty &&
            !'${voice['features'] ?? ''}'
                .split('\t')
                .contains('notInstalled')) {
          final tag = locale.replaceAll('_', '-');
          await _tts.setLanguage(tag);
          if (await _tts.setVoice({'name': name, 'locale': tag}) == 1) {
            return true;
          }
        }
      }
    }
    return false;
  }

  Future<void> _selectLanguage(String language) async {
    if (language != 'vi' && language != 'en') {
      throw const SpeechOutputException('Ngôn ngữ giọng nói chưa được hỗ trợ.');
    }
    String? originalEngine;
    if (canOpenVoiceSettings && _refreshEngine) {
      _refreshEngine = false;
      final engine = await _tts.getDefaultEngine;
      if (engine is String && engine.isNotEmpty) {
        originalEngine = engine;
        await _tts.setEngine(engine);
      }
    }
    if (await _tryVoice(language)) return;
    if (canOpenVoiceSettings) {
      // Voice data installed in Settings is not always visible to an existing
      // TextToSpeech instance. Reconnect before declaring the voice missing.
      final engine = originalEngine ?? await _tts.getDefaultEngine;
      if (engine is String && engine.isNotEmpty) {
        originalEngine = engine;
        await _tts.setEngine(engine);
        if (await _tryVoice(language)) return;
      }
      final engines = await _tts.getEngines;
      if (engines is List) {
        for (final candidate
            in engines
                .whereType<String>()
                .where((value) => value != originalEngine)
                .take(3)) {
          await _tts.setEngine(candidate);
          if (await _tryVoice(language)) return;
        }
      }
      if (originalEngine != null) await _tts.setEngine(originalEngine);
    }
    if (language == 'vi') throw const MissingVietnameseVoiceException();
    throw const MissingVoiceException('Chưa dùng được giọng tiếng Anh.');
  }

  Future<bool> refreshVietnameseVoice() => refreshVoice('vi');

  Future<bool> refreshVoice(String language) async {
    _refreshEngine = true;
    await _tts.stop();
    try {
      await _selectLanguage(language);
      return true;
    } on MissingVoiceException {
      return false;
    }
  }

  Future<bool> openVoiceSettings() async {
    if (!canOpenVoiceSettings) return false;
    try {
      _refreshEngine = true;
      return await const MethodChannel('signvoice/speech')
              .invokeMethod<bool>('openVoiceSettings') ??
          false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }

  Future<void> speak(
    String text, {
    double speed = 1,
    double pitch = 1,
    String language = 'vi',
    bool allowFallback = false,
    ValueChanged<String>? onFallback,
  }) async {
    if (text.trim().isEmpty) {
      return;
    }
    final generation = ++_generation;
    await _tts.stop();
    try {
      await _selectLanguage(language);
    } on SpeechOutputException {
      if (!allowFallback || (language != 'vi' && language != 'en')) rethrow;
      final other = language == 'vi' ? 'en' : 'vi';
      await _selectLanguage(other);
      if (generation != _generation) return;
      onFallback?.call(other);
    }
    await _tts.awaitSpeakCompletion(true);
    await _tts.setSpeechRate((speed * 0.5).clamp(0.1, 1.0));
    await _tts.setPitch(pitch.clamp(0.5, 2.0));
    if (generation != _generation) return;
    final result = await _tts.speak(text);
    if (generation == _generation && result == 0) {
      throw const SpeechOutputException(
        'Không phát được giọng nói. Kiểm tra âm lượng và giọng đọc rồi thử lại.',
      );
    }
  }

  Future<void> stop() async {
    _generation++;
    try {
      await _tts.stop();
    } on MissingPluginException {
      /* No active voice engine to stop on this platform. */
    }
  }
}
