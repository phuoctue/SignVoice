import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';

import 'controller_test.dart';

void main() {
  setUpAll(() async {
    final artifacts = File(Platform.resolvedExecutable).parent.parent.parent;
    final font = FontLoader('Roboto');
    final bytes = await File.fromUri(
      artifacts.uri.resolve('material_fonts/roboto-regular.ttf'),
    ).readAsBytes();
    font.addFont(Future.value(ByteData.sublistView(bytes)));
    await font.load();
  });
  for (final size in [
    const Size(1366, 768),
    const Size(1920, 1080),
    const Size(390, 844),
  ]) {
    for (final dark in [false, true]) {
      testWidgets('V100 compact preview $size dark=$dark', (tester) async {
        SharedPreferences.setMockInitialValues({});
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final source = FakeLandmarkSource();
        final boundaryKey = GlobalKey();
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(
              brightness: dark ? Brightness.dark : Brightness.light,
            ),
            home: Scaffold(
              body: RepaintBoundary(
                key: boundaryKey,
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
                    service: CameraService(),
                    policy: policy,
                    source: source,
                    onReviewSample: () {},
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(CameraScoreThresholdMeter), findsNothing);
        await tester.tap(find.text('Thực hành bằng camera'));
        await tester.pumpAndSettle();
        expect(find.byType(CameraScoreThresholdMeter), findsNothing);
        final recordingProgress = find.byWidgetPredicate(
          (widget) =>
              widget is CircularProgressIndicator &&
              widget.semanticsLabel == 'Tiến độ ghi hình',
        );
        expect(recordingProgress, findsNothing);
        if (size.width < 1000) {
          final dynamic state = tester.state(find.byType(CameraPracticePanel));
          final c = state.c as CameraPracticeController;
          c.preview.value = LandmarkFrame(
            timestampMs: 0,
            aspect: 9 / 16,
            hands: [null, null],
            pose: List.generate(
              33,
              (_) => [double.nan, double.nan, double.nan, 0],
            ),
          );
          await tester.pumpAndSettle();
        }
        final stage = tester.getRect(find.byType(CameraStageFrame));
        if (size.width >= 1000) {
          expect(stage.height, greaterThan(size.height == 1080 ? 600 : 408));
        } else {
          expect(
            stage.height,
            greaterThan(500),
            reason: 'Portrait stream uses the available height',
          );
        }
        expect(find.textContaining('Giữ mặt, vai và'), findsOneWidget);
        debugPrint('X3 preview $size: ${stage.size}');
        final start = tester.getRect(
          find.widgetWithText(FilledButton, 'Bắt đầu · đếm ngược 3–2–1'),
        );
        expect(stage.top, greaterThanOrEqualTo(0));
        expect(stage.bottom, lessThanOrEqualTo(size.height));
        expect(start.bottom, lessThanOrEqualTo(size.height));
        await tester.tap(find.text('Bắt đầu · đếm ngược 3–2–1'));
        for (var second = 0; second < 3; second++) {
          await tester.pump(const Duration(seconds: 1));
        }
        expect(recordingProgress, findsOneWidget);
        expect(find.byType(CameraScoreThresholdMeter), findsNothing);
        expect(tester.getRect(find.byType(CameraStageFrame)), stage);
        final dynamic state = tester.state(find.byType(CameraPracticePanel));
        final c = state.c as CameraPracticeController;
        await tester.runAsync(() => c.cancel());
        c.phase = CameraPracticePhase.result;
        c.reasons = ['LOW_FPS'];
        c.reportAttempt = {
          'attemptId': 'v104-unscored',
          'outcome': 'FAIL',
          'score': 0,
          'quality': 0,
        };
        c.match = const MatchResult(
          distance: 0,
          score: 1,
          quality: MatchQuality(usable: false, fps: 2),
          reasons: ['LOW_FPS'],
        );
        c.notifyListeners();
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey('camera-performance-guide')),
          findsNothing,
        );
        expect(find.text('Chưa chấm được lượt này'), findsOneWidget);
        expect(find.textContaining('~2.0 khung/giây'), findsOneWidget);
        expect(find.text('Thử lại'), findsOneWidget);
        expect(find.text('Xem lại mẫu'), findsOneWidget);
        expect(find.byTooltip('Báo chấm sai'), findsNothing);
        final screenshotDir = Platform.environment['V104_SCREENSHOTS'];
        if (screenshotDir != null) {
          final boundary =
              boundaryKey.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          await tester.runAsync(() async {
            Directory(screenshotDir).createSync(recursive: true);
            final image = await boundary.toImage();
            final data = await image.toByteData(format: ui.ImageByteFormat.png);
            await File(
              '$screenshotDir/V104-flutter-low-fps-${size.width.toInt()}-${dark ? 'dark' : 'light'}.png',
            ).writeAsBytes(data!.buffer.asUint8List());
            image.dispose();
          });
        }
        c.reasons = [];
        c.match = const MatchResult(
          distance: .1,
          score: .8,
          quality: MatchQuality(usable: true, fps: 6.1, coverage: 1),
          reasons: [],
        );
        c.notifyListeners();
        await tester.pumpAndSettle();
        expect(find.byType(CameraScoreThresholdMeter), findsOneWidget);
        expect(find.textContaining('~6.1'), findsOneWidget);
        c.reasons = [];
        c.match = const MatchResult(
          distance: .1,
          score: .6,
          quality: MatchQuality(usable: true, fps: 12),
          reasons: [],
        );
        c.notifyListeners();
        await tester.pumpAndSettle();
        expect(find.byTooltip('Báo chấm sai'), findsOneWidget);
        expect(find.text('Thử lại'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await source.events.close();
      });
    }
  }
}
