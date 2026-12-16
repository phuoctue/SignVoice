import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/home/today_review_card.dart';
import 'package:sign_voice/features/learning/camera_review_widgets.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'package:sign_voice/widgets/ui.dart';
import 'package:sign_voice/features/learning/learning_hub.dart';
import 'package:sign_voice/features/learning/learning_daily_goals.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';

import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';

import 'camera_practice/controller_test.dart' as camera;

import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';

import 'auth_fixtures.dart';
import 'learning_ui_test.dart' show PracticeLearningService;
import 'sentence_fixtures.dart';
import 'home_review_card_test.dart' show HomeLearningService;
import 'learning_insights_test.dart' show InsightsService;
import 'recall_review_quiz_test.dart' show RecallQuizService;
import 'v47_learning_performance_test.dart' show loadV47Fonts;
import 'video_review_quiz_test.dart' show VideoQuizService;

class SearchLearning extends DemoLearningService {
  @override
  Future<LearningPage> topics({int page = 1, String search = ''}) =>
      search.isEmpty
      ? super.topics(page: page)
      : Future.value(LearningPage(items: []));
}

class EmptyInsights extends InsightsService {
  @override
  Future<LearningRecord> insights({int days = 7, int page = 1}) async {
    final result = await super.insights(days: days, page: page);
    return {
      ...result,
      'weakWords': {'items': <LearningRecord>[]},
    };
  }
}

void main() {
  setUpAll(loadV47Fonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));
  for (final name in [
    'home',
    'explore',
    'topic',
    'lesson',
    'practice',
    'camera',
    'sentence',
    'progress',
    'recall',
    'choice',
  ]) {
    for (final dark in [false, true]) {
      testWidgets('$name fits 360dp at 2x text dark=$dark', (tester) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final auth = await authenticatedProvider();
        final state = AppState()
          ..bindAccount(auth.user!.id, asGuest: false)
          ..themeMode = dark ? ThemeMode.dark : ThemeMode.light
          ..fontScale = 2;
        addTearDown(auth.dispose);
        addTearDown(state.dispose);
        addTearDown(() => tester.pumpWidget(const SizedBox.shrink()));
        final LearningService service = switch (name) {
          'home' => HomeLearningService(),
          'explore' || 'camera' => DemoLearningService(),
          'topic' || 'lesson' || 'practice' => PracticeLearningService(),
          'sentence' => SentenceTopicLearningService(),
          'progress' => InsightsService(),
          'recall' => RecallQuizService(),
          _ => VideoQuizService(),
        };
        final route = switch (name) {
          'home' => 'S08',
          'explore' => '/learn',
          'topic' => '/learn/topic/${DemoLearningService.topicId}',
          'lesson' => '/learn/topic/${DemoLearningService.topicId}?study=1',
          'practice' || 'camera' => '/learn',
          'sentence' => '/learn/topic/$kSentenceTopicId?sentences=1',
          'progress' => '/learn/insights',
          'recall' => '/learn/quiz/quiz',
          _ => '/learn/quiz/quiz?format=choice',
        };
        final boundary = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundary,
            child: SignVoiceApp(
              key: UniqueKey(),
              auth: auth,
              state: state,
              learningService: service,
              adminService: DemoDictionaryService(),
              sentenceService: FakeSentenceService(),
              initialScreen: route,
            ),
          ),
        );
        await tester.pumpAndSettle();
        if (name == 'camera') {
          final context = tester.element(find.byType(LearningHub));
          final source = camera.FakeLandmarkSource();
          addTearDown(source.events.close);
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => Scaffold(
                body: SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: CameraPracticePanel(
                    topicId: 'topic',
                    word: {
                      '_id': 'entry',
                      'word': 'Xin chào',
                      'signTemplate': {
                        'status': 'READY',
                        'url': camera.ref.url,
                        'version': '1',
                      },
                    },
                    service: camera.CameraService(),
                    policy: camera.policy,
                    source: source,
                    onReviewSample: () {},
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(CameraPracticePanel), findsOneWidget);
        }
        if (name == 'practice') {
          final context = tester.element(find.byType(LearningHub));
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => TopicPracticeScreen(
                topicId: DemoLearningService.topicId,
                page: 1,
                service: (service as PracticeLearningService).practice,
                sentenceService: FakeSentenceService(),
                storageKey: 'v56-practice',
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(TopicPracticeScreen), findsOneWidget);
        }
        if (name == 'home') {
          await tester.scrollUntilVisible(
            find.byType(TodayReviewCard),
            240,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.pumpAndSettle();
          expect(find.text('Hôm nay'), findsWidgets);
        } else if (name == 'choice' || name == 'recall') {
          expect(find.byType(CameraReviewStageCard), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
        expect(find.byType(ErrorWidget), findsNothing);
        if (const bool.fromEnvironment('V56_CAPTURE')) {
          await tester.runAsync(() async {
            final render =
                boundary.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await render.toImage(pixelRatio: 2);
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            image.dispose();
            final file = File(
              'E:/WorkSpace/SignVoice/Image/V56-app-$name-2.0-${dark ? 'dark' : 'light'}.png',
            );
            await file.parent.create(recursive: true);
            await file.writeAsBytes(bytes!.buffer.asUint8List());
          });
        }
      });
    }
  }
  for (final dark in [false, true]) {
    testWidgets('progress badges meet AA contrast dark=$dark', (tester) async {
      final auth = await authenticatedProvider();
      final state = AppState()
        ..bindAccount(auth.user!.id, asGuest: false)
        ..themeMode = dark ? ThemeMode.dark : ThemeMode.light;
      addTearDown(auth.dispose);
      addTearDown(state.dispose);
      await tester.pumpWidget(
        SignVoiceApp(
          auth: auth,
          state: state,
          adminService: DemoDictionaryService(),
          initialScreen: '/learn/insights',
          learningService: InsightsService(),
        ),
      );
      await tester.pumpAndSettle();
      final badge = find.widgetWithText(SignVoiceBadge, 'Nên luyện thêm');
      await tester.scrollUntilVisible(
        badge,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      final widget = tester.widget<SignVoiceBadge>(badge);
      final surface = Theme.of(tester.element(badge)).colorScheme.surface;
      final background = Color.alphaBlend(widget.color.withAlpha(22), surface);
      final a = widget.color.computeLuminance(),
          b = background.computeLuminance();
      expect(
        (math.max(a, b) + .05) / (math.min(a, b) + .05),
        greaterThanOrEqualTo(4.5),
      );
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
  testWidgets('empty progress offers a working learning action', (
    tester,
  ) async {
    final auth = await authenticatedProvider();
    final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
    addTearDown(auth.dispose);
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        adminService: DemoDictionaryService(),
        initialScreen: '/learn/insights',
        learningService: EmptyInsights(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Chưa có từ cần củng cố'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    final action = find.widgetWithText(AppButton, 'Mở chủ đề đang học');
    expect(action, findsOneWidget);
    await tester.ensureVisible(action);
    await tester.pumpAndSettle();
    await tester.tap(action);
    await tester.pumpAndSettle();
    expect(find.byType(LearningHub), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('empty topic search can clear query and restore topics', (
    tester,
  ) async {
    final auth = await authenticatedProvider();
    final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
    addTearDown(auth.dispose);
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        initialScreen: '/learn',
        learningService: SearchLearning(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byType(TextField),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(find.byType(TextField), 'không có kết quả');
    tester.testTextInput.hide();
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    final action = find.widgetWithText(AppButton, 'Xóa tìm kiếm');
    await tester.scrollUntilVisible(
      find.text('Chưa tìm thấy kết quả'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(action, findsOneWidget);
    await tester.ensureVisible(action);
    await tester.pumpAndSettle();
    await tester.tap(action);
    await tester.pumpAndSettle();
    expect(find.text('Chưa tìm thấy kết quả'), findsNothing);
    tester
        .state<ScrollableState>(find.byType(Scrollable).first)
        .position
        .jumpTo(0);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byType(TextField),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(
      tester
          .widget<TextField>(
            find.descendant(
              of: find.byType(LearningHub),
              matching: find.byType(TextField),
            ),
          )
          .controller!
          .text,
      isEmpty,
    );
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('completed goals have readable dark text', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(useMaterial3: true),
        home: Scaffold(
          body: SingleChildScrollView(
            child: LearningDailyGoals(
              today: const {'newWords': 5, 'reviewed': 10},
              goals: const {'newWords': 5, 'reviewWords': 10},
              onEdit: () {},
            ),
          ),
        ),
      ),
    );
    final label = find.text('Bạn đã hoàn thành cả hai mục tiêu hôm nay!');
    final text = tester.widget<Text>(label);
    final surface = Theme.of(tester.element(label)).colorScheme.surface;
    final color = text.style!.color!;
    final background = Color.alphaBlend(color.withAlpha(22), surface);
    final a = color.computeLuminance(), b = background.computeLuminance();
    expect(
      (math.max(a, b) + .05) / (math.min(a, b) + .05),
      greaterThanOrEqualTo(4.5),
    );
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('learning filters and pagination have 48dp Android tap targets', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              StageFilters(value: 'ALL', onChanged: (_) {}),
              LearningPager(page: 2, pages: 3, onPage: (_) {}),
            ],
          ),
        ),
      ),
    );
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    semantics.dispose();
  });
  testWidgets('camera status stays above preview at 200 percent text', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(2)),
            child: SingleChildScrollView(
              child: SizedBox(
                width: 280,
                child: CameraStageFrame(
                  height: 210,
                  targetLabel: 'Ký hiệu · Đạt ≥ 82%',
                  phaseBadge: 'Sẵn sàng bật camera',
                  phaseBadgeColor: Colors.blue,
                  child: const ColoredBox(
                    key: ValueKey('preview-content'),
                    color: Colors.black,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    expect(
      tester.getRect(find.text('Sẵn sàng bật camera')).bottom,
      lessThanOrEqualTo(
        tester.getRect(find.byKey(const ValueKey('preview-content'))).top,
      ),
    );
  });
}
