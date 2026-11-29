import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/widgets/ui.dart';

import '../auth_fixtures.dart';
import 'controller_test.dart' show policy;

class GatedService extends DemoLearningService {
  bool cleared = false, policyOffline = false;
  bool receiptUnlocks = true;
  @override
  Future<CameraPolicy> getCameraPolicy() async {
    if (policyOffline) throw Exception('offline');
    return policy;
  }

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
  }) async => LearningPage(
    items: [
      {
        '_id': 'word-1',
        'word': 'Từ 1',
        'stage': 'LEARNING',
        'cameraStatus': cleared ? 'BYPASSED' : 'NONE',
        'unlocked': true,
      },
      {
        '_id': 'word-2',
        'word': 'Từ 2',
        'stage': 'LEARNING',
        'cameraStatus': 'NONE',
        'unlocked': cleared,
      },
    ],
    total: 2,
    enrolled: true,
    topic: {'name': 'Chào hỏi'},
  );
  @override
  Future<CameraAttemptVerdict> postCameraAttempt(
    String topicId,
    LearningRecord body,
  ) async {
    cleared = receiptUnlocks;
    return CameraAttemptVerdict(
      passed: false,
      bypass: true,
      unlocked: receiptUnlocks,
      bestScore: null,
    );
  }
}

void main() {
  Future<void> mount(WidgetTester tester, GatedService service) async {
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
    addTearDown(state.dispose);
    SharedPreferences.setMockInitialValues({
      'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}:seen':
          ['word-1', 'word-2'],
    });
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        initialScreen: '/learn/topic/${DemoLearningService.topicId}?study=1',
        learningService: service,
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, Finder f) async {
    if (f.evaluate().isEmpty) {
      await tester.scrollUntilVisible(
        f,
        250,
        scrollable: find.byType(Scrollable).first,
      );
    }
    await tester.ensureVisible(f);
    await tester.pumpAndSettle();
    await tester.tap(f);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'local seen cannot unlock lessons; only server receipt opens next',
    (tester) async {
      final service = GatedService()..receiptUnlocks = false;
      await mount(tester, service);
      final next = find.widgetWithText(AppButton, 'Bài tiếp theo');
      await tester.scrollUntilVisible(
        next,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(tester.widget<AppButton>(next).onPressed, isNull);
      await tap(tester, find.text('Học bằng lối thay thế'));
      await tap(tester, find.text('Lối học trợ năng'));
      expect(tester.widget<AppButton>(next).onPressed, isNull);
      service.receiptUnlocks = true;
      await tap(tester, find.text('Lối học trợ năng'));
      expect(tester.widget<AppButton>(next).onPressed, isNotNull);
      await tap(tester, next);
      expect(find.text('Bài 2 / 2 · Từ 2'), findsOneWidget);
      expect(service.ratings, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('policy unavailable keeps progress closed and offers retry', (
    tester,
  ) async {
    await mount(tester, GatedService()..policyOffline = true);
    final next = find.widgetWithText(AppButton, 'Bài tiếp theo');
    await tester.scrollUntilVisible(
      next,
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(tester.widget<AppButton>(next).onPressed, isNull);
    expect(find.text('Tải lại chính sách camera'), findsOneWidget);
  });
}
