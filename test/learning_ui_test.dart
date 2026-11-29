import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/learning_hub.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/practice_model.dart';
import 'package:sign_voice/features/learning/recall_review_quiz_screen.dart'
    as recall;
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/features/learning/video_review_quiz_screen.dart'
    as choice;
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/widgets/ui.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'auth_fixtures.dart';
import 'sign_video_dialog_test.dart' show FakeSignPlayer;

class PagedLearningService extends DemoLearningService {
  final List<int> requestedPages = [];
  @override
  Future<LearningPage> topics({int page = 1, String search = ''}) async {
    requestedPages.add(page);
    final topics = List.generate(
      12,
      (i) => <String, dynamic>{
        '_id': '$i'.padLeft(24, '0'),
        'name': 'Chủ đề văn hóa, tín ngưỡng và giao tiếp thường ngày số $i',
        'wordCount': 13,
        'learnerCount': 0,
      },
    );
    return LearningPage(
      items: topics.skip((page - 1) * 10).take(10).toList(),
      page: page,
      pages: 2,
      total: 12,
    );
  }
}

class HistoryLearningService extends DemoLearningService {
  @override
  Future<LearningPage> history({
    int page = 1,
    int pageSize = 10,
    String search = '',
    String? entryId,
  }) async => LearningPage(items: []);
}

class PracticeLearningService extends DemoLearningService {
  PracticeLearningService({this.pages = 1, this.resumePage = 1}) {
    enrolled = true;
  }

  final int pages, resumePage;
  final requests = <int>[];
  final submissions = <({String id, List<LearningRecord> rows})>[];
  bool loseReply = false, recallDraft = false, staleProgress = false;
  final starts = <bool>[];
  List<String> answers = [''];
  String quizKind = 'VIDEO_CHOICE';

  @override
  List<LearningRecord> get words => [
    for (var i = 1; i <= 4 * pages; i++)
      {
        '_id': 'word-$i',
        'word': 'Từ $i',
        'definition': i == 1
            ? 'Mẫu ký hiệu tham khảo theo nhãn trong dataset nguồn.'
            : 'Định nghĩa của từ $i.',
        'stage': staleProgress ? 'LEARNING' : ratings['word-$i'] ?? 'LEARNING',
        'videoUrl': 'https://example.com/video-$i.mp4',
        'answerMaskKind': i.isOdd ? 'QIPEDC_TOP_RIGHT' : 'VIESIGN_BOTTOM_RIGHT',
      },
  ];

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
  }) async {
    requests.add(page);
    final filtered = words
        .where((w) => stage == 'ALL' || w['stage'] == stage)
        .toList();
    return LearningPage(
      items: filtered.skip((page - 1) * 4).take(4).toList(),
      page: page,
      pages: (filtered.length / 4).ceil(),
      pageSize: 4,
      total: filtered.length,
      summary: counts,
      topic: {'name': 'Chào hỏi'},
      enrolled: enrolled,
      resumePage: resumePage,
    );
  }

  @override
  Future<LearningRecord> savePractice(
    String topicId,
    String practiceId,
    List<LearningRecord> results,
  ) async {
    final replayed = submissions.any(
      (submission) => submission.id == practiceId,
    );
    submissions.add((id: practiceId, rows: results));
    final updated = [
      for (final row in results)
        () {
          final id = row['entryId'] as String;
          final promoted =
              !replayed &&
              !ratings.containsKey(id) &&
              row['correct'] == true &&
              row['attempts'] == 1;
          if (promoted) ratings[id] = 'REMEMBERED';
          return {
            'entryId': id,
            'stage': ratings[id] ?? 'LEARNING',
            'promoted': promoted,
          };
        }(),
    ];
    if (loseReply) {
      loseReply = false;
      throw NetworkException();
    }
    return {'updated': updated, 'replayed': replayed};
  }

  @override
  Future<LearningRecord> startQuiz(
    String topicId, {
    bool choice = false,
  }) async {
    starts.add(choice);
    if (choice && recallDraft) {
      throw ApiException(message: 'Draft', code: 'QUIZ_UPDATED');
    }
    quizKind = choice ? 'VIDEO_CHOICE' : 'VIDEO_RECALL';
    return quiz('quiz');
  }

  @override
  Future<LearningRecord> quiz(String id) async => {
    '_id': id,
    'topicId': DemoLearningService.topicId,
    'kind': quizKind,
    'status': 'DRAFT',
    'answers': answers,
    'questions': [
      {
        'entryId': 'word-1',
        'answerMaskKind': 'VIESIGN_BOTTOM_RIGHT',
        'videoUrl': 'https://example.com/review.mp4',
        if (quizKind == 'VIDEO_CHOICE')
          'options': [
            for (var i = 1; i <= 4; i++)
              {'value': 'option-$i', 'label': 'Đáp án $i'},
          ],
      },
    ],
  };

  @override
  Future<LearningRecord> saveQuizAnswers(
    String id,
    List<String> answers,
  ) async {
    this.answers = answers;
    return quiz(id);
  }

  @override
  Future<LearningRecord> submitQuiz(String id) async {
    if (answers.single == 'option-1') ratings['word-1'] = 'REMEMBERED';
    return {
      ...await quiz(id),
      'status': 'COMPLETED',
      'result': {
        'score': 10,
        'items': [
          {
            'entryId': 'word-1',
            'word': 'Từ 1',
            'score': 10,
            'correctAnswer': 'Đáp án 1',
          },
        ],
      },
    };
  }
}

void main() {
  const topic = '/learn/topic/${DemoLearningService.topicId}';
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> mount(
    WidgetTester tester,
    DemoLearningService service, {
    String screen = 'S22',
    Size size = const Size(375, 844),
    bool accessible = false,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
    addTearDown(state.dispose);
    if (accessible) {
      state.themeMode = ThemeMode.dark;
      state.fontScale = 1.8;
      tester.binding.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(disableAnimations: true);
      addTearDown(
        tester.binding.platformDispatcher.clearAccessibilityFeaturesTestValue,
      );
    }
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        initialScreen: screen,
        learningService: service,
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    if (finder.evaluate().isEmpty) {
      await tester.scrollUntilVisible(
        finder,
        180,
        scrollable: find.byType(Scrollable).first,
      );
    }
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'dictionary opens the chosen topic and enrolment starts the first lesson',
    (tester) async {
      final service = DemoLearningService();
      await mount(tester, service);
      expect(find.text('Khám phá'), findsOneWidget);
      expect(find.text('Đang học'), findsOneWidget);
      expect(find.text('Bộ sưu tập'), findsOneWidget);
      await tap(tester, find.text('Chào hỏi'));
      expect(service.enrolled, isFalse);
      await tap(tester, find.byKey(const ValueKey('learn-start')));
      expect(service.enrolled, isTrue);
      expect(
        find.text('Bài 1 / 10 · ${service.words.first['word']}'),
        findsOneWidget,
      );
      expect(service.ratings, isEmpty);
    },
  );

  testWidgets(
    'study unlocks lessons locally and reopens the last position without a progress write',
    (tester) async {
      final service = PracticeLearningService();
      await mount(tester, service, screen: '$topic?study=1');
      final locked = find.byKey(const ValueKey('lesson-word-2'));
      await tester.scrollUntilVisible(
        locked,
        180,
        scrollable: find.byType(Scrollable).first,
      );
      expect(tester.widget<TextButton>(locked).onPressed, isNull);
      expect(find.textContaining('dataset nguồn'), findsNothing);
      await tap(tester, find.text('Bài tiếp theo'));
      expect(find.text('Bài 2 / 4 · Từ 2'), findsOneWidget);
      expect(service.submissions, isEmpty);
      expect(service.ratings, isEmpty);
      await tester.pumpWidget(const SizedBox.shrink());
      await mount(tester, service, screen: '$topic?study=1');
      expect(find.text('Bài 2 / 4 · Từ 2'), findsOneWidget);
      await tap(tester, find.text('Bài trước'));
      expect(find.text('Đã xem'), findsOneWidget);
      expect(service.submissions, isEmpty);
    },
  );

  testWidgets(
    'server resumePage is used only before a local position is available',
    (tester) async {
      final service = PracticeLearningService(pages: 2, resumePage: 2);
      await mount(tester, service, screen: '$topic?study=1');
      expect(service.requests, [1, 2]);
      expect(find.text('Bài 5 / 8 · Từ 5'), findsOneWidget);
      await tap(tester, find.text('Bài tiếp theo'));
      expect(find.text('Bài 6 / 8 · Từ 6'), findsOneWidget);
      service.requests.clear();
      await tester.pumpWidget(const SizedBox.shrink());
      await mount(tester, service, screen: '$topic?study=1');
      expect(service.requests, [2]);
      expect(find.text('Bài 6 / 8 · Từ 6'), findsOneWidget);
    },
  );

  testWidgets(
    'practice masks video, requeues a miss, and retries a lost reply after reopening',
    (tester) async {
      final oldPlayer = VideoPlayerPlatform.instance;
      VideoPlayerPlatform.instance = FakeSignPlayer();
      addTearDown(() => VideoPlayerPlatform.instance = oldPlayer);
      final service = PracticeLearningService()..loseReply = true;
      await mount(
        tester,
        service,
        screen: '$topic?study=1',
        accessible: true,
        size: const Size(700, 375),
      );
      for (var i = 0; i < 3; i++) {
        await tap(tester, find.text('Bài tiếp theo'));
      }
      await tap(tester, find.text('Sang luyện tập'));
      final questions = tester
          .widget<TopicPracticeScreen>(find.byType(TopicPracticeScreen))
          .questions;
      expect(questions, hasLength(4));
      expect(
        questions.map((q) => q.direction).toSet(),
        PracticeDirection.values.toSet(),
      );

      Future<void> select(int i) =>
          tap(tester, find.byKey(ValueKey('practice-choice-$i')));
      final first = questions.first;
      final wrong = first.choices.indexWhere(
        (word) => word.id == questions[1].target.id,
      );
      expect(wrong, isNot(first.correctIndex));
      await select(wrong);
      await tap(tester, find.text('Xem video ký hiệu'));
      final wantedColor =
          service.words.firstWhere(
                (w) => w['_id'] == first.choices[wrong].id,
              )['answerMaskKind'] ==
              'QIPEDC_TOP_RIGHT'
          ? const Color(0xFF1F6F8B)
          : const Color(0xFF19499D);
      final masks = find.byKey(const ValueKey('quiz-answer-mask'));
      expect(tester.widgetList<ColoredBox>(masks).map((w) => w.color), [
        wantedColor,
        wantedColor,
      ]);
      final preview = tester.widget<LearningWordContent>(
        find.byType(LearningWordContent),
      );
      expect(preview.word['word'], startsWith('lựa chọn '));
      await tap(tester, find.text('Kiểm tra'));
      expect(find.textContaining('Chưa đúng.'), findsOneWidget);
      await tap(tester, find.text('Xếp cuối lượt'));
      expect(find.text('Ký hiệu này có nghĩa là gì?'), findsOneWidget);
      expect(masks, findsNothing);
      await tap(tester, find.text('Xem video ký hiệu'));
      expect(
        tester
            .widget<LearningWordContent>(find.byType(LearningWordContent))
            .word['word'],
        'câu hỏi',
      );
      expect(masks, findsNWidgets(2));

      for (final q in questions.skip(1)) {
        await select(q.correctIndex);
        await tap(tester, find.text('Kiểm tra'));
        await tap(tester, find.text('Câu tiếp theo'));
      }
      expect(find.text(first.target.label), findsOneWidget);
      await select(first.correctIndex);
      await tap(tester, find.text('Kiểm tra'));
      await tap(tester, find.text('Xem kết quả'));
      expect(find.text('3 / 4 từ đúng ngay lần đầu'), findsOneWidget);
      expect(find.text('Thử lưu lại'), findsOneWidget);
      expect(
        service.submissions.single.rows.firstWhere(
          (r) => r['entryId'] == first.target.id,
        )['attempts'],
        2,
      );
      expect(service.ratings, hasLength(3));

      await tester.pumpWidget(const SizedBox.shrink());
      service.staleProgress = true;
      await mount(tester, service, screen: '$topic?study=1');
      await tap(tester, find.text('Mở kết quả luyện tập'));
      expect(find.text('3 / 4 từ đúng ngay lần đầu'), findsOneWidget);
      await tap(tester, find.text('Thử lưu lại'));
      expect(service.submissions.last.id, service.submissions.first.id);
      expect(service.submissions.last.rows, service.submissions.first.rows);
      expect(find.text('Đã lưu kết quả luyện tập.'), findsOneWidget);
      await tap(tester, find.text('Tiếp tục học'));
      expect(find.text('Bạn đã xem hết các bài trong chủ đề.'), findsOneWidget);
      await tap(tester, find.byKey(ValueKey('lesson-${first.target.id}')));
      expect(find.text('Đã xem'), findsOneWidget);
      final promoted = questions.last.target.id;
      await tap(tester, find.byKey(ValueKey('lesson-$promoted')));
      expect(find.text('Đã nhớ'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Cần ôn opens choice, submits and refreshes the due list', (
    tester,
  ) async {
    final service = PracticeLearningService()..ratings['word-1'] = 'REVIEW';
    await mount(tester, service, screen: topic);
    await tap(tester, find.widgetWithText(ChoiceChip, 'Cần ôn'));
    expect(find.byKey(const ValueKey('learning-word-word-1')), findsOneWidget);
    expect(find.byKey(const ValueKey('learning-word-word-2')), findsNothing);
    expect(find.textContaining('dataset nguồn'), findsNothing);
    await tap(tester, find.text('Xem video và chọn đáp án'));
    expect(service.starts, [true]);
    expect(find.byType(choice.ReviewQuizScreen), findsOneWidget);
    expect(find.byType(recall.ReviewQuizScreen), findsNothing);
    expect(
      tester
          .widget<LearningWordContent>(find.byType(LearningWordContent))
          .hideQuizLabels,
      isTrue,
    );
    await tap(tester, find.text('Đáp án 1'));
    await tap(tester, find.widgetWithText(AppButton, 'Nộp bài'));
    await tap(tester, find.widgetWithText(FilledButton, 'Nộp bài').last);
    expect(service.answers, ['option-1']);
    await tap(tester, find.text('Về chủ đề'));
    expect(find.text('Không còn từ trong mục này'), findsOneWidget);
  });

  testWidgets('choice conflict links to the existing recall draft', (
    tester,
  ) async {
    final service = PracticeLearningService()
      ..ratings['word-1'] = 'REVIEW'
      ..recallDraft = true;
    await mount(tester, service, screen: '$topic?stage=REVIEW');
    await tap(tester, find.text('Xem video và chọn đáp án'));
    expect(find.textContaining('bài tự nhớ nghĩa đang làm'), findsOneWidget);
    await tap(tester, find.text('Tiếp tục bài tự nhớ nghĩa'));
    expect(service.starts, [true, false]);
    expect(find.byType(recall.ReviewQuizScreen), findsOneWidget);
  });

  testWidgets('large text and a long topic name do not overflow', (
    tester,
  ) async {
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..fontScale = 1.4;
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        initialScreen: 'S22',
        learningService: PagedLearningService(),
        state: state,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(LearningHub), findsOneWidget);
  });

  testWidgets('topic pagination requests the next ten results', (tester) async {
    final service = PagedLearningService();
    await mount(tester, service);
    final next = find.byTooltip('Trang sau');
    expect(
      next,
      findsNothing,
    ); // Offscreen cards and controls are built lazily.
    await tester.scrollUntilVisible(
      next,
      500,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    await tester.tap(next);
    await tester.pumpAndSettle();
    expect(service.requestedPages, [1, 2]);
    expect(find.text('Trang 2 / 2'), findsOneWidget);
    expect(
      find.text('Chủ đề văn hóa, tín ngưỡng và giao tiếp thường ngày số 10'),
      findsOneWidget,
    );
  });
}
