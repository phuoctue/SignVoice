import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/widgets/ui.dart';

import '../auth_fixtures.dart';
import 'controller_test.dart' show policy, ref;

class GatedService extends DemoLearningService {
  bool cleared = false, policyOffline = false;
  bool receiptUnlocks = true, required = true, exempt = false;
  bool withTemplate = false;
  String word1Stage = 'LEARNING';
  String word1CameraStatus = 'NONE';
  bool word2Exempt = false;
  final cameraBodies = <LearningRecord>[];
  @override
  Future<CameraPolicy> getCameraPolicy() async {
    if (policyOffline) throw Exception('offline');
    return required
        ? policy
        : const CameraPolicy(
            enabled: false,
            requiredForProgress: false,
            scoreThreshold: .5,
            qualityThreshold: .8,
            scorerVersion: 'landmark-dtw-v1',
            bypassReasons: cameraBypassReasons,
          );
  }

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async => LearningPage(
    items: [
      {
        '_id': 'word-1',
        'word': 'Từ 1',
        'stage': word1Stage,
        'cameraExempt': exempt,
        'signTemplate': withTemplate
            ? {'status': 'READY', 'url': ref.url, 'version': '1'}
            : null,
        'cameraStatus': cleared ? 'PASSED' : word1CameraStatus,
        'unlocked': true,
      },
      {
        '_id': 'word-2',
        'word': 'Từ 2',
        'stage': 'LEARNING',
        'cameraExempt': exempt || word2Exempt,
        'signTemplate': null,
        'cameraStatus': 'NONE',
        'unlocked': cleared || exempt || !required,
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
    cameraBodies.add(Map.of(body));
    cleared = receiptUnlocks;
    return CameraAttemptVerdict(
      passed: body['outcome'] == 'PASS',
      bypass: body['outcome'] == 'BYPASS',
      unlocked: receiptUnlocks,
      bestScore: body['outcome'] == 'PASS' ? 0.85 : null,
    );
  }
}

void main() {
  Future<void> mount(
    WidgetTester tester,
    GatedService service, {
    bool preSeen = true,
  }) async {
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()..bindAccount(auth.user!.id, asGuest: false);
    addTearDown(state.dispose);
    SharedPreferences.setMockInitialValues({
      'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}:seen':
          preSeen ? ['word-1', 'word-2'] : <String>[],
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
    'stepped flow separates watch step from camera step and locks next until pass',
    (tester) async {
      final service = GatedService()..withTemplate = true;
      await mount(tester, service, preSeen: false);
      final sample = find.byType(LearningWordContent);
      expect(
        tester.widget<LearningWordContent>(sample).previewHeight,
        closeTo(tester.getSize(sample).width * 3 / 4, .01),
      );
      // Step 1: video view only, primary CTA opens camera step, no alternative lane UI.
      expect(find.byType(CameraPracticePanel), findsNothing);
      expect(find.text('Học bằng lối thay thế'), findsNothing);
      expect(find.text('Lối học trợ năng'), findsNothing);
      expect(find.text('Thực hành camera'), findsOneWidget);

      await tap(tester, find.text('Thực hành camera'));
      // Step 2: separate camera step replaces video view, with back-to-video button.
      expect(find.byType(CameraPracticePanel), findsOneWidget);
      expect(
        find.byKey(const ValueKey('lesson-back-to-video')),
        findsOneWidget,
      );
      expect(find.text('Học bằng lối thay thế'), findsNothing);
      expect(find.text('Lối học trợ năng'), findsNothing);

      final next = find.widgetWithText(AppButton, 'Bài tiếp theo');
      expect(tester.widget<AppButton>(next).onPressed, isNull);

      // Back to video returns cleanly to Step 1.
      await tap(tester, find.byKey(const ValueKey('lesson-back-to-video')));
      expect(find.byType(CameraPracticePanel), findsNothing);
      expect(find.text('Thực hành camera'), findsOneWidget);

      // Re-enter camera step and confirm a passing >= 50% receipt unlocks Next.
      await tap(tester, find.text('Thực hành camera'));
      final panel = tester.widget<CameraPracticePanel>(
        find.byType(CameraPracticePanel),
      );
      service.cleared = true;
      panel.onConfirmed!(
        const CameraAttemptVerdict(
          passed: true,
          bypass: false,
          unlocked: true,
          bestScore: 0.78,
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.widget<AppButton>(next).onPressed, isNotNull);
      await tap(tester, next);
      expect(find.text('Bài 2 / 2 · Từ 2'), findsOneWidget);
      expect(service.ratings, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'no-template word skips camera step quietly and advances via server NO_TEMPLATE receipt',
    (tester) async {
      final service = GatedService()..receiptUnlocks = false;
      await mount(tester, service);
      expect(find.byType(CameraPracticePanel), findsNothing);
      expect(find.byKey(const ValueKey('camera-skip-note')), findsOneWidget);
      expect(find.text('Học bằng lối thay thế'), findsNothing);
      final next = find.widgetWithText(AppButton, 'Bài tiếp theo');
      await tap(tester, next);
      expect(find.text('Bài 1 / 2 · Từ 1'), findsOneWidget);
      service.receiptUnlocks = true;
      await tap(tester, next);
      expect(find.text('Bài 2 / 2 · Từ 2'), findsOneWidget);
      expect(service.cameraBodies.last['bypassReason'], 'NO_TEMPLATE');
      expect(service.cameraBodies.last['templateVersion'], 'none');
      expect(service.ratings, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );
  for (final exempt in [false, true]) {
    testWidgets(
      'null template opens Next and Practice without bypass when exempt=$exempt',
      (tester) async {
        final service = GatedService()
          ..required = exempt
          ..exempt = exempt;
        await mount(tester, service);
        final next = find.widgetWithText(AppButton, 'Bài tiếp theo');
        await tester.scrollUntilVisible(
          next,
          250,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.widget<AppButton>(next).onPressed, isNotNull);
        await tap(tester, next);
        final practice = find.widgetWithText(AppButton, 'Sang luyện tập');
        await tester.scrollUntilVisible(
          practice,
          250,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.widget<AppButton>(practice).onPressed, isNotNull);
        expect(service.cameraBodies, isEmpty);
        expect(find.text('Học bằng lối thay thế'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  }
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
    final reloadPolicy = find.text('Tải lại chính sách camera');
    await tester.scrollUntilVisible(
      reloadPolicy,
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(reloadPolicy, findsOneWidget);
  });

  test('cameraCleared requires PASSED for READY non-exempt words regardless of stage or legacy bypass', () {
    final readyTpl = {'status': 'READY', 'url': ref.url, 'version': '1'};
    for (final stage in ['LEARNING', 'REMEMBERED', 'REVIEW']) {
      for (final status in ['NONE', 'BYPASSED']) {
        expect(
          cameraCleared({
            'stage': stage,
            'cameraStatus': status,
            'cameraExempt': false,
            'signTemplate': readyTpl,
          }, policy),
          isFalse,
        );
      }
      expect(
        cameraCleared({
          'stage': stage,
          'cameraStatus': 'PASSED',
          'cameraExempt': false,
          'signTemplate': readyTpl,
        }, policy),
        isTrue,
      );
    }
    expect(
      cameraCleared({
        'stage': 'LEARNING',
        'cameraStatus': 'NONE',
        'cameraExempt': true,
        'signTemplate': readyTpl,
      }, policy),
      isTrue,
    );
    expect(
      cameraCleared({
        'stage': 'REMEMBERED',
        'cameraStatus': 'NONE',
        'cameraExempt': false,
        'signTemplate': null,
      }, policy),
      isFalse,
    );
    expect(
      cameraCleared({
        'stage': 'LEARNING',
        'cameraStatus': 'BYPASSED',
        'cameraExempt': false,
        'signTemplate': null,
      }, policy),
      isTrue,
    );
  });

  for (final legacyStage in ['REMEMBERED', 'REVIEW']) {
    testWidgets(
      'READY word in $legacyStage without camera pass still requires camera step, omits passed badge and locks next/practice',
      (tester) async {
        final service = GatedService()
          ..withTemplate = true
          ..word1Stage = legacyStage
          ..word1CameraStatus = 'NONE'
          ..word2Exempt = true;
        await mount(tester, service, preSeen: true);

        // Must NOT show "Đã đạt camera" badge; must route to camera step first.
        expect(find.text('Đã đạt camera'), findsNothing);
        expect(find.text('Bước 1/2 · Xem video'), findsOneWidget);
        expect(find.text('Thực hành camera'), findsOneWidget);
        expect(
          find.byKey(const ValueKey('lesson-reopen-camera')),
          findsNothing,
        );

        // Next word in list must stay locked matching server unlocked=false.
        await tap(tester, find.byKey(const ValueKey('lesson-list-button')));
        final word2Btn = find.byKey(const ValueKey('lesson-word-2'));
        await tester.scrollUntilVisible(
          word2Btn,
          250,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.widget<TextButton>(word2Btn).onPressed, isNull);
        await tap(tester, find.byTooltip('Đóng danh sách bài'));

        // Practice action must remain disabled until camera passes.
        final practiceBtn = find.widgetWithText(TextButton, 'Luyện tập');
        await tester.scrollUntilVisible(practiceBtn, 200, scrollable: find.byType(Scrollable).first);
        expect(tester.widget<TextButton>(practiceBtn).onPressed, isNull);

        await tester.drag(find.byType(Scrollable).first, const Offset(0, 2000));
        await tester.pumpAndSettle();
        // Enter camera step -> Next stays disabled until server confirms PASSED.
        await tap(tester, find.text('Thực hành camera'));
        expect(find.byType(CameraPracticePanel), findsOneWidget);
        expect(find.text('Đã đạt camera'), findsNothing);
        final next = find.widgetWithText(AppButton, 'Bài tiếp theo');
        expect(tester.widget<AppButton>(next).onPressed, isNull);

        // Confirm server PASSED receipt -> shows passed badge, enables Next and unlocks word 2.
        final panel = tester.widget<CameraPracticePanel>(
          find.byType(CameraPracticePanel),
        );
        service.cleared = true;
        panel.onConfirmed!(
          const CameraAttemptVerdict(
            passed: true,
            bypass: false,
            unlocked: true,
            bestScore: 0.82,
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Đã đạt camera'), findsOneWidget);
        expect(tester.widget<AppButton>(next).onPressed, isNotNull);
        await tap(tester, next);
        expect(find.text('Bài 2 / 2 · Từ 2'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }
}
