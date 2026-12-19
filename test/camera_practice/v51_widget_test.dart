import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';

import 'controller_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    final artifacts = File(Platform.resolvedExecutable).parent.parent.parent;
    final loader = FontLoader('Roboto');
    for (final name in ['regular', 'medium', 'bold', 'black']) {
      final bytes = await File.fromUri(
        artifacts.uri.resolve('material_fonts/roboto-$name.ttf'),
      ).readAsBytes();
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
    final icons = FontLoader('MaterialIcons');
    final iconBytes = await File.fromUri(
      artifacts.uri.resolve('material_fonts/MaterialIcons-Regular.otf'),
    ).readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(iconBytes)));
    await icons.load();
  });
  for (final dark in [false, true]) {
    testWidgets('V51 360dp 2x idle recording feedback dark=$dark', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({
        'camera_practice_duration': 'long',
      });
      tester.view.physicalSize = const Size(360, 1100);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final source = FakeLandmarkSource(), service = CameraService();
      final boundaryKey = GlobalKey();
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            brightness: dark ? Brightness.dark : Brightness.light,
            fontFamily: 'Roboto',
          ),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(2),
              disableAnimations: true,
            ),
            child: child!,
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
                  service: service,
                  policy: const CameraPolicy(
                    enabled: true,
                    requiredForProgress: true,
                    scoreThreshold: .5,
                    qualityThreshold: .8,
                    scorerVersion: 'landmark-dtw-v1',
                    bypassReasons: cameraBypassReasons,
                  ),
                  source: source,
                  onReviewSample: () {},
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final dynamic state = tester.state(find.byType(CameraPracticePanel));
      final c = state.c as CameraPracticeController;
      expect(c.durationMode, RecordingDurationMode.custom);
      expect(c.customDurationMs, 5500);
      expect(service.templateRequests, 1);
      expect(source.starts, 0);
      Future<void> capture(String name) async {
        expect(tester.takeException(), isNull);
        // Optional local evidence; CI need not have the owner's artifact folder.
        final folder = Directory('E:/WorkSpace/SignVoice/Image');
        if (!folder.existsSync()) return;
        final boundary =
            boundaryKey.currentContext!.findRenderObject()!
                as RenderRepaintBoundary;
        await tester.runAsync(() async {
          final image = await boundary.toImage(pixelRatio: 1);
          final data = await image.toByteData(format: ui.ImageByteFormat.png);
          await File(
            '${folder.path}/V51-$name-${dark ? 'dark' : 'light'}-360-2x.png',
          ).writeAsBytes(data!.buffer.asUint8List());
          image.dispose();
        });
      }

      await capture('idle');
      await c.prepare();
      c.record();
      for (var i = 0; i < 3; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
      expect(c.phase, CameraPracticePhase.recording);
      expect(c.recordingProgress, 0);
      await capture('recording');
      await tester.pump(const Duration(seconds: 8));
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pumpAndSettle();
      expect(c.phase, CameraPracticePhase.result);
      expect(c.reasons, contains('NO_HANDS'));
      expect(service.bodies, isEmpty);
      expect(find.text('Không thấy tay. Hãy thử lại.'), findsOneWidget);
      expect(find.text('Thử lại'), findsOneWidget);
      expect(find.byKey(const ValueKey('camera-result-tip')), findsOneWidget);
      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-result-retry')),
      );
      await tester.pumpAndSettle();
      await capture('unscorable');
      final buttons = tester.widgetList<ButtonStyleButton>(
        find.byType(FilledButton),
      );
      for (final button in buttons) {
        expect(
          button.style!.minimumSize!.resolve({})!.height,
          greaterThanOrEqualTo(48),
        );
      }
      await tester.pumpWidget(const SizedBox());
      await source.events.close();
    });
  }
}
