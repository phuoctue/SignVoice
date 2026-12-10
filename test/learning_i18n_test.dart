import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/topic_lesson_widgets.dart';
import 'package:sign_voice/features/learning/notebook_widgets.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/learning_insights_screen.dart';
import 'package:sign_voice/features/learning/sentence_unit_screen.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'auth_fixtures.dart';
import 'learning_notebook_widget_test.dart' show NotebookService;
import 'learning_insights_test.dart' show InsightsService;
import 'sentence_fixtures.dart' show FakeSentenceService, kSentenceTopicId;
import 'camera_practice/controller_test.dart'
    show CameraService, FakeLandmarkSource, ref;

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test('learning copy preserves interpolation of missing legacy fields', () {
    final en = lookupAppLocalizations(const Locale('en'));
    final vi = lookupAppLocalizations(const Locale('vi'));
    expect(en.learnYouEnteredP0(null), 'You entered: null');
    expect(vi.learnYouEnteredP0(null), 'Bạn nhập: null');
  });
  Future<void> render(WidgetTester tester, String locale, Widget child) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        locale: Locale(locale),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(2)),
          child: child!,
        ),
        home: Scaffold(body: SingleChildScrollView(child: child)),
      ),
    );
    await tester.pumpAndSettle();
  }

  for (final locale in ['en', 'vi']) {
    testWidgets('$locale camera panel copy fits at 200%', (tester) async {
      await render(
        tester,
        locale,
        CameraPracticePanel(
          topicId: 'topic',
          word: {
            '_id': 'word', 'word': 'xin chào',
            'signTemplate': {'status': 'READY', 'url': ref.url, 'version': '1'},
          },
          service: CameraService(),
          source: FakeLandmarkSource(),
          active: false,
          policy: const CameraPolicy(
            enabled: true,
            requiredForProgress: true,
            scoreThreshold: .5,
            qualityThreshold: .8,
            scorerVersion: 'landmark-dtw-v1',
            bypassReasons: cameraBypassReasons,
          ),
        ),
      );
      expect(
        find.text(locale == 'en' ? 'Camera practice' : 'Thực hành camera'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
    });
    for (final screen in [
      'today',
      'mistakes',
      'study',
      'progress',
      'sentence',
    ]) {
      testWidgets('$locale $screen screen fits 390px at 200%', (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final service =
            screen == 'progress' ? InsightsService() : DemoLearningService()
              ..enrolled = true;
        final notebook = NotebookService();
        final child = switch (screen) {
          'today' => TodayReviewScreen(service: notebook),
          'mistakes' => MistakesScreen(service: notebook),
          'progress' => const LearningInsightsScreen(),
          'sentence' => const SentenceUnitScreen(topicId: kSentenceTopicId),
          _ => const TopicLearningScreen(
            topicId: DemoLearningService.topicId,
            study: true,
          ),
        };
        await tester.pumpWidget(
          MultiProvider(
            providers: [
              Provider<LearningService>.value(value: service),
              Provider<SentenceService>.value(value: FakeSentenceService()),
            ],
            child: MaterialApp(
              locale: Locale(locale),
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              supportedLocales: AppLocalizations.supportedLocales,
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(2)),
                child: child!,
              ),
              home: child,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        if (screen == 'today') {
          expect(
            find.text(locale == 'en' ? 'Today’s review' : 'Ôn hôm nay'),
            findsOneWidget,
          );
        }
        if (screen == 'mistakes') {
          expect(
            find.text(locale == 'en' ? 'Mistakes notebook' : 'Sổ lỗi'),
            findsOneWidget,
          );
        }
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpAndSettle();
      });
    }
    testWidgets('$locale lesson and notebook controls fit at 200%', (
      tester,
    ) async {
      await render(
        tester,
        locale,
        Column(
          children: [
            LessonHeaderBar(
              number: 1,
              total: 20,
              wordName: 'xin chào',
              stepLabel: 'VSL',
              stepTone: 'info',
              stageLabel: 'VSL',
              stageTone: 'info',
            ),
            NotebookError(onRetry: () {}),
            NotebookPager(page: 1, pages: 2, onPage: (_) {}),
            const CameraScoreThresholdMeter(threshold: .5, score: .6),
          ],
        ),
      );
      expect(
        find.text(
          locale == 'en' ? 'Lesson 1 / 20 · xin chào' : 'Bài 1 / 20 · xin chào',
        ),
        findsOneWidget,
      );
      expect(find.text(locale == 'en' ? 'Retry' : 'Thử lại'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
    for (final status in ['APPROVED', 'DRAFT', 'AI_DRAFT', 'MISSING']) {
      testWidgets('$locale meaning $status respects approval and VSL at 200%', (
        tester,
      ) async {
        await render(
          tester,
          locale,
          LessonDetailsCard(
            word: {
              '_id': 'word',
              'word': 'xin chào',
              'definition': 'Lời chào tiếng Việt.',
              if (status != 'MISSING')
                'meaningEn': {
                  'text': 'A greeting.',
                  'status': status,
                  'source': 'EDITOR',
                  'updatedAt': '2026-12-11T00:00:00Z',
                },
            },
          ),
        );
        if (locale == 'en') {
          expect(
            find.text(
              status == 'APPROVED'
                  ? 'A greeting.'
                  : 'English meaning unavailable',
            ),
            findsOneWidget,
          );
          expect(
            find.textContaining('Vietnamese Sign Language'),
            findsOneWidget,
          );
          expect(find.text('Lời chào tiếng Việt.'), findsNothing);
        } else {
          expect(find.text('Lời chào tiếng Việt.'), findsOneWidget);
          expect(find.text('A greeting.'), findsNothing);
        }
        expect(tester.takeException(), isNull);
      });
    }
  }
}
