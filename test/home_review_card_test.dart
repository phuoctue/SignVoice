import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/first_run_store.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/home/today_review_card.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

class HomeLearningService extends DemoLearningService {
  int due = 3, enrolledWords = 12, reads = 0;
  String continuationTopicName = 'Chào hỏi';
  int? topicDue;
  int? sentenceDue = 0;
  bool degraded = false;
  bool failQueue = false;
  bool fail = false;
  bool failInsights = false, failQuiz = false, emptyToday = false;
  Completer<void>? pending;
  Completer<void>? pendingInsights;
  Completer<void>? pendingContinuation;
  String? quizTopic;
  @override
  Future<ReviewQueue> reviewQueue() async {
    if (failQueue) throw Exception('queue unavailable');
    return super.reviewQueue();
  }

  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async {
    reads++;
    await pending?.future;
    if (stage == 'LEARNING') await pendingContinuation?.future;
    if (fail) throw Exception('offline');
    return LearningPage(
      total: enrolledWords == 0 || (stage == 'REVIEW' && due == 0) ? 0 : 1,
      summary: {
        'review': due,
        'total': enrolledWords,
        'sentenceReview': sentenceDue,
      },
      degraded: degraded,
      items: enrolledWords == 0 || (stage == 'REVIEW' && due == 0)
          ? []
          : [
              {
                'topic': {'_id': 'topic-1', 'name': continuationTopicName},
                'summary': {'review': topicDue ?? due, 'learning': 5},
              },
            ],
    );
  }

  @override
  Future<LearningRecord> insights({int days = 7, int page = 1}) async {
    await pendingInsights?.future;
    if (fail || failInsights) throw Exception('offline');
    return {
      'today': {'newWords': 2, 'reviewed': 1},
      'goals': {'newWords': 5, 'reviewWords': 10},
      'retention': {
        'streak': {'days': emptyToday ? 2 : 3},
        'weekly': {'unit': 'words', 'target': 35, 'done': 8},
        'timeZone': 'Asia/Ho_Chi_Minh',
      },
      'activity': [
        {'learned': 0, 'reviewed': 0},
        {'learned': 1, 'reviewed': 0},
        {'learned': 0, 'reviewed': 1},
        {'learned': emptyToday ? 0 : 2, 'reviewed': emptyToday ? 0 : 1},
      ],
    };
  }

  @override
  Future<LearningRecord> startQuiz(
    String topicId, {
    bool choice = false,
  }) async {
    if (failQuiz) throw Exception('offline');
    quizTopic = topicId;
    return {'_id': 'quiz-1'};
  }
}

Future<void> showCard(
  WidgetTester tester,
  HomeLearningService service, {
  double scale = 1,
  List<String>? routes,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(
          textScaler: TextScaler.linear(scale),
          disableAnimations: true,
        ),
        child: child!,
      ),
      onGenerateRoute: (settings) {
        routes?.add(settings.name!);
        return MaterialPageRoute<void>(
          builder: (_) => const Scaffold(body: Text('Destination')),
        );
      },
      home: Scaffold(
        body: SingleChildScrollView(
          child: Column(
            children: [
              TodayReviewCard(service: service),
              const Text('Other home content'),
            ],
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Home queue failure prevents a second card claiming completion and recovers on retry',
    (tester) async {
      final user = testUser();
      SharedPreferences.setMockInitialValues({firstRunKey(user.id): 'done'});
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: user),
      );
      await auth.initialize();
      addTearDown(auth.dispose);
      final service = HomeLearningService()
        ..due = 0
        ..failQueue = true;
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: AppState(),
          auth: auth,
          learningService: service,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Thử lại lịch ôn'), findsOneWidget);
      expect(find.text('Bạn đã ôn đủ lúc này!'), findsNothing);
      service.failQueue = false;
      await tester.ensureVisible(find.text('Thử lại lịch ôn'));
      await tester.tap(find.text('Thử lại lịch ôn'));
      await tester.pumpAndSettle();
      expect(find.text('Bạn đã ôn đủ lúc này!'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets('unknown sentence reviews keep a retry instead of completion', (
    tester,
  ) async {
    final service = HomeLearningService()
      ..due = 0
      ..sentenceDue = null;
    await showCard(tester, service);
    expect(find.text('Bạn đã ôn đủ lúc này!'), findsNothing);
    expect(find.text('Chưa tải đủ lịch ôn tập.'), findsOneWidget);
    service.sentenceDue = 0;
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(service.reads, greaterThan(1));
    expect(find.text('Bạn đã ôn đủ lúc này!'), findsOneWidget);
  });

  testWidgets('degraded known zero still warns and retries at large text', (
    tester,
  ) async {
    await showCard(
      tester,
      HomeLearningService()
        ..due = 0
        ..degraded = true,
      scale: 2,
    );
    expect(find.text('Bạn đã ôn đủ lúc này!'), findsNothing);
    expect(find.text('Chưa tải đủ lịch ôn tập.'), findsOneWidget);
    expect(find.text('Thử lại'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'sentence-only review remains actionable without word enrollment',
    (tester) async {
      await showCard(
        tester,
        HomeLearningService()
          ..due = 0
          ..enrolledWords = 0
          ..sentenceDue = 3,
      );
      expect(find.text('3 câu đến hạn ôn tập'), findsOneWidget);
      expect(find.text('Ôn 3 câu'), findsOneWidget);
      expect(find.text('Bạn đã ôn đủ lúc này!'), findsNothing);
    },
  );

  testWidgets('optional continuation does not retain the review skeleton', (
    tester,
  ) async {
    final service = HomeLearningService()
      ..due = 0
      ..pendingContinuation = Completer<void>();
    await showCard(tester, service);
    expect(find.text('Đang tải lịch ôn…'), findsNothing);
    expect(find.text('Bạn đã ôn đủ lúc này!'), findsOneWidget);
    service.pendingContinuation!.complete();
    await tester.pumpAndSettle();
  });
  testWidgets('total due and topic batch are clearly distinguished', (
    tester,
  ) async {
    await showCard(tester, HomeLearningService()..topicDue = 2);
    expect(find.text('3 từ đến hạn ôn tập'), findsOneWidget);
    expect(find.text('Chào hỏi: 2 từ/lượt · tối đa 10 từ.'), findsOneWidget);
    expect(find.text('Ôn tập'), findsOneWidget);
  });

  testWidgets('compact shortcuts keep existing destinations', (tester) async {
    final routes = <String>[];
    await showCard(tester, HomeLearningService(), routes: routes);
    for (final shortcut in {
      'Từ điển': '/dictionary/browse',
      'Lịch sử': '/history',
      'Thống kê & mục tiêu': '/learn/insights',
    }.entries) {
      await tester.tap(find.text(shortcut.key));
      await tester.pumpAndSettle();
      expect(routes.last, shortcut.value);
      Navigator.of(tester.element(find.text('Destination'))).pop();
      await tester.pumpAndSettle();
    }
  });

  testWidgets('key daily information and shortcuts fit a small phone', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await showCard(tester, HomeLearningService());
    expect(find.text('Hôm nay'), findsOneWidget);
    expect(find.text('1/10 lượt ôn từ/câu'), findsOneWidget);
    expect(find.text('Từ điển').hitTestable(), findsOneWidget);
    expect(find.text('Lịch sử').hitTestable(), findsOneWidget);
    expect(find.text('Thống kê & mục tiêu').hitTestable(), findsOneWidget);
    expect(
      tester.getBottomLeft(find.text('Thống kê & mục tiêu')).dy,
      lessThan(500),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('weekly goal precedes daily summary and edit opens settings', (
    tester,
  ) async {
    final routes = <String>[];
    await showCard(tester, HomeLearningService(), routes: routes);
    expect(
      tester.getTopLeft(find.text('Mục tiêu tuần')).dy,
      lessThan(tester.getTopLeft(find.text('Hôm nay')).dy),
    );
    expect(find.text('Asia/Ho_Chi_Minh'), findsNothing);
    expect(find.text('Tiếp tục học'), findsNothing);
    expect(find.text('Khám phá chủ đề của bạn'), findsNothing);
    expect(find.text('Mỗi lần học đều là một bước tiến.'), findsOneWidget);
    await tester.tap(find.text('Sửa'));
    await tester.pumpAndSettle();
    expect(routes, contains('/study-reminder'));
  });
  testWidgets('slow insights do not disable ready review', (tester) async {
    final service = HomeLearningService()..pendingInsights = Completer<void>();
    await showCard(tester, service);
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Ôn tập'))
          .onPressed,
      isNotNull,
    );
    service.pendingInsights!.complete();
    await tester.pumpAndSettle();
  });

  testWidgets('insights failure does not block review', (tester) async {
    await showCard(tester, HomeLearningService()..failInsights = true);
    expect(find.text('Ôn tập'), findsOneWidget);
    expect(
      find.text('Chưa cập nhật được mục tiêu và chuỗi ngày học.'),
      findsOneWidget,
    );
  });

  testWidgets('quiz failure keeps an actionable button', (tester) async {
    await showCard(tester, HomeLearningService()..failQuiz = true);
    await tester.tap(find.text('Ôn tập'));
    await tester.pumpAndSettle();
    expect(find.text('Chưa mở được bài ôn. Hãy thử lại.'), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Ôn tập'))
          .onPressed,
      isNotNull,
    );
  });

  testWidgets('review batches respect existing ten-word quiz limit', (
    tester,
  ) async {
    await showCard(tester, HomeLearningService()..due = 25);
    expect(find.text('25 từ đến hạn ôn tập'), findsOneWidget);
    expect(find.text('Ôn tập'), findsOneWidget);
    expect(find.textContaining('10 từ/lượt · tối đa 10 từ'), findsOneWidget);
  });

  testWidgets('yesterday streak is retained before studying today', (
    tester,
  ) async {
    await showCard(tester, HomeLearningService()..emptyToday = true);
    expect(find.textContaining('Chuỗi 2 ngày'), findsOneWidget);
  });

  testWidgets('due words open existing quiz for the due topic', (tester) async {
    final service = HomeLearningService();
    final routes = <String>[];
    await showCard(tester, service, routes: routes);
    expect(find.text('3 từ đến hạn ôn tập'), findsOneWidget);
    expect(find.textContaining('Chuỗi 3 ngày'), findsOneWidget);
    expect(find.textContaining('2/5 từ mới'), findsOneWidget);
    await tester.tap(find.text('Ôn tập'));
    await tester.pumpAndSettle();
    expect(service.quizTopic, 'topic-1');
    expect(routes, contains('/learn/quiz/quiz-1'));
    service.due = 0;
    Navigator.of(tester.element(find.text('Destination'))).pop();
    await tester.pumpAndSettle();
    expect(find.text('Bạn đã ôn đủ lúc này!'), findsOneWidget);
  });

  testWidgets('no due words continue the correct topic at large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final service = HomeLearningService()..due = 0;
    final routes = <String>[];
    await showCard(tester, service, scale: 2, routes: routes);
    expect(find.text('Bạn đã ôn đủ lúc này!'), findsOneWidget);
    final contextRow = find.byKey(const ValueKey('home-continue-context'));
    expect(contextRow, findsOneWidget);
    final topicText = tester.widget<Text>(
      find.descendant(of: contextRow, matching: find.text('Chào hỏi')),
    );
    expect(topicText.maxLines, 1);
    expect(topicText.overflow, TextOverflow.ellipsis);
    final cta = find.byKey(const ValueKey('home-continue-cta'));
    expect(
      find.descendant(of: cta, matching: find.text('Học tiếp')),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('Học tiếp: Chào hỏi'), findsOneWidget);
    await tester.ensureVisible(cta);
    await tester.tap(cta);
    await tester.pumpAndSettle();
    expect(routes, contains('/learn/topic/topic-1?study=1'));
    expect(tester.takeException(), isNull);
  });

  testWidgets('long continuation topic stays compact at 360px and 2x text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    const longTopic = 'Giao tiếp: Chào hỏi và phép lịch sự 1';
    final service = HomeLearningService()
      ..due = 0
      ..continuationTopicName = longTopic;
    final routes = <String>[];
    final semantics = tester.ensureSemantics();
    try {
      await showCard(tester, service, scale: 2, routes: routes);
      final contextRow = find.byKey(const ValueKey('home-continue-context'));
      expect(contextRow, findsOneWidget);
      final topicText = tester.widget<Text>(
        find.descendant(of: contextRow, matching: find.text(longTopic)),
      );
      expect(topicText.maxLines, 1);
      expect(topicText.overflow, TextOverflow.ellipsis);
      final cta = find.byKey(const ValueKey('home-continue-cta'));
      expect(
        find.descendant(of: cta, matching: find.text('Học tiếp')),
        findsOneWidget,
      );
      expect(find.text('Học tiếp: $longTopic'), findsNothing);
      expect(find.bySemanticsLabel('Học tiếp: $longTopic'), findsOneWidget);
      expect(tester.getSize(cta).height, lessThan(96));
      await tester.ensureVisible(cta);
      await tester.tap(cta);
      await tester.pumpAndSettle();
      expect(routes, contains('/learn/topic/topic-1?study=1'));
      expect(tester.takeException(), isNull);
    } finally {
      semantics.dispose();
    }
  });

  testWidgets('new learner can start learning', (tester) async {
    final service = HomeLearningService()
      ..due = 0
      ..enrolledWords = 0;
    final routes = <String>[];
    await showCard(tester, service, routes: routes);
    expect(find.text('Bắt đầu với vài ký hiệu quen thuộc.'), findsOneWidget);
    await tester.tap(find.text('Bắt đầu học'));
    await tester.pumpAndSettle();
    expect(routes, contains('/learn'));
  });

  testWidgets('offline failure stays local and retries', (tester) async {
    final service = HomeLearningService()..fail = true;
    await showCard(tester, service);
    expect(
      find.text('Chưa tải được lịch ôn. Hãy thử lại khi có kết nối.'),
      findsOneWidget,
    );
    expect(find.text('Other home content'), findsOneWidget);
    service.fail = false;
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(find.text('Ôn tập'), findsOneWidget);
  });

  testWidgets(
    'loading does not block home; refresh failure retains cached counts',
    (tester) async {
      final service = HomeLearningService()..pending = Completer<void>();
      await showCard(tester, service);
      expect(find.text('Đang tải lịch ôn…'), findsOneWidget);
      expect(find.text('Other home content'), findsOneWidget);
      service.pending!.complete();
      await tester.pumpAndSettle();
      service.fail = true;
      await tester.tap(find.byTooltip('Cập nhật lịch ôn'));
      await tester.pumpAndSettle();
      expect(find.text('3 từ đến hạn ôn tập'), findsOneWidget);
      expect(find.textContaining('Dữ liệu lần tải trước'), findsOneWidget);
    },
  );
}
