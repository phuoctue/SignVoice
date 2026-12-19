import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/learning/learning_service.dart'
    show LearningService;
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';
import 'package:sign_voice/widgets/sign_video_surface.dart';
import 'package:sign_voice/widgets/ui.dart' show toast;
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'camera_practice/controller_test.dart'
    show CameraService, FakeLandmarkSource, policy, ref;
import 'sign_video_dialog_test.dart' show FakeSignPlayer;
import 'auth_fixtures.dart';
import 'practice_session_widget_test.dart' show SessionLearningService;
import 'sentence_fixtures.dart' show FakeSentenceService, kSentenceTopicId;
import 'video_review_quiz_test.dart' show VideoQuizService;
import 'learning_insights_test.dart' show InsightsService;
import 'sign_collections_test.dart' show CollectionsFixture;
import 'toast_fixtures.dart' show dismissTestToasts;

void main() {
  testWidgets(
    'V82C transient feedback is a live announcement without moving focus',
    (tester) async {
      final semantics = tester.ensureSemantics();
      final focus = FocusNode();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                focusNode: focus,
                onPressed: () => toast(context, 'Đã lưu kết quả học tập.'),
                child: const Text('Lưu kết quả'),
              ),
            ),
          ),
        ),
      );
      focus.requestFocus();
      await tester.pump();
      await tester.tap(find.text('Lưu kết quả'));
      await tester.pumpAndSettle();
      expect(
        tester
            .getSemantics(find.text('Đã lưu kết quả học tập.'))
            .flagsCollection
            .isLiveRegion,
        true,
      );
      expect(focus.hasFocus, true);
      await dismissTestToasts(tester);
      await tester.pumpWidget(const SizedBox());
      focus.dispose();
      semantics.dispose();
    },
  );
  for (final dark in [false, true]) {
    testWidgets(
      'V82C learner routes expose labelled 48dp targets at 200% dark=$dark',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final semantics = tester.ensureSemantics();
        final auth = await authenticatedProvider();
        addTearDown(auth.dispose);
        for (final route in [
          'S08',
          'S22',
          '/learn/topic/${DemoLearningService.topicId}',
          '/learn/topic/${DemoLearningService.topicId}?study=1',
          '/learn?tab=1',
          '/learn/topic/$kSentenceTopicId?sentences=1',
          '/learn/sentence-review',
          '/learn/quiz/fixture?format=choice',
          '/learn/insights',
          '/collections/discover',
          '/collections/shared/${CollectionsFixture.code}',
          '/learn/personal',
          'S25',
          '/notifications',
          'S05',
          'S06',
          'S07',
        ]) {
          final state = AppState()
            ..bindAccount(auth.user!.id, asGuest: false)
            ..fontScale = 2
            ..themeMode = dark ? ThemeMode.dark : ThemeMode.light;
          LearningService service = DemoLearningService()..enrolled = true;
          if (route.contains('/quiz/')) service = VideoQuizService();
          if (route == '/learn/insights') service = InsightsService();
          if (route.startsWith('/collections/') || route == '/learn/personal') {
            final collections = CollectionsFixture();
            collections.collections.first.addAll({
              'shared': true,
              'discoverable': true,
              'shareCode': CollectionsFixture.code,
            });
            service = collections;
          }
          await tester.pumpWidget(
            SignVoiceApp(
              key: UniqueKey(),
              auth: auth,
              state: state,
              initialScreen: route,
              learningService: service,
              sentenceService: FakeSentenceService(),
            ),
          );
          await tester.pump(const Duration(milliseconds: 100));
          expect(tester.takeException(), isNull, reason: route);
          if (route == 'S08') {
            final profile = find.byTooltip('Mở trang cá nhân');
            expect(profile, findsOneWidget);
            expect(tester.getSemantics(profile).flagsCollection.isButton, true);
          }
          await expectLater(
            tester,
            meetsGuideline(labeledTapTargetGuideline),
            reason: route,
          );
          await expectLater(
            tester,
            meetsGuideline(androidTapTargetGuideline),
            reason: route,
          );
          await tester.pumpWidget(const SizedBox());
          state.dispose();
        }
        semantics.dispose();
      },
    );
  }
  for (final dark in [false, true]) {
    testWidgets(
      'V82C practice choices are labelled 48dp targets at 200% dark=$dark',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        final semantics = tester.ensureSemantics();
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        await tester.pumpWidget(
          MaterialApp(
            theme: makeTheme(dark: dark, highContrast: false),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: const TextScaler.linear(2),
                disableAnimations: true,
              ),
              child: child!,
            ),
            home: TopicPracticeScreen(
              topicId: 'topic',
              page: 2,
              service: SessionLearningService(),
              sentenceService: FakeSentenceService(),
              storageKey: 'v82c',
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('practice-choice-0')), findsOneWidget);
        expect(tester.takeException(), isNull);
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await tester.pumpWidget(const SizedBox());
        semantics.dispose();
      },
    );
  }
  for (final dark in [false, true]) {
    testWidgets(
      'V82C lesson video has a contextual name at 200% text dark=$dark',
      (tester) async {
        final semantics = tester.ensureSemantics();
        final previous = VideoPlayerPlatform.instance;
        VideoPlayerPlatform.instance = FakeSignPlayer();
        addTearDown(() => VideoPlayerPlatform.instance = previous);
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        await tester.pumpWidget(
          MaterialApp(
            theme: makeTheme(dark: dark, highContrast: false),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: const TextScaler.linear(2),
                disableAnimations: true,
              ),
              child: child!,
            ),
            home: const Scaffold(
              body: SingleChildScrollView(
                child: LearningWordContent({
                  '_id': 'word',
                  'word': 'Xin chào',
                  'definition': 'Lời chào khi gặp mặt.',
                  'videoUrl': 'https://example.invalid/sign.mp4',
                }),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Xem video ký hiệu'));
        await tester.pumpAndSettle();
        expect(find.byType(SignVideoSurface), findsOneWidget);
        expect(find.bySemanticsLabel('Video ký hiệu Xin chào'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(
          MaterialApp(
            home: const Scaffold(
              body: SingleChildScrollView(
                child: LearningWordContent({
                  '_id': 'quiz-word',
                  'word': 'Đáp án bí mật',
                  'videoUrl': 'https://example.invalid/quiz.mp4',
                }, showMeaning: false),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Xem video ký hiệu'));
        await tester.pumpAndSettle();
        expect(find.bySemanticsLabel('Video ký hiệu câu hỏi'), findsOneWidget);
        expect(find.bySemanticsLabel(RegExp('Đáp án bí mật')), findsNothing);
        await tester.pumpWidget(const SizedBox());
        semantics.dispose();
      },
    );
  }
  testWidgets(
    'V82C camera result has an isolated live status and duration field',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final semantics = tester.ensureSemantics();
      final source = FakeLandmarkSource();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: CameraPracticePanel(
                topicId: 'topic',
                word: {
                  '_id': 'entry',
                  'word': 'Xin chào',
                  'signTemplate': {
                    'status': 'READY',
                    'url': ref.url,
                    'version': '1',
                  },
                },
                service: CameraService(),
                policy: policy,
                source: source,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final dynamic state = tester.state(find.byType(CameraPracticePanel));
      final controller = state.c as CameraPracticeController;
      for (final result in [
        (
          passed: true,
          score: .92,
          reasons: <String>[],
          text:
              'Đạt thực hành camera. Điểm cao nhất 92 trên 100. '
              'Bạn có thể luyện thêm bất cứ lúc nào.',
        ),
        (
          passed: false,
          score: .62,
          reasons: ['NO_HANDS', 'HAND_COVERAGE'],
          text:
              'Không thấy tay. Hãy thử lại. '
              'Đưa hai tay vào khung hình.',
        ),
        (
          passed: false,
          score: null,
          reasons: <String>[],
          text:
              'Chưa đủ dữ liệu để chấm. '
              'Giữ tay, vai trong khung và xem lại mẫu chậm.',
        ),
      ]) {
        controller.match = MatchResult(
          distance: 0,
          score: result.score ?? 0,
          quality: MatchQuality(usable: result.passed),
          reasons: result.reasons,
        );
        controller.verdict = CameraAttemptVerdict(
          passed: result.passed,
          bypass: false,
          unlocked: result.passed,
          bestScore: result.score,
        );
        controller.reasons = result.reasons;
        controller.phase = CameraPracticePhase.result;
        controller.notifyListeners();
        await tester.pump();

        final nodes = <SemanticsNode>[];
        void collect(SemanticsNode node) {
          nodes.add(node);
          for (final child in node.debugListChildrenInOrder(
            DebugSemanticsDumpOrder.traversalOrder,
          )) {
            collect(child);
          }
        }

        collect(
          tester
              .binding
              .renderViews
              .first
              .owner!
              .semanticsOwner!
              .rootSemanticsNode!,
        );
        final live = nodes.where(
          (node) =>
              node.flagsCollection.isLiveRegion && node.label == result.text,
        );
        expect(live, hasLength(1));
        final announcement = live.single;
        // V91's isolated-role probe: a status must not be the duration button.
        expect(announcement.flagsCollection.isButton, false);
        expect(announcement.flagsCollection.isHeader, false);
        expect(announcement.flagsCollection.isExpanded, Tristate.none);
        expect(
          announcement.getSemanticsData().hasAction(SemanticsAction.tap),
          false,
        );
        expect(announcement.label, result.text);
        expect(announcement.label.length, lessThanOrEqualTo(220));
        expect(announcement.childrenCount, 0);
        expect(
          nodes.where((node) => node.label.contains(result.text)),
          hasLength(1),
        );

        final heading = nodes.singleWhere(
          (node) => node.flagsCollection.isHeader,
        );
        expect(heading.label, 'Thực hành camera');
        final privacy = nodes.singleWhere(
          (node) => node.label == 'Video chỉ xử lý trên máy bạn',
        );
        final meter = nodes.singleWhere(
          (node) => node.label.startsWith(
            result.passed
                ? 'Mức giống mẫu 92 trên 100'
                : 'Thanh điểm đối chiếu',
          ),
        );
        final retry = nodes.singleWhere(
          (node) => node.label == 'Thử lại' && node.flagsCollection.isButton,
        );
        expect(retry.flagsCollection.isButton, true);
        final readingOrder = [
          heading,
          announcement,
          meter,
          retry,
          privacy,
        ].map(nodes.indexOf).toList();
        expect(readingOrder, orderedEquals([...readingOrder]..sort()));
      }

      // Ready phase exposes an isolated 48dp duration field.
      await controller.prepare();
      await tester.pumpAndSettle();
      final readyNodes = <SemanticsNode>[];
      void collectReady(SemanticsNode node) {
        readyNodes.add(node);
        for (final child in node.debugListChildrenInOrder(
          DebugSemanticsDumpOrder.traversalOrder,
        )) {
          collectReady(child);
        }
      }

      collectReady(
        tester
            .binding
            .renderViews
            .first
            .owner!
            .semanticsOwner!
            .rootSemanticsNode!,
      );
      final selector = readyNodes.singleWhere(
        (node) =>
            node.label.contains('Thời lượng ghi hình') &&
            node.flagsCollection.isTextField,
      );
      expect(selector.flagsCollection.isTextField, true);
      expect(selector.flagsCollection.isLiveRegion, false);
      expect(selector.flagsCollection.isHeader, false);
      expect(
        selector.getSemanticsData().hasAction(SemanticsAction.tap),
        true,
      );
      expect(selector.value, '4,5');
      tester.binding.renderViews.first.owner!.semanticsOwner!.performAction(
        selector.id,
        SemanticsAction.tap,
      );
      await tester.pumpAndSettle();
      final input = find.byKey(const ValueKey('camera-custom-duration'));
      await tester.enterText(input, '3,5');
      await tester.pumpAndSettle();
      expect(controller.durationMode, RecordingDurationMode.custom);
      expect(controller.customDurationMs, 3500);
      await tester.enterText(input, '4,5');
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await source.events.close();
      semantics.dispose();
    },
  );
}
