import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/practice_model.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/features/learning/video_review_quiz_screen.dart'
    as choice;
import 'package:sign_voice/features/learning/recall_review_quiz_screen.dart'
    as recall;
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/widgets/ui.dart';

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
  }) async {
    startedFormat = format;
    startedMinutes = minutes;
    return snapshot();
  }

  LearningRecord snapshot() {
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
  Future<LearningRecord> quiz(String id) async => snapshot();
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
    'today starts selected duration and choice, shows reused result, returns to queue',
    (tester) async {
      final service = NotebookFlowService();
      await pumpNotebook(
        tester,
        TodayReviewScreen(service: service),
        service,
        Brightness.dark,
      );
      await tapVisible(tester, find.text('15 phút'));
      await tapVisible(tester, find.text('Chọn nghĩa đúng'));
      expect(
        tester.getSize(find.widgetWithText(ChoiceChip, '15 phút')).height,
        greaterThanOrEqualTo(48),
      );
      await tapVisible(tester, find.text('Bắt đầu ôn'));
      expect(service.startedMinutes, 15);
      expect(service.startedFormat, 'VIDEO_CHOICE');
      expect(find.byType(choice.ReviewQuizScreen), findsOneWidget);
      await tapVisible(tester, find.widgetWithText(AppButton, 'Nộp bài'));
      await tapVisible(
        tester,
        find.widgetWithText(FilledButton, 'Nộp bài').last,
      );
      expect(find.text('Kết quả ôn tập'), findsOneWidget);
      await tapVisible(tester, find.text('Về Ôn hôm nay'));
      expect(find.text('Ôn hôm nay'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  for (final format in ['RECALL', 'VIDEO_CHOICE']) {
    testWidgets('today $format daily limit returns to queue', (tester) async {
      final service = NotebookFlowService()..limitReached = true;
      await pumpNotebook(
        tester,
        TodayReviewScreen(service: service),
        service,
        Brightness.light,
      );
      if (format == 'VIDEO_CHOICE') {
        await tapVisible(tester, find.text('Chọn nghĩa đúng'));
      }
      await tapVisible(tester, find.text('Bắt đầu ôn'));
      expect(
        find.byType(
          format == 'RECALL'
              ? recall.ReviewQuizScreen
              : choice.ReviewQuizScreen,
        ),
        findsOneWidget,
      );
      await tapVisible(
        tester,
        find.widgetWithText(
          AppButton,
          format == 'RECALL' ? 'Hoàn tất lượt ôn' : 'Nộp bài',
        ),
      );
      if (format == 'VIDEO_CHOICE') {
        await tapVisible(
          tester,
          find.widgetWithText(FilledButton, 'Nộp bài').last,
        );
      }
      expect(find.text('Đã đủ mục tiêu hôm nay.'), findsOneWidget);
      await tapVisible(tester, find.text('Về Ôn hôm nay'));
      expect(find.text('Ôn hôm nay'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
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
