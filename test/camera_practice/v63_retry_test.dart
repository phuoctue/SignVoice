import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'controller_test.dart';
import 'v52_test.dart' show DurationService;

class RetryTemplateService extends CameraService {
  final requests = <Completer<SignTemplate>>[];

  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) {
    final request = Completer<SignTemplate>();
    requests.add(request);
    return request.future;
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final lateFirst in [false, true]) {
    testWidgets('slow retry ignores abandoned result lateFirst=$lateFirst', (
      tester,
    ) async {
      final service = RetryTemplateService();
      final source = FakeLandmarkSource();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: CameraPracticePanel(
                topicId: 'topic',
                word: {
                  '_id': 'entry',
                  'signTemplate': {
                    'status': 'READY',
                    'url': ref.url,
                    'version': '1',
                  },
                },
                policy: policy,
                service: service,
                source: source,
              ),
            ),
          ),
        ),
      );
      final dynamic panel = tester.state(find.byType(CameraPracticePanel));
      final controller = panel.c as CameraPracticeController;
      unawaited(controller.prepare());
      await tester.pump();
      expect(service.requests, hasLength(1));
      await tester.pump(const Duration(seconds: 10));
      final retry = find.byKey(const ValueKey('camera-performance-retry'));
      await tester.ensureVisible(retry);
      await tester.pump();
      await tester.tap(retry);
      // Invoke the still-rendered action again before the next rebuild.
      await tester.tap(retry);
      await tester.pump();
      expect(service.requests, hasLength(2));
      expect(source.starts, 0);
      expect(controller.phase, CameraPracticePhase.loading);

      final oldTemplate = await DurationService(5500).getSignTemplate(ref);
      final freshTemplate = await DurationService(3000).getSignTemplate(ref);
      if (!lateFirst) {
        service.requests.first.complete(oldTemplate);
        await tester.pump();
        expect(controller.phase, CameraPracticePhase.loading);
        expect(source.starts, 0);
        expect(controller.recordingDuration.inMilliseconds, 4500);
      }
      service.requests[1].complete(freshTemplate);
      await tester.pumpAndSettle();
      expect(controller.phase, CameraPracticePhase.ready);
      expect(controller.recordingDuration.inMilliseconds, 4500);
      expect(source.starts, 1);
      if (lateFirst) {
        service.requests.first.complete(oldTemplate);
        await tester.pumpAndSettle();
        expect(controller.phase, CameraPracticePhase.ready);
        expect(controller.recordingDuration.inMilliseconds, 4500);
        expect(source.starts, 1);
      }
      expect(service.bodies, isEmpty);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await source.events.close();
    });
  }
}
