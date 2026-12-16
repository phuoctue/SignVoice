import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/home/today_review_card.dart';
import 'package:sign_voice/features/learning/camera_review_widgets.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'home_review_card_test.dart' show HomeLearningService;
import 'learning_insights_test.dart' show InsightsService;
import 'recall_review_quiz_test.dart' show RecallQuizService;
import 'v47_learning_performance_test.dart' show loadV47Fonts;
import 'video_review_quiz_test.dart' show VideoQuizService;

void main() {
  setUpAll(loadV47Fonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));
  for (final name in ['home', 'progress', 'recall', 'choice']) {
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
        if (name == 'home' && dark) {
          state.history.addAll([
            for (final direction in [
              ConversationDirection.signToSpeech,
              ConversationDirection.speechToText,
            ])
              Conversation(
                id: direction.name,
                content: 'W4 saved conversation: ${direction.name}',
                createdAt: DateTime.now(),
                direction: direction,
              ),
          ]);
        }
        addTearDown(auth.dispose);
        addTearDown(state.dispose);
        addTearDown(() => tester.pumpWidget(const SizedBox.shrink()));
        final LearningService service = switch (name) {
          'home' => HomeLearningService(),
          'progress' => InsightsService(),
          'recall' => RecallQuizService(),
          _ => VideoQuizService(),
        };
        final route = switch (name) {
          'home' => 'S08',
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
              initialScreen: route,
            ),
          ),
        );
        await tester.pumpAndSettle();
        if (name == 'home') {
          await tester.scrollUntilVisible(
            find.byType(TodayReviewCard),
            240,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.pumpAndSettle();
          expect(find.text('Hôm nay'), findsWidgets);
          expect(find.text('Lịch sử gần đây'), findsNothing);
          expect(find.text('Chưa có lịch sử hội thoại'), findsNothing);
          expect(find.textContaining('W4 saved conversation:'), findsNothing);
          expect(find.text('Tiếp tục học'), findsNothing);
          expect(find.text('Khám phá chủ đề của bạn'), findsNothing);
          expect(find.byTooltip('Thông báo'), findsOneWidget);
          expect(find.byTooltip('Mở trang cá nhân'), findsOneWidget);
          expect(find.text('Lịch sử'), findsWidgets);
          expect(
            tester.getTopLeft(find.text('Mục tiêu tuần')).dy,
            lessThan(tester.getTopLeft(find.text('Hôm nay')).dy),
          );
        } else if (name == 'choice' || name == 'recall') {
          expect(find.byType(CameraReviewStageCard), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
        expect(find.byType(ErrorWidget), findsNothing);
        if (const bool.fromEnvironment('V47_CAPTURE')) {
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
              'E:/WorkSpace/SignVoice/Image/V47-$name-2.0-${dark ? 'dark' : 'light'}.png',
            );
            await file.parent.create(recursive: true);
            await file.writeAsBytes(bytes!.buffer.asUint8List());
          });
        }
      });
    }
  }
}
