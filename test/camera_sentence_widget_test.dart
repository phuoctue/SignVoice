import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
// ignore: depend_on_referenced_packages
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/services/sign_ai/speech_output.dart';
import 'package:sign_voice/services/sign_ai/camera_sentence.dart';
import 'package:sign_voice/services/sign_ai/camera_types.dart';
import 'package:sign_voice/l10n/app_localizations.dart';

import 'media_permissions_test.dart' show FakeCamera;

class _SentenceCamera extends FakeCamera {
  _SentenceCamera() : super(() async {});
  late void Function(CapturedFrame) emit;

  @override
  Future<void> start(
    void Function(CapturedFrame) onFrame,
    bool Function() ready,
  ) async {
    emit = onFrame;
  }

  void sendFrame() => emit(CapturedFrame({'format': 'jpeg'}, []));
}

class _Channel implements WebSocketChannel {
  _Channel({this.keepOpen = false});
  final bool keepOpen;
  final incoming = StreamController<dynamic>.broadcast();
  late final _Sink output = _Sink(this);
  @override
  WebSocketSink get sink => output;
  @override
  Stream<dynamic> get stream => incoming.stream;
  @override
  Future<void> get ready async {}
  void result(String? label, [List<Map<String, dynamic>>? candidates]) {
    incoming.add(
      jsonEncode({
        'type': 'result',
        'confirmed': label,
        'candidates': candidates,
        'hands': 1,
        'status': 'tracking',
      }),
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Sink implements WebSocketSink {
  _Sink(this.channel);
  final _Channel channel;
  @override
  void add(dynamic value) {
    if (value is String && (jsonDecode(value) as Map).containsKey('mode')) {
      scheduleMicrotask(
        () => channel.incoming.add(
          jsonEncode({'type': 'ready', 'stream_protocol': 2}),
        ),
      );
    }
  }

  @override
  Future<void> close([int? code, String? reason]) async {
    if (!channel.keepOpen) unawaited(channel.incoming.close());
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _DelayedPreferences extends InMemorySharedPreferencesStore {
  _DelayedPreferences() : super.empty();
  final write = Completer<void>();
  bool waiting = false;

  @override
  Future<bool> setValue(String valueType, String key, Object value) async {
    if (key == 'flutter.sign_ai_mode' || key == 'flutter.sign_ai_service_url') {
      waiting = true;
      await write.future;
    }
    return super.setValue(valueType, key, value);
  }
}

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  const tts = MethodChannel('flutter_tts');
  final calls = <MethodCall>[];

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    calls.clear();
    binding.defaultBinaryMessenger.setMockMethodCallHandler(tts, (call) async {
      calls.add(call);
      return call.method == 'isLanguageAvailable' ? true : 1;
    });
  });
  tearDown(
    () => binding.defaultBinaryMessenger.setMockMethodCallHandler(tts, null),
  );

  for (final missing in ['vi', 'en']) {
    test('camera speech falls back when $missing is unavailable', () async {
      binding.defaultBinaryMessenger.setMockMethodCallHandler(tts, (
        call,
      ) async {
        calls.add(call);
        if (call.method == 'isLanguageAvailable') {
          return !'${call.arguments}'.startsWith(missing);
        }
        if (call.method == 'getVoices' || call.method == 'getEngines') {
          return [];
        }
        return 1;
      });
      final notices = <String>[];
      await SpeechOutput().speak(
        'Hello',
        language: missing,
        allowFallback: true,
        onFallback: notices.add,
      );
      final other = missing == 'vi' ? 'en' : 'vi';
      expect(notices, [other]);
      expect(
        calls.lastWhere((call) => call.method == 'setLanguage').arguments,
        other == 'en' ? 'en-US' : 'vi-VN',
      );
      expect(calls.where((call) => call.method == 'speak'), hasLength(1));
    });
  }

  for (final scale in [1.0, 2.0]) {
    testWidgets('settings persist and suggestions clear at scale $scale', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final state = AppState();
      addTearDown(state.dispose);
      await tester.runAsync(SignSuggestions.load);
      final capture = GlobalKey();
      const evidence = String.fromEnvironment('COMMSET_SCREENSHOTS');
      if (evidence.isNotEmpty) {
        await tester.runAsync(() async {
          final font = FontLoader('Roboto')
            ..addFont(
              File('C:/Windows/Fonts/arial.ttf')
                  .readAsBytes()
                  .then((b) => ByteData.sublistView(b)),
            );
          await font.load();
          final icons = FontLoader('MaterialIcons')
            ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
          await icons.load();
        });
      }
      Future<void> screenshot(String name) async {
        if (evidence.isEmpty) return;
        await tester.runAsync(() async {
          final boundary =
              capture.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          final image = await boundary.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          await File('$evidence/COMMSET-app-$name-$scale.png')
              .writeAsBytes(bytes!.buffer.asUint8List());
          image.dispose();
        });
      }

      Widget app() => RepaintBoundary(
        key: capture,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: makeTheme(dark: false, highContrast: false),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('vi'),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: AppScope(
            state: state,
            child: LiveCameraScreen(
              cameraFactory: ({required front}) => FakeCamera(() async {}),
              ticketLoader: () async => 'fixture-only',
              channelFactory: (_) => _Channel(),
              translateSentence: (_, _, to) async =>
                  to == 'en' ? 'Thank you.' : 'Cảm ơn.',
            ),
          ),
        ),
      );
      await tester.pumpWidget(app());
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-suggestions')), findsNothing);
      expect(find.byKey(const ValueKey('camera-mode-trigger')), findsNothing);
      await screenshot('empty');
      await tester.tap(find.byKey(const ValueKey('camera-allow-button')));
      await tester.pumpAndSettle();
      final actions = tester.getRect(
        find.byKey(const ValueKey('camera-live-actions')),
      );
      final preview = tester.getRect(
        find.byKey(const ValueKey('camera-preview-box')),
      );
      final results = tester.getRect(
        find.byKey(const ValueKey('camera-result-section')),
      );
      expect(actions.bottom, lessThanOrEqualTo(preview.top));
      expect(results.top - preview.bottom, 8);
      expect(find.byKey(const ValueKey('camera-status-pill')), findsOneWidget);
      if (scale == 1.0) {
        expect(results.bottom, lessThanOrEqualTo(780));
      }
      expect(tester.takeException(), isNull);
      await screenshot('recording');
      await tester.tap(find.byTooltip('Cài đặt nhận diện'));
      await tester.pumpAndSettle();
      expect(find.text('Nâng cao & chẩn đoán'), findsNothing);
      expect(find.text('Hiện phân tích OpenCV'), findsNothing);
      expect(find.text('VSL'), findsOneWidget);
      expect(find.text('ASL'), findsNothing);
      await screenshot('settings');
      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-switch-auto-speak')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('camera-switch-auto-speak')));
      await tester.pumpAndSettle();
      for (final key in [
        'camera-settings-translation',
        'camera-settings-voice',
      ]) {
        final option = find.descendant(
          of: find.byKey(ValueKey(key)),
          matching: find.text('English'),
        );
        await tester.ensureVisible(option);
        await tester.pumpAndSettle();
        await tester.tap(option);
        await tester.pumpAndSettle();
      }
      final save = find.byKey(const ValueKey('camera-settings-save'));
      await tester.ensureVisible(save);
      await tester.pumpAndSettle();
      await tester.tap(save);
      await tester.pumpAndSettle();
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool('sign_camera_auto_speak'), isTrue);
      expect(prefs.getString('sign_camera_translation_language'), 'en');
      expect(prefs.getString('sign_camera_voice_language'), 'en');
      state.addWord('cảm ơn');
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-suggestions')), findsOneWidget);
      await prefs.setBool('sign_sentence_translation_privacy_seen', true);
      final translate = find.byKey(const ValueKey('camera-translate'));
      await tester.ensureVisible(translate);
      await tester.pumpAndSettle();
      await tester.tap(translate);
      await tester.pumpAndSettle();
      expect(find.text('Thank you.'), findsOneWidget);
      await tester.ensureVisible(find.text('Phát giọng nói'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Phát giọng nói'));
      await tester.pumpAndSettle();
      expect(
        calls.lastWhere((call) => call.method == 'setLanguage').arguments,
        'en-US',
      );
      expect(
        calls.lastWhere((call) => call.method == 'speak').arguments.toString(),
        contains('Thank you.'),
      );
      state.update(() => state.sentence.clear());
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-suggestions')), findsNothing);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
      await tester.pumpWidget(app());
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Cài đặt nhận diện'));
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<SwitchListTile>(
              find.byKey(const ValueKey('camera-switch-auto-speak')),
            )
            .value,
        isTrue,
      );
      for (final key in [
        'camera-settings-translation',
        'camera-settings-voice',
      ]) {
        final selectedEnglish = find.descendant(
          of: find.descendant(
            of: find.byKey(ValueKey(key)),
            matching: find.byWidgetPredicate(
              (w) => w is Semantics && w.properties.selected == true,
            ),
          ),
          matching: find.text('English'),
        );
        expect(selectedEnglish, findsOneWidget);
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
    });
  }

  test(
    'English speech selects its language and stop cancels pending voice setup',
    () async {
      final voiceReady = Completer<dynamic>();
      binding.defaultBinaryMessenger.setMockMethodCallHandler(tts, (
        call,
      ) async {
        calls.add(call);
        if (call.method == 'isLanguageAvailable') return voiceReady.future;
        return 1;
      });
      final speech = SpeechOutput();
      final pending = speech.speak('Hello', language: 'en');
      await Future<void>.delayed(Duration.zero);
      await speech.stop();
      voiceReady.complete(true);
      await pending;
      expect(calls.where((call) => call.method == 'speak'), isEmpty);
      expect(
        calls.singleWhere((call) => call.method == 'setLanguage').arguments,
        'en-US',
      );
    },
  );

  for (final scale in [1.0, 2.0]) {
    for (final settings in [true]) {
      testWidgets(
        'scale $scale ${settings ? "settings" : "mode sheet"} rejects old stream during settings write',
        (tester) async {
          tester.view.physicalSize = const Size(360, 780);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          final state = AppState();
          addTearDown(state.dispose);
          final channels = <_Channel>[];
          late _SentenceCamera camera;
          final preferences = _DelayedPreferences();
          final original = SharedPreferencesStorePlatform.instance;
          // Initialize the cached preferences before delaying platform writes.
          await SharedPreferences.getInstance();
          SharedPreferencesStorePlatform.instance = preferences;
          addTearDown(() {
            SharedPreferencesStorePlatform.instance = original;
            if (!preferences.write.isCompleted) preferences.write.complete();
          });
          await tester.runAsync(SignSuggestions.load);
          await tester.pumpWidget(
            MaterialApp(
              theme: makeTheme(dark: false, highContrast: false),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(scale)),
                child: child!,
              ),
              home: AppScope(
                state: state,
                child: LiveCameraScreen(
                  cameraFactory: ({required front}) => camera = _SentenceCamera(),
                  ticketLoader: () async => 'fake-ticket',
                  channelFactory: (_) {
                    final channel = _Channel(keepOpen: true);
                    channels.add(channel);
                    return channel;
                  },
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          await tester.tap(find.byKey(const ValueKey('camera-allow-button')));
          await tester.pumpAndSettle();
          final old = channels.single;
          await tester.pump(const Duration(seconds: 3));
          camera.sendFrame();
          old.result('B', [
            {'label': 'B', 'score': .9},
          ]);
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 3200));
          await tester.pumpAndSettle();
          final candidate = find.byKey(const ValueKey('camera-candidate-B'));
          final staleChoice = tester.widget<ActionChip>(candidate).onPressed!;
          if (settings) {
            await tester.tap(find.byTooltip('Cài đặt nhận diện'));
            await tester.pumpAndSettle();
            final letters = find.descendant(
              of: find.byKey(const ValueKey('camera-settings-mode')),
              matching: find.text('Chữ cái'),
            );
            await tester.ensureVisible(letters);
            await tester.pumpAndSettle();
            await tester.tap(letters);
            await tester.pumpAndSettle();
            final save = find.byKey(const ValueKey('camera-settings-save'));
            await tester.ensureVisible(save);
            await tester.tap(save);
            await tester.pumpAndSettle();
            await tester.pump(const Duration(milliseconds: 300));
            await tester.pumpAndSettle();
          }
          expect(
            find.byKey(const ValueKey('camera-mode-trigger')),
            findsNothing,
          );
          expect(candidate, findsNothing);
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 20)),
          );
          await tester.pumpAndSettle();
          expect(preferences.waiting, isTrue);
          expect(preferences.write.isCompleted, isFalse);
          staleChoice();
          old.result('xin chào', [
            {'label': 'xin chào', 'score': .9},
          ]);
          await tester.pumpAndSettle();
          final late = find.byKey(const ValueKey('camera-candidate-xin chào'));
          if (late.evaluate().isNotEmpty) {
            await tester.ensureVisible(late);
            await tester.tap(late);
            await tester.pumpAndSettle();
          }
          expect(state.sentence, isEmpty);
          expect(late, findsNothing);
          expect(channels, hasLength(1));
          preferences.write.complete();
          await tester.pumpAndSettle();
          expect(channels, hasLength(2));
          await tester.pump(const Duration(seconds: 3));
          channels.last.result('A', [
            {'label': 'A', 'score': .9},
          ]);
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 3200));
          await tester.pumpAndSettle();
          final fresh = find.byKey(const ValueKey('camera-candidate-A'));
          await tester.ensureVisible(fresh);
          await tester.pumpAndSettle();
          await tester.tap(fresh);
          await tester.pumpAndSettle();
          expect(state.sentence, ['A']);
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox());
          await tester.pumpAndSettle();
          for (final channel in channels) {
            await channel.incoming.close();
          }
        },
      );
    }
    testWidgets(
      '360x780 scale $scale binds candidates and edits translated sentence',
      (tester) async {
        tester.view.physicalSize = const Size(360, 780);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        late _Channel channel;
        final camera = _SentenceCamera();
        final state = AppState();
        addTearDown(state.dispose);
        final requests = <Completer<String>>[];
        await tester.runAsync(SignSuggestions.load);
        await tester.pumpWidget(
          MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(scale)),
              child: child!,
            ),
            home: AppScope(
              state: state,
              child: LiveCameraScreen(
                cameraFactory: ({required front}) => camera,
                ticketLoader: () async => 'fake-ticket',
                channelFactory: (_) => channel = _Channel(),
                translateSentence: (words, from, to) {
                  expect(words, isNotEmpty);
                  expect(from, 'vi');
                  expect(to, 'vi');
                  final request = Completer<String>();
                  requests.add(request);
                  return request.future;
                },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey('camera-allow-button')));
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 3));
        camera.sendFrame();
        channel.result('A', [
          {'label': 'A', 'score': .8},
          {'label': 'cảm ơn', 'score': .1},
          {'label': 'C', 'score': .06},
          {'label': 'D', 'score': .04},
        ]);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 3200));
        await tester.pumpAndSettle();
        final candidate = find.byKey(const ValueKey('camera-candidate-cảm ơn'));
        await tester.ensureVisible(candidate);
        await tester.pumpAndSettle();
        expect(find.text('cảm ơn · 10%'), findsOneWidget);
        final staleChoice = tester.widget<ActionChip>(candidate).onPressed!;
        expect(
          find.byKey(const ValueKey('camera-other-candidates')),
          findsOneWidget,
        );
        // A tracking-only frame with unrelated scores must never replace A's shortlist.
        channel.result(null, [
          {'label': 'wrong', 'score': .99},
        ]);
        await tester.pumpAndSettle();
        expect(find.textContaining('wrong ·'), findsNothing);
        await tester.tap(candidate);
        await tester.pumpAndSettle();
        expect(state.sentence, ['cảm ơn']);
        expect(
          find.byKey(const ValueKey('camera-candidate-cảm ơn')),
          findsNothing,
        );
        // Let the suggestions asset load outside the simulated camera clock.
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 100)),
        );
        // A different confirmation without scores cannot inherit the prior shortlist.
        await tester.pump(const Duration(seconds: 3));
        camera.sendFrame();
        channel.result('E');
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 3200));
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey('camera-candidate-E')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey('camera-candidate-A')), findsNothing);
        staleChoice();
        expect(state.sentence, ['cảm ơn']);
        final suggestions = find.byKey(const ValueKey('camera-suggestions'));
        final suggestion = find
            .descendant(of: suggestions, matching: find.byType(ActionChip))
            .first;
        await tester.ensureVisible(suggestion);
        await tester.pumpAndSettle();
        await tester.tap(suggestion);
        await tester.pumpAndSettle();
        expect(state.sentence.length, 2);
        final translate = find.byKey(const ValueKey('camera-translate'));
        await tester.ensureVisible(translate);
        await tester.pumpAndSettle();
        await tester.tap(translate);
        await tester.pumpAndSettle();
        expect(find.text('Quyền riêng tư khi dịch câu'), findsOneWidget);
        expect(requests, isEmpty);
        await tester.tap(find.text('Hủy'));
        await tester.pumpAndSettle();
        expect(requests, isEmpty);
        await tester.tap(translate);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Tiếp tục'));
        await tester.pumpAndSettle();
        expect(requests.length, 1);
        expect(find.text('Đang dịch…'), findsOneWidget);
        // External AppState edits also invalidate in-flight translations immediately.
        state.addWord('mới');
        requests[0].complete('STALE');
        await tester.pumpAndSettle();
        expect(find.text('STALE'), findsNothing);
        await tester.ensureVisible(translate);
        await tester.pumpAndSettle();
        await tester.tap(translate);
        await tester.pumpAndSettle();
        expect(find.text('Quyền riêng tư khi dịch câu'), findsNothing);
        requests[1].complete('Câu dịch mới.');
        await tester.pumpAndSettle();
        expect(find.text('Câu dịch mới.'), findsOneWidget);
        final staleSpeak = tester
            .widget<FilledButton>(
              find.ancestor(
                of: find.text('Phát giọng nói'),
                matching: find.byType(FilledButton),
              ),
            )
            .onPressed!;
        final before = calls.where((call) => call.method == 'stop').length;
        state.addWord('khác');
        staleSpeak();
        await tester.pumpAndSettle();
        expect(find.text('Câu dịch mới.'), findsNothing);
        expect(
          calls.where((call) => call.method == 'stop').length,
          greaterThan(before),
        );
        expect(calls.where((call) => call.method == 'speak'), isEmpty);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
      },
    );
  }

  testWidgets(
    'active recording meets 48dp androidTapTargetGuideline and fits 360x780 for 1, 5, and 12 words',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final state = AppState();
      addTearDown(state.dispose);
      final channel = _Channel(keepOpen: true);
      final camera = _SentenceCamera();
      await tester.runAsync(SignSuggestions.load);
      final capture = GlobalKey();
      const shotDir = String.fromEnvironment('COMMUI_FIX1_SCREENSHOTS');
      if (shotDir.isNotEmpty) {
        await tester.runAsync(() async {
          final fontFile = File('C:/Windows/Fonts/segoeui.ttf').existsSync()
              ? File('C:/Windows/Fonts/segoeui.ttf')
              : File('C:/Windows/Fonts/arial.ttf');
          final font = FontLoader('Roboto')
            ..addFont(fontFile.readAsBytes().then((b) => ByteData.sublistView(b)));
          await font.load();
          final icons = FontLoader('MaterialIcons')
            ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
          await icons.load();
        });
      }

      await tester.pumpWidget(
        RepaintBoundary(
          key: capture,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: makeTheme(dark: false, highContrast: false),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            locale: const Locale('vi'),
            home: AppScope(
              state: state,
              child: LiveCameraScreen(
                cameraFactory: ({required front}) => camera,
                ticketLoader: () async => 'fixture-only',
                channelFactory: (_) => channel,
              ),
            ),
          ),
        ),
      );
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('camera-allow-button')));
      await tester.pumpAndSettle();

      await tester.pump(const Duration(seconds: 3));
      camera.sendFrame();
      channel.result('xin chào', [
        {'label': 'xin chào', 'score': 0.86},
        {'label': 'bạn', 'score': 0.09},
        {'label': 'khỏe', 'score': 0.03},
        {'label': 'cảm ơn', 'score': 0.02},
      ]);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 3200));
      await tester.pumpAndSettle();

      expect(find.byTooltip('Đọc tiếng Việt'), findsOneWidget);

      final words = [
        'cảm ơn',
        'xin chào',
        'bạn',
        'khỏe',
        'cảm ơn',
        'tôi',
        'rất',
        'vui',
        'được',
        'gặp',
        'mọi',
        'cảm ơn',
      ];
      for (final count in [1, 5, 12]) {
        state.update(() {
          state.sentence
            ..clear()
            ..addAll(words.take(count));
        });
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey('camera-suggestions')), findsOneWidget);
        expect(find.byKey(const ValueKey('camera-other-candidates')), findsOneWidget);
        expect(find.text('Xóa câu'), findsOneWidget);

        final resultsRect = tester.getRect(
          find.byKey(const ValueKey('camera-result-section')),
        );
        expect(
          resultsRect.bottom,
          lessThanOrEqualTo(780),
          reason: 'Expected camera + result + sentence ($count words) to fit in 360x780',
        );

        for (final finder in [
          find.byKey(const ValueKey('camera-candidate-xin chào')),
          find.byKey(const ValueKey('camera-other-candidates')),
          find.descendant(
            of: find.byKey(const ValueKey('camera-suggestions')),
            matching: find.byType(ActionChip),
          ).first,
          find.ancestor(
            of: find.text('Xóa câu'),
            matching: find.byWidgetPredicate((w) => w is TextButton),
          ),
          find.byType(InputChip).first,
        ]) {
          final size = tester.getSize(finder);
          expect(size.width, greaterThanOrEqualTo(48.0));
          expect(size.height, greaterThanOrEqualTo(48.0));
        }
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        if (shotDir.isNotEmpty && count == 5) {
          await tester.runAsync(() async {
            final boundary =
                capture.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2.0);
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            await File('$shotDir/COMMUI-after-app-recording-360.png')
                .writeAsBytes(bytes!.buffer.asUint8List());
            image.dispose();
          });
        }
      }

      // Expand overflow candidates and verify they also keep >= 48dp tap targets.
      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-other-candidates')),
      );
      await tester.tap(find.byKey(const ValueKey('camera-other-candidates')));
      await tester.pumpAndSettle();
      for (final chip in tester.elementList(find.byType(ActionChip))) {
        final size = chip.size!;
        expect(size.height, greaterThanOrEqualTo(48.0));
      }

      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
      } finally {
        semantics.dispose();
      }
    },
  );
}
