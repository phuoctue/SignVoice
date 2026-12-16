import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'auth_fixtures.dart';

const kSentenceTopicId = '650000000000000000001001';
const kSentenceUnit1Id = '750000000000000000000001';
const kSentenceUnit2Id = '750000000000000000000002';
const kSentenceUnit3Id = '750000000000000000000003';
const kSentenceUnit4Id = '750000000000000000000004';

const kSentenceVideoHash1 =
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const kSentenceVideoHash2 =
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const kSentenceVideoUrl1 = '/sign-media/$kSentenceVideoHash1.mp4';
const kSentenceVideoUrl2 = '/sign-media/$kSentenceVideoHash2.mp4';

const kOptCorrectUuid = '00000000-0000-4000-8000-000000000001';
const kOptWrong1Uuid = '00000000-0000-4000-8000-000000000002';
const kOptWrong2Uuid = '00000000-0000-4000-8000-000000000003';
const kOptWrong3Uuid = '00000000-0000-4000-8000-000000000004';

const kArrangeEntry1Id = '660000000000000000000001';
const kArrangeEntry2Id = '660000000000000000000002';
const kArrangeEntry3Id = '660000000000000000000003';

const kUnit1Meaning = 'Xin chào, bạn khỏe không?';
const kUnit1Gloss = 'XIN-CHÀO · BẠN-KHỎE-KHÔNG';
const kUnit2Meaning = 'Chào, mời vào.';
const kUnit2Gloss = 'CHÀO · MỜI-VÀO';

class FakeSentenceService extends SentenceService {
  FakeSentenceService({
    this.summaryOverride,
    this.emptyPublished = false,
    this.includeUnavailableLocked = false,
    this.failNextSubmitWith,
    this.replayNextSubmit = false,
    this.expireNextExercise = false,
  });

  SentenceUnitSummary? summaryOverride;
  final bool emptyPublished;
  final bool includeUnavailableLocked;
  Object? failNextSubmitWith;
  bool replayNextSubmit;
  bool expireNextExercise;

  int summaryCalls = 0;
  int listCalls = 0;
  final List<({String unitId, SentenceExerciseType type, String exerciseId})>
  startedExercises = [];
  final List<({String unitId, Map<String, dynamic> payload})> submittedAnswers =
      [];

  int _exerciseSeq = 1;
  final Set<String> _seenUnitIds = {};
  final Set<String> _understoodUnitIds = {};
  final Set<String> _orderCorrectUnitIds = {};
  final Map<String, int> _attempts = {};
  final Map<String, int> _firstTryCorrect = {};
  final Map<String, ({String payloadKey, SentenceAnswerVerdict verdict})>
  _receipts = {};

  SentenceUnitSummary _currentSummary() {
    if (summaryOverride != null) return summaryOverride!;
    if (emptyPublished) {
      return const SentenceUnitSummary(
        total: 0,
        unlocked: 0,
        seen: 0,
        meaningCorrect: 0,
      );
    }
    final total = includeUnavailableLocked ? 4 : 3;
    return SentenceUnitSummary(
      total: total,
      unlocked: 2,
      seen: _seenUnitIds.length,
      meaningCorrect: _understoodUnitIds.length,
    );
  }

  @override
  Future<SentenceUnitSummary> topicSummary(String topicId) async {
    summaryCalls++;
    return _currentSummary();
  }

  @override
  Future<TopicSentencesData> listTopicSentences(String topicId) async {
    listCalls++;
    if (emptyPublished) {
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
    SentenceProgressInfo? progressFor(String id) {
      if (!_seenUnitIds.contains(id) && (_attempts[id] ?? 0) == 0) return null;
      return SentenceProgressInfo(
        seen: _seenUnitIds.contains(id),
        meaningCorrect: _understoodUnitIds.contains(id),
        orderCorrect: _orderCorrectUnitIds.contains(id),
        attempts: _attempts[id] ?? 0,
        firstTryCorrect: _firstTryCorrect[id] ?? 0,
        nextReviewAt: _understoodUnitIds.contains(id)
            ? DateTime.now().add(const Duration(days: 3)).toUtc().toIso8601String()
            : null,
      );
    }

    final units = <SentenceUnitItem>[
      SentenceUnitItem(
        id: kSentenceUnit1Id,
        topicId: topicId.toLowerCase(),
        order: 1,
        title: 'Bài học câu 1',
        type: SentenceUnitType.phrase,
        contentVersion: 1,
        locked: false,
        lockReason: null,
        unlock: const SentenceUnlockInfo(
          requiredCount: 5,
          remembered: 5,
          threshold: 4,
        ),
        availableExerciseTypes: const [
          SentenceExerciseType.watchAndPickMeaning,
        ],
        progress: progressFor(kSentenceUnit1Id),
        videoUrl: kSentenceVideoUrl1,
        attribution: 'SignConnect (MIT)',
        license: 'MIT',
      ),
      SentenceUnitItem(
        id: kSentenceUnit2Id,
        topicId: topicId.toLowerCase(),
        order: 2,
        title: 'Bài học câu 2',
        type: SentenceUnitType.sentence,
        contentVersion: 1,
        locked: false,
        lockReason: null,
        unlock: const SentenceUnlockInfo(
          requiredCount: 6,
          remembered: 5,
          threshold: 5,
        ),
        availableExerciseTypes: const [
          SentenceExerciseType.watchAndPickMeaning,
          SentenceExerciseType.arrangeSigns,
        ],
        progress: progressFor(kSentenceUnit2Id),
        videoUrl: kSentenceVideoUrl2,
        attribution: 'SignConnect (MIT)',
        license: 'MIT',
      ),
      SentenceUnitItem(
        id: kSentenceUnit3Id,
        topicId: topicId.toLowerCase(),
        order: 3,
        title: 'Bài học câu 3',
        type: SentenceUnitType.dialogue,
        contentVersion: 1,
        locked: true,
        lockReason: SentenceLockReason.wordsRequired,
        unlock: const SentenceUnlockInfo(
          requiredCount: 12,
          remembered: 9,
          threshold: 10,
        ),
        availableExerciseTypes: const [],
        progress: null,
      ),
      if (includeUnavailableLocked)
        SentenceUnitItem(
          id: kSentenceUnit4Id,
          topicId: topicId.toLowerCase(),
          order: 4,
          title: 'Bài học câu 4',
          type: SentenceUnitType.sentence,
          contentVersion: 1,
          locked: true,
          lockReason: SentenceLockReason.contentUnavailable,
          unlock: const SentenceUnlockInfo(
            requiredCount: 4,
            remembered: 2,
            threshold: 4,
          ),
          availableExerciseTypes: const [],
          progress: null,
        ),
    ];

    return TopicSentencesData(
      units: units,
      summary: SentenceUnitSummary(
        total: units.length,
        unlocked: units.where((u) => !u.locked).length,
        seen: units.where((u) => u.progress?.seen == true).length,
        meaningCorrect:
            units.where((u) => u.progress?.meaningCorrect == true).length,
      ),
    );
  }

  @override
  Future<CameraSentenceListData> listTopicCameraSentences(
    String topicId, {
    String? assignmentId,
  }) async {
    final base = await listTopicSentences(topicId);
    final units = base.units
        .map(
          (u) => CameraSentenceUnit(
            unit: u,
            orderApproved: u.availableExerciseTypes.contains(
              SentenceExerciseType.arrangeSigns,
            ),
            orderReviewStatus: u.availableExerciseTypes.contains(
              SentenceExerciseType.arrangeSigns,
            )
                ? 'OWNER_APPROVED'
                : 'NEEDS_EXPERT_REVIEW',
            vietnameseMeaning: u.locked
                ? ''
                : (u.id == kSentenceUnit1Id ? kUnit1Meaning : kUnit2Meaning),
            progressAttempts: u.progress?.attempts ?? 0,
            words: u.locked
                ? const []
                : const [
                    CameraSentenceWord(
                      entryId: kArrangeEntry1Id,
                      word: 'Xin chào',
                    ),
                    CameraSentenceWord(
                      entryId: kArrangeEntry2Id,
                      word: 'Bạn khỏe không',
                    ),
                  ],
          ),
        )
        .toList(growable: false);
    return CameraSentenceListData(
      units: units,
      summary: base.summary,
    );
  }

  @override
  Future<CameraSentenceListData> reviewDueCamera({
    int limit = 30,
    String? topicId,
  }) async {
    final data = await listTopicCameraSentences(topicId ?? kSentenceTopicId);
    final unlocked = data.units.where((u) => !u.locked).toList(growable: false);
    return CameraSentenceListData(
      units: unlocked,
      summary: SentenceUnitSummary(
        total: unlocked.length,
        unlocked: unlocked.length,
        due: unlocked.length,
        seen: unlocked.length,
        meaningCorrect: unlocked.length,
      ),
      totalDue: unlocked.length,
      batchLimit: limit,
    );
  }

  @override
  Future<CameraSentenceReviewResult> submitCameraSentenceReview(
    String unitId,
    CameraSentenceReviewRequest request,
  ) async {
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
    final normalized = unitId.toLowerCase();
    if (normalized == kSentenceUnit3Id) {
      throw ApiException(
        message: 'Words required',
        code: 'WORDS_REQUIRED',
        statusCode: 409,
      );
    }
    if (type == SentenceExerciseType.arrangeSigns &&
        normalized == kSentenceUnit1Id) {
      throw ApiException(
        message: 'Order not approved',
        code: 'ORDER_NOT_APPROVED',
        statusCode: 409,
      );
    }
    final id = '850000000000000000000${(_exerciseSeq++).toString().padLeft(3, '0')}';
    _seenUnitIds.add(normalized);
    startedExercises.add((unitId: normalized, type: type, exerciseId: id));

    final expiresAt = expireNextExercise
        ? DateTime.now().subtract(const Duration(minutes: 1))
        : DateTime.now().add(const Duration(minutes: 30));
    expireNextExercise = false;

    if (type == SentenceExerciseType.arrangeSigns) {
      return SentenceExerciseData(
        exerciseId: id,
        unitId: normalized,
        contentVersion: 1,
        type: type,
        videoUrl: kSentenceVideoUrl2,
        options: const [
          SentenceExerciseOption(id: kArrangeEntry2Id, text: 'mời vào'),
          SentenceExerciseOption(id: kArrangeEntry1Id, text: 'chào'),
        ],
        expiresAt: expiresAt,
      );
    }

    return SentenceExerciseData(
      exerciseId: id,
      unitId: normalized,
      contentVersion: 1,
      type: type,
      videoUrl: normalized == kSentenceUnit2Id
          ? kSentenceVideoUrl2
          : kSentenceVideoUrl1,
      options: const [
        SentenceExerciseOption(id: kOptCorrectUuid, text: kUnit1Meaning),
        SentenceExerciseOption(id: kOptWrong1Uuid, text: kUnit2Meaning),
        SentenceExerciseOption(
          id: kOptWrong2Uuid,
          text: 'Xin phép hỏi thăm.',
        ),
        SentenceExerciseOption(
          id: kOptWrong3Uuid,
          text: 'Chào bạn, mình khỏe.',
        ),
      ],
      expiresAt: expiresAt,
    );
  }

  @override
  Future<SentenceAnswerVerdict> submitAnswer(
    String unitId,
    SentenceAnswerPayload payload,
  ) async {
    final normalized = unitId.toLowerCase();
    final json = payload.toJson();
    submittedAnswers.add((unitId: normalized, payload: json));

    if (failNextSubmitWith != null) {
      final err = failNextSubmitWith!;
      failNextSubmitWith = null;
      throw err;
    }

    final payloadKey = switch (payload) {
      WatchSentenceAnswer(:final choiceId) => 'watch:$choiceId',
      ArrangeSentenceAnswer(:final entryIds) => 'arrange:${entryIds.join(",")}',
    };

    final existing = _receipts[payload.exerciseId];
    if (existing != null) {
      if (existing.payloadKey == payloadKey) {
        return SentenceAnswerVerdict(
          correct: existing.verdict.correct,
          firstTry: existing.verdict.firstTry,
          replayed: true,
          vietnameseMeaning: existing.verdict.vietnameseMeaning,
          signGloss: existing.verdict.signGloss,
        );
      }
      throw ApiException(
        message: 'Answer already submitted',
        code: 'ANSWER_ALREADY_SUBMITTED',
        statusCode: 409,
      );
    }

    final isCorrect = switch (payload) {
      WatchSentenceAnswer(:final choiceId) =>
        normalized == kSentenceUnit2Id
            ? choiceId == kOptWrong1Uuid
            : choiceId == kOptCorrectUuid,
      ArrangeSentenceAnswer(:final entryIds) =>
        entryIds.length == 2 &&
            entryIds[0] == kArrangeEntry1Id &&
            entryIds[1] == kArrangeEntry2Id,
    };

    final replayed = replayNextSubmit;
    replayNextSubmit = false;

    if (!replayed) {
      _attempts[normalized] = (_attempts[normalized] ?? 0) + 1;
      if (isCorrect) {
        _firstTryCorrect[normalized] = (_firstTryCorrect[normalized] ?? 0) + 1;
        if (payload is WatchSentenceAnswer) {
          _understoodUnitIds.add(normalized);
        } else {
          _orderCorrectUnitIds.add(normalized);
        }
      }
    }

    final verdict = SentenceAnswerVerdict(
      correct: isCorrect,
      firstTry: true,
      replayed: replayed,
      vietnameseMeaning:
          normalized == kSentenceUnit2Id ? kUnit2Meaning : kUnit1Meaning,
      signGloss: normalized == kSentenceUnit2Id ? kUnit2Gloss : kUnit1Gloss,
    );
    _receipts[payload.exerciseId] = (payloadKey: payloadKey, verdict: verdict);
    return verdict;
  }
}

class SentenceTopicLearningService extends DemoLearningService {
  SentenceTopicLearningService({this.isEnrolled = true}) {
    enrolled = isEnrolled;
  }

  final bool isEnrolled;

  static final List<LearningRecord> _words = [
    {
      '_id': kArrangeEntry1Id,
      'word': 'chào',
      'definition': 'Chào hỏi thân mật.',
      'stage': 'REMEMBERED',
      'progress': {'stage': 'REMEMBERED'},
    },
    {
      '_id': kArrangeEntry2Id,
      'word': 'mời vào',
      'definition': 'Mời khách vào nhà.',
      'stage': 'REMEMBERED',
      'progress': {'stage': 'REMEMBERED'},
    },
    {
      '_id': kArrangeEntry3Id,
      'word': 'xin phép',
      'definition': 'Hỏi ý kiến lịch sự trước khi làm.',
      'stage': 'LEARNING',
      'progress': {'stage': 'LEARNING'},
    },
    {
      '_id': '660000000000000000000004',
      'word': 'không quen',
      'definition': 'Diễn tả việc chưa quen biết.',
      'stage': 'LEARNING',
      'progress': {'stage': 'LEARNING'},
    },
  ];

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    final filtered = _words
        .where((w) => stage == 'ALL' || w['stage'] == stage)
        .toList();
    return LearningPage(
      items: filtered,
      page: 1,
      pages: 1,
      total: filtered.length,
      topic: {
        '_id': id,
        'name': 'Giao tiếp: Chào hỏi và phép lịch sự 1',
        'learnerCount': 42,
      },
      enrolled: enrolled,
      summary: {'total': 11, 'learning': 2, 'remembered': 9, 'review': 0},
    );
  }
}

class SentenceTopicAdminService extends AdminWorkspaceService {
  @override
  Future<List<AdminRecord>> activeCategories() async => [
    {
      '_id': '650000000000000000000100',
      'name': 'Giao tiếp và câu hỏi',
      'slug': 'giao-tiep-va-cau-hoi',
      'sortOrder': 1,
      'wordCount': 0,
    },
    {
      '_id': kSentenceTopicId,
      'name': 'Giao tiếp: Chào hỏi và phép lịch sự 1',
      'slug': 'giao-tiep-1',
      'sortOrder': 1,
      'wordCount': 11,
      'parentId': '650000000000000000000100',
    },
  ];
}
