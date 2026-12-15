import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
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

import 'media_permissions_test.dart' show FakeCamera;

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
    SharedPreferences.setMockInitialValues({'sign_camera_guide_seen': true});
    calls.clear();
    binding.defaultBinaryMessenger.setMockMethodCallHandler(tts, (call) async {
      calls.add(call);
      return call.method == 'isLanguageAvailable' ? true : 1;
    });
  });
  tearDown(
    () => binding.defaultBinaryMessenger.setMockMethodCallHandler(tts, null),
  );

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
    for (final settings in [false, true]) {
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
                  cameraFactory: ({required front}) => FakeCamera(() async {}),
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
          old.result('B', [
            {'label': 'B', 'score': .9},
          ]);
          await tester.pumpAndSettle();
          final candidate = find.byKey(const ValueKey('camera-candidate-B'));
          final staleChoice = tester.widget<ActionChip>(candidate).onPressed!;
          if (settings) {
            await tester.tap(find.byTooltip('Cài đặt nhận diện'));
            await tester.pumpAndSettle();
            await tester.tap(find.byType(DropdownButtonFormField<String>).last);
            await tester.pumpAndSettle();
            await tester.tap(find.text('Chữ cái').last);
            await tester.pumpAndSettle();
            final save = find.text('Lưu');
            await tester.ensureVisible(save);
            await tester.tap(save);
            await tester.pumpAndSettle();
            await tester.pump(const Duration(milliseconds: 300));
            await tester.pumpAndSettle();
          } else {
            await tester.tap(find.byKey(const ValueKey('camera-mode-trigger')));
            await tester.pumpAndSettle();
            await tester.tap(
              find.byKey(const ValueKey('camera-mode-option-letters')),
            );
            await tester.pumpAndSettle();
          }
          expect(find.textContaining('Chữ cái'), findsOneWidget);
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
          channels.last.result('A', [
            {'label': 'A', 'score': .9},
          ]);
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
        final channel = _Channel();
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
                cameraFactory: ({required front}) => FakeCamera(() async {}),
                ticketLoader: () async => 'fake-ticket',
                channelFactory: (_) => channel,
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
        channel.result('A', [
          {'label': 'A', 'score': .8},
          {'label': 'B', 'score': .1},
          {'label': 'C', 'score': .06},
          {'label': 'D', 'score': .04},
        ]);
        await tester.pumpAndSettle();
        final candidate = find.byKey(const ValueKey('camera-candidate-B'));
        await tester.ensureVisible(candidate);
        await tester.pumpAndSettle();
        expect(find.text('B · 10%'), findsOneWidget);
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
        expect(state.sentence, ['B']);
        expect(find.byKey(const ValueKey('camera-candidate-B')), findsNothing);
        // A different confirmation without scores cannot inherit the prior shortlist.
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 850)),
        );
        channel.result('E');
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey('camera-candidate-E')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey('camera-candidate-A')), findsNothing);
        staleChoice();
        expect(state.sentence, ['B']);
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
}
