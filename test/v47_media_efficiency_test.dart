import 'dart:convert';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/widgets/ui.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'quiz_video_controls_test.dart' show QuizPlayer;
import 'auth_fixtures.dart' show MemoryTokenStore;

void main() {
  test('page titles retain the theme font', () {
    for (final dark in [false, true]) {
      final theme = makeTheme(dark: dark, highContrast: false);
      expect(
        theme.appBarTheme.titleTextStyle!.fontFamily,
        theme.textTheme.titleLarge!.fontFamily,
      );
    }
  });
  testWidgets('CTA text inherits the app font', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(fontFamily: 'AppFont'),
        home: Scaffold(body: AppButton('Tiếp tục', onPressed: () {})),
      ),
    );
    expect(
      DefaultTextStyle.of(tester.element(find.text('Tiếp tục')))
          .style
          .fontFamily,
      'AppFont',
    );
  });
  testWidgets('inline photos reuse bytes and bound decode size across rebuilds', (
    tester,
  ) async {
    const photo =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7X8AAAAASUVORK5CYII=';
    late StateSetter update;
    await tester.pumpWidget(
      MaterialApp(
        home: StatefulBuilder(
          builder: (context, setState) {
            update = setState;
            return SignPhoto(
              photo,
              width: 80,
              height: 80,
              key: const ValueKey('photo'),
            );
          },
        ),
      ),
    );
    final before = tester.widget<Image>(find.byType(Image)).image;
    expect(before, isA<ResizeImage>());
    expect(
      (before as ResizeImage).width,
      (80 * tester.view.devicePixelRatio).ceil(),
    );
    update(() {});
    await tester.pump();
    expect(tester.widget<Image>(find.byType(Image)).image, before);
  });

  for (final orb in [false, true]) {
    testWidgets('reduced motion stops ${orb ? 'orb' : 'waveform'} ticks', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: const MediaQueryData(disableAnimations: true),
            child: orb
                ? const PulseOrb(
                    icon: Icons.school,
                    color: Colors.blue,
                    animate: true,
                  )
                : const Waveform(),
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 1));
      expect(tester.binding.transientCallbackCount, 0);
    });
  }

  testWidgets('lesson video stays paused when its route is covered', (
    tester,
  ) async {
    final previous = VideoPlayerPlatform.instance;
    final fake = QuizPlayer();
    VideoPlayerPlatform.instance = fake;
    addTearDown(() => VideoPlayerPlatform.instance = previous);
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: LearningWordContent(
              {
                '_id': 'sample',
                'word': 'Sample',
                'videoUrl': 'https://example.com/v47.mp4',
              },
              showMeaning: false,
              pauseVideo: true,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xem video ký hiệu'));
    await tester.pumpAndSettle();
    expect(fake.playing, isEmpty);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  test('large catalog JSON preserves Unicode', () async {
    final items = List.generate(3600, (i) => {'word': 'Ký hiệu $i'});
    final client = ApiClient(
      client: MockClient(
        (_) async => http.Response(
          jsonEncode({'data': items}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        ),
      ),
    );
    addTearDown(client.dispose);
    final result = await client.get('/learning/topics', requiresAuth: false);
    expect(result['data'], items);
  });

  test(
    'large error JSON retains the server code after isolate parsing',
    () async {
      final client = ApiClient(
        client: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'error': {'message': 'Thử lại sau', 'code': 'CATALOG_BUSY'},
              'padding': List.filled(70000, 'x').join(),
            }),
            429,
            headers: {'content-type': 'application/json; charset=utf-8'},
          ),
        ),
      );
      addTearDown(client.dispose);
      await expectLater(
        client.get('/learning/topics', requiresAuth: false),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'CATALOG_BUSY')
              .having((e) => e.message, 'message', 'Thử lại sau'),
        ),
      );
    },
  );

  test(
    'a session change during large error parsing cannot expire the new guest',
    () async {
      late ApiClient client;
      client = ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient((_) async {
          Timer.run(() {
            client.beginAuthentication();
          });
          return http.Response(
            jsonEncode({
              'error': {'message': 'Expired', 'code': 'GUEST_TRIAL_EXPIRED'},
              'padding': List.filled(70000, 'x').join(),
            }),
            403,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );
      addTearDown(client.dispose);
      await expectLater(
        client.get('/learning/topics'),
        throwsA(
          isA<ApiException>().having((e) => e.code, 'code', 'SESSION_CHANGED'),
        ),
      );
      expect(client.guestTrialExpired.value, 0);
    },
  );
}
