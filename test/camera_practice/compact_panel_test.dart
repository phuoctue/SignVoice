import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';

import 'controller_test.dart';

void main() {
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
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(
              brightness: dark ? Brightness.dark : Brightness.light,
            ),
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
                  onReviewSample: () {},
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
        final stage = tester.getRect(find.byType(CameraStageFrame));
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
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await source.events.close();
      });
    }
  }
}
