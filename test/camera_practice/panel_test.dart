import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';

import 'controller_test.dart';

import 'package:sign_voice/services/api/api_exception.dart';

import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';

void main() {
  for (final code in [
    'CAMERA_TEMPLATE_UNAVAILABLE',
    'CAMERA_TEMPLATE_MISMATCH',
  ]) {
    testWidgets(
      '$code offers lesson reload, then NO_TEMPLATE submits a fresh bypass',
      (tester) async {
        final service = CameraService()
          ..failure = ApiException(message: code, statusCode: 409, code: code);
        final source = FakeLandmarkSource();
        var reloads = 0;
        Widget panel(bool refreshed) => Scaffold(
          body: SingleChildScrollView(
            child: CameraPracticePanel(
              topicId: 'topic',
              word: {
                '_id': 'entry',
                'signTemplate': refreshed
                    ? null
                    : {'status': 'READY', 'url': ref.url, 'version': '1'},
              },
              service: service,
              policy: policy,
              source: source,
            ),
          ),
        );
        await tester.pumpWidget(
          MaterialApp(
            home: panel(false),
            onGenerateRoute: (settings) {
              expect(settings.name, '/learn/topic/topic?study=1');
              reloads++;
              service.failure = null;
              return MaterialPageRoute<void>(builder: (_) => panel(true));
            },
          ),
        );
        await tester.tap(find.text('Thực hành bằng camera'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Bắt đầu · đếm ngược 3–2–1'));
        await tester.tap(find.text('Bắt đầu · đếm ngược 3–2–1'));
        for (var i = 0; i < 3; i++) {
          await tester.pump(const Duration(seconds: 1));
        }
        expect(
          find.text('Đang thu ký hiệu. Làm đủ động tác rồi hạ tay.'),
          findsOneWidget,
        );
        await tester.pump(const Duration(seconds: 13));
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await tester.pumpAndSettle();
        expect(service.bodies.single['outcome'], 'FAIL');
        expect(find.text('Gửi lại kết quả cùng lượt'), findsNothing);
        expect(find.text('Tải lại bài học'), findsOneWidget);
        await tester.ensureVisible(find.text('Tải lại bài học'));
        await tester.tap(find.text('Tải lại bài học'));
        await tester.pumpAndSettle();
        expect(reloads, 1);
        expect(find.text('Chưa có mẫu đối chiếu khả dụng.'), findsOneWidget);
        await tester.ensureVisible(find.text('Học bằng lối thay thế'));
        await tester.tap(find.text('Học bằng lối thay thế'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Chưa có mẫu đối chiếu'));
        await tester.tap(find.text('Chưa có mẫu đối chiếu'));
        await tester.pumpAndSettle();
        expect(service.bodies, hasLength(2));
        expect(service.bodies.last['bypassReason'], 'NO_TEMPLATE');
        expect(service.bodies.last['templateVersion'], 'none');
        expect(
          service.bodies.last['attemptId'],
          isNot(service.bodies.first['attemptId']),
        );
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await source.events.close();
      },
    );
  }

  for (final exempt in [false, true]) {
    for (final required in [false, true]) {
      testWidgets(
        'null template exempt=$exempt gate=$required never opens camera',
        (tester) async {
          final source = FakeLandmarkSource(), service = CameraService();
          final p = CameraPolicy(
            enabled: required,
            requiredForProgress: required,
            scoreThreshold: .82,
            qualityThreshold: .8,
            scorerVersion: 'landmark-dtw-v1',
            bypassReasons: cameraBypassReasons,
          );
          await tester.pumpWidget(
            MaterialApp(
              home: Scaffold(
                body: SingleChildScrollView(
                  child: CameraPracticePanel(
                    topicId: 'topic',
                    word: {
                      '_id': 'entry',
                      'signTemplate': null,
                      'cameraExempt': exempt,
                    },
                    policy: p,
                    service: service,
                    source: source,
                  ),
                ),
              ),
            ),
          );
          expect(source.starts, 0);
          expect(service.templateRequests, 0);
          if (exempt) {
            expect(
              find.text('Từ này không cần luyện bằng camera tay.'),
              findsOneWidget,
            );
            expect(find.text('Học bằng lối thay thế'), findsNothing);
          } else if (!required) {
            expect(
              find.text('Chưa có mẫu đối chiếu, bạn vẫn học bình thường.'),
              findsOneWidget,
            );
            expect(find.text('Học bằng lối thay thế'), findsNothing);
          } else {
            await tester.ensureVisible(find.text('Học bằng lối thay thế'));
            await tester.tap(find.text('Học bằng lối thay thế'));
            await tester.pumpAndSettle();
            await tester.ensureVisible(find.text('Chưa có mẫu đối chiếu'));
            await tester.tap(find.text('Chưa có mẫu đối chiếu'));
            await tester.pumpAndSettle();
            expect(service.bodies.single['templateVersion'], 'none');
            expect(service.bodies.single['bypassReason'], 'NO_TEMPLATE');
          }
          expect(tester.takeException(), isNull);
          expect(source.starts, 0);
          expect(service.templateRequests, 0);
          await tester.pumpWidget(const SizedBox());
          await source.events.close();
        },
      );
    }
  }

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
      expect(service.templateRequests, 0);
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
