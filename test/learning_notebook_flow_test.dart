import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_review_screen.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/practice_model.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/api/api_exception.dart';

import 'learning_notebook_widget_test.dart';
import 'learning_notebook_decoder_test.dart';
import 'admin_learning_test.dart' show pumpLearning;

class NotebookFlowService extends NotebookService {
  String? startedFormat;
  int? startedMinutes;
  List<String>? practiced;
  bool limitReached = false, finished = false;
  int topicCreates = 0;
  @override
  Future<LearningRecord> startReview({
    required String format,
    required int minutes,
    bool? includeSentences,
  }) async {
    startedFormat = format;
    startedMinutes = minutes;
    return snapshot();
  }

  LearningRecord snapshot() {
    if (startedFormat == 'CAMERA') {
      return {
        '_id': todayQuizFixture()['_id'],
        'status': finished ? 'COMPLETED' : 'DRAFT',
        'kind': 'CAMERA',
        'questions': [
          {
            'type': 'WORD',
            'entryId': entryId,
            'topicId': topicId,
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
        ],
        'result': finished ? {'score': 0, 'items': <dynamic>[]} : null,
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
    if (finished) {
      json['status'] = 'COMPLETED';
      json['result'] = {'score': 10, 'items': <dynamic>[]};
    }
    return json;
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
  }) async => snapshot();

  @override
  Future<LearningRecord> quiz(String id) async => snapshot();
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
  }) async => snapshot();

  @override
  Future<LearningRecord> submitQuiz(String id, {String? assignmentId}) async {
    if (limitReached) {
      throw ApiException(
        message: 'Đã đủ mục tiêu hôm nay.',
        code: 'REVIEW_DAILY_LIMIT',
        statusCode: 409,
      );
    }
    finished = true;
    return snapshot();
  }

  @override
  Future<LearningRecord> quizAdvice(String id) async => {
    'source': 'rules',
    'advice': 'Tiếp tục ôn tập đều đặn.',
  };
  @override
  Future<PracticeSession> startMistakesPractice({
    List<String>? entryIds,
    int limit = 10,
  }) async {
    practiced = entryIds;
    return PracticeSession.fromJson(notebookPracticeFixture());
  }

  @override
  Future<PracticeSession> createPracticeSession(
    String topicId, {
    required int page,
    bool review = true,
    String? assignmentId,
  }) async {
    topicCreates++;
    return PracticeSession.fromJson(notebookPracticeFixture());
  }
}

Future<void> tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'today starts selected duration with camera/self-check review, shows summary, returns to queue',
    (tester) async {
      final service = NotebookFlowService();
      await pumpNotebook(
        tester,
        TodayReviewScreen(service: service),
        service,
        Brightness.dark,
      );
      await tapVisible(tester, find.text('15 phút'));
      expect(find.text('Chọn nghĩa đúng'), findsNothing);
      expect(
        tester.getSize(find.widgetWithText(ChoiceChip, '15 phút')).height,
        greaterThanOrEqualTo(48),
      );
      await tapVisible(
        tester,
        find.byKey(const ValueKey('today-review-start-btn')),
      );
      expect(service.startedMinutes, 15);
      expect(service.startedFormat, 'CAMERA');
      expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
      await tapVisible(
        tester,
        find.byKey(const ValueKey('selfcheck-reveal-btn')),
      );
      await tapVisible(
        tester,
        find.byKey(const ValueKey('selfcheck-pass-btn')),
      );
      await tapVisible(
        tester,
        find.byKey(const ValueKey('camera-review-next-btn')),
      );
      expect(find.text('Kết quả ôn tập'), findsOneWidget);
      await tapVisible(tester, find.text('Về Ôn hôm nay'));
      expect(find.text('Ôn hôm nay'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('today camera review daily limit returns to queue', (
    tester,
  ) async {
    final service = NotebookFlowService()..limitReached = true;
    await pumpNotebook(
      tester,
      TodayReviewScreen(service: service),
      service,
      Brightness.light,
    );
    await tapVisible(
      tester,
      find.byKey(const ValueKey('today-review-start-btn')),
    );
    expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
    await tapVisible(
      tester,
      find.byKey(const ValueKey('selfcheck-reveal-btn')),
    );
    await tapVisible(
      tester,
      find.byKey(const ValueKey('selfcheck-pass-btn')),
    );
    await tapVisible(
      tester,
      find.byKey(const ValueKey('camera-review-next-btn')),
    );
    expect(find.text('Đã đủ mục tiêu hôm nay.'), findsOneWidget);
    await tapVisible(tester, find.text('Về Ôn hôm nay'));
    expect(find.text('Ôn hôm nay'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    'mistakes practices visible words through existing session without creating topic session',
    (tester) async {
      final service = NotebookFlowService();
      await pumpNotebook(
        tester,
        MistakesScreen(service: service),
        service,
        Brightness.dark,
      );
      await tapVisible(tester, find.text('Luyện các từ này'));
      expect(service.practiced, [entryId]);
      expect(service.topicCreates, 0);
      expect(find.byType(TopicPracticeScreen), findsOneWidget);
      expect(find.text('Mẹ'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('mistakes supports page navigation and retry', (tester) async {
    final service = NotebookService()..state = 'error';
    await pumpNotebook(
      tester,
      MistakesScreen(service: service),
      service,
      Brightness.light,
    );
    service.state = 'data';
    await tapVisible(tester, find.text('Thử lại'));
    await tapVisible(tester, find.text('Trang sau'));
    expect(service.pages, [1, 1, 2]);
    expect(find.text('Trang 2/2'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets('admin hard words tab is read only and requires learning read', (
    tester,
  ) async {
    await pumpLearning(tester, service: HardWordsService());
    await tester.tap(find.text('Từ khó'));
    await tester.pumpAndSettle();
    expect(find.textContaining('40%'), findsOneWidget);
    expect(find.byTooltip('Sửa Gia đình'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    await pumpLearning(
      tester,
      permissions: const ['staff:access'],
      service: HardWordsService(),
    );
    expect(find.text('Từ khó'), findsNothing);
    expect(
      find.text('Bạn chưa có quyền xem quản trị học tập.'),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });
}
