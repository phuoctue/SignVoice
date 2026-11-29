import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';

import 'controller_test.dart';

void main() {
  testWidgets(
    'background stops capture and returning never reopens camera automatically',
    (tester) async {
      final source = FakeLandmarkSource();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: CameraPracticePanel(
                topicId: 'topic',
                word: const {
                  '_id': 'entry',
                  'signTemplate': {
                    'status': 'READY',
                    'url': '/sign-media/tpl/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json',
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
      await tester.tap(find.text('Thực hành bằng camera'));
      await tester.pumpAndSettle();
      expect(source.starts, 1);
      expect(source.events.hasListener, isTrue);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pumpAndSettle();
      expect(source.events.hasListener, isFalse);
      expect(source.stops, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(source.starts, 1);
      await tester.pumpWidget(const SizedBox());
      await tester.pump();
      await tester.runAsync(source.events.close);
    },
  );

  testWidgets(
    'camera is opt in, supports large text and bypass receipt never says remembered',
    (tester) async {
      final service = CameraService(), source = FakeLandmarkSource();
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: MediaQuery(
              data: const MediaQueryData(
                textScaler: TextScaler.linear(2),
                disableAnimations: true,
              ),
              child: SingleChildScrollView(
                child: CameraPracticePanel(
                  topicId: 'topic',
                  word: const {'_id': 'entry', 'word': 'Xin chào'},
                  service: service,
                  policy: policy,
                  source: source,
                ),
              ),
            ),
          ),
        ),
      );
      expect(source.starts, 0);
      expect(find.textContaining('video chỉ xử lý trên máy'), findsOneWidget);
      await tester.tap(find.text('Học bằng lối thay thế'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Lối học trợ năng'));
      await tester.tap(find.text('Lối học trợ năng'));
      await tester.pumpAndSettle();
      expect(service.bodies.single['bypassReason'], 'ACCESSIBILITY');
      expect(find.textContaining('không tính đã nhớ'), findsWidgets);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pump();
      expect(source.stops, 0);
      await source.events.close();
    },
  );
  testWidgets('leaving panel stops stream and timers', (tester) async {
    final source = FakeLandmarkSource();
    final c = makeController(CameraService(), source);
    await c.prepare();
    c.record();
    await tester.pump(const Duration(seconds: 1));
    expect(c.phase, CameraPracticePhase.countdown);
    c.dispose();
    await tester.pump(const Duration(seconds: 5));
    expect(source.events.hasListener, isFalse);
    expect(tester.takeException(), isNull);
    await source.events.close();
  });
}
