import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';

import 'camera_practice/controller_test.dart' as fixture;

void main() {
  for (final reason in ['NO_HANDS', 'LOW_FPS', 'usable', 'missing']) {
    testWidgets('submission failure hides attempt and best scores: $reason', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final semantics = tester.ensureSemantics();
      final source = fixture.FakeLandmarkSource();
      addTearDown(source.events.close);
      final service = fixture.CameraService()..offline = true;
      var confirmed = 0;
      tester.view.physicalSize = const Size(1440, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: CameraPracticePanel(
                topicId: 'topic',
                word: {
                  '_id': 'entry',
                  'word': 'Xin chào',
                  'bestCameraScore': .92,
                  'signTemplate': {
                    'status': 'READY',
                    'url': fixture.ref.url,
                    'version': '1',
                  },
                },
                service: service,
                policy: fixture.policy,
                source: source,
                onConfirmed: (_) => confirmed++,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final dynamic state = tester.state(find.byType(CameraPracticePanel));
      final c = state.c as CameraPracticeController;
      c.reasons = reason == 'usable' || reason == 'missing' ? [] : [reason];
      c.match = reason == 'missing'
          ? null
          : MatchResult(
              distance: 0,
              score: reason == 'usable' ? .73 : 0,
              quality: MatchQuality(
                usable: reason == 'usable',
                fps: reason == 'LOW_FPS' ? 2 : 12,
              ),
              reasons: c.reasons,
            );
      final payload = <String, dynamic>{
        'attemptId': 'same-attempt',
        'entryId': 'entry',
        'score': reason == 'usable' ? .73 : 0.0,
        'quality': reason == 'usable' ? 1.0 : 0.0,
        'reasons': c.reasons,
        'templateVersion': '1',
        'scorerVersion': fixture.policy.scorerVersion,
        'durationMs': 3000,
        'outcome': 'FAIL',
      };
      c.pending = Map.of(payload);
      await c.retrySubmission();
      await tester.pumpAndSettle();
      expect(c.phase, CameraPracticePhase.error);
      expect(c.verdict, isNull);
      expect(
        confirmed,
        0,
        reason: 'failed submissions must not unlock progress',
      );
      final labels = <String>[];
      void collect(SemanticsNode node) {
        labels.add(node.label);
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
      expect(find.text('0/100'), findsNothing);
      expect(find.text('73/100'), findsNothing);
      expect(find.textContaining('92'), findsNothing);
      expect(
        labels.any(
          (s) => RegExp(r'Mức giống mẫu (0|73) trên 100|92').hasMatch(s),
        ),
        isFalse,
      );
      expect(c.pending, payload);
      final retry = find.text('Gửi lại kết quả cùng lượt');
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(service.bodies, [payload, payload]);
      expect(c.pending, payload);
      expect(confirmed, 0);
      service.offline = false;
      service.verdict = const CameraAttemptVerdict(
        passed: false,
        bypass: false,
        unlocked: false,
        bestScore: .92,
      );
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(service.bodies, [payload, payload, payload]);
      expect(c.pending, isNull);
      expect(confirmed, 1);
      if (reason != 'usable') {
        expect(find.textContaining('92'), findsNothing);
        expect(find.text('0/100'), findsNothing);
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      semantics.dispose();
    });
  }
}
