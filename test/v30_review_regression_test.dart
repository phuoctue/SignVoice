import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';
import 'package:sign_voice/features/learning/sentence_widgets.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'auth_fixtures.dart';
import 'sentence_fixtures.dart';
import 'sign_video_dialog_test.dart' show FakeSignPlayer;

class DelayedSentencePlayer extends FakeSignPlayer {
  @override
  Stream<VideoEvent> videoEventsFor(int id) {
    final stream = StreamController<VideoEvent>();
    streams[id] = stream;
    return stream.stream;
  }
}

void main() {
  Future<void> mountTopic(
    WidgetTester tester,
    FakeSentenceService sentences,
    SentenceTopicLearningService learning, {
    bool sentenceRoute = false,
    double scale = 1,
    ThemeMode theme = ThemeMode.light,
  }) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(1024, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..fontScale = scale
      ..themeMode = theme;
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        initialScreen: sentenceRoute
            ? topicSentencesRoute(kSentenceTopicId)
            : '/learn/topic/$kSentenceTopicId',
        learningService: learning,
        adminService: SentenceTopicAdminService(),
        sentenceService: sentences,
      ),
    );
    await tester.pumpAndSettle();
  }

  for (final threshold in [0.0, .5, 1.0]) {
    testWidgets('meter preserves server threshold $threshold', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: CameraScoreThresholdMeter(
              threshold: threshold,
              score: .97,
              isRetry: true,
            ),
          ),
        ),
      );
      final pct = (threshold * 100).round();
      expect(find.text('Đạt từ $pct%'), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp('mốc đạt $pct phần trăm')),
        findsOneWidget,
      );
      if (threshold == 1) {
        expect(find.text('Còn thiếu 3% để chạm mốc 100%'), findsOneWidget);
      }
      expect(tester.takeException(), isNull);
    });
  }

  for (final leftTopic in [false, true]) {
    testWidgets(
      'published sentences remain reachable unenrolled, left=$leftTopic',
      (tester) async {
        final learning = SentenceTopicLearningService(isEnrolled: leftTopic);
        // Leaving a topic retains the server's word progress and sentence unlocks.
        if (leftTopic) learning.enrolled = false;
        final sentences = FakeSentenceService();
        await mountTopic(tester, sentences, learning);
        expect(sentences.summaryCalls, greaterThan(0));
        final cta = find.byKey(const ValueKey('topic-sentence-cta'));
        await tester.ensureVisible(cta);
        await tester.tap(cta);
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey('sentence-watch-question')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('sentence-unit-row-2')),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('unenrolled topic with no published sentences hides card', (
    tester,
  ) async {
    final sentences = FakeSentenceService(emptyPublished: true);
    await mountTopic(
      tester,
      sentences,
      SentenceTopicLearningService(isEnrolled: false),
    );
    expect(sentences.summaryCalls, greaterThan(0));
    expect(find.byKey(const ValueKey('topic-sentence-card')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  for (final theme in [ThemeMode.light, ThemeMode.dark]) {
    testWidgets('tablet sentence sidebar fits 200 percent text in $theme', (
      tester,
    ) async {
      await mountTopic(
        tester,
        FakeSentenceService(),
        SentenceTopicLearningService(),
        sentenceRoute: true,
        scale: 2,
        theme: theme,
      );
      expect(find.text('0/3 câu đã hiểu'), findsOneWidget);
      expect(find.text('0%'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'late video initialization stays paused until explicit foreground play',
    (tester) async {
      final original = VideoPlayerPlatform.instance;
      final player = DelayedSentencePlayer();
      VideoPlayerPlatform.instance = player;
      addTearDown(() => VideoPlayerPlatform.instance = original);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      addTearDown(
        () => tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        ),
      );
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: SentenceVideoPlayer(
                videoUrl: 'https://example.com/clip.mp4',
                title: 'Sentence',
              ),
            ),
          ),
        ),
      );
      final play = find.byKey(const ValueKey('sentence-video-play-btn'));
      await tester.tap(play);
      for (var i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 10));
      }
      expect(player.streams, hasLength(1));
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      player.streams[1]!.add(
        VideoEvent(
          eventType: VideoEventType.initialized,
          duration: const Duration(seconds: 2),
          size: const Size(1080, 1920),
        ),
      );
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 10));
      }
      expect(player.playing, isEmpty);
      await tester.tap(play);
      await tester.pump();
      expect(player.playing, isEmpty);
      await tester.tap(find.byKey(const ValueKey('sentence-replay-btn')));
      await tester.pump();
      expect(player.playing, isEmpty);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      expect(player.playing, isEmpty, reason: 'Resume never auto-plays');
      await tester.tap(play);
      await tester.pump();
      expect(player.playing, isNotEmpty);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(player.disposed, contains(1));
      expect(player.streams[1]!.isClosed, isTrue);
      expect(tester.takeException(), isNull);
    },
  );
}
