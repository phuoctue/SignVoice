import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/sentence_unit_screen.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';
import 'package:sign_voice/widgets/ui.dart';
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
      items.add({
        'type': 'WORD',
        'entryId': '111111111111111111111111',
        'topicId': kSentenceTopicId,
        'topicTitle': 'Gia đình',
        'word': 'Mẹ',
        'stage': 'REVIEW',
        'dueAt': null,
        'stubborn': true,
      });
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

  @override
  Future<LearningRecord> startReview({
    required String format,
    required int minutes,
  }) async {
    startedFormat = format;
    quizCompleted = false;
    return _quizSnapshot();
  }

  @override
  Future<LearningRecord> quiz(String id) async => _quizSnapshot();

  @override
  Future<LearningRecord> submitQuiz(String id) async {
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

      // Shows daily cap/remaining and 2-step mixed plan
      expect(find.text('3/10'), findsOneWidget);
      expect(find.text('7 lượt'), findsOneWidget);
      expect(find.byKey(const ValueKey('today-review-plan-card')), findsOneWidget);
      expect(find.textContaining('Bước 1 ôn từ (1) · Bước 2 ôn câu (2)'), findsOneWidget);

      // Start word review (default RECALL)
      await _tap(tester, find.byKey(const ValueKey('today-review-start-btn')));
      expect(find.text('Hoàn tất lượt ôn'), findsOneWidget);

      // Submit word quiz -> result shows updated cap (4/10, 6 lượt) + direct continue to sentences
      await _tap(tester, find.widgetWithText(AppButton, 'Hoàn tất lượt ôn'));
      expect(learning.submitQuizCalls, 1);
      expect(
        find.byKey(const ValueKey('review-today-queue-status')),
        findsOneWidget,
      );
      expect(find.textContaining('4/10 · Còn 6 lượt'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('review-continue-sentences-btn')),
        findsOneWidget,
      );

      // Tap continue to sentences -> returns through TodayReviewScreen authoritative reload -> opens SentenceUnitScreen
      await _tap(
        tester,
        find.byKey(const ValueKey('review-continue-sentences-btn')),
      );
      expect(find.byType(SentenceUnitScreen), findsOneWidget);
      expect(find.byKey(const ValueKey('sentence-today-context')), findsOneWidget);
      expect(find.textContaining('Ôn hôm nay: 4/10 · Còn 6 lượt'), findsOneWidget);

      // Answer first sentence, advance, answer second sentence, open completion, return to TodayReviewScreen
      await _tap(tester, find.byKey(const ValueKey('sentence-option-0')));
      await _tap(tester, find.byKey(const ValueKey('sentence-submit-btn')));
      expect(sentences.submittedAnswers.length, 1);
      expect(find.textContaining('Ôn hôm nay: 5/10 · Còn 5 lượt'), findsOneWidget);

      await _tap(tester, find.byKey(const ValueKey('sentence-next-unit-btn')));
      await _tap(tester, find.byKey(const ValueKey('sentence-option-0')));
      await _tap(tester, find.byKey(const ValueKey('sentence-submit-btn')));
      await _tap(tester, find.byKey(const ValueKey('sentence-finish-btn')));
      expect(find.text('Hoàn tất đợt ôn câu!'), findsOneWidget);
      expect(find.text('Về Ôn hôm nay'), findsOneWidget);

      final callsBeforeReturn = learning.queueCalls;
      await _tap(
        tester,
        find.byKey(const ValueKey('sentence-completion-back-btn')),
      );
      expect(find.byType(TodayReviewScreen), findsOneWidget);
      expect(learning.queueCalls, greaterThan(callsBeforeReturn));
      expect(find.text('6/10'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'sentence-only >30 batch, daily cap reached mid-session, wrong feedback preserved, and format preference persisted',
    (tester) async {
      final previousPlayer = VideoPlayerPlatform.instance;
      VideoPlayerPlatform.instance = FakeSignPlayer();
      addTearDown(() => VideoPlayerPlatform.instance = previousPlayer);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      // 1) Format preference defaults to RECALL and remembers VIDEO_CHOICE across rebuild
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
        find.textContaining('Mặc định trên điện thoại là Tự nhớ nghĩa'),
        findsOneWidget,
      );
      await _tap(tester, find.text('Chọn nghĩa đúng'));
      expect(
        find.textContaining('Đang dùng hình thức bạn đã chọn trước đó (Chọn nghĩa đúng)'),
        findsOneWidget,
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
        find.textContaining('Đang dùng hình thức bạn đã chọn trước đó (Chọn nghĩa đúng)'),
        findsOneWidget,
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
        find.byKey(const ValueKey('today-review-sentences-primary-btn')),
        findsOneWidget,
      );

      await _tap(
        tester,
        find.byKey(const ValueKey('today-review-sentences-primary-btn')),
      );
      expect(
        find.byKey(const ValueKey('sentence-batch-overflow-note')),
        findsOneWidget,
      );
      expect(find.textContaining('2/42 câu đến hạn'), findsOneWidget);

      // Submit a WRONG answer -> hits daily cap (10/10); feedback stays visible & next becomes finish
      await _tap(tester, find.byKey(const ValueKey('sentence-option-1')));
      await _tap(tester, find.byKey(const ValueKey('sentence-submit-btn')));
      expect(capSentences.submittedAnswers.length, 1);
      expect(find.text('Chưa đúng'), findsOneWidget);
      expect(find.text('Xem tổng kết & về Ôn hôm nay'), findsOneWidget);

      await _tap(tester, find.byKey(const ValueKey('sentence-finish-btn')));
      expect(find.text('Bạn đã đạt mục tiêu ôn hôm nay!'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('sentence-completion-restart-btn')),
        findsNothing,
      );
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
        await _capture(tester, key, 'N4-flutter-today-mixed-$suffix.png');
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
        await _capture(tester, sentKey, 'N4-flutter-sentence-batch-$suffix.png');
        expect(tester.takeException(), isNull);
      }
    },
  );
}
