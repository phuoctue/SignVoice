import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/sentence_widgets.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';
import 'package:sign_voice/widgets/sign_video_surface.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'auth_fixtures.dart';
import 'sentence_fixtures.dart';
import 'sign_video_dialog_test.dart' show FakeSignPlayer;
import 'v47_learning_performance_test.dart' show loadV47Fonts;

const _writeScreenshots = bool.fromEnvironment('WRITE_N5_SCREENSHOTS');
const _outputDir = r'E:\WorkSpace\SignVoice\Image';

Future<void> _captureBoundary(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String filename,
) async {
  if (!_writeScreenshots) return;
  await tester.runAsync(() async {
    final dir = Directory(_outputDir);
    if (!dir.existsSync()) dir.createSync(recursive: true);
    final boundary =
        boundaryKey.currentContext!.findRenderObject()!
            as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2.0);
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    if (byteData == null) return;
    final file = File('$_outputDir${Platform.pathSeparator}$filename');
    await file.writeAsBytes(byteData.buffer.asUint8List(), flush: true);
  });
}

class _ControllableVideoPlatform extends FakeSignPlayer {
  Object? createError;
  Object? playError;
  Object? streamInitError;

  @override
  Future<int?> createWithOptions(VideoCreationOptions options) async {
    if (createError != null) throw createError!;
    return super.createWithOptions(options);
  }

  @override
  Stream<VideoEvent> videoEventsFor(int playerId) {
    if (streamInitError != null) {
      final stream = StreamController<VideoEvent>();
      streams[playerId] = stream;
      scheduleMicrotask(() => stream.addError(streamInitError!));
      return stream.stream;
    }
    return super.videoEventsFor(playerId);
  }

  @override
  Future<void> play(int playerId) async {
    if (playError != null) throw playError!;
    await super.play(playerId);
  }

  void emitRuntimeError(int playerId, String message) {
    streams[playerId]?.addError(
      PlatformException(code: 'VideoError', message: message),
    );
  }
}

class _TestVideoSentenceService extends FakeSentenceService {
  @override
  Future<TopicSentencesData> listTopicSentences(String topicId) async {
    final data = await super.listTopicSentences(topicId);
    return TopicSentencesData(
      units: [
        for (final u in data.units)
          SentenceUnitItem(
            id: u.id,
            topicId: u.topicId,
            order: u.order,
            title: u.title,
            type: u.type,
            contentVersion: u.contentVersion,
            locked: u.locked,
            lockReason: u.lockReason,
            unlock: u.unlock,
            availableExerciseTypes: u.availableExerciseTypes,
            progress: u.progress,
            videoUrl: u.videoUrl == null
                ? null
                : 'https://example.com/sentence-${u.order}.mp4',
            attribution: u.attribution,
            source: u.source,
            reviewStatus: u.reviewStatus,
            license: u.license,
          ),
      ],
      summary: data.summary,
    );
  }

  @override
  Future<SentenceExerciseData> startExercise(
    String unitId,
    SentenceExerciseType type,
  ) async {
    final ex = await super.startExercise(unitId, type);
    return SentenceExerciseData(
      exerciseId: ex.exerciseId,
      unitId: ex.unitId,
      contentVersion: ex.contentVersion,
      type: ex.type,
      videoUrl: 'https://example.com/sentence-ex.mp4',
      options: ex.options,
      expiresAt: ex.expiresAt,
    );
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<GlobalKey> mountApp(
    WidgetTester tester, {
    required String screen,
    required FakeSentenceService sentenceService,
    Size size = const Size(390, 844),
    ThemeMode themeMode = ThemeMode.light,
    double fontScale = 1.0,
  }) async {
    if (_writeScreenshots) {
      await tester.runAsync(loadV47Fonts);
    }
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..themeMode = themeMode
      ..fontScale = fontScale;
    addTearDown(state.dispose);

    final boundaryKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundaryKey,
        child: SignVoiceApp(
          auth: auth,
          state: state,
          initialScreen: screen,
          learningService: SentenceTopicLearningService(),
          adminService: SentenceTopicAdminService(),
          sentenceService: sentenceService,
        ),
      ),
    );
    await tester.pumpAndSettle();
    return boundaryKey;
  }

  testWidgets(
    'N5 SentenceVideoPlayer keeps network/decode/play errors visible and recovers on retry',
    (tester) async {
      final previous = VideoPlayerPlatform.instance;
      final fake = _ControllableVideoPlatform();
      VideoPlayerPlatform.instance = fake;
      addTearDown(() => VideoPlayerPlatform.instance = previous);
      final semantics = tester.ensureSemantics();
      try {
        // 1. Network error -> visible alert + retry button, stays visible when retry still fails
        fake.createError = const SocketException('Network unreachable');
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: SentenceVideoPlayer(
                  videoUrl: 'https://example.com/sentence-1.mp4',
                  title: 'Bài học câu 1',
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(const ValueKey('sentence-video-play-btn')));
        await tester.pumpAndSettle();
        final errFinder = find.byKey(const ValueKey('sentence-video-error'));
        expect(errFinder, findsOneWidget);
        expect(
          find.descendant(of: errFinder, matching: find.textContaining('kết nối mạng')),
          findsOneWidget,
        );
        final retryFinder = find.byKey(const ValueKey('sentence-video-retry-btn'));
        expect(retryFinder, findsOneWidget);
        expect(tester.getSize(retryFinder).height, greaterThanOrEqualTo(48));

        // Retry while still offline keeps error visible
        await tester.tap(retryFinder);
        await tester.pumpAndSettle();
        expect(errFinder, findsOneWidget);
        expect(
          find.descendant(of: errFinder, matching: find.textContaining('kết nối mạng')),
          findsOneWidget,
        );

        // 2. Decode error during initialization
        fake.createError = null;
        fake.streamInitError = PlatformException(
          code: 'VideoError',
          message: 'MediaCodec decode failed',
        );
        await tester.tap(retryFinder);
        await tester.pumpAndSettle();
        expect(errFinder, findsOneWidget);
        expect(
          find.descendant(of: errFinder, matching: find.textContaining('giải mã')),
          findsOneWidget,
        );

        // 3. Play rejection error
        fake.streamInitError = null;
        fake.playError = PlatformException(
          code: 'play_failed',
          message: 'Playback rejected',
        );
        await tester.tap(retryFinder);
        await tester.pumpAndSettle();
        expect(errFinder, findsOneWidget);
        expect(
          find.descendant(
            of: errFinder,
            matching: find.textContaining('Không phát được video ký hiệu'),
          ),
          findsOneWidget,
        );

        // 4. Recovery when network/playback returns
        fake.playError = null;
        await tester.tap(retryFinder);
        await tester.pumpAndSettle();
        expect(errFinder, findsNothing);
        expect(find.byType(SignVideoSurface), findsOneWidget);
        expect(fake.playing, isNotEmpty);

        // 5. Mid-playback runtime decode error surfaces alert + retry and recovers again
        fake.emitRuntimeError(fake.nextId, 'MediaCodec decode dropped');
        await tester.pumpAndSettle();
        expect(errFinder, findsOneWidget);
        expect(retryFinder, findsOneWidget);

        final beforeCount = fake.openedUrls.length;
        await tester.tap(retryFinder);
        await tester.pumpAndSettle();
        expect(fake.openedUrls.length, greaterThan(beforeCount));
        expect(errFinder, findsNothing);
        expect(find.byType(SignVideoSurface), findsOneWidget);

        await tester.pumpWidget(const SizedBox.shrink());
        expect(tester.takeException(), isNull);
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'N5 LearningWordContent keeps video errors visible, retries cleanly, and hides answer from TalkBack in quiz mode',
    (tester) async {
      final previous = VideoPlayerPlatform.instance;
      final fake = _ControllableVideoPlatform();
      VideoPlayerPlatform.instance = fake;
      addTearDown(() => VideoPlayerPlatform.instance = previous);
      final semantics = tester.ensureSemantics();
      try {
        fake.createError = const SocketException('Offline');
        const secretAnswer = 'Xin chào bí mật';
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: LearningWordContent(
                  {
                    '_id': 'w1',
                    'word': secretAnswer,
                    'videoUrl': 'https://example.com/word-1.mp4',
                    'imageUrls': [
                      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7X8AAAAASUVORK5CYII=',
                      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7X8AAAAASUVORK5CYII=',
                    ],
                  },
                  showMeaning: false,
                  hideQuizLabels: true,
                  quizControls: true,
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Verify TalkBack semantics never expose the hidden answer before submit
        expect(
          find.bySemanticsLabel(RegExp(secretAnswer)),
          findsNothing,
          reason: 'Quiz photo/video semantics must never leak the answer word',
        );

        // Trigger network failure -> error + retry button appear
        await tester.tap(find.text('Xem video ký hiệu'));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('learning-video-error')), findsOneWidget);
        final retryBtn = find.byKey(const ValueKey('learning-video-retry-btn'));
        expect(retryBtn, findsOneWidget);
        expect(tester.getSize(retryBtn).height, greaterThanOrEqualTo(48));
        expect(find.bySemanticsLabel(RegExp(secretAnswer)), findsNothing);

        // Recover on retry
        fake.createError = null;
        await tester.tap(retryBtn);
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('learning-video-error')), findsNothing);
        expect(find.byType(SignVideoSurface), findsOneWidget);
        expect(find.bySemanticsLabel(RegExp(secretAnswer)), findsNothing);

        await tester.pumpWidget(const SizedBox.shrink());
        expect(tester.takeException(), isNull);
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'N5 SentenceUnitScreen passes TalkBack guidelines, 390px/200% layout, no-answer-leak, and captures screenshots',
    (tester) async {
      final previous = VideoPlayerPlatform.instance;
      final fake = _ControllableVideoPlatform()
        ..createError = const SocketException('Offline');
      VideoPlayerPlatform.instance = fake;
      addTearDown(() => VideoPlayerPlatform.instance = previous);
      final semantics = tester.ensureSemantics();
      try {
        // Light & Dark 390px video error state (no answer leak before submit)
        for (final (mode, suffix) in [
          (ThemeMode.light, 'light'),
          (ThemeMode.dark, 'dark'),
        ]) {
          final key = await mountApp(
            tester,
            screen: topicSentencesRoute(kSentenceTopicId),
            sentenceService: _TestVideoSentenceService(),
            size: const Size(390, 844),
            themeMode: mode,
          );
          expect(find.text(kUnit1Gloss), findsNothing);
          expect(
            find.bySemanticsLabel(RegExp(RegExp.escape(kUnit1Gloss))),
            findsNothing,
          );

          await tester.ensureVisible(
            find.byKey(const ValueKey('sentence-video-play-btn')),
          );
          await tester.tap(find.byKey(const ValueKey('sentence-video-play-btn')));
          await tester.pumpAndSettle();

          expect(find.byKey(const ValueKey('sentence-video-error')), findsOneWidget);
          expect(
            find.byKey(const ValueKey('sentence-video-retry-btn')),
            findsOneWidget,
          );
          expect(tester.takeException(), isNull);

          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await _captureBoundary(
            tester,
            key,
            'N5-flutter-sentence-video-error-390-$suffix.png',
          );
        }

        // 390px at 200% text scale: video error + watch question (light)
        {
          final key = await mountApp(
            tester,
            screen: topicSentencesRoute(kSentenceTopicId),
            sentenceService: _TestVideoSentenceService(),
            size: const Size(390, 844),
            themeMode: ThemeMode.light,
            fontScale: 2.0,
          );
          await tester.ensureVisible(
            find.byKey(const ValueKey('sentence-video-play-btn')),
          );
          await tester.tap(find.byKey(const ValueKey('sentence-video-play-btn')));
          await tester.pumpAndSettle();
          expect(find.byKey(const ValueKey('sentence-video-error')), findsOneWidget);
          expect(tester.takeException(), isNull);
          await _captureBoundary(
            tester,
            key,
            'N5-flutter-sentence-200pct-390-light.png',
          );
        }

        // 390px at 200% text scale: ARRANGE_SIGNS mode (dark) + TalkBack announcements
        {
          final key = await mountApp(
            tester,
            screen: topicSentencesRoute(kSentenceTopicId),
            sentenceService: _TestVideoSentenceService(),
            size: const Size(390, 844),
            themeMode: ThemeMode.dark,
            fontScale: 2.0,
          );
          await tester.tap(
            find.byKey(const ValueKey('sentence-mobile-list-toggle')),
          );
          await tester.pumpAndSettle();
          await tester.tap(find.byKey(const ValueKey('sentence-unit-row-2')));
          await tester.pumpAndSettle();
          await tester.ensureVisible(
            find.byKey(const ValueKey('sentence-mode-ARRANGE_SIGNS')),
          );
          await tester.tap(
            find.byKey(const ValueKey('sentence-mode-ARRANGE_SIGNS')),
          );
          await tester.pumpAndSettle();
          await tester.ensureVisible(
            find.byKey(const ValueKey('sentence-bank-$kArrangeEntry1Id')),
          );
          await tester.tap(
            find.byKey(const ValueKey('sentence-bank-$kArrangeEntry1Id')),
          );
          await tester.pumpAndSettle();
          await tester.ensureVisible(
            find.byKey(const ValueKey('sentence-bank-$kArrangeEntry2Id')),
          );
          await tester.tap(
            find.byKey(const ValueKey('sentence-bank-$kArrangeEntry2Id')),
          );
          await tester.pumpAndSettle();
          await tester.ensureVisible(
            find.byKey(const ValueKey('sentence-arranged-0')),
          );
          await tester.pumpAndSettle();
          expect(
            find.byKey(const ValueKey('sentence-arrange-question')),
            findsOneWidget,
          );
          expect(tester.takeException(), isNull);
          await _captureBoundary(
            tester,
            key,
            'N5-flutter-arrange-200pct-390-dark.png',
          );
        }
      } finally {
        semantics.dispose();
      }
    },
  );
}
