import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';

import 'controller_test.dart';
import 'matcher_test.dart' show raw;

import 'package:sign_voice/services/api/api_exception.dart';

import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  for (final reason in ['no_camera', 'permission_denied']) {
    testWidgets('$reason offers continuation only after failure and shows no camera score', (tester) async {
      final source = FakeLandmarkSource()..startError = LandmarkSourceException(reason, reason);
      final service = CameraService();
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: CameraPracticePanel(
        topicId: 'topic', word: {'_id': 'entry', 'word': 'Xin chào', 'signTemplate': {'status': 'READY', 'url': ref.url, 'version': '1'}},
        service: service, policy: policy, source: source,
      )))));
      expect(find.byKey(const ValueKey('camera-continue-without')), findsNothing);
      await tester.tap(find.text('Thực hành bằng camera'));
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pumpAndSettle();
      final skip = find.byKey(const ValueKey('camera-continue-without'));
      expect(skip, findsOneWidget);
      await tester.ensureVisible(skip);
      await tester.tap(skip);
      await tester.pumpAndSettle();
      expect(service.bodies.single['bypassReason'], reason == 'no_camera' ? 'NO_CAMERA' : 'PERMISSION_DENIED');
      expect(find.byKey(const ValueKey('camera-not-applicable')), findsOneWidget);
      expect(find.byKey(const ValueKey('camera-result-pass')), findsNothing);
      expect(find.byKey(const ValueKey('camera-result-retry')), findsNothing);
      expect(find.byType(CameraScoreThresholdMeter), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await source.events.close();
    });
  }
  for (final code in [
    'CAMERA_TEMPLATE_UNAVAILABLE',
    'CAMERA_TEMPLATE_MISMATCH',
  ]) {
    testWidgets(
      '$code offers lesson reload, then null template shows calm skip line without alternative lane',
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
        await tester.ensureVisible(find.text('Thực hành bằng camera'));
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
        for (final frame in raw().frames) {
          source.events.add(
            LandmarkFrame(
              timestampMs: frame.timestampMs,
              aspect: 1,
              hands: frame.hands,
              pose: frame.pose,
            ),
          );
        }
        final dynamic state = tester.state(find.byType(CameraPracticePanel));
        final controller = state.c as CameraPracticeController;
        await tester.runAsync(controller.finish);
        await tester.pumpAndSettle();
        expect(service.bodies.single['outcome'], 'PASS');
        expect(find.text('Gửi lại kết quả cùng lượt'), findsNothing);
        expect(find.text('Tải lại bài học'), findsOneWidget);
        await tester.ensureVisible(find.text('Tải lại bài học'));
        await tester.tap(find.text('Tải lại bài học'));
        await tester.pumpAndSettle();
        expect(reloads, 1);
        expect(
          find.text('Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.'),
          findsOneWidget,
        );
        expect(find.text('Học bằng lối thay thế'), findsNothing);
        expect(find.text('Lối học trợ năng'), findsNothing);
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
              find.text('Từ này không cần thực hành camera.'),
              findsOneWidget,
            );
          } else {
            expect(
              find.text('Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.'),
              findsOneWidget,
            );
          }
          expect(find.text('Học bằng lối thay thế'), findsNothing);
          expect(find.text('Lối học trợ năng'), findsNothing);
          expect(find.text('Tùy chọn'), findsNothing);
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
      await tester.ensureVisible(find.text('Thực hành bằng camera'));
      await tester.tap(find.text('Thực hành bằng camera'));
      await tester.pumpAndSettle();
      expect(source.starts, 1);
      expect(source.events.hasListener, isTrue);
      // Follow Flutter's background/foreground lifecycle, including hidden.
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pumpAndSettle();
      expect(source.events.hasListener, isFalse);
      expect(source.stops, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(source.starts, 1);
      expect(source.events.hasListener, isFalse);
      expect(source.stops, 1);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pump();
      await tester.runAsync(source.events.close);
    },
  );

  testWidgets(
    'camera is opt in, supports large text and omits alternative lane UI',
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
                  word: {
                    '_id': 'entry',
                    'word': 'Xin chào',
                    'signTemplate': {
                      'status': 'READY',
                      'url': ref.url,
                      'version': '1',
                    },
                  },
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
      expect(service.templateRequests, 1);
      expect(find.text('Video chỉ xử lý trên máy bạn'), findsOneWidget);
      expect(find.text('Học bằng lối thay thế'), findsNothing);
      expect(find.text('Lối học trợ năng'), findsNothing);
      expect(find.text('Đã dùng lối thay thế'), findsNothing);
      expect(find.text('Tùy chọn'), findsNothing);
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

  testWidgets(
    'permission_denied and camera_busy render calm neutral info panel with app settings hint and Xem lại video mẫu',
    (tester) async {
      var openedSettings = false;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('signvoice/speech'),
        (call) async {
          openedSettings = call.method == 'openAppSettings';
          return true;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          const MethodChannel('signvoice/speech'),
          null,
        ),
      );
      final source = FakeLandmarkSource()
        ..startError = const LandmarkSourceException(
          'permission_denied',
          'Chưa cấp quyền',
        );
      var reviewedSample = false;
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
                onReviewSample: () => reviewedSample = true,
              ),
            ),
          ),
        ),
      );
      await tester.ensureVisible(find.text('Thực hành bằng camera'));
      await tester.tap(find.text('Thực hành bằng camera'));
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-info-panel')), findsOneWidget);
      expect(find.byKey(const ValueKey('camera-alert-panel')), findsNothing);
      expect(find.text('Chưa được cấp quyền camera'), findsOneWidget);
      expect(
        find.textContaining('Cài đặt > Ứng dụng > SignVoice > Quyền > Camera'),
        findsOneWidget,
      );
      await tester.ensureVisible(find.text('Mở Cài đặt'));
      await tester.tap(find.text('Mở Cài đặt'));
      await tester.pumpAndSettle();
      expect(openedSettings, isTrue);
      expect(find.text('Xem lại video mẫu'), findsOneWidget);
      await tester.ensureVisible(find.text('Xem lại video mẫu'));
      await tester.tap(find.text('Xem lại video mẫu'));
      expect(reviewedSample, isTrue);

      source.startError = const LandmarkSourceException('camera_busy', 'Busy');
      await tester.tap(find.text('Thử lại bằng camera'));
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-info-panel')), findsOneWidget);
      expect(find.text('Camera đang bận ở ứng dụng khác'), findsOneWidget);

      await tester.pumpWidget(const SizedBox());
      await source.events.close();
    },
  );
}
