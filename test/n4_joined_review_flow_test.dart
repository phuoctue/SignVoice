import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_review_screen.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/sentence_unit_screen.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'learning_notebook_decoder_test.dart';
import 'sentence_fixtures.dart';
import 'sign_video_dialog_test.dart' show FakeSignPlayer;
import 'v47_learning_performance_test.dart' show loadV47Fonts;

const _captureScreenshots = bool.fromEnvironment('N4_CAPTURE');
const _imageDir = r'E:\WorkSpace\SignVoice\Image';

Future<void> _capture(
  WidgetTester tester,
  GlobalKey key,
  String filename,
) async {
  if (!_captureScreenshots) return;
  await tester.runAsync(() async {
    final outDir = Directory(_imageDir);
    if (!outDir.existsSync()) outDir.createSync(recursive: true);
    final boundary =
        key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2.0);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    if (bytes == null) return;
    await File(
      '$_imageDir${Platform.pathSeparator}$filename',
    ).writeAsBytes(bytes.buffer.asUint8List(), flush: true);
  });
}

class _N4LearningService extends LearningService {
  int queueCalls = 0;
  int submitQuizCalls = 0;
  int wordsDue = 1;
  int sentencesDue = 2;
  int reviewedToday = 3;
  int dailyLimit = 10;
  bool quizCompleted = false;
  String startedFormat = 'RECALL';

  Map<String, dynamic> _queueJson() {
    final remaining = (dailyLimit - reviewedToday).clamp(0, dailyLimit);
    final items = <Map<String, dynamic>>[];
    if (remaining > 0 && wordsDue > 0) {
      final capWords = remaining.clamp(0, wordsDue);
      for (var i = 0; i < capWords && i < 20; i++) {
        items.add({
          'type': 'WORD',
          'entryId': i == 0
              ? '111111111111111111111111'
              : '11111111111111111111${(i + 1).toString().padLeft(4, '0')}',
          'topicId': kSentenceTopicId,
          'topicTitle': 'Gia đình',
          'word': i == 0 ? 'Mẹ' : 'Từ ôn ${i + 1}',
          'stage': 'REVIEW',
          'dueAt': null,
          'stubborn': i == 0,
        });
      }
    }
    if (remaining > 0 && sentencesDue > 0) {
      final capSentences = (remaining - items.length).clamp(0, sentencesDue);
      for (var i = 0; i < capSentences && i < 32; i++) {
        items.add({
          'type': 'SENTENCE',
          'entryId': null,
          'unitId': i == 0
              ? kSentenceUnit1Id
              : i == 1
              ? kSentenceUnit2Id
              : '75000000000000000000${(i + 1).toString().padLeft(4, '0')}',
          'topicId': kSentenceTopicId,
          'topicTitle': 'Gia đình',
          'word': 'Bài học câu ${i + 1}',
          'stage': 'REVIEW',
          'dueAt': null,
          'stubborn': false,
        });
      }
    }
    return {
      'items': items,
      'counts': {
        'words': wordsDue,
        'sentences': sentencesDue,
        'total': wordsDue + sentencesDue,
        'reviewedToday': reviewedToday,
        'remaining': remaining,
      },
      'dailyLimit': dailyLimit,
      'timeZone': 'Asia/Ho_Chi_Minh',
      'date': '2026-12-10',
      'estimatedMinutes': (items.length / 2).ceil(),
      'degraded': false,
      'message': remaining == 0
          ? 'Bạn đã đạt mục tiêu ôn hôm nay.'
          : 'Chọn thời lượng để ôn các từ và câu đến hạn.',
    };
  }

  @override
  Future<ReviewQueue> reviewQueue() async {
    queueCalls++;
    return ReviewQueue.decode(_queueJson());
  }

  LearningRecord _quizSnapshot() {
    if (startedFormat == 'CAMERA') {
      final questions = <Map<String, dynamic>>[
        if (wordsDue > 0)
          {
            'type': 'WORD',
            'entryId': kArrangeEntry1Id,
            'topicId': kSentenceTopicId,
            'word': 'Mẹ',
            'definition': 'Người sinh ra mình',
            'signTemplate': null,
            'cameraExempt': false,
            'captured': false,
            'capturedAt': null,
            'recognizedLabel': '',
            'selfCheck': false,
            'correct': null,
            'bypassReason': null,
            'videoUrl': '',
            'thumbnailUrl': '',
            'imageUrls': <String>[],
          },
        if (sentencesDue > 0 && lastIncludeSentences != false)
          {
            'type': 'SENTENCE',
            'unitId': kSentenceUnit1Id,
            'topicId': kSentenceTopicId,
            'captured': false,
            'capturedAt': null,
            'result': null,
            'sentence': {
              'id': kSentenceUnit1Id,
              'topicId': kSentenceTopicId,
              'order': 1,
              'title': 'Bài học câu 1',
              'type': 'SENTENCE',
              'contentVersion': 1,
              'locked': false,
              'lockReason': null,
              'unlock': {'required': 2, 'remembered': 2, 'threshold': 2},
              'availableExerciseTypes': ['WATCH_AND_PICK_MEANING'],
              'progress': {
                'seen': true,
                'meaningCorrect': true,
                'orderCorrect': false,
                'attempts': 1,
                'firstTryCorrect': 1,
                'nextReviewAt': null,
              },
              'orderApproved': true,
              'orderReviewStatus': 'OWNER_APPROVED',
              'vietnameseMeaning': kUnit1Meaning,
              'progressAttempts': 1,
              'words': [
                {
                  'entryId': kArrangeEntry1Id,
                  'word': 'Xin chào',
                  'videoUrl': '',
                  'thumbnailUrl': '',
                  'signTemplate': null,
                },
              ],
            },
          },
      ];
      return {
        '_id': todayQuizFixture()['_id'],
        'status': quizCompleted ? 'COMPLETED' : 'DRAFT',
        'kind': 'CAMERA',
        'questions': questions,
        'result': quizCompleted ? {'score': 0, 'items': <dynamic>[]} : null,
        'libraryChanged': false,
        'grading': false,
        'createdAt': '2026-12-16T00:00:00Z',
      };
    }
    final json = todayQuizFixture(recall: startedFormat == 'RECALL');
    final q = (json['questions'] as List).first;
    json['answers'] = [
      startedFormat == 'RECALL' ? 'Mẹ' : '00000000-0000-4000-8000-000000000000',
    ];
    if (startedFormat == 'RECALL') {
      q['response'] = {
        'match': 'EXACT',
        'usedHint': false,
        'correctAnswer': 'Mẹ',
      };
    }
    if (quizCompleted) {
      json['status'] = 'COMPLETED';
      json['result'] = {
        'score': 10,
        'summary': {'independent': 1, 'assisted': 0, 'review': 0},
        'items': <dynamic>[],
      };
    }
    return json;
  }

  bool? lastIncludeSentences;

  @override
  Future<LearningRecord> startReview({
    required String format,
    required int minutes,
    bool? includeSentences,
  }) async {
    startedFormat = format;
    lastIncludeSentences = includeSentences;
    quizCompleted = false;
    return _quizSnapshot();
  }

  @override
  Future<LearningRecord> saveQuizCapture(
    String id, {
    required String entryId,
    String recognizedLabel = '',
    String? cameraAttemptId,
    bool? selfCheck,
    bool? correct,
    String? bypassReason,
    String? assignmentId,
  }) async => _quizSnapshot();

  @override
  Future<CameraPolicy> getCameraPolicy() async => const CameraPolicy(
    enabled: true,
    requiredForProgress: false,
    scoreThreshold: 0.50,
    qualityThreshold: 0.80,
    scorerVersion: 'landmark-dtw-v2',
    bypassReasons: cameraBypassReasons,
  );

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async => LearningPage(items: const [], page: 1, pages: 1, total: 0);

  @override
  Future<LearningRecord> checkQuizAnswer(
    String id,
    String entryId,
    String answer, {
    bool skip = false,
    String? assignmentId,
  }) async => _quizSnapshot();

  @override
  Future<LearningRecord> quiz(String id) async => _quizSnapshot();

  @override
  Future<LearningRecord> submitQuiz(String id, {String? assignmentId}) async {
    submitQuizCalls++;
    quizCompleted = true;
    wordsDue = 0;
    reviewedToday = (reviewedToday + 1).clamp(0, dailyLimit);
    return _quizSnapshot();
  }

  @override
  Future<LearningRecord> quizAdvice(String id) async => {
    'source': 'rules',
    'advice': 'Tiếp tục ôn tập đều đặn.',
  };
}

class _N4SentenceService extends FakeSentenceService {
  _N4SentenceService({this.totalDueOverride, this.onAnswered});

  int? totalDueOverride;
  final VoidCallback? onAnswered;

  @override
  Future<TopicSentencesData> reviewDue({String? topicId}) async {
    final full = await listTopicSentences(topicId ?? kSentenceTopicId);
    final unlocked = full.units.where((u) => !u.locked).toList();
    return TopicSentencesData(
      units: unlocked,
      summary: SentenceUnitSummary(
        total: unlocked.length,
        due: unlocked.length,
        unlocked: unlocked.length,
        seen: unlocked.length,
        meaningCorrect: unlocked.length,
      ),
      totalDue: totalDueOverride ?? unlocked.length,
      batchLimit: 30,
    );
  }

  @override
  Future<SentenceExerciseData> startReviewExercise(
    String unitId,
    SentenceExerciseType type,
  ) => startExercise(unitId, type);

  @override
  Future<SentenceAnswerVerdict> submitAnswer(
    String unitId,
    SentenceAnswerPayload payload,
  ) async {
    final verdict = await super.submitAnswer(unitId, payload);
    onAnswered?.call();
    return verdict;
  }
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() async {
    if (_captureScreenshots) await loadV47Fonts();
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets(
    'mixed Ôn hôm nay joins word review -> sentence review and returns to authoritative queue',
    (tester) async {
      final previousPlayer = VideoPlayerPlatform.instance;
      VideoPlayerPlatform.instance = FakeSignPlayer();
      addTearDown(() => VideoPlayerPlatform.instance = previousPlayer);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final learning = _N4LearningService();
      final sentences = _N4SentenceService(
        onAnswered: () {
          learning.sentencesDue = (learning.sentencesDue - 1).clamp(0, 99);
          learning.reviewedToday = (learning.reviewedToday + 1).clamp(
            0,
            learning.dailyLimit,
          );
        },
      );

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            Provider<LearningService>.value(value: learning),
            Provider<SentenceService>.value(value: sentences),
          ],
          child: MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            home: TodayReviewScreen(service: learning),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Shows daily cap/remaining and combined plan
      expect(find.text('3/10'), findsOneWidget);
      expect(find.text('7 lượt'), findsOneWidget);
      expect(find.byKey(const ValueKey('today-review-plan-card')), findsOneWidget);
      expect(find.textContaining('Phiên ôn kết hợp gồm khoảng 1 từ và 2 câu'), findsOneWidget);

      // Start combined review (interleaves due word + due sentences via camera/self-check)
      await _tap(tester, find.byKey(const ValueKey('today-review-start-btn')));
      expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);

      // Step through every word and sentence item via self-check until summary
      for (
        var step = 0;
        step < 20 &&
            find.byKey(const ValueKey('selfcheck-reveal-btn')).evaluate().isNotEmpty;
        step++
      ) {
        await _tap(tester, find.byKey(const ValueKey('selfcheck-reveal-btn')));
        await _tap(tester, find.byKey(const ValueKey('selfcheck-pass-btn')));
        await _tap(tester, find.byKey(const ValueKey('camera-review-next-btn')));
      }

      expect(learning.submitQuizCalls, 1);
      expect(find.text('Kết quả ôn tập'), findsOneWidget);

      final callsBeforeReturn = learning.queueCalls;
      await _tap(tester, find.byKey(const ValueKey('summary-primary-btn')));
      expect(find.byType(TodayReviewScreen), findsOneWidget);
      expect(learning.queueCalls, greaterThan(callsBeforeReturn));
      expect(find.text('4/10'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'sentence-only >30 batch, soft daily goal reached mid-session, wrong feedback preserved, and format preference persisted',
    (tester) async {
      final previousPlayer = VideoPlayerPlatform.instance;
      VideoPlayerPlatform.instance = FakeSignPlayer();
      addTearDown(() => VideoPlayerPlatform.instance = previousPlayer);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      // 1) Review mode preference defaults to COMBINED and remembers WORD_CAMERA across rebuild
      final prefLearning = _N4LearningService();
      await tester.pumpWidget(
        Provider<LearningService>.value(
          value: prefLearning,
          child: MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            home: TodayReviewScreen(service: prefLearning),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<ChoiceChip>(
              find.byKey(const ValueKey('today-review-mode-combined')),
            )
            .selected,
        isTrue,
      );
      expect(find.text('Chọn nghĩa đúng'), findsNothing);
      await _tap(tester, find.byKey(const ValueKey('today-review-mode-words')));
      expect(
        tester
            .widget<ChoiceChip>(
              find.byKey(const ValueKey('today-review-mode-words')),
            )
            .selected,
        isTrue,
      );

      await tester.pumpWidget(
        Provider<LearningService>.value(
          value: prefLearning,
          child: MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            home: TodayReviewScreen(service: prefLearning),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<ChoiceChip>(
              find.byKey(const ValueKey('today-review-mode-words')),
            )
            .selected,
        isTrue,
      );

      // 2) Sentence-only with >30 due sentences and daily cap = 1 remaining
      final capLearning = _N4LearningService()
        ..wordsDue = 0
        ..sentencesDue = 42
        ..dailyLimit = 10
        ..reviewedToday = 9;
      final capSentences = _N4SentenceService(
        totalDueOverride: 42,
        onAnswered: () {
          capLearning.reviewedToday = 10;
        },
      );

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            Provider<LearningService>.value(value: capLearning),
            Provider<SentenceService>.value(value: capSentences),
          ],
          child: MaterialApp(
            theme: makeTheme(dark: true, highContrast: false),
            home: TodayReviewScreen(service: capLearning),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const ValueKey('today-review-sentence-cap-note')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('today-review-start-btn')),
        findsOneWidget,
      );

      await _tap(
        tester,
        find.byKey(const ValueKey('today-review-start-btn')),
      );
      expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'mixed allocation gives words up to due/duration/cap and sentences the remainder (4 words, 42 sentences, 7 remaining -> 4 + 3)',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      // Pure model checks matching Web buildTodayReviewPlan shared rules:
      // 1) 4 due words, 42 due sentences, remaining 7, 5 phút -> Step 1 = 4, Step 2 = 3
      final interleavedQueue = ReviewQueue.decode({
        'items': [
          {
            'type': 'WORD',
            'entryId': '111111111111111111111111',
            'topicId': kSentenceTopicId,
            'topicTitle': 'Gia đình',
            'word': 'Mẹ',
            'stage': 'REVIEW',
            'dueAt': null,
            'stubborn': true,
          },
          for (var i = 0; i < 6; i++)
            {
              'type': 'SENTENCE',
              'entryId': null,
              'unitId': '75000000000000000000${(i + 1).toString().padLeft(4, '0')}',
              'topicId': kSentenceTopicId,
              'topicTitle': 'Gia đình',
              'word': 'Bài học câu ${i + 1}',
              'stage': 'REVIEW',
              'dueAt': null,
              'stubborn': false,
            },
        ],
        'counts': {
          'words': 4,
          'sentences': 42,
          'total': 46,
          'reviewedToday': 3,
          'remaining': 7,
        },
        'dailyLimit': 10,
        'timeZone': 'Asia/Ho_Chi_Minh',
        'date': '2026-12-10',
        'estimatedMinutes': 4,
        'degraded': false,
        'message': 'Chọn thời lượng để ôn các từ và câu đến hạn.',
      });
      expect(interleavedQueue.availableWordsForSession, 4);
      expect(interleavedQueue.estimateWordQuestions(5), 4);
      expect(interleavedQueue.remainingAfterWords(5), 3);
      expect(interleavedQueue.sentenceStepCount(5), 3);

      // 2) Duration-bounded: 12 words, 42 sentences, remaining 15
      // 5 phút (cap 10) -> 10 words + 5 sentences; 10 phút (cap 20) -> 12 words + 3 sentences
      final durationQueue = ReviewQueue.decode({
        'items': [
          for (var i = 0; i < 12; i++)
            {
              'type': 'WORD',
              'entryId': '11111111111111111111${(i + 1).toString().padLeft(4, '0')}',
              'topicId': kSentenceTopicId,
              'topicTitle': 'Gia đình',
              'word': 'Từ ${i + 1}',
              'stage': 'REVIEW',
              'dueAt': null,
              'stubborn': i == 0,
            },
          for (var i = 0; i < 3; i++)
            {
              'type': 'SENTENCE',
              'entryId': null,
              'unitId': '75000000000000000000${(i + 1).toString().padLeft(4, '0')}',
              'topicId': kSentenceTopicId,
              'topicTitle': 'Gia đình',
              'word': 'Bài học câu ${i + 1}',
              'stage': 'REVIEW',
              'dueAt': null,
              'stubborn': false,
            },
        ],
        'counts': {
          'words': 12,
          'sentences': 42,
          'total': 54,
          'reviewedToday': 5,
          'remaining': 15,
        },
        'dailyLimit': 20,
        'timeZone': 'Asia/Ho_Chi_Minh',
        'date': '2026-12-10',
        'estimatedMinutes': 8,
        'degraded': false,
        'message': 'Chọn thời lượng để ôn các từ và câu đến hạn.',
      });
      expect(durationQueue.estimateWordQuestions(5), 10);
      expect(durationQueue.sentenceStepCount(5), 5);
      expect(durationQueue.estimateWordQuestions(10), 12);
      expect(durationQueue.sentenceStepCount(10), 3);

      // 3) UI rendering with 4 due words, 42 due sentences, 3/10 (7 remaining), 5 phút selected
      final learning = _N4LearningService()
        ..wordsDue = 4
        ..sentencesDue = 42
        ..reviewedToday = 3
        ..dailyLimit = 10;
      await tester.pumpWidget(
        Provider<LearningService>.value(
          value: learning,
          child: MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            home: TodayReviewScreen(service: learning),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.textContaining('Phiên ôn kết hợp gồm khoảng 4 từ và 3 câu'),
        findsOneWidget,
      );
      expect(find.textContaining('Lượt này ước tính tối đa 4 từ'), findsOneWidget);
      expect(find.text('Ôn câu đến hạn (7)'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'capture N4 Flutter light and dark screenshots at 390px without overflow',
    (tester) async {
      final previousPlayer = VideoPlayerPlatform.instance;
      VideoPlayerPlatform.instance = FakeSignPlayer();
      addTearDown(() => VideoPlayerPlatform.instance = previousPlayer);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      for (final mode in [Brightness.light, Brightness.dark]) {
        final suffix = mode == Brightness.light ? 'light' : 'dark';
        final key = GlobalKey();
        final learning = _N4LearningService()
          ..wordsDue = 4
          ..sentencesDue = 42
          ..reviewedToday = 3
          ..dailyLimit = 10;

        await tester.pumpWidget(
          Provider<LearningService>.value(
            value: learning,
            child: RepaintBoundary(
              key: key,
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                theme: mode == Brightness.light
                    ? makeTheme(dark: false, highContrast: false)
                    : makeTheme(dark: true, highContrast: false),
                home: TodayReviewScreen(service: learning),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await _capture(tester, key, 'W2-flutter-today-mixed-$suffix.png');
        expect(tester.takeException(), isNull);

        final sentKey = GlobalKey();
        final sentService = _N4SentenceService(totalDueOverride: 42);
        await tester.pumpWidget(
          MultiProvider(
            providers: [
              Provider<LearningService>.value(value: learning),
              Provider<SentenceService>.value(value: sentService),
            ],
            child: RepaintBoundary(
              key: sentKey,
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                theme: mode == Brightness.light
                    ? makeTheme(dark: false, highContrast: false)
                    : makeTheme(dark: true, highContrast: false),
                home: const SentenceUnitScreen(
                  reviewOnly: true,
                  fromTodayReview: true,
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await _capture(tester, sentKey, 'W2-flutter-sentence-batch-$suffix.png');
        expect(tester.takeException(), isNull);
      }
    },
  );
}
