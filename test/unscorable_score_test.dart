import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';

import 'camera_practice/controller_test.dart' as fixture;

void main() {
  for (final reason in ['NO_HANDS', 'LOW_FPS', 'missing']) {
    testWidgets(
      'V106 unscorable result hides previous numeric score: $reason',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        final semantics = tester.ensureSemantics();
        final source = fixture.FakeLandmarkSource();
        addTearDown(source.events.close);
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
                  service: fixture.CameraService(),
                  policy: fixture.policy,
                  source: source,
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final dynamic state = tester.state(find.byType(CameraPracticePanel));
        final c = state.c as CameraPracticeController;
        c.phase = CameraPracticePhase.result;
        c.reasons = reason == 'missing' ? [] : [reason];
        c.match = reason == 'missing'
            ? null
            : MatchResult(
                distance: 0,
                score: 0,
                quality: MatchQuality(
                  usable: false,
                  fps: reason == 'LOW_FPS' ? 2 : 12,
                ),
                reasons: c.reasons,
              );
        c.verdict = const CameraAttemptVerdict(
          passed: false,
          bypass: false,
          unlocked: false,
          bestScore: .92,
        );
        c.notifyListeners();
        await tester.pumpAndSettle();
        final labels = <String>[];
        void collect(SemanticsNode n) {
          labels.add(n.label);
          for (final child in n.debugListChildrenInOrder(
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
        expect(
          labels.any((s) => s.contains('Điểm cao nhất 92')),
          isFalse,
          reason: 'unscorable result must not announce a numeric score',
        );
        expect(find.textContaining('Cao nhất 92%'), findsNothing);
        expect(labels.any((s) => s.contains('92')), isFalse);
        expect(find.textContaining('92'), findsNothing);
        await tester.pumpWidget(const SizedBox.shrink());
        semantics.dispose();
      },
    );
  }
}
