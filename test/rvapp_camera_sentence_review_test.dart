import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_review_model.dart';
import 'package:sign_voice/features/learning/camera_review_screen.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/sentence_camera_review_screen.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/topic_word_list_screen.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'camera_practice/controller_test.dart' show FakeLandmarkSource, ref;
import 'camera_practice/matcher_test.dart' show raw, reference;

const _topicId = '507f1f77bcf86cd799439011';
const _word1Id = '507f1f77bcf86cd799439021';
const _word2Id = '507f1f77bcf86cd799439022';
const _word3Id = '507f1f77bcf86cd799439023';
const _unit1Id = '507f1f77bcf86cd799439031';
const _unit2Id = '507f1f77bcf86cd799439032';
const _quizId = '507f1f77bcf86cd799439041';

const _testPolicy = CameraPolicy(
  enabled: true,
  requiredForProgress: false,
  scoreThreshold: 0.50,
  qualityThreshold: 0.80,
  scorerVersion: 'landmark-dtw-v2',
  bypassReasons: cameraBypassReasons,
);

const _readyTemplateMap = {
  'status': 'READY',
  'url':
      '/sign-media/tpl/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json',
  'version': '1',
};

class _RvAppLearningService extends LearningService {
  _RvAppLearningService({
    this.wordsDue = 2,
    this.sentencesDue = 1,
    this.includeTemplateForWord1 = true,
  });

  final int wordsDue;
  final int sentencesDue;
  final bool includeTemplateForWord1;

  int startCameraQuizCalls = 0;
  int startReviewCalls = 0;
  String? lastReviewFormat;
  final List<({String entryId, String label})> savedCaptures = [];
  final List<({String entryId, String answer, bool skip})> checkedAnswers = [];
  int submitQuizCalls = 0;
  int cameraAttempts = 0;

  @override
  Future<CameraPolicy> getCameraPolicy() async => _testPolicy;

  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) async =>
      reference(normalizeClip(raw(), frames: 32));

  @override
  Future<CameraAttemptVerdict> postCameraAttempt(
    String topicId,
    LearningRecord body,
  ) async {
    cameraAttempts++;
    final passed = body['outcome'] == 'PASS';
    return CameraAttemptVerdict(
      passed: passed,
      bypass: false,
      unlocked: true,
      bestScore: (body['score'] as num?)?.toDouble() ?? 0.9,
      attemptId: body['attemptId'] as String?,
    );
  }

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
  }) async {
    final items = <LearningRecord>[
      {
        '_id': _word1Id,
        'word': 'Xin chào',
        'definition': 'Lời chào cơ bản',
        'stage': stage == 'REVIEW' ? 'REVIEW' : 'LEARNING',
        'videoUrl': '',
        'thumbnailUrl': '',
        'imageUrls': <String>[],
        'cameraExempt': false,
        'unlocked': true,
        if (includeTemplateForWord1) 'signTemplate': _readyTemplateMap,
      },
      {
        '_id': _word2Id,
        'word': 'Cảm ơn',
        'definition': 'Bày tỏ lòng biết ơn',
        'stage': stage == 'REVIEW' ? 'REVIEW' : 'LEARNING',
        'videoUrl': '',
        'thumbnailUrl': '',
        'imageUrls': <String>[],
        'cameraExempt': false,
        'unlocked': true,
        // Intentionally no signTemplate to verify self-check fallback.
      },
    ];
    return LearningPage(
      items: items,
      page: 1,
      pages: 1,
      pageSize: 10,
      total: items.length,
      summary: {'total': 2, 'learning': 1, 'remembered': 0, 'review': 2},
      topic: {'_id': _topicId, 'name': 'Chào hỏi 1', 'learnerCount': 12},
      enrolled: true,
    );
  }

  @override
  Future<ReviewQueue> reviewQueue() async {
    final items = <Map<String, dynamic>>[
      if (wordsDue >= 1)
        {
          'type': 'WORD',
          'entryId': _word1Id,
          'topicId': _topicId,
          'topicTitle': 'Chào hỏi 1',
          'word': 'Xin chào',
          'stage': 'REVIEW',
          'dueAt': '2026-12-16T00:00:00Z',
          'stubborn': false,
        },
      if (wordsDue >= 2)
        {
          'type': 'WORD',
          'entryId': _word2Id,
          'topicId': _topicId,
          'topicTitle': 'Chào hỏi 1',
          'word': 'Cảm ơn',
          'stage': 'REVIEW',
          'dueAt': '2026-12-16T00:00:00Z',
          'stubborn': false,
        },
      if (sentencesDue >= 1)
        {
          'type': 'SENTENCE',
          'entryId': null,
          'unitId': _unit1Id,
          'topicId': _topicId,
          'topicTitle': 'Chào hỏi 1',
          'word': 'Bài học câu 1',
          'stage': 'REVIEW',
          'dueAt': '2026-12-16T00:00:00Z',
          'stubborn': false,
        },
    ];
    return ReviewQueue.decode({
      'items': items,
      'counts': {
        'words': wordsDue,
        'sentences': sentencesDue,
        'total': wordsDue + sentencesDue,
        'reviewedToday': submitQuizCalls > 0 ? 3 : 1,
        'remaining': submitQuizCalls > 0 ? 7 : 9,
      },
      'dailyLimit': 10,
      'timeZone': 'Asia/Ho_Chi_Minh',
      'date': '2026-12-16',
      'estimatedMinutes': (items.length / 2).ceil(),
      'degraded': false,
      'message': 'Chọn thời lượng để ôn các từ và câu đến hạn.',
    });
  }

  @override
  Future<LearningRecord> startCameraQuiz(String topicId) async {
    startCameraQuizCalls++;
    return quiz(_quizId);
  }

  @override
  Future<LearningRecord> startReview({
    required String format,
    required int minutes,
  }) async {
    startReviewCalls++;
    lastReviewFormat = format;
    return {
      '_id': _quizId,
      'status': 'DRAFT',
      'kind': 'VIDEO_RECALL',
      'answers': ['', ''],
      'questions': [
        {
          'entryId': _word1Id,
          'topicId': _topicId,
          'word': 'Xin chào',
          'prompt': 'Ký hiệu này có nghĩa là gì?',
          'videoUrl': '',
          'thumbnailUrl': '',
          'imageUrls': <String>[],
          'answerMasked': false,
          'answerMaskKind': null,
          'hint': null,
          'response': null,
        },
        {
          'entryId': _word2Id,
          'topicId': _topicId,
          'word': 'Cảm ơn',
          'prompt': 'Ký hiệu này có nghĩa là gì?',
          'videoUrl': '',
          'thumbnailUrl': '',
          'imageUrls': <String>[],
          'answerMasked': false,
          'answerMaskKind': null,
          'hint': null,
          'response': null,
        },
      ],
      'result': null,
      'libraryChanged': false,
      'grading': false,
      'createdAt': '2026-12-16T00:00:00Z',
    };
  }

  @override
  Future<LearningRecord> quiz(String id) async => {
    '_id': id,
    'topicId': _topicId,
    'status': 'DRAFT',
    'kind': 'CAMERA',
    'questions': [
      {
        'entryId': _word2Id,
        'topicId': _topicId,
        'word': 'Cảm ơn',
        'prompt': 'Hãy thực hiện ký hiệu “Cảm ơn” trước camera.',
        'videoUrl': '',
        'thumbnailUrl': '',
        'imageUrls': <String>[],
        'recognizedLabel': '',
      },
    ],
    'result': null,
  };

  @override
  Future<LearningRecord> saveQuizCapture(
    String id, {
    required String entryId,
    required String recognizedLabel,
  }) async {
    savedCaptures.add((entryId: entryId, label: recognizedLabel));
    return quiz(id);
  }

  @override
  Future<LearningRecord> checkQuizAnswer(
    String id,
    String entryId,
    String answer, {
    bool skip = false,
  }) async {
    checkedAnswers.add((entryId: entryId, answer: answer, skip: skip));
    return quiz(id);
  }

  @override
  Future<LearningRecord> submitQuiz(String id) async {
    submitQuizCalls++;
    return {
      '_id': id,
      'topicId': _topicId,
      'status': 'COMPLETED',
      'kind': 'CAMERA',
      'questions': const [],
      'result': {'score': 10, 'items': const []},
    };
  }
}

class _RvAppSentenceService extends SentenceService {
  _RvAppSentenceService({this.empty = false});

  final bool empty;

  SentenceUnitItem _unit(String id, int order) => SentenceUnitItem(
    id: id,
    topicId: _topicId,
    order: order,
    title: 'Bài học câu $order',
    type: SentenceUnitType.sentence,
    contentVersion: 1,
    locked: false,
    lockReason: null,
    unlock: const SentenceUnlockInfo(
      requiredCount: 2,
      remembered: 2,
      threshold: 2,
    ),
    availableExerciseTypes: const [
      SentenceExerciseType.watchAndPickMeaning,
      SentenceExerciseType.arrangeSigns,
    ],
    progress: const SentenceProgressInfo(
      seen: true,
      meaningCorrect: true,
      orderCorrect: false,
      attempts: 1,
      firstTryCorrect: 1,
      nextReviewAt: null,
    ),
  );

  @override
  Future<TopicSentencesData> listTopicSentences(String topicId) async {
    if (empty) {
      return const TopicSentencesData(
        units: [],
        summary: SentenceUnitSummary(
          total: 0,
          unlocked: 0,
          seen: 0,
          meaningCorrect: 0,
        ),
      );
    }
    return TopicSentencesData(
      units: [_unit(_unit1Id, 1)],
      summary: const SentenceUnitSummary(
        total: 1,
        unlocked: 1,
        seen: 1,
        meaningCorrect: 1,
      ),
    );
  }

  @override
  Future<TopicSentencesData> reviewDue({int limit = 30, String? topicId}) =>
      listTopicSentences(topicId ?? _topicId);

  @override
  Future<SentenceExerciseData> startExercise(
    String unitId,
    SentenceExerciseType type, {
    String mode = 'LEARN',
  }) async => SentenceExerciseData(
    exerciseId: '507f1f77bcf86cd799439099',
    unitId: unitId,
    contentVersion: 1,
    type: type,
    videoUrl: '',
    options: const [
      SentenceExerciseOption(id: _word1Id, text: 'Xin chào'),
      SentenceExerciseOption(id: _word2Id, text: 'Cảm ơn'),
    ],
    expiresAt: DateTime.now().add(const Duration(minutes: 30)),
  );

  @override
  Future<SentenceExerciseData> startReviewExercise(
    String unitId,
    SentenceExerciseType type,
  ) => startExercise(unitId, type, mode: 'REVIEW');
}

Widget _wrapApp(
  Widget child, {
  LearningService? learning,
  SentenceService? sentences,
}) {
  return MultiProvider(
    providers: [
      if (learning != null) Provider<LearningService>.value(value: learning),
      if (sentences != null) Provider<SentenceService>.value(value: sentences),
    ],
    child: MaterialApp(
      locale: const Locale('vi'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      theme: makeTheme(dark: false),
      home: child,
    ),
  );
}

Future<void> _tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('Sequence state machine & combined interleaving', () {
    test('advances sentence words in order, tracks retries, builds retry round', () {
      const w1 = CameraReviewWord(
        entryId: _word1Id,
        topicId: _topicId,
        word: 'Xin chào',
        signTemplate: _readyTemplateMap,
      );
      const w2 = CameraReviewWord(
        entryId: _word2Id,
        topicId: _topicId,
        word: 'Cảm ơn',
      );
      const w3 = CameraReviewWord(
        entryId: _word3Id,
        topicId: _topicId,
        word: 'Tạm biệt',
        signTemplate: _readyTemplateMap,
      );
      final state = SentenceSequenceState(
        sentences: const [
          SentenceReviewUnit(
            unitId: _unit1Id,
            topicId: _topicId,
            title: 'Câu 1',
            words: [w1, w2],
          ),
          SentenceReviewUnit(
            unitId: _unit2Id,
            topicId: _topicId,
            title: 'Câu 2',
            words: [w3, w2],
          ),
        ],
        policy: _testPolicy,
      );

      expect(state.stage, ReviewStage.prepare);
      expect(state.currentWord?.word, 'Xin chào');
      expect(state.resolveMode(w1).mode, WordCheckMode.camera);
      expect(state.resolveMode(w2).mode, WordCheckMode.selfCheck);
      expect(
        state.resolveMode(w2).reason,
        SelfCheckFallbackReason.noTemplate,
      );

      // Word 1 passed via camera
      state.beginSigning();
      expect(state.stage, ReviewStage.signing);
      state.recordCurrentWord(
        passed: true,
        mode: WordCheckMode.camera,
        score: 0.88,
      );
      expect(state.stage, ReviewStage.result);
      expect(state.outcomeAt(0, 0)?.score, 0.88);

      // Advance -> Word 2 (no template -> self-check fail)
      state.advance();
      expect(state.sentenceIndex, 0);
      expect(state.wordIndex, 1);
      expect(state.stage, ReviewStage.prepare);
      state.recordCurrentWord(passed: false, mode: WordCheckMode.selfCheck);

      // Advance -> Sentence 2 Word 1 (passed)
      state.advance();
      expect(state.sentenceIndex, 1);
      expect(state.wordIndex, 0);
      state.recordCurrentWord(
        passed: true,
        mode: WordCheckMode.camera,
        score: 0.91,
      );

      // Advance -> Sentence 2 Word 2 (duplicate entryId failed -> deduplicated in summary)
      state.advance();
      state.recordCurrentWord(passed: false, mode: WordCheckMode.selfCheck);
      expect(state.isLastStep, isTrue);

      state.advance();
      expect(state.completed, isTrue);
      expect(state.totalWordSteps, 4);
      expect(state.passedWordSteps, 2);
      expect(state.wordsToRetry.map((w) => w.entryId).toList(), [_word2Id]);

      final retry = state.buildRetryState(retryTitle: 'Luyện lại');
      expect(retry.sentences.length, 1);
      expect(retry.totalWordSteps, 1);
      expect(retry.currentWord?.word, 'Cảm ơn');
    });

    test('falls back to self-check when camera unavailable or permission denied', () {
      const w1 = CameraReviewWord(
        entryId: _word1Id,
        topicId: _topicId,
        word: 'Xin chào',
        signTemplate: _readyTemplateMap,
      );
      final state = SentenceSequenceState(
        sentences: const [
          SentenceReviewUnit(
            unitId: _unit1Id,
            topicId: _topicId,
            title: 'Câu 1',
            words: [w1],
          ),
        ],
        policy: _testPolicy,
      );
      expect(state.resolveMode(w1).mode, WordCheckMode.camera);
      state.markCameraUnavailable(permissionDenied: false);
      expect(state.resolveMode(w1).mode, WordCheckMode.selfCheck);
      expect(state.resolveMode(w1).reason, SelfCheckFallbackReason.noCamera);

      state.markCameraUnavailable(permissionDenied: true);
      expect(
        state.resolveMode(w1).reason,
        SelfCheckFallbackReason.permissionDenied,
      );
    });

    test('interleaveCombinedReviewItems interleaves words and sentences cleanly', () {
      const words = [
        CameraReviewWord(entryId: '1', topicId: _topicId, word: 'Một'),
        CameraReviewWord(entryId: '2', topicId: _topicId, word: 'Hai'),
        CameraReviewWord(entryId: '3', topicId: _topicId, word: 'Ba'),
      ];
      final sentences = [
        SentenceReviewUnit(
          unitId: 's1',
          topicId: _topicId,
          title: 'Câu 1',
          words: [words[0]],
        ),
        SentenceReviewUnit(
          unitId: 's2',
          topicId: _topicId,
          title: 'Câu 2',
          words: [words[1]],
        ),
      ];
      final combined = interleaveCombinedReviewItems(
        words: words,
        sentences: sentences,
      );
      expect(combined.length, 5);
      expect(combined[0], isA<CombinedWordItem>());
      expect(combined[1], isA<CombinedWordItem>());
      expect(combined[2], isA<CombinedSentenceItem>());
      expect(combined[3], isA<CombinedWordItem>());
      expect(combined[4], isA<CombinedSentenceItem>());
    });
  });

  group('End-of-topic Ôn theo câu & self-check fallback', () {
    testWidgets(
      'keeps camera OFF until Bật camera tapped, falls back to self-check on permission denied & no-template, and shows words-to-retry summary',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final service = _RvAppLearningService();
        final sentences = _RvAppSentenceService();
        final source = FakeLandmarkSource()
          ..startError = const LandmarkSourceException(
            'permission_denied',
            'Chưa cấp quyền camera',
          );
        addTearDown(source.events.close);

        await tester.pumpWidget(
          _wrapApp(
            TopicSentenceCameraReviewScreen(
              topicId: _topicId,
              service: service,
              sentenceService: sentences,
              landmarkSourceFactory: () => source,
            ),
            learning: service,
            sentences: sentences,
          ),
        );
        await tester.pumpAndSettle();

        // Shows sentence word chips, 3-step stepper, privacy note, and camera OFF initially.
        expect(
          find.byKey(const ValueKey('sentence-word-chips-card')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey('review-stage-stepper')), findsOneWidget);
        expect(find.text('Chuẩn bị'), findsWidgets);
        expect(find.text('Ký'), findsOneWidget);
        expect(find.text('Kết quả'), findsOneWidget);
        expect(
          find.byKey(const ValueKey('camera-review-privacy-note')),
          findsOneWidget,
        );
        expect(source.starts, 0);

        // Tap Bật camera -> permission denied triggers self-check fallback!
        await tester.ensureVisible(
          find.byKey(const ValueKey('camera-review-enable-btn')),
        );
        await tester.tap(find.byKey(const ValueKey('camera-review-enable-btn')));
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await tester.pumpAndSettle();
        expect(source.starts, 1);
        expect(
          find.byKey(const ValueKey('selfcheck-fallback-panel')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('selfcheck-fallback-note')),
          findsOneWidget,
        );

        // Word 1: reveal reference video -> tap Đúng -> advance to Word 2.
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-reveal-btn')),
        );
        expect(
          find.byKey(const ValueKey('reference-video-reveal')),
          findsOneWidget,
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-pass-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('camera-review-next-btn')),
        );

        // Word 2 (no template): self-check -> reveal -> tap Chưa đúng -> View summary.
        expect(find.text('Cảm ơn'), findsWidgets);
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-reveal-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-fail-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('camera-review-next-btn')),
        );

        // End summary shows 1/2 passed and Cảm ơn in words to retry.
        expect(
          find.byKey(const ValueKey('camera-review-summary')),
          findsOneWidget,
        );
        expect(find.text('Đã đạt 1/2 từ'), findsOneWidget);
        expect(find.text('Các từ cần luyện lại'), findsWidgets);
        expect(
          find.byKey(const ValueKey('summary-retry-missed-btn')),
          findsOneWidget,
        );
        expect(find.byType(TextField), findsNothing);
      },
    );

    testWidgets(
      'topic with no sentences falls back to word camera recall without multiple choice',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final service = _RvAppLearningService();
        final emptySentences = _RvAppSentenceService(empty: true);

        await tester.pumpWidget(
          _wrapApp(
            TopicSentenceCameraReviewScreen(
              topicId: _topicId,
              service: service,
              sentenceService: emptySentences,
            ),
            learning: service,
            sentences: emptySentences,
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey('topic-sentence-fallback-note')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('camera-review-enable-btn')),
          findsOneWidget,
        );
        expect(find.text('Chọn nghĩa đúng'), findsNothing);
        expect(find.byType(TextField), findsNothing);
      },
    );
  });

  group('No multiple choice or typing in review entry points & combined flow', () {
    testWidgets(
      'TodayReviewScreen defaults to Ôn kết hợp and removes choose-answer/fill-in',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final service = _RvAppLearningService(
          wordsDue: 2,
          sentencesDue: 1,
          includeTemplateForWord1: false,
        );
        final sentences = _RvAppSentenceService();

        await tester.pumpWidget(
          _wrapApp(
            TodayReviewScreen(service: service),
            learning: service,
            sentences: sentences,
          ),
        );
        await tester.pumpAndSettle();

        // Default mode chip is Ôn kết hợp; no multiple-choice or typing options exist.
        final combinedChip = tester.widget<ChoiceChip>(
          find.byKey(const ValueKey('today-review-mode-combined')),
        );
        expect(combinedChip.selected, isTrue);
        expect(find.text('Chọn nghĩa đúng'), findsNothing);
        expect(find.text('Xem video chọn đáp án'), findsNothing);
        expect(find.text('Tự nhớ nghĩa'), findsNothing);
        expect(find.byType(TextField), findsNothing);
        expect(
          find.byKey(const ValueKey('today-review-privacy-note')),
          findsOneWidget,
        );

        // Start combined review -> runs interleaved words + sentence via self-check (no templates).
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('today-review-start-btn')),
        );
        expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
        expect(service.startReviewCalls, 1);
        expect(service.lastReviewFormat, 'RECALL');
        expect(find.text('Mục 1/3'), findsOneWidget);

        // Item 1 (word 1): reveal -> Đúng -> Next
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-reveal-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-pass-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('camera-review-next-btn')),
        );

        // Item 2 (word 2): reveal -> Chưa đúng -> Next
        expect(find.text('Mục 2/3'), findsOneWidget);
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-reveal-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-fail-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('camera-review-next-btn')),
        );

        // Item 3 (sentence with 2 words): word chips shown
        expect(find.text('Mục 3/3'), findsOneWidget);
        expect(
          find.byKey(const ValueKey('sentence-word-chips-card')),
          findsOneWidget,
        );
        for (var i = 0; i < 2; i++) {
          await _tapVisible(
            tester,
            find.byKey(const ValueKey('selfcheck-reveal-btn')),
          );
          await _tapVisible(
            tester,
            find.byKey(const ValueKey('selfcheck-pass-btn')),
          );
          await _tapVisible(
            tester,
            find.byKey(const ValueKey('camera-review-next-btn')),
          );
        }

        // Submits word quiz for SRS and shows summary.
        expect(service.checkedAnswers.length, 2);
        expect(service.checkedAnswers[0].skip, isFalse);
        expect(service.checkedAnswers[1].skip, isTrue);
        expect(service.submitQuizCalls, 1);
        expect(
          find.byKey(const ValueKey('camera-review-summary')),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'TopicWordListScreen and TopicLearningScreen REVIEW stage show camera review only',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final service = _RvAppLearningService();

        await tester.pumpWidget(
          _wrapApp(
            const TopicWordListScreen(
              topicId: _topicId,
              initialStage: 'REVIEW',
            ),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey('topic-review-camera-btn')),
          findsOneWidget,
        );
        expect(find.text('Ôn bằng camera'), findsOneWidget);
        expect(find.text('Xem video chọn đáp án'), findsNothing);
        expect(find.text('Tự nhớ nghĩa'), findsNothing);

        await tester.pumpWidget(
          _wrapApp(
            const TopicLearningScreen(
              topicId: _topicId,
              study: false,
              initialStage: 'REVIEW',
            ),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey('topic-review-camera-btn')),
          findsOneWidget,
        );
        expect(find.text('Xem video chọn đáp án'), findsNothing);
        expect(find.text('Tự nhớ nghĩa'), findsNothing);
      },
    );

    testWidgets(
      'CameraRecallReviewScreen records capture via self-check fallback and submits quiz',
      (tester) async {
        final service = _RvAppLearningService();
        await tester.pumpWidget(
          _wrapApp(
            const CameraRecallReviewScreen(quizId: _quizId),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

        // Word 2 has no template -> self-check fallback
        expect(
          find.byKey(const ValueKey('selfcheck-fallback-panel')),
          findsOneWidget,
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-reveal-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-pass-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('camera-review-next-btn')),
        );

        expect(service.savedCaptures.length, 1);
        expect(service.savedCaptures.single.label, 'Cảm ơn');
        expect(service.submitQuizCalls, 1);
        expect(
          find.byKey(const ValueKey('camera-review-summary')),
          findsOneWidget,
        );
        expect(ref.status, 'READY');
      },
    );
  });
}
