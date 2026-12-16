import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/practice_model.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'practice_model_test.dart' show sessionFixture;
import 'camera_practice/controller_test.dart' show policy;

import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'sentence_fixtures.dart' show FakeSentenceService;
import 'sign_video_dialog_test.dart' show FakeSignPlayer;

class SessionLearningService extends LearningService {
  final data = sessionFixture();
  final answers = <Map<String, dynamic>>[];
  final completions = <bool>[];
  int creates = 0, gets = 0, resultScore = 3, resultTotal = 7;
  bool loseAnswer = false, loseComplete = false;
  ApiException? getError, answerError;
  SessionLearningService() {
    data['remaining'] = 2;
    for (final q in data['questions'] as List) {
      q['attempts'] = 0;
      q['lastCorrect'] = null;
      q['solved'] = false;
      q.remove('correctOptionId');
    }
  }
  PracticeSession snapshot() => PracticeSession.fromJson(
    jsonDecode(jsonEncode(data)) as Map<String, dynamic>,
  );
  @override
  Future<PracticeSession> createPracticeSession(
    String topicId, {
    required int page,
    bool review = true,
    String? assignmentId,
  }) async {
    creates++;
    return snapshot();
  }

  @override
  Future<PracticeSession> getPracticeSession(String id) async {
    gets++;
    if (getError case final e?) {
      getError = null;
      throw e;
    }
    return snapshot();
  }

  @override
  Future<PracticeAnswerResult> answerPractice(
    String id, {
    required String questionId,
    required String optionId,
    required int attempt,
    String? assignmentId,
  }) async {
    answers.add({
      'questionId': questionId,
      'optionId': optionId,
      'attempt': attempt,
    });
    if (answerError case final e?) {
      answerError = null;
      throw e;
    }
    final q = (data['questions'] as List).firstWhere(
      (q) => q['questionId'] == questionId,
    );
    if (q['attempts'] < attempt) {
      q['attempts'] = attempt;
      q['lastCorrect'] = optionId == (questionId == 'q1' ? 'o0' : 'm2');
      q['solved'] = q['lastCorrect'];
      q['exhausted'] = attempt == 5 && q['solved'] == false;
      if (q['solved'] == true) {
        data['remaining'] = (data['remaining'] as int) - 1;
      }
      if (q['solved'] == true || q['exhausted'] == true) {
        q['correctOptionId'] = questionId == 'q1' ? 'o0' : 'm2';
      }
    }
    if (loseAnswer) {
      loseAnswer = false;
      throw NetworkException();
    }
    return PracticeAnswerResult.fromJson({
      'correct': q['lastCorrect'],
      'attempts': q['attempts'],
      'requeue': !q['solved'] && !q['exhausted'],
      'remaining': data['remaining'],
      if (q['correctOptionId'] != null) 'correctOptionId': q['correctOptionId'],
    });
  }

  @override
  Future<PracticeCompleteSummary> completePractice(
    String id, {
    bool skipRemaining = false,
    String? assignmentId,
  }) async {
    completions.add(skipRemaining);
    data['status'] = 'COMPLETED';
    if (loseComplete) {
      loseComplete = false;
      throw NetworkException();
    }
    return PracticeCompleteSummary.fromJson({
      'summary': {'score': resultScore, 'total': resultTotal},
      'updated': [
        {
          'entryId': 'word-1',
          'stage': 'REMEMBERED',
          'nextReviewAt': null,
          'promoted': true,
        },
      ],
    });
  }
}

class CameraSessionLearningService extends SessionLearningService {
  final cameraReceipts = <String>[];
  bool loseReceipt = true;
  CameraSessionLearningService() {
    data['remaining'] = 1;
    data['questions'] = [
      <String, dynamic>{
        'questionId': 'camera-q',
        'direction': 'CAMERA',
        'type': 'camera',
        'entryId': 'word-1',
        'required': true,
        'signTemplate': null,
        'prompt': {'label': 'Xin chào'},
        'options': <dynamic>[],
        'attempts': 0,
        'lastCorrect': null,
        'solved': false,
        'exhausted': false,
      },
    ];
  }
  @override
  Future<CameraPolicy> getCameraPolicy() async => policy;
  @override
  Future<CameraAttemptVerdict> postCameraAttempt(
    String topicId,
    LearningRecord body,
  ) async => const CameraAttemptVerdict(
    passed: false,
    bypass: true,
    unlocked: true,
    bestScore: null,
  );
  @override
  Future<PracticeAnswerResult> answerCameraPractice(
    String sessionId, {
    required String questionId,
    required String attemptId,
    String? assignmentId,
  }) async {
    cameraReceipts.add(attemptId);
    if (loseReceipt) {
      loseReceipt = false;
      throw NetworkException();
    }
    final q = (data['questions'] as List).first as Map<String, dynamic>;
    q.addAll({'attempts': 1, 'lastCorrect': true, 'solved': true});
    data['remaining'] = 0;
    return PracticeAnswerResult.fromJson({
      'correct': true,
      'attempts': 1,
      'remaining': 0,
      'requeue': false,
    });
  }
}

class OptionalEndCameraService extends SessionLearningService {
  OptionalEndCameraService() {
    data['remaining'] = 1;
    data['questions'] = [
      (data['questions'] as List).first,
      <String, dynamic>{
        'questionId': 'optional-end',
        'type': 'camera',
        'direction': 'CAMERA',
        'entryId': 'word-1',
        'required': false,
        'signTemplate': null,
        'prompt': {'label': 'Xin chào'},
        'options': <dynamic>[],
        'attempts': 0,
        'lastCorrect': null,
        'solved': false,
        'exhausted': false,
      },
    ];
    resultScore = 0;
    resultTotal = 1;
  }
  @override
  Future<CameraPolicy> getCameraPolicy() async => const CameraPolicy(
    enabled: false,
    requiredForProgress: false,
    scoreThreshold: .5,
    qualityThreshold: .8,
    scorerVersion: 'landmark-dtw-v1',
    bypassReasons: cameraBypassReasons,
  );
}

class TwoOptionalCameraService extends OptionalEndCameraService {
  bool terminalAfterReceipt = false;
  final receipts = <String>[];
  TwoOptionalCameraService({required bool exhausted}) {
    final quiz = (data['questions'] as List).first as Map<String, dynamic>;
    quiz.addAll({
      'attempts': exhausted ? 5 : 0,
      'solved': false,
      'exhausted': exhausted,
      'lastCorrect': exhausted ? false : null,
    });
    final a = (data['questions'] as List).last as Map<String, dynamic>;
    data['questions'] = [
      quiz,
      a,
      <String, dynamic>{
        ...a,
        'questionId': 'camera-b',
        'entryId': 'word-2',
        'prompt': {'label': 'Camera B'},
      },
    ];
    data['remaining'] = 1;
  }
  @override
  Future<PracticeAnswerResult> answerCameraPractice(
    String sessionId, {
    required String questionId,
    required String attemptId,
    String? assignmentId,
  }) async {
    receipts.add(questionId);
    final q = (data['questions'] as List).firstWhere(
      (q) => q['questionId'] == questionId,
    ) as Map<String, dynamic>;
    q.addAll({'solved': true, 'lastCorrect': true, 'attempts': 1});
    if (terminalAfterReceipt) data['status'] = 'COMPLETED';
    return PracticeAnswerResult.fromJson({
      'correct': true,
      'attempts': 1,
      'remaining': data['remaining'],
      'requeue': false,
    });
  }
}

class LockedQuizCameraService extends OptionalEndCameraService {
  late final Map<String, dynamic> camera;
  LockedQuizCameraService() {
    camera = Map<String, dynamic>.from((data['questions'] as List).last as Map);
    (data['questions'] as List)[1] = <String, dynamic>{
      'questionId': camera['questionId'],
      'type': 'camera',
      'direction': 'CAMERA',
      'locked': true,
    };
  }
  @override
  Future<PracticeSession> getPracticeSession(String id) async {
    if (answers.isNotEmpty) (data['questions'] as List)[1] = camera;
    return super.getPracticeSession(id);
  }
}

Future<void> practiceTap(WidgetTester tester, String text) async {
  final finder = find.text(text);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> practiceSelect(WidgetTester tester, int i) async {
  final finder = find.byKey(ValueKey('practice-choice-$i'));
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
  await practiceTap(tester, 'Kiểm tra');
}

Future<void> mountPractice(
  WidgetTester tester,
  SessionLearningService service, {
  SentenceService? sentenceService,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: MediaQuery(
        data: const MediaQueryData(
          size: Size(700, 375),
          textScaler: TextScaler.linear(1.8),
          disableAnimations: true,
        ),
        child: TopicPracticeScreen(
          topicId: 'topic',
          page: 2,
          service: service,
          sentenceService: sentenceService,
          storageKey: 'account:topic:2',
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

class _CommitThenDropSentenceService extends FakeSentenceService {
  _CommitThenDropSentenceService({this.singleUnit = false});

  final bool singleUnit;
  bool _dropFirstResponse = true;

  @override
  Future<TopicSentencesData> listTopicSentences(String topicId) async {
    final base = await super.listTopicSentences(topicId);
    if (!singleUnit) return base;
    final first = base.units.first;
    return TopicSentencesData(
      units: [first],
      summary: const SentenceUnitSummary(
        total: 1,
        unlocked: 1,
        seen: 0,
        meaningCorrect: 0,
      ),
    );
  }

  @override
  Future<SentenceAnswerVerdict> submitAnswer(
    String unitId,
    SentenceAnswerPayload payload,
  ) async {
    final verdict = await super.submitAnswer(unitId, payload);
    if (_dropFirstResponse) {
      _dropFirstResponse = false;
      throw NetworkException();
    }
    return verdict;
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  testWidgets(
    'optional camera skip resets when a different session is adopted',
    (tester) async {
      final service = TwoOptionalCameraService(exhausted: true);
      await mountPractice(tester, service);
      await practiceTap(tester, 'Bỏ qua camera tùy chọn');
      expect(find.text('Thực hành camera · Camera B'), findsOneWidget);
      service.data['sessionId'] = 'different-session';
      final panel = tester.widget<CameraPracticePanel>(
        find.byType(CameraPracticePanel),
      );
      panel.onReload!();
      await tester.pumpAndSettle();
      expect(find.text('Thực hành camera · Xin chào'), findsOneWidget);
      expect(service.completions, isEmpty);
    },
  );
  for (final (terminal, remaining) in [(true, 0), (true, 1), (false, 0)]) {
    testWidgets(
      'receipt GET terminal=$terminal remaining=$remaining respects session status before optional B',
      (tester) async {
        final service = TwoOptionalCameraService(exhausted: false);
        service.data['remaining'] = 0;
        ((service.data['questions'] as List).first as Map<String, dynamic>)
            .addAll({'solved': true, 'attempts': 1, 'lastCorrect': true});
        service.resultScore = 1;
        service.resultTotal = 2;
        await mountPractice(tester, service);
        expect(service.completions, isEmpty);
        service.terminalAfterReceipt = terminal;
        service.data['remaining'] = remaining;
        const receipt = CameraAttemptVerdict(
          passed: true,
          bypass: false,
          unlocked: true,
          bestScore: .8,
          attemptId: 'receipt-a',
        );
        tester
            .widget<CameraPracticePanel>(find.byType(CameraPracticePanel))
            .onConfirmed!(receipt);
        await tester.pumpAndSettle();
        expect(service.receipts, ['optional-end']);
        if (terminal) {
          expect(service.completions, [false]);
          expect(find.byType(CameraPracticePanel), findsNothing);
          expect(find.text('Thực hành camera · Camera B'), findsNothing);
          expect(
            ((service.data['questions'] as List).last as Map)['solved'],
            false,
          );
        } else {
          expect(service.completions, isEmpty);
          expect(find.text('Thực hành camera · Camera B'), findsOneWidget);
          tester
              .widget<CameraPracticePanel>(find.byType(CameraPracticePanel))
              .onConfirmed!(receipt);
          await tester.pumpAndSettle();
          expect(service.receipts, ['optional-end', 'camera-b']);
          expect(service.completions, [false]);
        }
        expect(find.text('1 / 2 từ đúng ngay lần đầu'), findsOneWidget);
        expect(find.text('Đã lưu kết quả luyện tập.'), findsOneWidget);
      },
    );
  }
  for (final resume in [false, true]) {
    testWidgets(
      'OPEN zero remaining keeps optional camera on ${resume ? "resume GET" : "create"}',
      (tester) async {
        final service = TwoOptionalCameraService(exhausted: false);
        service.data['remaining'] = 0;
        final questions = service.data['questions'] as List;
        (questions.first as Map<String, dynamic>).addAll({
          'solved': true,
          'attempts': 1,
          'lastCorrect': true,
        });
        questions.removeAt(1); // Only B remains to practice.
        if (resume) {
          SharedPreferences.setMockInitialValues({
            'account:topic:2': service.snapshot().sessionId,
          });
        }
        await mountPractice(tester, service);
        expect(service.creates, resume ? 0 : 1);
        expect(service.gets, resume ? 1 : 0);
        expect(service.completions, isEmpty);
        expect(find.text('Thực hành camera · Camera B'), findsOneWidget);
        tester
            .widget<CameraPracticePanel>(find.byType(CameraPracticePanel))
            .onConfirmed!(
          const CameraAttemptVerdict(
            passed: true,
            bypass: false,
            unlocked: true,
            bestScore: .8,
            attemptId: 'receipt-b',
          ),
        );
        await tester.pumpAndSettle();
        expect(service.receipts, ['camera-b']);
        expect(service.completions, [false]);
        expect(find.text('0 / 1 từ đúng ngay lần đầu'), findsOneWidget);
        expect(find.text('Đã lưu kết quả luyện tập.'), findsOneWidget);
      },
    );
  }
  for (final exhausted in [false, true]) {
    for (final recovery in ['reload', 'lifecycle']) {
      testWidgets(
        'optional skip A survives $recovery and receipt B GET (exhausted=$exhausted)',
        (tester) async {
          final service = TwoOptionalCameraService(exhausted: exhausted);
          await mountPractice(tester, service);
          if (!exhausted) {
            await practiceSelect(tester, 0);
            await practiceTap(tester, 'Câu tiếp theo');
          }
          await practiceTap(tester, 'Bỏ qua camera tùy chọn');
          expect(find.text('Thực hành camera · Camera B'), findsOneWidget);
          var panel = tester.widget<CameraPracticePanel>(
            find.byType(CameraPracticePanel),
          );
          if (recovery == 'reload') {
            panel.onReload!();
          } else {
            tester.binding.handleAppLifecycleStateChanged(
              AppLifecycleState.paused,
            );
            tester.binding.handleAppLifecycleStateChanged(
              AppLifecycleState.resumed,
            );
          }
          await tester.pumpAndSettle();
          expect(service.completions, isEmpty);
          expect(find.text('Thực hành camera · Camera B'), findsOneWidget);
          panel = tester.widget<CameraPracticePanel>(
            find.byType(CameraPracticePanel),
          );
          panel.onConfirmed!(
            const CameraAttemptVerdict(
              passed: true,
              bypass: false,
              unlocked: true,
              bestScore: .8,
              attemptId: 'receipt-b',
            ),
          );
          await tester.pumpAndSettle();
          expect(find.text('Thực hành camera · Xin chào'), findsNothing);
          expect(service.receipts, ['camera-b']);
          if (exhausted) {
            expect(service.completions, isEmpty);
            // The existing exhausted-quiz flow still requires an explicit skip.
            await practiceTap(tester, 'Bỏ qua câu này');
            await practiceTap(tester, 'Bỏ qua câu còn lại và hoàn tất');
          }
          expect(service.completions, [exhausted]);
          expect(find.text('0 / 1 từ đúng ngay lần đầu'), findsOneWidget);
          expect(find.text('Đã lưu kết quả luyện tập.'), findsOneWidget);
        },
      );
    }
  }
  testWidgets(
    'quiz answer GET unlocks camera content and keeps it in the next-step queue',
    (tester) async {
      final service = LockedQuizCameraService();
      await mountPractice(tester, service);
      expect(find.textContaining('Thực hành camera ·'), findsNothing);
      await practiceSelect(tester, 0);
      expect(service.gets, 1);
      await practiceTap(tester, 'Câu tiếp theo');
      expect(find.text('Thực hành camera · Xin chào'), findsOneWidget);
      expect(service.completions, isEmpty);
    },
  );
  testWidgets(
    'skipping the final optional camera waits for explicit exhausted-quiz skip before saving',
    (tester) async {
      final service = OptionalEndCameraService();
      await mountPractice(tester, service);
      for (var i = 0; i < 5; i++) {
        await practiceSelect(tester, 1);
        if (i < 4) await practiceTap(tester, 'Thử lại câu này');
      }
      await practiceTap(tester, 'Bỏ qua câu này');
      await practiceTap(tester, 'Bỏ qua camera tùy chọn');
      expect(service.completions, isEmpty);
      await practiceTap(tester, 'Bỏ qua câu còn lại và hoàn tất');
      expect(service.completions, [true]);
      expect(find.text('0 / 1 từ đúng ngay lần đầu'), findsOneWidget);
      expect(find.text('Đã lưu kết quả luyện tập.'), findsOneWidget);
    },
  );
  testWidgets(
    'mixed completion labels eligible words and explains required camera for a zero score',
    (tester) async {
      final service = CameraSessionLearningService();
      service.data['status'] = 'COMPLETED';
      service.data['cameraRequired'] = true;
      service.resultScore = 0;
      service.resultTotal = 1;
      await mountPractice(tester, service);
      expect(find.text('0 / 1 từ đạt điều kiện trong phiên'), findsOneWidget);
      expect(find.textContaining('camera bắt buộc'), findsOneWidget);
      expect(find.text('0 / 1 từ đúng ngay lần đầu'), findsNothing);
    },
  );
  testWidgets(
    'camera item submits a receipt and retries the identical reference after network failure',
    (tester) async {
      final service = CameraSessionLearningService();
      await mountPractice(tester, service);
      expect(find.text('Học bằng lối thay thế'), findsNothing);
      const receipt = CameraAttemptVerdict(
        passed: true,
        bypass: false,
        unlocked: true,
        bestScore: 0.85,
        attemptId: 'receipt-retry-1',
      );
      tester
          .widget<CameraPracticePanel>(find.byType(CameraPracticePanel))
          .onConfirmed!(receipt);
      await tester.pumpAndSettle();
      expect(service.cameraReceipts, ['receipt-retry-1']);
      await practiceTap(tester, 'Gửi lại kết quả camera');
      expect(service.cameraReceipts, ['receipt-retry-1', 'receipt-retry-1']);
      expect(service.completions, [false]);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'Stage 2 Ký hiệu trong câu runs after word quiz when unlocked sentences exist and skips silently when none',
    (tester) async {
      // With unlocked sentences -> Stage 2 runs before summary.
      final service = SessionLearningService();
      final sentenceService = FakeSentenceService();
      await mountPractice(tester, service, sentenceService: sentenceService);
      await practiceSelect(tester, 0);
      await practiceTap(tester, 'Câu tiếp theo');
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Xem kết quả');

      expect(
        find.byKey(const ValueKey('practice-sentence-stage')),
        findsOneWidget,
      );
      expect(find.text('Phần 2/2 · Ký hiệu trong câu'), findsOneWidget);

      // Answer both unlocked sentence units (units 1 and 2).
      for (var i = 0; i < 2; i++) {
        final opt = find.byKey(const ValueKey('practice-sentence-option-0'));
        await tester.ensureVisible(opt);
        await tester.tap(opt);
        await tester.pumpAndSettle();
        await practiceTap(tester, 'Kiểm tra đáp án');
        await practiceTap(tester, i == 0 ? 'Câu tiếp theo' : 'Xem tổng kết');
      }

      expect(
        find.byKey(const ValueKey('practice-sentence-stage')),
        findsNothing,
      );
      expect(find.text('3 / 7 từ đúng ngay lần đầu'), findsOneWidget);
      expect(find.textContaining('Ký hiệu trong câu'), findsOneWidget);
      expect(find.text('Luyện thêm câu'), findsOneWidget);
      expect(tester.takeException(), isNull);

      // With 0 unlocked sentences -> silently skips Stage 2 straight to summary.
      await tester.pumpWidget(const SizedBox.shrink());
      final service2 = SessionLearningService();
      final emptySentences = FakeSentenceService(emptyPublished: true);
      await mountPractice(tester, service2, sentenceService: emptySentences);
      await practiceSelect(tester, 0);
      await practiceTap(tester, 'Câu tiếp theo');
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Xem kết quả');

      expect(
        find.byKey(const ValueKey('practice-sentence-stage')),
        findsNothing,
      );
      expect(find.text('3 / 7 từ đúng ngay lần đầu'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'Stage 2 preserves committed exercise on retry and counts first locally observed replayed receipt once',
    (tester) async {
      // Scenario 1: two units; first answer commits then drops response, retry returns replayed:true (correct), second is wrong -> 1/2.
      final service = SessionLearningService();
      final sentenceService = _CommitThenDropSentenceService();
      await mountPractice(tester, service, sentenceService: sentenceService);
      await practiceSelect(tester, 0);
      await practiceTap(tester, 'Câu tiếp theo');
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Xem kết quả');

      expect(sentenceService.startedExercises.length, 1);
      final opt0 = find.byKey(const ValueKey('practice-sentence-option-0'));
      await tester.ensureVisible(opt0);
      await tester.tap(opt0);
      await tester.pumpAndSettle();
      await practiceTap(tester, 'Kiểm tra đáp án');

      // After dropped response: option buttons locked, retry button replays same exerciseId/choiceId without restarting.
      expect(sentenceService.submittedAnswers.length, 1);
      expect(
        tester
            .widget<OutlinedButton>(
              find.byKey(const ValueKey('practice-sentence-option-1')),
            )
            .onPressed,
        isNull,
      );
      await practiceTap(tester, 'Thử lại');
      expect(sentenceService.startedExercises.length, 1);
      expect(sentenceService.submittedAnswers.length, 2);
      expect(
        sentenceService.submittedAnswers[1].payload,
        sentenceService.submittedAnswers[0].payload,
      );
      expect(find.textContaining('Chính xác!'), findsOneWidget);

      // Advance to unit 2 and submit a wrong choice (replayed:false, correct:false).
      await practiceTap(tester, 'Câu tiếp theo');
      expect(sentenceService.startedExercises.length, 2);
      final wrongOpt = find.byKey(const ValueKey('practice-sentence-option-0'));
      await tester.ensureVisible(wrongOpt);
      await tester.tap(wrongOpt);
      await tester.pumpAndSettle();
      await practiceTap(tester, 'Kiểm tra đáp án');
      expect(find.textContaining('Chưa đúng.'), findsOneWidget);
      await practiceTap(tester, 'Xem tổng kết');

      expect(find.text('Ký hiệu trong câu: đúng 1/2 câu.'), findsOneWidget);
      expect(tester.takeException(), isNull);

      // Scenario 2: single unit where every observed receipt was replayed -> summary must still show 1/1.
      await tester.pumpWidget(const SizedBox.shrink());
      final service2 = SessionLearningService();
      final singleReplay = _CommitThenDropSentenceService(singleUnit: true);
      await mountPractice(tester, service2, sentenceService: singleReplay);
      await practiceSelect(tester, 0);
      await practiceTap(tester, 'Câu tiếp theo');
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Xem kết quả');

      final singleOpt = find.byKey(const ValueKey('practice-sentence-option-0'));
      await tester.ensureVisible(singleOpt);
      await tester.tap(singleOpt);
      await tester.pumpAndSettle();
      await practiceTap(tester, 'Kiểm tra đáp án');
      await practiceTap(tester, 'Thử lại');
      expect(singleReplay.startedExercises.length, 1);
      await practiceTap(tester, 'Xem tổng kết');

      expect(find.text('Ký hiệu trong câu: đúng 1/1 câu.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'server verdict retries and requeues, completes with server score and promoted words',
    (tester) async {
      final oldPlayer = VideoPlayerPlatform.instance;
      VideoPlayerPlatform.instance = FakeSignPlayer();
      addTearDown(() => VideoPlayerPlatform.instance = oldPlayer);
      final service = SessionLearningService();
      await mountPractice(tester, service);
      expect(service.creates, 1);
      await tester.tap(find.byKey(const ValueKey('practice-choice-1')));
      await tester.pumpAndSettle();
      final media = tester.widget<LearningWordContent>(
        find.byType(LearningWordContent),
      );
      expect(media.word['word'], 'lựa chọn B');
      expect(media.word['answerMaskKind'], isNull);
      expect(media.word['answerMasked'], true);
      await practiceTap(tester, 'Xem video ký hiệu');
      expect(find.byKey(const ValueKey('quiz-answer-mask')), findsNWidgets(4));
      await practiceSelect(tester, 1);
      expect(find.textContaining('Chưa đúng.'), findsOneWidget);
      await practiceTap(tester, 'Thử lại câu này');
      await practiceSelect(tester, 1);
      await practiceTap(tester, 'Xếp cuối lượt');
      expect(find.text('Ký hiệu này có nghĩa là gì?'), findsOneWidget);
      await practiceTap(tester, 'Xem video ký hiệu');
      expect(find.byKey(const ValueKey('quiz-answer-mask')), findsNWidgets(2));
      expect(
        tester
            .widget<LearningWordContent>(find.byType(LearningWordContent))
            .word['word'],
        'câu hỏi',
      );
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Câu tiếp theo');
      await practiceSelect(tester, 0);
      await practiceTap(tester, 'Xem kết quả');
      expect(find.text('3 / 7 từ đúng ngay lần đầu'), findsOneWidget);
      expect(find.text('1 từ chuyển sang Đã nhớ.'), findsOneWidget);
      expect(service.answers.map((a) => a['attempt']), [1, 2, 1, 3]);
      expect(service.completions, [false]);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'lost answer retries identical UUID payload and lost complete resumes by GET',
    (tester) async {
      final service = SessionLearningService()
        ..loseAnswer = true
        ..loseComplete = true;
      await mountPractice(tester, service);
      await practiceSelect(tester, 0);
      expect(find.text('Thử lại kết nối'), findsOneWidget);
      await practiceTap(tester, 'Thử lại kết nối');
      expect(service.answers[1], service.answers[0]);
      expect(service.snapshot().questions.first.attempts, 1);
      await practiceTap(tester, 'Câu tiếp theo');
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Xem kết quả');
      expect(find.text('Thử lại kết nối'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await mountPractice(tester, service);
      expect(service.creates, 1);
      expect(service.gets, greaterThan(0));
      expect(service.completions, [false, false]);
      expect(find.text('3 / 7 từ đúng ngay lần đầu'), findsOneWidget);
    },
  );
  testWidgets('GET expired session offers explicit new session', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({'account:topic:2': 'old-session'});
    final service = SessionLearningService()
      ..getError = ApiException(
        message: 'expired',
        statusCode: 410,
        code: 'PRACTICE_SESSION_EXPIRED',
      );
    await mountPractice(tester, service);
    expect(find.text('Tạo phiên mới'), findsOneWidget);
    await practiceTap(tester, 'Tạo phiên mới');
    expect(service.creates, 1);
    expect(find.text('Xin chào'), findsOneWidget);
  });
  testWidgets('complete retry never advances an empty queue', (tester) async {
    final service = SessionLearningService()..loseComplete = true;
    await mountPractice(tester, service);
    await practiceSelect(tester, 0);
    await practiceTap(tester, 'Câu tiếp theo');
    await practiceSelect(tester, 2);
    await practiceTap(tester, 'Xem kết quả');
    await practiceTap(tester, 'Thử lại kết nối');
    expect(service.completions, [false, false]);
    expect(find.text('3 / 7 từ đúng ngay lần đầu'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets('GET failure after answer replays the same attempt', (
    tester,
  ) async {
    final service = SessionLearningService()..getError = NetworkException();
    await mountPractice(tester, service);
    await practiceSelect(tester, 0);
    expect(find.text('Thử lại kết nối'), findsOneWidget);
    await practiceTap(tester, 'Thử lại kết nối');
    expect(service.answers[1], service.answers[0]);
    expect(find.text('Chính xác!'), findsOneWidget);
    expect(find.text('Đã thử 1 / 5 lần'), findsOneWidget);
  });
  testWidgets('foreground resume GET restores attempts and solved state', (
    tester,
  ) async {
    final service = SessionLearningService();
    await mountPractice(tester, service);
    await practiceSelect(tester, 1);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(service.gets, 2);
    expect(find.text('Ký hiệu này có nghĩa là gì?'), findsOneWidget);
    await practiceSelect(tester, 2);
    await practiceTap(tester, 'Câu tiếp theo');
    expect(find.text('Đã thử 1 / 5 lần'), findsOneWidget);
    await practiceSelect(tester, 0);
    expect(service.answers.last['attempt'], 2);
  });
  testWidgets(
    'conflict refreshes server attempts without repeating grading locally',
    (tester) async {
      final service = SessionLearningService()
        ..answerError = ApiException(
          message: 'conflict',
          statusCode: 409,
          code: 'PRACTICE_ATTEMPT_CONFLICT',
        );
      await mountPractice(tester, service);
      await practiceSelect(tester, 0);
      expect(service.gets, 1);
      await practiceSelect(tester, 0);
      expect(service.answers.last['attempt'], 1);
      expect(find.text('Chính xác!'), findsOneWidget);
    },
  );
  testWidgets(
    'fifth wrong attempt reveals answer and requires deliberate skip complete',
    (tester) async {
      final service = SessionLearningService();
      await mountPractice(tester, service);
      for (var i = 0; i < 5; i++) {
        await practiceSelect(tester, 1);
        if (i < 4) await practiceTap(tester, 'Thử lại câu này');
      }
      expect(find.text('Thử lại câu này'), findsNothing);
      expect(find.textContaining('Đáp án đúng: Video A'), findsOneWidget);
      await practiceTap(tester, 'Bỏ qua câu này');
      await practiceSelect(tester, 2);
      await practiceTap(tester, 'Xem kết quả');
      expect(service.completions, isEmpty);
      await practiceTap(tester, 'Bỏ qua câu còn lại và hoàn tất');
      expect(service.completions, [true]);
    },
  );
  testWidgets('rate limit waits briefly then allows identical retry', (
    tester,
  ) async {
    final service = SessionLearningService()
      ..answerError = ApiException(
        message: 'slow',
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
      );
    await mountPractice(tester, service);
    await practiceSelect(tester, 0);
    await tester.pump(const Duration(seconds: 3));
    await tester.pumpAndSettle();
    await practiceTap(tester, 'Thử lại kết nối');
    expect(service.answers[1], service.answers[0]);
    expect(find.text('Chính xác!'), findsOneWidget);
  });
  testWidgets(
    'guest expiry prevents answer retry and explains session expiry',
    (tester) async {
      final service = SessionLearningService()
        ..answerError = ForbiddenException(code: 'GUEST_TRIAL_EXPIRED');
      await mountPractice(tester, service);
      await practiceSelect(tester, 0);
      expect(find.textContaining('Phiên dùng thử đã hết hạn'), findsOneWidget);
      expect(find.text('Thử lại kết nối'), findsNothing);
    },
  );
}
