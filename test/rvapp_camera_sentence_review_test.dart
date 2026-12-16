import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/normalize.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/features/learning/camera_review_model.dart';
import 'package:sign_voice/features/learning/camera_review_screen.dart';
import 'package:sign_voice/features/learning/camera_review_widgets.dart';
import 'package:sign_voice/features/learning/collection_screens.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/sentence_camera_review_screen.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/topic_word_list_screen.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'auth_fixtures.dart';
import 'camera_practice/controller_test.dart' show FakeLandmarkSource, ref;
import 'camera_practice/matcher_test.dart' show raw, reference;
import 'sentence_fixtures.dart' show FakeSentenceService;

const _topicId = '507f1f77bcf86cd799439011';
const _otherTopicId = '507f1f77bcf86cd799439099';
const _word1Id = '507f1f77bcf86cd799439021';
const _word2Id = '507f1f77bcf86cd799439022';
const _word3Id = '507f1f77bcf86cd799439023';
const _unit1Id = '507f1f77bcf86cd799439031';
const _unit2Id = '507f1f77bcf86cd799439032';
const _quizId = '507f1f77bcf86cd799439041';
const _assignmentId = '507f1f77bcf86cd799439051';
const _collectionId = '507f1f77bcf86cd799439061';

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

http.Response _jsonResp(Object body, {int status = 200}) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json'},
);

ApiClient _mockApiClient(
  Future<http.Response> Function(http.Request request) handler,
) => ApiClient(
  client: MockClient(handler),
  tokenStorage: MemoryTokenStore()
    ..accessToken = 'test-access'
    ..refreshToken = 'test-refresh',
);

class _MockTemplateLearningService extends LearningService {
  _MockTemplateLearningService({required super.client});

  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) async =>
      reference(normalizeClip(raw(), frames: 32));
}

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
  bool? lastIncludeSentences;
  final List<Map<String, dynamic>> savedCaptures = [];
  final List<({String entryId, String answer, bool skip})> checkedAnswers = [];
  final List<({String entryId, String stage, String? assignmentId})>
  promotedWords = [];
  int submitQuizCalls = 0;
  int cameraAttempts = 0;
  bool failNextCameraAttempt429 = false;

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
    if (failNextCameraAttempt429) {
      failNextCameraAttempt429 = false;
      throw ApiException(
        message: 'Cooldown',
        code: 'CAMERA_COOLDOWN',
        statusCode: 429,
      );
    }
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
  Future<LearningRecord> updateWordProgress(
    String entryId, {
    required String stage,
    String? assignmentId,
  }) async {
    promotedWords.add((
      entryId: entryId,
      stage: stage,
      assignmentId: assignmentId,
    ));
    return {'entryId': entryId, 'stage': stage};
  }

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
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
  Future<LearningRecord> startCameraQuiz(
    String topicId, {
    String? assignmentId,
  }) async {
    startCameraQuizCalls++;
    return quiz(_quizId);
  }

  @override
  Future<LearningRecord> startReview({
    required String format,
    required int minutes,
    bool? includeSentences,
  }) async {
    startReviewCalls++;
    lastReviewFormat = format;
    lastIncludeSentences = includeSentences;
    return {
      '_id': _quizId,
      'status': 'DRAFT',
      'kind': 'CAMERA',
      'questions': [
        {
          'type': 'WORD',
          'entryId': _word1Id,
          'topicId': _topicId,
          'word': 'Xin chào',
          'definition': 'Lời chào cơ bản',
          'signTemplate': includeTemplateForWord1 ? _readyTemplateMap : null,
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
        {
          'type': 'WORD',
          'entryId': _word2Id,
          'topicId': _topicId,
          'word': 'Cảm ơn',
          'definition': 'Bày tỏ lòng biết ơn',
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
        if (includeSentences != false && sentencesDue > 0)
          {
            'type': 'SENTENCE',
            'unitId': _unit1Id,
            'topicId': _topicId,
            'captured': false,
            'capturedAt': null,
            'result': null,
            'sentence': {
              'id': _unit1Id,
              'topicId': _topicId,
              'order': 1,
              'title': 'Bài học câu 1',
              'type': 'SENTENCE',
              'contentVersion': 2,
              'locked': false,
              'lockReason': null,
              'unlock': {'required': 2, 'remembered': 2, 'threshold': 2},
              'availableExerciseTypes': ['ARRANGE_SIGNS'],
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
              'vietnameseMeaning': 'Xin chào cảm ơn.',
              'progressAttempts': 1,
              'words': [
                {
                  'entryId': _word1Id,
                  'word': 'Xin chào',
                  'videoUrl': '',
                  'thumbnailUrl': '',
                  'signTemplate': includeTemplateForWord1
                      ? _readyTemplateMap
                      : null,
                },
                {
                  'entryId': _word2Id,
                  'word': 'Cảm ơn',
                  'videoUrl': '',
                  'thumbnailUrl': '',
                  'signTemplate': null,
                },
              ],
            },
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
        'type': 'WORD',
        'entryId': _word2Id,
        'topicId': _topicId,
        'word': 'Cảm ơn',
        'definition': 'Bày tỏ lòng biết ơn',
        'signTemplate': null,
        'cameraExempt': false,
        'captured': false,
        'capturedAt': null,
        'selfCheck': false,
        'correct': null,
        'bypassReason': null,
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
    String recognizedLabel = '',
    String? cameraAttemptId,
    bool? selfCheck,
    bool? correct,
    String? bypassReason,
    String? assignmentId,
  }) async {
    savedCaptures.add({
      'entryId': entryId,
      'recognizedLabel': recognizedLabel,
      'cameraAttemptId': ?cameraAttemptId,
      'selfCheck': ?selfCheck,
      'correct': ?correct,
      'bypassReason': ?bypassReason,
      'assignmentId': ?assignmentId,
    });
    return quiz(id);
  }

  @override
  Future<LearningRecord> checkQuizAnswer(
    String id,
    String entryId,
    String answer, {
    bool skip = false,
    String? assignmentId,
  }) async {
    checkedAnswers.add((entryId: entryId, answer: answer, skip: skip));
    return quiz(id);
  }

  @override
  Future<LearningRecord> submitQuiz(String id, {String? assignmentId}) async {
    submitQuizCalls++;
    return {
      '_id': id,
      'topicId': _topicId,
      'status': 'COMPLETED',
      'kind': 'CAMERA',
      'questions': const [],
      'result': {'score': 0, 'items': const []},
    };
  }
}

class _RvAppSentenceService extends SentenceService {
  _RvAppSentenceService({this.empty = false});

  final bool empty;
  int arrangeExerciseCalls = 0;
  final List<CameraSentenceReviewRequest> cameraReviews = [];

  CameraSentenceUnit _cameraUnit(String id, int order) => CameraSentenceUnit(
    unit: SentenceUnitItem(
      id: id,
      topicId: _topicId,
      order: order,
      title: 'Bài học câu $order',
      type: SentenceUnitType.sentence,
      contentVersion: 2,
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
    ),
    orderApproved: true,
    orderReviewStatus: 'OWNER_APPROVED',
    vietnameseMeaning: 'Xin chào cảm ơn.',
    progressAttempts: 1,
    words: const [
      CameraSentenceWord(
        entryId: _word1Id,
        word: 'Xin chào',
        signTemplate: _readyTemplateMap,
      ),
      CameraSentenceWord(entryId: _word2Id, word: 'Cảm ơn'),
    ],
  );

  @override
  Future<CameraSentenceListData> listTopicCameraSentences(
    String topicId, {
    String? assignmentId,
  }) async {
    if (empty) {
      return const CameraSentenceListData(
        units: [],
        summary: SentenceUnitSummary(
          total: 0,
          unlocked: 0,
          seen: 0,
          meaningCorrect: 0,
        ),
      );
    }
    return CameraSentenceListData(
      units: [_cameraUnit(_unit1Id, 1)],
      summary: const SentenceUnitSummary(
        total: 1,
        unlocked: 1,
        seen: 1,
        meaningCorrect: 1,
      ),
    );
  }

  @override
  Future<CameraSentenceListData> reviewDueCamera({
    int limit = 30,
    String? topicId,
  }) => listTopicCameraSentences(topicId ?? _topicId);

  @override
  Future<CameraSentenceReviewResult> submitCameraSentenceReview(
    String unitId,
    CameraSentenceReviewRequest request,
  ) async {
    cameraReviews.add(request);
    final allPassed = request.words.every((w) => w.outcome == 'PASS');
    final allCamera =
        allPassed && request.words.every((w) => w.source == 'CAMERA');
    return CameraSentenceReviewResult(
      unitId: unitId.toLowerCase(),
      contentVersion: request.contentVersion,
      correct: allPassed,
      cameraPass: allCamera,
      selfCheck: request.words.any((w) => w.source == 'SELF_CHECK'),
      score: allCamera ? 10 : 0,
      stage: allPassed ? 'REMEMBERED' : 'REVIEW',
      progressAttempts: request.progressAttempts + 1,
      replayed: false,
      applied: true,
    );
  }

  @override
  Future<SentenceExerciseData> startExercise(
    String unitId,
    SentenceExerciseType type,
  ) async {
    arrangeExerciseCalls++;
    throw StateError('Camera sentence review must never call ARRANGE_SIGNS');
  }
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

  group('Sequence state machine, SF2 mergeWith & combined interleaving', () {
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

      state.beginSigning();
      expect(state.stage, ReviewStage.signing);
      state.recordCurrentWord(
        passed: true,
        mode: WordCheckMode.camera,
        score: 0.88,
        cameraAttemptId: 'att_0001_verified',
      );
      expect(state.stage, ReviewStage.result);
      expect(state.outcomeAt(0, 0)?.cameraAttemptId, 'att_0001_verified');

      state.advance();
      state.recordCurrentWord(
        passed: false,
        mode: WordCheckMode.selfCheck,
        fallbackReason: SelfCheckFallbackReason.noTemplate,
      );
      state.advance();
      state.recordCurrentWord(
        passed: true,
        mode: WordCheckMode.camera,
        score: 0.91,
        cameraAttemptId: 'att_0002_verified',
      );
      state.advance();
      state.recordCurrentWord(
        passed: false,
        mode: WordCheckMode.selfCheck,
        fallbackReason: SelfCheckFallbackReason.noTemplate,
      );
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

    test('SF2: mergeWith preserves cross-topic constituent word topicId from enrichment', () {
      const base = CameraReviewWord(
        entryId: _word1Id,
        topicId: _topicId,
        word: 'Xin chào',
      );
      final merged = base.mergeWith({
        '_id': _word1Id,
        'topicId': _otherTopicId,
        'word': 'Xin chào',
        'definition': 'Lời chào',
      });
      expect(merged.topicId, _otherTopicId);
      expect(merged.definition, 'Lời chào');
    });

    test('provisional order sentences force self-check and never emit CAMERA source', () {
      const w1 = CameraReviewWord(
        entryId: _word1Id,
        topicId: _topicId,
        word: 'Xin chào',
        signTemplate: _readyTemplateMap,
      );
      const unit = SentenceReviewUnit(
        unitId: _unit1Id,
        topicId: _topicId,
        title: 'Câu 1',
        orderApproved: false,
        words: [w1],
      );
      final seq = SentenceSequenceState(sentences: [unit], policy: _testPolicy);
      final resolved = seq.resolveMode(w1);
      expect(resolved.mode, WordCheckMode.selfCheck);
      expect(resolved.reason, SelfCheckFallbackReason.provisionalOrder);

      seq.recordCurrentWord(
        passed: true,
        mode: WordCheckMode.camera,
        cameraAttemptId: 'should_not_be_camera',
      );
      final subs = buildSentenceCameraSubmissions(
        sentence: unit,
        outcomeAtWord: (i) => seq.outcomeAt(0, i),
      );
      expect(subs.single.source, 'SELF_CHECK');
      expect(subs.single.cameraAttemptId, isNull);
    });
  });

  group('Anti-cheat HTTP body assertions (B1, B2, B4, B5, SF1)', () {
    testWidgets(
      'B1: CAMERA quiz self-check sends selfCheck:true + empty recognizedLabel + bypassReason (never word label or cameraAttemptId)',
      (tester) async {
        final recorded = <({String method, String path, Map<String, dynamic> body})>[];
        final api = _mockApiClient((req) async {
          final body = req.body.isNotEmpty
              ? Map<String, dynamic>.from(jsonDecode(req.body) as Map)
              : <String, dynamic>{};
          recorded.add((method: req.method, path: req.url.path, body: body));
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/learning/quizzes/$_quizId') &&
              req.method == 'GET') {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'status': 'DRAFT',
                'kind': 'CAMERA',
                'questions': [
                  {
                    'type': 'WORD',
                    'entryId': _word2Id,
                    'topicId': _topicId,
                    'word': 'Cảm ơn',
                    'definition': 'Lời cảm ơn',
                    'signTemplate': null,
                    'cameraExempt': false,
                    'captured': false,
                    'capturedAt': null,
                    'selfCheck': false,
                    'correct': null,
                    'bypassReason': null,
                    'recognizedLabel': '',
                    'videoUrl': '',
                    'thumbnailUrl': '',
                    'imageUrls': <String>[],
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/captures') && req.method == 'PATCH') {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'status': 'DRAFT',
                'kind': 'CAMERA',
                'questions': [
                  {
                    'type': 'WORD',
                    'entryId': _word2Id,
                    'topicId': _topicId,
                    'word': 'Cảm ơn',
                    'captured': true,
                    'selfCheck': true,
                    'correct': true,
                    'bypassReason': 'NO_TEMPLATE',
                    'recognizedLabel': '',
                    'videoUrl': '',
                    'thumbnailUrl': '',
                    'imageUrls': <String>[],
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/submit') && req.method == 'POST') {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'status': 'COMPLETED',
                'kind': 'CAMERA',
                'questions': const [],
                'result': {'score': 0, 'items': const []},
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final service = _MockTemplateLearningService(client: api);

        await tester.pumpWidget(
          _wrapApp(
            const CameraRecallReviewScreen(quizId: _quizId),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-reveal-btn')),
        );
        await _tapVisible(
          tester,
          find.byKey(const ValueKey('selfcheck-pass-btn')),
        );
        // Deferred commit: nothing written before Next is tapped (B4).
        expect(
          recorded.where((r) => r.path.endsWith('/captures')),
          isEmpty,
        );

        await _tapVisible(
          tester,
          find.byKey(const ValueKey('camera-review-next-btn')),
        );

        final captureReq = recorded.singleWhere(
          (r) => r.path.endsWith('/learning/quizzes/$_quizId/captures'),
        );
        expect(captureReq.body['entryId'], _word2Id);
        expect(captureReq.body['recognizedLabel'], '');
        expect(captureReq.body['selfCheck'], isTrue);
        expect(captureReq.body['correct'], isTrue);
        expect(captureReq.body['bypassReason'], 'NO_TEMPLATE');
        expect(captureReq.body.containsKey('cameraAttemptId'), isFalse);
        expect(
          recorded.where((r) => r.path.endsWith('/camera-attempts')),
          isEmpty,
        );
        expect(
          recorded.where((r) => r.path.endsWith('/submit')),
          hasLength(1),
        );
      },
    );

    testWidgets(
      'B1 + B5: VIDEO_RECALL self-check sends __self_check__ + SAME_MEANING with assignmentId (never exact word)',
      (tester) async {
        final recorded = <({String method, String path, Map<String, dynamic> body})>[];
        final api = _mockApiClient((req) async {
          final body = req.body.isNotEmpty
              ? Map<String, dynamic>.from(jsonDecode(req.body) as Map)
              : <String, dynamic>{};
          recorded.add((method: req.method, path: req.url.path, body: body));
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/learning/quizzes/$_quizId') &&
              req.method == 'GET') {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'assignmentId': _assignmentId,
                'status': 'DRAFT',
                'kind': 'VIDEO_RECALL',
                'answers': [''],
                'questions': [
                  {
                    'entryId': _word2Id,
                    'topicId': _topicId,
                    'word': 'Cảm ơn',
                    'prompt': 'Ký hiệu này có nghĩa là gì?',
                    'videoUrl': '',
                    'thumbnailUrl': '',
                    'imageUrls': <String>[],
                    'hint': null,
                    'response': null,
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/learning/topics/$_topicId')) {
            return _jsonResp({
              'success': true,
              'data': {
                'topic': {'_id': _topicId, 'name': 'Chào hỏi'},
                'enrolled': true,
                'summary': {'total': 1, 'learning': 0, 'remembered': 0, 'review': 1},
                'items': [
                  {
                    '_id': _word2Id,
                    'word': 'Cảm ơn',
                    'definition': 'Bày tỏ lòng biết ơn',
                    'stage': 'REVIEW',
                  },
                ],
                'pagination': {'page': 1, 'pages': 1, 'total': 1, 'pageSize': 20},
              },
            });
          }
          if (req.url.path.endsWith('/check') ||
              req.url.path.endsWith('/assessment')) {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'assignmentId': _assignmentId,
                'status': 'DRAFT',
                'kind': 'VIDEO_RECALL',
                'answers': ['__self_check__'],
                'questions': [
                  {
                    'entryId': _word2Id,
                    'topicId': _topicId,
                    'word': 'Cảm ơn',
                    'response': {
                      'match': 'DIFFERENT',
                      'assessment': req.url.path.endsWith('/assessment')
                          ? 'SAME_MEANING'
                          : null,
                    },
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/submit')) {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'assignmentId': _assignmentId,
                'status': 'COMPLETED',
                'kind': 'VIDEO_RECALL',
                'questions': const [],
                'result': {'score': 0, 'items': const []},
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final service = _MockTemplateLearningService(client: api);

        await tester.pumpWidget(
          _wrapApp(
            const CameraRecallReviewScreen(
              quizId: _quizId,
              assignmentId: _assignmentId,
            ),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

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

        final checkReq = recorded.singleWhere((r) => r.path.endsWith('/check'));
        expect(checkReq.body['answer'], '__self_check__');
        expect(checkReq.body['answer'], isNot('Cảm ơn'));
        expect(checkReq.body['skip'], isFalse);
        expect(checkReq.body['assignmentId'], _assignmentId);

        final assessReq = recorded.singleWhere(
          (r) => r.path.endsWith('/assessment'),
        );
        expect(assessReq.body['assessment'], 'SAME_MEANING');
        expect(assessReq.body['assignmentId'], _assignmentId);

        final submitReq = recorded.singleWhere(
          (r) => r.path.endsWith('/submit'),
        );
        expect(submitReq.body['assignmentId'], _assignmentId);
      },
    );

    testWidgets(
      'B2: TopicSentenceCameraReviewScreen promotes lesson-cleared LEARNING words, calls GET /sentences/camera (not ARRANGE_SIGNS), and POSTs honest per-word /camera-review',
      (tester) async {
        final recorded = <({String method, String path, Map<String, dynamic> body})>[];
        var promotedCount = 0;
        final api = _mockApiClient((req) async {
          final body = req.body.isNotEmpty
              ? Map<String, dynamic>.from(jsonDecode(req.body) as Map)
              : <String, dynamic>{};
          recorded.add((method: req.method, path: req.url.path, body: body));
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/progress') && req.method == 'PATCH') {
            promotedCount++;
            return _jsonResp({
              'success': true,
              'data': {'stage': body['stage']},
            });
          }
          if (req.url.path.endsWith('/learning/topics/$_topicId/sentences/camera')) {
            // Sentences only unlock once the topic's LEARNING words have been promoted!
            final unlocked = promotedCount >= 2;
            return _jsonResp({
              'success': true,
              'data': {
                'units': [
                  {
                    'id': _unit1Id,
                    'topicId': _topicId,
                    'order': 1,
                    'title': 'Bài học câu 1',
                    'type': 'SENTENCE',
                    'contentVersion': 3,
                    'locked': !unlocked,
                    'lockReason': unlocked ? null : 'WORDS_REQUIRED',
                    'unlock': {
                      'required': 2,
                      'remembered': promotedCount,
                      'threshold': 2,
                    },
                    'availableExerciseTypes': unlocked ? ['ARRANGE_SIGNS'] : [],
                    'progress': unlocked
                        ? {
                            'seen': false,
                            'meaningCorrect': false,
                            'orderCorrect': false,
                            'attempts': 0,
                            'firstTryCorrect': 0,
                            'nextReviewAt': null,
                          }
                        : null,
                    'orderApproved': true,
                    'orderReviewStatus': 'OWNER_APPROVED',
                    if (unlocked) 'vietnameseMeaning': 'Tôi uống nước.',
                    if (unlocked) 'progressAttempts': 0,
                    if (unlocked)
                      'words': [
                        {
                          'entryId': _word1Id,
                          'word': 'tôi',
                          'videoUrl': '',
                          'thumbnailUrl': '',
                          'signTemplate': null,
                        },
                        {
                          'entryId': _word2Id,
                          'word': 'uống nước',
                          'videoUrl': '',
                          'thumbnailUrl': '',
                          'signTemplate': null,
                        },
                      ],
                  },
                ],
                'summary': {
                  'total': 1,
                  'unlocked': unlocked ? 1 : 0,
                  'seen': 0,
                  'meaningCorrect': 0,
                  'due': 0,
                },
              },
            });
          }
          if (req.url.path.endsWith('/learning/sentences/$_unit1Id/camera-review') &&
              req.method == 'POST') {
            return _jsonResp({
              'success': true,
              'data': {
                'unitId': _unit1Id,
                'contentVersion': 3,
                'correct': false,
                'cameraPass': false,
                'selfCheck': true,
                'score': 0,
                'stage': 'REVIEW',
                'reviewStep': 0,
                'nextReviewAt': null,
                'progressAttempts': 1,
                'replayed': false,
                'applied': true,
                'items': const [],
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final learningService = _MockTemplateLearningService(client: api);
        final sentenceService = SentenceService(client: api);

        await tester.pumpWidget(
          _wrapApp(
            TopicSentenceCameraReviewScreen(
              topicId: _topicId,
              service: learningService,
              sentenceService: sentenceService,
              initialTopicWords: [
                {
                  '_id': _word1Id,
                  'word': 'tôi',
                  'stage': 'LEARNING',
                  'cameraStatus': 'PASSED',
                },
                {
                  '_id': _word2Id,
                  'word': 'uống nước',
                  'stage': 'LEARNING',
                  'cameraStatus': 'NOT_APPLICABLE',
                },
              ],
            ),
            learning: learningService,
            sentences: sentenceService,
          ),
        );
        await tester.pumpAndSettle();

        // Topic sentences unlocked on first completion & display true meaning/order.
        expect(find.text('Tôi uống nước.'), findsOneWidget);
        expect(find.text('1. tôi'), findsOneWidget);
        expect(find.text('2. uống nước'), findsOneWidget);
        expect(
          recorded.where((r) => r.path.contains('/exercises')),
          isEmpty,
        );

        // Word 1: self-check PASS -> Next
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

        // Word 2: self-check FAIL -> Submit sentence camera-review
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

        final submitReq = recorded.singleWhere(
          (r) => r.path.endsWith('/learning/sentences/$_unit1Id/camera-review'),
        );
        expect(submitReq.body['contentVersion'], 3);
        expect(submitReq.body['progressAttempts'], 0);
        expect(submitReq.body['mode'], 'LEARN');
        final words = submitReq.body['words'] as List;
        expect(words.length, 2);
        expect(words[0]['entryId'], _word1Id);
        expect(words[0]['source'], 'SELF_CHECK');
        expect(words[0]['outcome'], 'PASS');
        expect(words[0]['bypassReason'], 'NO_TEMPLATE');
        expect(words[1]['entryId'], _word2Id);
        expect(words[1]['source'], 'SELF_CHECK');
        expect(words[1]['outcome'], 'FAIL');
        expect(words[1]['bypassReason'], 'NO_TEMPLATE');
      },
    );

    testWidgets(
      'SF1: Resuming a partially captured CAMERA draft quiz starts at the first uncaptured question',
      (tester) async {
        final api = _mockApiClient((req) async {
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/learning/quizzes/$_quizId')) {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'topicId': _topicId,
                'status': 'DRAFT',
                'kind': 'CAMERA',
                'questions': [
                  {
                    'type': 'WORD',
                    'entryId': _word1Id,
                    'topicId': _topicId,
                    'word': 'Xin chào',
                    'definition': 'Lời chào',
                    'signTemplate': null,
                    'cameraExempt': false,
                    'captured': true,
                    'capturedAt': '2026-12-16T00:00:00Z',
                    'selfCheck': true,
                    'correct': true,
                    'bypassReason': 'NO_TEMPLATE',
                    'recognizedLabel': '',
                  },
                  {
                    'type': 'WORD',
                    'entryId': _word2Id,
                    'topicId': _topicId,
                    'word': 'Cảm ơn',
                    'definition': 'Lời cảm ơn',
                    'signTemplate': null,
                    'cameraExempt': false,
                    'captured': false,
                    'capturedAt': null,
                    'selfCheck': false,
                    'correct': null,
                    'bypassReason': null,
                    'recognizedLabel': '',
                  },
                ],
                'result': null,
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final service = _MockTemplateLearningService(client: api);

        await tester.pumpWidget(
          _wrapApp(
            const CameraRecallReviewScreen(quizId: _quizId),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

        // Resumes directly on Question 2 ("Cảm ơn"), skipping captured Question 1.
        expect(find.text('Câu 2 / 2'), findsOneWidget);
        expect(find.text('Cảm ơn'), findsWidgets);
      },
    );

    testWidgets(
      'B4: 429 CAMERA_COOLDOWN exposes retry-submit & discard buttons instead of deadlocking',
      (tester) async {
        final service = _RvAppLearningService()
          ..failNextCameraAttempt429 = true;
        final source = FakeLandmarkSource();
        addTearDown(source.events.close);
        WordReviewOutcome? confirmedOutcome;

        await tester.pumpWidget(
          _wrapApp(
            Scaffold(
              body: SingleChildScrollView(
                child: CameraReviewStageCard(
                  word: const CameraReviewWord(
                    entryId: _word1Id,
                    topicId: _topicId,
                    word: 'Xin chào',
                    signTemplate: _readyTemplateMap,
                  ),
                  service: service,
                  policy: _testPolicy,
                  stage: ReviewStage.prepare,
                  checkMode: WordCheckMode.camera,
                  submitCameraAttempt: true,
                  landmarkSourceFactory: () => source,
                  nextLabel: 'Từ tiếp theo',
                  onStageChanged: (_) {},
                  onResult: (outcome) => confirmedOutcome = outcome,
                  onNext: () {},
                ),
              ),
            ),
            learning: service,
          ),
        );
        await tester.pumpAndSettle();

        // Turn on camera and emit frames including NaN pose coordinates (SF3 check too!).
        await tester.ensureVisible(
          find.byKey(const ValueKey('camera-review-enable-btn')),
        );
        await tester.tap(find.byKey(const ValueKey('camera-review-enable-btn')));
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await tester.pump();

        final nanPose = List.generate(
          33,
          (_) => [double.nan, double.nan, double.nan, 0.0],
        );
        source.events.add(
          LandmarkFrame(
            timestampMs: 100,
            aspect: 16 / 9,
            front: true,
            mirrored: false,
            hands: const [null, null],
            pose: nanPose,
          ),
        );
        await tester.pump();
        expect(tester.takeException(), isNull);

        // Start recording -> trigger 429 CAMERA_COOLDOWN on submission.
        await tester.ensureVisible(
          find.byKey(const ValueKey('camera-review-record-btn')),
        );
        await tester.tap(find.byKey(const ValueKey('camera-review-record-btn')));
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        for (final sample in raw().frames) {
          source.events.add(
            LandmarkFrame(
              timestampMs: sample.timestampMs,
              aspect: 1.0,
              front: true,
              mirrored: false,
              hands: sample.hands,
              pose: sample.pose,
            ),
          );
        }
        await tester.pump();
        await tester.pump(const Duration(seconds: 8));
        await tester.runAsync(() async {
          final deadline = DateTime.now().add(const Duration(seconds: 5));
          while (service.cameraAttempts == 0 &&
              DateTime.now().isBefore(deadline)) {
            await Future<void>.delayed(const Duration(milliseconds: 25));
          }
        });
        await tester.pump();

        // Pending attempt failed with 429 -> retry-submit and discard buttons appear!
        expect(service.cameraAttempts, 1);
        expect(
          find.byKey(const ValueKey('camera-review-retry-submit-btn')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('camera-review-discard-pending-btn')),
          findsOneWidget,
        );

        // Wait for 2s cooldown to clear, then retry submitting the same pending attempt.
        await tester.pump(const Duration(seconds: 3));
        await tester.ensureVisible(
          find.byKey(const ValueKey('camera-review-retry-submit-btn')),
        );
        await tester.tap(
          find.byKey(const ValueKey('camera-review-retry-submit-btn')),
        );
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await tester.pump();
        expect(service.cameraAttempts, 2);
        expect(confirmedOutcome, isNotNull);
        expect(confirmedOutcome!.mode, WordCheckMode.camera);
        expect(confirmedOutcome!.cameraAttemptId, isNotEmpty);
      },
    );
  });

  group('End-of-topic Ôn theo câu & self-check fallback', () {
    testWidgets(
      'keeps camera OFF until Bật camera tapped, falls back to self-check on permission denied & no-template, and submits honest sentence camera-review',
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

        expect(sentences.arrangeExerciseCalls, 0);
        expect(
          find.byKey(const ValueKey('sentence-word-chips-card')),
          findsOneWidget,
        );
        expect(find.byKey(const ValueKey('review-stage-stepper')), findsOneWidget);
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

        // Word 1: reveal -> Đúng -> Next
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

        // Word 2 (no template): reveal -> Chưa đúng -> Submit sentence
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

        expect(sentences.cameraReviews.length, 1);
        expect(sentences.cameraReviews.single.words[0].source, 'SELF_CHECK');
        expect(
          sentences.cameraReviews.single.words[0].bypassReason,
          'PERMISSION_DENIED',
        );
        expect(sentences.cameraReviews.single.words[1].source, 'SELF_CHECK');
        expect(
          sentences.cameraReviews.single.words[1].bypassReason,
          'NO_TEMPLATE',
        );
        expect(
          find.byKey(const ValueKey('camera-review-summary')),
          findsOneWidget,
        );
        expect(find.text('Đã đạt 1/2 từ'), findsOneWidget);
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

  group('No multiple choice or typing in review entry points & combined flow (B3)', () {
    testWidgets(
      'TodayReviewScreen defaults to Ôn kết hợp, starts CAMERA mixed quiz, and submits honest captures + sentence camera-review',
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

        final combinedChip = tester.widget<ChoiceChip>(
          find.byKey(const ValueKey('today-review-mode-combined')),
        );
        expect(combinedChip.selected, isTrue);
        expect(find.text('Chọn nghĩa đúng'), findsNothing);
        expect(find.text('Xem video chọn đáp án'), findsNothing);
        expect(find.text('Tự nhớ nghĩa'), findsNothing);
        expect(find.byType(TextField), findsNothing);

        await _tapVisible(
          tester,
          find.byKey(const ValueKey('today-review-start-btn')),
        );
        expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
        expect(service.startReviewCalls, 1);
        expect(service.lastReviewFormat, 'CAMERA');
        expect(service.lastIncludeSentences, isTrue);
        expect(find.text('Mục 1/3'), findsOneWidget);

        // Item 1 (word 1): self-check PASS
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

        // Item 2 (word 2): self-check FAIL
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

        // Item 3 (sentence with 2 words): self-check both words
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

        // Honest captures: selfCheck=true, empty recognizedLabel, no cameraAttemptId
        expect(service.savedCaptures.length, 2);
        expect(service.savedCaptures[0]['recognizedLabel'], '');
        expect(service.savedCaptures[0]['selfCheck'], isTrue);
        expect(service.savedCaptures[0]['correct'], isTrue);
        expect(service.savedCaptures[1]['correct'], isFalse);
        expect(sentences.cameraReviews.length, 1);
        expect(sentences.cameraReviews.single.quizId, _quizId);
        expect(sentences.cameraReviews.single.mode, 'REVIEW');
        expect(service.submitQuizCalls, 1);
        expect(
          find.byKey(const ValueKey('camera-review-summary')),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'B3: AccessGate routes /learn/quiz/:id (any format) and /learn/sentence-review to camera review screens without typing or multiple choice',
      (tester) async {
        final auth = await authenticatedProvider();
        addTearDown(auth.dispose);
        final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
        addTearDown(state.dispose);
        final service = _RvAppLearningService();
        final sentences = FakeSentenceService();

        await tester.pumpWidget(
          SignVoiceApp(
            auth: auth,
            state: state,
            initialScreen: '/learn/quiz/$_quizId?format=choice',
            learningService: service,
            sentenceService: sentences,
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(CameraRecallReviewScreen), findsOneWidget);
        expect(find.byType(TextField), findsNothing);

        await tester.pumpWidget(
          SignVoiceApp(
            key: UniqueKey(),
            auth: auth,
            state: state,
            initialScreen: '/learn/sentence-review',
            learningService: service,
            sentenceService: sentences,
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
        expect(find.byType(TextField), findsNothing);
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
        expect(ref.status, 'READY');
      },
    );
  });

  group('RVAPP-FIX2: B2-1 cross-topic sentences, B2-2 homework listing, SF2-1 collection quiz', () {
    Map<String, dynamic> crossTopicSentenceDto({bool includeThirdExempt = true}) => {
      'id': _unit1Id,
      'topicId': _topicId,
      'order': 1,
      'title': 'Bài học câu 1',
      'type': 'SENTENCE',
      'contentVersion': 3,
      'locked': false,
      'lockReason': null,
      'unlock': {'required': 2, 'remembered': 2, 'threshold': 2},
      'availableExerciseTypes': ['ARRANGE_SIGNS'],
      'progress': {
        'seen': true,
        'meaningCorrect': true,
        'orderCorrect': false,
        'attempts': 2,
        'firstTryCorrect': 1,
        'nextReviewAt': null,
      },
      'orderApproved': true,
      'orderReviewStatus': 'OWNER_APPROVED',
      'vietnameseMeaning': 'Tôi uống nước.',
      'progressAttempts': 2,
      'words': [
        {
          'entryId': _word1Id,
          'topicId': _topicId,
          'word': 'tôi',
          'cameraExempt': false,
          'videoUrl': '',
          'thumbnailUrl': '',
          'signTemplate': _readyTemplateMap,
        },
        {
          'entryId': _word2Id,
          'topicId': _otherTopicId,
          'word': 'uống nước',
          'cameraExempt': false,
          'videoUrl': '',
          'thumbnailUrl': '',
          'signTemplate': _readyTemplateMap,
        },
        if (includeThirdExempt)
          {
            'entryId': _word3Id,
            'topicId': _otherTopicId,
            'word': 'A',
            'cameraExempt': true,
            'videoUrl': '',
            'thumbnailUrl': '',
            'signTemplate': _readyTemplateMap,
          },
      ],
    };

    Future<void> driveCameraPass(
      WidgetTester tester,
      FakeLandmarkSource source,
      bool Function() isSubmitted,
    ) async {
      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-review-enable-btn')),
      );
      await tester.tap(find.byKey(const ValueKey('camera-review-enable-btn')));
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pump();

      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-review-record-btn')),
      );
      await tester.tap(find.byKey(const ValueKey('camera-review-record-btn')));
      await tester.pump(const Duration(seconds: 3));
      await tester.pump();
      for (final sample in raw().frames) {
        source.events.add(
          LandmarkFrame(
            timestampMs: sample.timestampMs,
            aspect: 1.0,
            front: true,
            mirrored: false,
            hands: sample.hands,
            pose: sample.pose,
          ),
        );
      }
      await tester.pump();
      await tester.pump(const Duration(seconds: 8));
      await tester.runAsync(() async {
        final deadline = DateTime.now().add(const Duration(seconds: 5));
        while (!isSubmitted() && DateTime.now().isBefore(deadline)) {
          await Future<void>.delayed(const Duration(milliseconds: 25));
        }
      });
      await tester.pumpAndSettle();
    }

    test(
      'B2-1: decodeCameraSentenceUnit + SentenceReviewUnit preserve per-word topicId and cameraExempt (never overwritten by unit.topicId)',
      () {
        final rawDto = crossTopicSentenceDto();
        final decoded = decodeCameraSentenceUnit(rawDto);
        expect(decoded, isNotNull);
        expect(decoded!.words[0].topicId, _topicId);
        expect(decoded.words[0].cameraExempt, isFalse);
        expect(decoded.words[1].topicId, _otherTopicId);
        expect(decoded.words[1].cameraExempt, isFalse);
        expect(decoded.words[2].topicId, _otherTopicId);
        expect(decoded.words[2].cameraExempt, isTrue);

        // Even if topicWordsById carries a synthetic unit.topicId tag, word.topicId wins.
        final fromUnit = SentenceReviewUnit.fromCameraSentence(
          decoded,
          topicWordsById: {
            _word2Id: {
              '_id': _word2Id,
              'topicId': _topicId,
              'word': 'uống nước',
              'definition': 'Uống nước',
            },
          },
        );
        expect(fromUnit.words[0].topicId, _topicId);
        expect(fromUnit.words[1].topicId, _otherTopicId);
        expect(fromUnit.words[1].definition, 'Uống nước');
        expect(fromUnit.words[2].topicId, _otherTopicId);
        expect(fromUnit.words[2].cameraExempt, isTrue);
        expect(fromUnit.words[2].hasTemplate(_testPolicy), isFalse);

        // Mixed-quiz embedded sentence DTO preserves cross-topic topicId + cameraExempt too.
        final fromQuiz = SentenceReviewUnit.fromQuizSentenceJson(
          rawDto,
          fallbackTopicId: _topicId,
        );
        expect(fromQuiz, isNotNull);
        expect(fromQuiz!.words[1].topicId, _otherTopicId);
        expect(fromQuiz.words[2].topicId, _otherTopicId);
        expect(fromQuiz.words[2].cameraExempt, isTrue);
      },
    );

    testWidgets(
      'B2-1: all 3 sentence camera flows post /camera-attempts to each word topicId (not unit.topicId) and self-check cameraExempt words',
      (tester) async {
        final attemptPosts = <({String path, String entryId})>[];
        final sentenceSubmissions = <Map<String, dynamic>>[];

        ApiClient makeCrossTopicApi() => _mockApiClient((req) async {
          final body = req.body.isNotEmpty
              ? Map<String, dynamic>.from(jsonDecode(req.body) as Map)
              : <String, dynamic>{};
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/learning/topics/$_topicId/sentences/camera')) {
            return _jsonResp({
              'success': true,
              'data': {
                'units': [crossTopicSentenceDto()],
                'summary': {
                  'total': 1,
                  'unlocked': 1,
                  'seen': 1,
                  'meaningCorrect': 1,
                  'due': 1,
                },
              },
            });
          }
          if (req.url.path.endsWith('/learning/sentences/camera-review-due')) {
            return _jsonResp({
              'success': true,
              'data': {
                'units': [crossTopicSentenceDto(includeThirdExempt: false)],
                'summary': {'due': 1},
                'limit': 30,
              },
            });
          }
          if (req.url.path.endsWith('/learning/review/start') &&
              req.method == 'POST') {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'status': 'DRAFT',
                'kind': 'CAMERA',
                'libraryChanged': false,
                'grading': false,
                'createdAt': '2026-12-16T00:00:00.000Z',
                'questions': [
                  {
                    'type': 'SENTENCE',
                    'unitId': _unit1Id,
                    'topicId': _topicId,
                    'captured': false,
                    'sentence': crossTopicSentenceDto(includeThirdExempt: false),
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/camera-attempts') && req.method == 'POST') {
            attemptPosts.add((
              path: req.url.path,
              entryId: '${body['entryId'] ?? ''}',
            ));
            return _jsonResp({
              'success': true,
              'data': {
                'passed': true,
                'bypass': false,
                'unlocked': true,
                'bestScore': 0.92,
                'attemptId': body['attemptId'],
              },
            });
          }
          if (req.url.path.endsWith('/learning/sentences/$_unit1Id/camera-review') &&
              req.method == 'POST') {
            sentenceSubmissions.add(body);
            return _jsonResp({
              'success': true,
              'data': {
                'unitId': _unit1Id,
                'contentVersion': 3,
                'correct': true,
                'cameraPass': false,
                'selfCheck': false,
                'score': 10,
                'stage': 'REMEMBERED',
                'reviewStep': 1,
                'nextReviewAt': null,
                'progressAttempts': 3,
                'replayed': false,
                'applied': true,
              },
            });
          }
          if (req.url.path.endsWith('/learning/quizzes/$_quizId/submit')) {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'status': 'COMPLETED',
                'kind': 'CAMERA',
                'questions': const [],
                'result': {'score': 10, 'items': const []},
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });

        // Flow 1: End-of-topic "Ôn theo câu" (3 words: _topicId, _otherTopicId, cameraExempt).
        final api1 = makeCrossTopicApi();
        addTearDown(api1.dispose);
        final svc1 = _MockTemplateLearningService(client: api1);
        final sent1 = SentenceService(client: api1);
        final sources1 = <FakeLandmarkSource>[];
        FakeLandmarkSource nextSource1() {
          final s = FakeLandmarkSource();
          sources1.add(s);
          addTearDown(s.events.close);
          return s;
        }

        await tester.pumpWidget(
          _wrapApp(
            TopicSentenceCameraReviewScreen(
              topicId: _topicId,
              service: svc1,
              sentenceService: sent1,
              initialTopicWords: [
                {'_id': _word1Id, 'word': 'tôi', 'stage': 'REMEMBERED'},
              ],
              landmarkSourceFactory: nextSource1,
            ),
            learning: svc1,
            sentences: sent1,
          ),
        );
        await tester.pumpAndSettle();

        // Word 1 (_topicId): camera PASS
        await driveCameraPass(tester, sources1.last, () => attemptPosts.isNotEmpty);
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        // Word 2 (_otherTopicId): camera PASS -> must POST to _otherTopicId, not _topicId!
        await driveCameraPass(tester, sources1.last, () => attemptPosts.length >= 2);
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        // Word 3 (cameraExempt: true despite READY signTemplate): forces self-check!
        expect(find.byKey(const ValueKey('selfcheck-fallback-panel')), findsOneWidget);
        expect(find.byKey(const ValueKey('camera-review-enable-btn')), findsNothing);
        await _tapVisible(tester, find.byKey(const ValueKey('selfcheck-reveal-btn')));
        await _tapVisible(tester, find.byKey(const ValueKey('selfcheck-pass-btn')));
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        expect(attemptPosts.length, 2);
        expect(attemptPosts[0].path, endsWith('/learning/topics/$_topicId/camera-attempts'));
        expect(attemptPosts[0].entryId, _word1Id);
        expect(attemptPosts[1].path, endsWith('/learning/topics/$_otherTopicId/camera-attempts'));
        expect(attemptPosts[1].entryId, _word2Id);
        expect(sentenceSubmissions.length, 1);
        final flow1Words = sentenceSubmissions.last['words'] as List;
        expect(flow1Words[0]['source'], 'CAMERA');
        expect(flow1Words[1]['source'], 'CAMERA');
        expect(flow1Words[2]['source'], 'SELF_CHECK');

        // Flow 2: "Ôn câu bằng camera" (sentenceCamera mode).
        attemptPosts.clear();
        final api2 = makeCrossTopicApi();
        addTearDown(api2.dispose);
        final svc2 = _MockTemplateLearningService(client: api2);
        final sent2 = SentenceService(client: api2);
        final sources2 = <FakeLandmarkSource>[];
        FakeLandmarkSource nextSource2() {
          final s = FakeLandmarkSource();
          sources2.add(s);
          addTearDown(s.events.close);
          return s;
        }

        await tester.pumpWidget(
          _wrapApp(
            CombinedCameraReviewScreen(
              key: UniqueKey(),
              service: svc2,
              sentenceService: sent2,
              mode: CombinedReviewMode.sentenceCamera,
              landmarkSourceFactory: nextSource2,
            ),
            learning: svc2,
            sentences: sent2,
          ),
        );
        await tester.pumpAndSettle();

        await driveCameraPass(tester, sources2.last, () => attemptPosts.isNotEmpty);
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));
        await driveCameraPass(tester, sources2.last, () => attemptPosts.length >= 2);
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        expect(attemptPosts[0].path, endsWith('/learning/topics/$_topicId/camera-attempts'));
        expect(attemptPosts[1].path, endsWith('/learning/topics/$_otherTopicId/camera-attempts'));

        // Flow 3: "Ôn kết hợp" (combined mode with embedded cross-topic sentence DTO).
        attemptPosts.clear();
        final api3 = makeCrossTopicApi();
        addTearDown(api3.dispose);
        final svc3 = _MockTemplateLearningService(client: api3);
        final sent3 = SentenceService(client: api3);
        final sources3 = <FakeLandmarkSource>[];
        FakeLandmarkSource nextSource3() {
          final s = FakeLandmarkSource();
          sources3.add(s);
          addTearDown(s.events.close);
          return s;
        }

        await tester.pumpWidget(
          _wrapApp(
            CombinedCameraReviewScreen(
              key: UniqueKey(),
              service: svc3,
              sentenceService: sent3,
              mode: CombinedReviewMode.combined,
              landmarkSourceFactory: nextSource3,
            ),
            learning: svc3,
            sentences: sent3,
          ),
        );
        await tester.pumpAndSettle();

        await driveCameraPass(tester, sources3.last, () => attemptPosts.isNotEmpty);
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));
        await driveCameraPass(tester, sources3.last, () => attemptPosts.length >= 2);
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        expect(attemptPosts[0].path, endsWith('/learning/topics/$_topicId/camera-attempts'));
        expect(attemptPosts[1].path, endsWith('/learning/topics/$_otherTopicId/camera-attempts'));
      },
    );

    testWidgets(
      'B2-2: partial-topic homework sends assignmentId on GET /sentences/camera (initial + reload) so only assigned sentences load and submit succeeds',
      (tester) async {
        final listedQueries = <Map<String, String>>[];
        final submittedBodies = <Map<String, dynamic>>[];
        var promotedCount = 0;

        final api = _mockApiClient((req) async {
          final body = req.body.isNotEmpty
              ? Map<String, dynamic>.from(jsonDecode(req.body) as Map)
              : <String, dynamic>{};
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/progress') && req.method == 'PATCH') {
            promotedCount++;
            return _jsonResp({
              'success': true,
              'data': {'stage': body['stage']},
            });
          }
          if (req.url.path.endsWith('/learning/topics/$_topicId/sentences/camera')) {
            listedQueries.add(Map<String, String>.from(req.url.queryParameters));
            final hasAssignment =
                req.url.queryParameters['assignmentId'] == _assignmentId;
            if (!hasAssignment) {
              // Without assignmentId, server returns an unassigned sentence that fails on submit.
              return _jsonResp({
                'success': true,
                'data': {
                  'units': [
                    {
                      'id': _unit2Id,
                      'topicId': _topicId,
                      'order': 2,
                      'title': 'Bài học câu 2',
                      'type': 'SENTENCE',
                      'contentVersion': 1,
                      'locked': false,
                      'lockReason': null,
                      'unlock': {'required': 1, 'remembered': 1, 'threshold': 1},
                      'availableExerciseTypes': ['ARRANGE_SIGNS'],
                      'progress': null,
                      'orderApproved': true,
                      'orderReviewStatus': 'OWNER_APPROVED',
                      'vietnameseMeaning': 'Câu ngoài bài tập.',
                      'progressAttempts': 0,
                      'words': [
                        {
                          'entryId': _word3Id,
                          'topicId': _topicId,
                          'word': 'ngoài bài tập',
                          'cameraExempt': false,
                          'videoUrl': '',
                          'thumbnailUrl': '',
                          'signTemplate': null,
                        },
                      ],
                    },
                  ],
                  'summary': {
                    'total': 1,
                    'unlocked': 1,
                    'seen': 0,
                    'meaningCorrect': 0,
                    'due': 0,
                  },
                },
              });
            }
            // With assignmentId: locked until assigned word is promoted, then only assigned sentence.
            final unlocked = promotedCount >= 1;
            return _jsonResp({
              'success': true,
              'data': {
                'units': [
                  {
                    'id': _unit1Id,
                    'topicId': _topicId,
                    'order': 1,
                    'title': 'Bài học câu 1',
                    'type': 'SENTENCE',
                    'contentVersion': 2,
                    'locked': !unlocked,
                    'lockReason': unlocked ? null : 'WORDS_REQUIRED',
                    'unlock': {
                      'required': 1,
                      'remembered': promotedCount,
                      'threshold': 1,
                    },
                    'availableExerciseTypes': unlocked ? ['ARRANGE_SIGNS'] : [],
                    'progress': null,
                    'orderApproved': true,
                    'orderReviewStatus': 'OWNER_APPROVED',
                    if (unlocked) 'vietnameseMeaning': 'Câu trong bài tập.',
                    if (unlocked) 'progressAttempts': 0,
                    if (unlocked)
                      'words': [
                        {
                          'entryId': _word1Id,
                          'topicId': _topicId,
                          'word': 'Xin chào',
                          'cameraExempt': false,
                          'videoUrl': '',
                          'thumbnailUrl': '',
                          'signTemplate': null,
                        },
                      ],
                  },
                ],
                'summary': {
                  'total': 1,
                  'unlocked': unlocked ? 1 : 0,
                  'seen': 0,
                  'meaningCorrect': 0,
                  'due': 0,
                },
              },
            });
          }
          if (req.url.path.endsWith('/learning/sentences/$_unit2Id/camera-review')) {
            return _jsonResp(
              {
                'success': false,
                'error': {
                  'code': 'CLASS_NOT_FOUND',
                  'message': 'Không tìm thấy bài tập.',
                },
              },
              status: 404,
            );
          }
          if (req.url.path.endsWith('/learning/sentences/$_unit1Id/camera-review') &&
              req.method == 'POST') {
            submittedBodies.add(body);
            return _jsonResp({
              'success': true,
              'data': {
                'unitId': _unit1Id,
                'contentVersion': 2,
                'correct': true,
                'cameraPass': false,
                'selfCheck': true,
                'score': 0,
                'stage': 'REMEMBERED',
                'reviewStep': 0,
                'nextReviewAt': null,
                'progressAttempts': 1,
                'replayed': false,
                'applied': true,
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final learningService = _MockTemplateLearningService(client: api);
        final sentenceService = SentenceService(client: api);

        await tester.pumpWidget(
          _wrapApp(
            TopicSentenceCameraReviewScreen(
              topicId: _topicId,
              assignmentId: _assignmentId,
              service: learningService,
              sentenceService: sentenceService,
              initialTopicWords: [
                {
                  '_id': _word1Id,
                  'word': 'Xin chào',
                  'stage': 'LEARNING',
                  'cameraStatus': 'NOT_APPLICABLE',
                },
              ],
            ),
            learning: learningService,
            sentences: sentenceService,
          ),
        );
        await tester.pumpAndSettle();

        // Both initial fetch and post-promotion reload carried ?assignmentId=...
        expect(listedQueries.length, 2);
        expect(listedQueries[0]['assignmentId'], _assignmentId);
        expect(listedQueries[1]['assignmentId'], _assignmentId);
        expect(find.text('Câu trong bài tập.'), findsOneWidget);
        expect(find.text('Câu ngoài bài tập.'), findsNothing);

        await _tapVisible(tester, find.byKey(const ValueKey('selfcheck-reveal-btn')));
        await _tapVisible(tester, find.byKey(const ValueKey('selfcheck-pass-btn')));
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        expect(submittedBodies.length, 1);
        expect(submittedBodies.single['assignmentId'], _assignmentId);
        expect(
          find.byKey(const ValueKey('sentence-camera-save-error')),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey('camera-review-summary')),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'SF2-1: collection quiz hydrates from /sign-collections/:id without topic scans and falls back to /collections/:id when non-poppable',
      (tester) async {
        final paths = <String>[];
        final api = _mockApiClient((req) async {
          paths.add(req.url.toString());
          if (req.url.path.endsWith('/learning/camera-policy')) {
            return _jsonResp({
              'success': true,
              'data': {
                'enabled': true,
                'requiredForProgress': false,
                'scoreThreshold': 0.5,
                'qualityThreshold': 0.8,
                'scorerVersion': 'landmark-dtw-v2',
                'bypassReasons': cameraBypassReasons,
              },
            });
          }
          if (req.url.path.endsWith('/learning/quizzes/$_quizId') &&
              req.method == 'GET') {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'collectionId': _collectionId,
                'collectionName': 'Bộ từ ôn tập',
                'status': 'DRAFT',
                'kind': 'VIDEO_RECALL',
                'answers': [''],
                'questions': [
                  {
                    'entryId': _word3Id,
                    'topicId': _otherTopicId,
                    'prompt': 'Ký hiệu này có nghĩa là gì?',
                    'videoUrl': '',
                    'thumbnailUrl': '',
                    'imageUrls': <String>[],
                    'hint': null,
                    'response': null,
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/sign-collections/$_collectionId')) {
            final page = int.tryParse(req.url.queryParameters['page'] ?? '1') ?? 1;
            return _jsonResp({
              'success': true,
              'data': {
                'collection': {
                  '_id': _collectionId,
                  'name': 'Bộ từ ôn tập',
                  'description': '',
                  'wordCount': 2,
                },
                'items': page == 1
                    ? [
                        {
                          '_id': _word1Id,
                          'word': 'Xin chào',
                          'definition': 'Lời chào',
                          'categoryId': _topicId,
                          'isPersonal': false,
                        },
                      ]
                    : [
                        {
                          '_id': _word3Id,
                          'word': 'Hẹn gặp lại',
                          'definition': 'Lời tạm biệt thân thiện',
                          'categoryId': _otherTopicId,
                          'isPersonal': false,
                          'cameraExempt': false,
                          'signTemplate': null,
                        },
                      ],
                'pagination': {'page': page, 'pages': 2, 'total': 2, 'limit': 10},
              },
            });
          }
          if (req.url.path.endsWith('/check') ||
              req.url.path.endsWith('/assessment')) {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'collectionId': _collectionId,
                'status': 'DRAFT',
                'kind': 'VIDEO_RECALL',
                'answers': ['__self_check__'],
                'questions': [
                  {
                    'entryId': _word3Id,
                    'topicId': _otherTopicId,
                    'response': {
                      'match': 'DIFFERENT',
                      'assessment': req.url.path.endsWith('/assessment')
                          ? 'SAME_MEANING'
                          : null,
                    },
                  },
                ],
                'result': null,
              },
            });
          }
          if (req.url.path.endsWith('/submit')) {
            return _jsonResp({
              'success': true,
              'data': {
                '_id': _quizId,
                'collectionId': _collectionId,
                'status': 'COMPLETED',
                'kind': 'VIDEO_RECALL',
                'questions': const [],
                'result': {'score': 0, 'items': const []},
              },
            });
          }
          return _jsonResp({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final service = _MockTemplateLearningService(client: api);
        final sentences = FakeSentenceService();
        final auth = await authenticatedProvider();
        addTearDown(auth.dispose);
        final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
        addTearDown(state.dispose);

        await tester.pumpWidget(
          SignVoiceApp(
            auth: auth,
            state: state,
            initialScreen: '/learn/quiz/$_quizId?format=camera',
            learningService: service,
            sentenceService: sentences,
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byType(CameraRecallReviewScreen), findsOneWidget);
        // Hydrated from collection pages without scanning /learning/topics/:id!
        expect(find.text('Hẹn gặp lại'), findsOneWidget);
        expect(find.text('Lời tạm biệt thân thiện'), findsOneWidget);
        expect(
          paths.where((p) => p.contains('/learning/topics/')),
          isEmpty,
        );
        expect(
          paths.where((p) => p.contains('/sign-collections/$_collectionId')),
          isNotEmpty,
        );

        // Complete the quiz -> summary button routes to /collections/:id (not /learn/topic/null).
        await _tapVisible(tester, find.byKey(const ValueKey('selfcheck-reveal-btn')));
        await _tapVisible(tester, find.byKey(const ValueKey('selfcheck-pass-btn')));
        await _tapVisible(tester, find.byKey(const ValueKey('camera-review-next-btn')));

        expect(find.text('Về bộ sưu tập'), findsOneWidget);
        await _tapVisible(tester, find.text('Về bộ sưu tập'));
        expect(find.byType(SignCollectionScreen), findsOneWidget);
        expect(
          paths.where((p) => p.contains('/learning/topics/null')),
          isEmpty,
        );
      },
    );
  });
}
