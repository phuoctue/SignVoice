import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/today_queue_card.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/widgets/user_avatar.dart';

import 'auth_fixtures.dart';

class LearnerFixture extends DemoLearningService {
  Completer<LearningPage>? pending;
  LearningPage snapshot = LearningPage(
    items: [],
    summary: {'total': 0, 'sentenceReview': 0},
  );
  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async =>
      pending == null ? snapshot : pending!.future;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> openHub(WidgetTester tester, LearnerFixture service) async {
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        initialScreen: '/learn',
        state: AppState(),
        auth: auth,
        learningService: service,
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
    'late progress prevents a false first lesson, regardless of catalog enrollment',
    (tester) async {
      final service = LearnerFixture()..pending = Completer<LearningPage>();
      await openHub(tester, service);
      expect(find.byKey(const ValueKey('hub-first-lesson-card')), findsNothing);
      service.pending!.complete(
        LearningPage(items: [], summary: {'total': 40, 'sentenceReview': 0}),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('hub-first-lesson-card')), findsNothing);
      expect(find.byType(TodayQueueCard), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'confirmed empty summary shows first lesson and refresh updates it',
    (tester) async {
      final service = LearnerFixture();
      await openHub(tester, service);
      expect(
        find.byKey(const ValueKey('hub-first-lesson-card')),
        findsOneWidget,
      );
      service.snapshot = LearningPage(
        items: [],
        summary: {'total': 1, 'sentenceReview': 0},
      );
      await tester.tap(find.byIcon(Icons.refresh).first);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('hub-first-lesson-card')), findsNothing);
      expect(find.byType(TodayQueueCard), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('failed refresh hides stale first lesson and retry recovers', (
    tester,
  ) async {
    final service = LearnerFixture();
    await openHub(tester, service);
    expect(find.byKey(const ValueKey('hub-first-lesson-card')), findsOneWidget);

    service.pending = Completer<LearningPage>();
    await tester.tap(find.byIcon(Icons.refresh).first);
    await tester.pump();
    service.pending!.completeError(StateError('offline'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('hub-first-lesson-card')), findsNothing);
    expect(find.byType(TodayQueueCard), findsOneWidget);
    final retry = find.byKey(const ValueKey('hub-progress-retry'));
    await tester.ensureVisible(retry);
    expect(retry, findsOneWidget);

    service.pending = null;
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('hub-first-lesson-card')), findsOneWidget);
    expect(retry, findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  for (final snapshot in [
    LearningPage(items: [], summary: {'total': 0}),
    LearningPage(
      items: [],
      degraded: true,
      summary: {'total': 0, 'sentenceReview': 0},
    ),
    LearningPage(items: [], summary: {'total': 0, 'sentenceReview': 2}),
  ]) {
    testWidgets(
      'incomplete, degraded or sentence progress retains review: ${snapshot.summary} ${snapshot.degraded}',
      (tester) async {
        await openHub(tester, LearnerFixture()..snapshot = snapshot);
        expect(
          find.byKey(const ValueKey('hub-first-lesson-card')),
          findsNothing,
        );
        expect(find.byType(TodayQueueCard), findsOneWidget);
        await tester.pumpWidget(const SizedBox());
      },
    );
  }

  testWidgets(
    'Home avatar uses equipped frame and reacts to equipment changes at 200%',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      final state = AppState()..fontScale = 2;
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: state,
          auth: auth,
          learningService: LearnerFixture(),
        ),
      );
      await tester.pumpAndSettle();
      state.update(
        () => state.rewardEquipment = [
          {'kind': 'AVATAR_FRAME', 'frameStyle': 'gold'},
        ],
      );
      await tester.pumpAndSettle();
      final avatar = find.descendant(
        of: find.byType(AppBar),
        matching: find.byType(UserAvatar),
      );
      expect(tester.widget<UserAvatar>(avatar).frameStyle, 'gold');
      state.update(() => state.rewardEquipment = []);
      await tester.pumpAndSettle();
      expect(tester.widget<UserAvatar>(avatar).frameStyle, isNull);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    },
  );
}
