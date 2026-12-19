import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/features/recognition/recognition_screens.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/sign_ai/camera_sentence.dart';

import 'auth_fixtures.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const tts = MethodChannel('flutter_tts');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  setUp(() => SharedPreferences.setMockInitialValues({}));
  tearDown(() => messenger.setMockMethodCallHandler(tts, null));

  testWidgets(
    'voice follows locale until selected and stays with its account',
    (tester) async {
      final state = AppState()..bindAccount('a', asGuest: false);
      addTearDown(state.dispose);
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: const MaterialApp(home: VoiceSettingsScreen()),
        ),
      );
      await tester.tap(find.text('English'));
      await tester.pumpAndSettle();
      expect(state.speechLanguage, 'en');
      state.bindAccount('b', asGuest: false);
      await tester.pumpAndSettle();
      expect(state.speechLanguage, 'vi');
      state.update(() => state.locale = const Locale('en'));
      expect(state.speechLanguage, 'en');
      await tester.pump();
      await tester.tap(find.text('Tiếng Việt'));
      await tester.pumpAndSettle();
      expect(state.speechLanguage, 'vi');
      state.locale = const Locale('vi');
      state.bindAccount('a', asGuest: false);
      await tester.pumpAndSettle();
      expect(state.speechLanguage, 'en');
      state.bindAccount('b', asGuest: false);
      state.bindAccount('a', asGuest: false);
      await tester.pumpAndSettle();
      expect(state.speechLanguage, 'en');
    },
  );

  for (final available in [true, false]) {
    testWidgets(
      'regional English requires installed data (available: $available)',
      (tester) async {
        var installed = true;
        final calls = <MethodCall>[];
        messenger.setMockMethodCallHandler(tts, (call) async {
          calls.add(call);
          if (call.method == 'isLanguageAvailable') return available;
          if (call.method == 'isLanguageInstalled') return false;
          if (call.method == 'getVoices') {
            return [
              {'locale': 'vi-VN', 'name': 'Vi'},
              {
                'locale': 'en-US',
                'name': 'American',
                'features': 'embeddedTts\tnotInstalled\tfoo',
              },
              {
                'locale': 'en-GB',
                'name': 'British',
                'features': installed
                    ? 'embeddedTts'
                    : 'embeddedTts\tnotInstalled',
              },
            ];
          }
          return 1;
        });
        final state = AppState()
          ..locale = const Locale('en')
          ..addWord('Hello');
        addTearDown(state.dispose);
        await tester.pumpWidget(
          AppScope(
            state: state,
            child: const MaterialApp(home: VoicePlaybackScreen()),
          ),
        );
        await tester.tap(find.byTooltip('Phát'));
        await tester.pumpAndSettle();
        expect(calls.singleWhere((c) => c.method == 'setVoice').arguments, {
          'locale': 'en-GB',
          'name': 'British',
        });
        installed = false;
        await tester.tap(find.byTooltip('Phát'));
        await tester.pumpAndSettle();
        expect(find.text('Cài giọng tiếng Anh'), findsOneWidget);
        expect(calls.where((c) => c.method == 'speak'), hasLength(1));
        expect(calls.where((c) => c.method == 'setVoice'), hasLength(1));
      },
    );
  }

  testWidgets('English preview retains its source after a voice change', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'sign_sentence_translation_privacy_seen': true,
    });
    final state = AppState()..bindAccount('owner', asGuest: false);
    addTearDown(state.dispose);
    await state.setSpeechLanguage('en');
    String? source;
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(
          home: const VoiceSettingsScreen(),
          onGenerateRoute: (_) => MaterialPageRoute<void>(
            builder: (_) => LiveCameraScreen(
              translateSentence: (words, from, to) async {
                source = from;
                return 'Xin chào';
              },
            ),
          ),
        ),
      ),
    );
    final preview = find.text('Nghe thử giọng đọc');
    await tester.ensureVisible(preview);
    await tester.tap(preview);
    await tester.pumpAndSettle();
    expect(state.sentence, ['Hello, welcome to SignVoice']);
    await state.setSpeechLanguage('vi');
    await tester.pumpAndSettle();
    final translate = find.byKey(const ValueKey('camera-translate'));
    await tester.ensureVisible(translate);
    await tester.tap(translate);
    await tester.pumpAndSettle();
    expect(source, 'en');
  });

  test('preview is split for the authenticated endpoint without changing original chips', () async {
    const greeting = 'Xin chào, chào mừng bạn đến với SignVoice';
    expect(greeting.length, 41);
    final tokens = MemoryTokenStore();
    await tokens.saveTokens(
      accessToken: 'test-access',
      refreshToken: 'test-refresh',
    );
    final api = ApiClient(
      tokenStorage: tokens,
      client: MockClient((request) async {
        expect(request.url.path, '/api/v1/sign-translate');
        expect(request.headers['Authorization'], 'Bearer test-access');
        final body = jsonDecode(utf8.decode(request.bodyBytes));
        final words = List<String>.from(body['words']);
        expect(words.join(' '), greeting);
        expect(words.every((w) => w.isNotEmpty && w.length <= 40), isTrue);
        expect(body['to'], 'en');
        return http.Response('{"success":true,"data":{"text":"Welcome"}}', 200);
      }),
    );
    addTearDown(api.dispose);
    final session = CameraSentenceTranslation(
      SignSentenceTranslator(api: api).translate,
    );
    addTearDown(session.dispose);
    session.setInput([greeting], to: 'en');
    await session.run();
    expect(session.text, 'Welcome');
    expect(session.words, [greeting]);
    session.setInput([...List.filled(39, 'x'), greeting]);
    await session.run();
    expect(session.error, TranslationFailure.invalid);
    expect(session.words, hasLength(40));
  });

  test('translation failures keep the sentence and allow retry', () async {
    for (final (failure, expected) in [
      (NetworkException(), TranslationFailure.network),
      (UnauthorizedException(), TranslationFailure.auth),
      (
        ApiException(message: 'limited', statusCode: 429),
        TranslationFailure.limited,
      ),
      (ServerException(), TranslationFailure.unavailable),
    ]) {
      var retry = false;
      final session = CameraSentenceTranslation((_, _, _) async {
        if (!retry) throw failure;
        return 'Hello';
      });
      addTearDown(session.dispose);
      session.setInput(['xin chào'], to: 'en');
      await session.run();
      expect(session.error, expected);
      expect(session.words, ['xin chào']);
      retry = true;
      await session.run();
      expect(session.error, isNull);
      expect(session.text, 'Hello');
    }
  });

  testWidgets(
    'communication uses profile voice and shows a safe translation failure',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        'sign_sentence_translation_privacy_seen': true,
      });
      final state = AppState()
        ..bindAccount('owner', asGuest: false)
        ..addWord('xin chào');
      addTearDown(state.dispose);
      await state.setSpeechLanguage('en');
      String? language;
      String? source;
      messenger.setMockMethodCallHandler(tts, (call) async {
        if (call.method == 'isLanguageAvailable') return true;
        if (call.method == 'isLanguageInstalled') {
          return call.arguments == 'en-US';
        }
        if (call.method == 'setLanguage') language = call.arguments as String;
        return 1;
      });
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: LiveCameraScreen(
              translateSentence: (_, from, _) async {
                source = from;
                throw ServerException(message: 'private diagnostic');
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final speak = find.text('Phát giọng nói');
      await tester.ensureVisible(speak);
      await tester.tap(speak);
      await tester.pumpAndSettle();
      expect(language, 'en-US');
      final translate = find.byKey(const ValueKey('camera-translate'));
      await tester.ensureVisible(translate);
      await tester.tap(translate);
      await tester.pumpAndSettle();
      expect(
        find.textContaining('Dịch câu tạm thời không khả dụng'),
        findsOneWidget,
      );
      expect(find.textContaining('private diagnostic'), findsNothing);
      expect(source, 'vi');
      expect(state.sentence, ['xin chào']);
    },
  );
}
