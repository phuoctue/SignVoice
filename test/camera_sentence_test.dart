import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/sign_ai/camera_sentence.dart';

import 'auth_fixtures.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'shortlist belongs only to this confirmation, including top-1 fallback',
    () {
      final first = CameraRecognition.read({
        'confirmed': 'A',
        'candidates': [
          {'label': 'B', 'score': .2},
          {'label': 'A', 'score': .8},
          {'label': 'A', 'score': .7},
          {'label': 'invalid', 'score': double.nan},
          {'label': 'invalid', 'score': 2},
        ],
      })!;
      expect(first.candidates.map((c) => c.label), ['A', 'B']);
      expect(
        CameraRecognition.read({'confirmed': null, 'candidates': []}),
        isNull,
      );
      final next = CameraRecognition.read({'confirmed': 'C', 'score': .6})!;
      expect(next.label, 'C');
      expect(next.candidates.single.label, 'C');
      expect(next.candidates.single.score, .6);
      expect(first.candidates.first.label, 'A');
      expect(
        first.sameDecision(
          CameraRecognition.read({
            'confirmed': 'A',
            'candidates': [
              {'label': 'A', 'score': .8},
              {'label': 'B', 'score': .2},
            ],
          }),
        ),
        isTrue,
      );
      expect(first.sameDecision(next), isFalse);
      expect(() => first.candidates.clear(), throwsUnsupportedError);
      expect(
        CameraRecognition.read({'confirmed': 'D'})!.candidates.single.score,
        isNull,
      );
    },
  );

  test('rank fresh suggestions but always prefer a confirmed decision', () {
    final tentative = CameraRecognition.read({
      'confirmed': null,
      'status': 'tracking',
      'candidates': [
        {'label': 'B', 'score': .3},
        {'label': 'A', 'score': .5},
        {'label': 'A', 'score': .4},
        {'label': 'invalid', 'score': -1},
        {'label': 'D', 'score': .1},
        {'label': 'C', 'score': .2},
      ],
    })!;
    expect(tentative.confirmed, isNull);
    expect(tentative.candidates.map((c) => c.label), ['A', 'B', 'C']);
    final weaker = CameraRecognition.read({
      'candidates': [
        {'label': 'C', 'score': .4},
      ],
    })!;
    expect(tentative.preferredOver(weaker), isTrue);
    expect(weaker.preferredOver(tentative), isFalse);
    final confirmed = CameraRecognition.read({
      'confirmed': 'B',
      'candidates': [
        {'label': 'A', 'score': .5},
        {'label': 'B', 'score': .3},
      ],
    })!;
    expect(confirmed.label, 'B');
    expect(confirmed.preferredOver(tentative), isTrue);
    expect(tentative.preferredOver(confirmed), isFalse);
  });

  test(
    'suggestions use only the last word, with no empty or unknown defaults',
    () {
      final suggestions = SignSuggestions([
        ['tôi', 'muốn', 'ăn'],
        ['tôi', 'muốn', 'ăn'],
        ['bạn', 'muốn', 'đi'],
        ['tôi', 'muốn', 'ngủ'],
      ]);
      expect(suggestions.next([]), isEmpty);
      expect(suggestions.next([' TÔI ', 'MUỐN']), ['ăn', 'ngủ', 'đi']);
      expect(suggestions.next(['muốn']).first, 'ăn');
      expect(
        suggestions.next(['bạn', 'muốn']),
        suggestions.next(['tôi', 'muốn']),
      );
      expect(
        SignSuggestions([
          for (var i = 0; i < 15; i++) ['muốn', '$i'],
        ]).next(['muốn']),
        hasLength(8),
      );
      expect(
        SignSuggestions([List.generate(15, (i) => '$i')])
            .next(['unknown'])
            .length,
        0,
      );
    },
  );

  test('bundled corpus is unchanged from website and can be loaded', () async {
    expect(
      File('assets/sign_ai/sign-sentences.json').readAsBytesSync(),
      File('apps/website/lib/sign-sentences.json').readAsBytesSync(),
    );
    final suggestions = await SignSuggestions.load();
    expect(suggestions.sentences, isNotEmpty);
    expect(suggestions.next([]), isEmpty);
  });

  test('translation sends authenticated words and languages only', () async {
    final tokens = MemoryTokenStore();
    await tokens.saveTokens(
      accessToken: 'test-access',
      refreshToken: 'test-refresh',
    );
    final api = ApiClient(
      tokenStorage: tokens,
      client: MockClient((request) async {
        expect(request.url.path, '/api/v1/sign-translate');
        expect(request.method, 'POST');
        expect(request.headers['Authorization'], 'Bearer test-access');
        expect(jsonDecode(request.body), {
          'words': ['tôi', 'ăn'],
          'from': 'vi',
          'to': 'en',
        });
        return http.Response(
          jsonEncode({
            'success': true,
            'data': {'text': 'I eat.'},
          }),
          200,
        );
      }),
    );
    addTearDown(api.dispose);
    final state = CameraSentenceTranslation(
      SignSentenceTranslator(api: api).translate,
    );
    addTearDown(state.dispose);
    state.setInput(['tôi', 'ăn'], to: 'en');
    final pending = state.run();
    expect(state.busy, isTrue);
    await pending;
    expect(state.text, 'I eat.');
    expect(state.words, ['tôi', 'ăn']);
    expect(state.busy, isFalse);
  });

  test('503 keeps words and allows retry', () async {
    var calls = 0;
    final api = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient((_) async {
        calls++;
        return http.Response('{"error":{"message":"unavailable"}}', 503);
      }),
    );
    addTearDown(api.dispose);
    final state = CameraSentenceTranslation(
      SignSentenceTranslator(api: api).translate,
    );
    addTearDown(state.dispose);
    state.setInput(['tôi']);
    await state.run();
    expect(state.words, ['tôi']);
    expect(state.text, isNull);
    expect(state.error, isNotNull);
    expect(state.busy, isFalse);
    await state.run();
    expect(calls, 2);
  });

  test('timeout keeps original words and exits loading', () async {
    final state = CameraSentenceTranslation(
      (_, _, _) async => throw TimeoutException('deadline'),
    );
    addTearDown(state.dispose);
    state.setInput(['bạn']);
    await state.run();
    expect(state.words, ['bạn']);
    expect(state.busy, isFalse);
    expect(state.error, isNotNull);
  });

  test(
    'empty, oversized and duplicate requests do not call translator',
    () async {
      var calls = 0;
      final pending = Completer<String>();
      final state = CameraSentenceTranslation((_, _, _) {
        calls++;
        return pending.future;
      });
      addTearDown(state.dispose);
      await state.run();
      state.setInput(List.filled(41, 'từ'));
      await state.run();
      expect(calls, 0);
      state.setInput(['từ']);
      final active = state.run();
      await state.run();
      expect(calls, 1);
      pending.complete('Câu.');
      await active;
    },
  );

  test(
    'edits, clear, language changes and disposal reject stale completion',
    () async {
      final requests = <Completer<String>>[];
      final state = CameraSentenceTranslation((_, _, _) {
        final request = Completer<String>();
        requests.add(request);
        return request.future;
      });
      state.setInput(['A']);
      final a = state.run();
      state.setInput(['B']);
      final b = state.run();
      requests[0].complete('stale A');
      await a;
      expect(state.text, isNull);
      expect(state.busy, isTrue);
      requests[1].complete('fresh B');
      await b;
      expect(state.text, 'fresh B');
      state.setInput(['B'], to: 'en');
      expect(state.text, isNull);
      final c = state.run();
      state.setInput([]);
      requests[2].completeError(TimeoutException('old error'));
      await c;
      expect(state.error, isNull);
      expect(state.words, isEmpty);
      state.setInput(['C']);
      final d = state.run();
      state.dispose();
      requests[3].complete('disposed');
      await d;
    },
  );
}
