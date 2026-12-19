import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/sign_ai/speech_output.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'Android playback only checks installed voices on native Android',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      const channel = MethodChannel('flutter_tts');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      final calls = <String>[];
      messenger.setMockMethodCallHandler(channel, (call) async {
        calls.add(call.method);
        if (call.method == 'isLanguageAvailable') return true;
        if (call.method == 'isLanguageInstalled') {
          if (kIsWeb) throw UnimplementedError();
          return true;
        }
        return 1;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      final speech = SpeechOutput();
      expect(speech.canOpenVoiceSettings, !kIsWeb);
      await speech.speak('Hello', language: 'en');
      expect(calls.contains('isLanguageInstalled'), !kIsWeb);
      expect(calls.last, 'speak');
    },
  );
}
