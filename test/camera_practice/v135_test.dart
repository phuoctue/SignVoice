import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';

import 'controller_test.dart';

void main() {
  test(
    'custom duration cap clamps and snaps independently of template',
    () async {
      final source = FakeLandmarkSource();
      final c = makeController(CameraService(), source);
      expect(c.recordingDuration.inMilliseconds, 4500);
      c.durationMode = RecordingDurationMode.short;
      expect(c.recordingDuration.inMilliseconds, 3500);
      c.durationMode = RecordingDurationMode.long;
      expect(c.recordingDuration.inMilliseconds, 5500);
      c.durationMode = RecordingDurationMode.custom;
      for (final value in [2000, 7500, 8000]) {
        c.customDurationMs = value;
        expect(c.recordingDuration.inMilliseconds, value);
        await c.warmUp();
        expect(c.recordingDuration.inMilliseconds, value);
      }
      expect(customRecordingDurationMs(3200), 3000);
      expect(customRecordingDurationMs(100), 2000);
      expect(customRecordingDurationMs(9000), 8000);
      expect(customRecordingDurationMs(double.nan), 4000);
      c.dispose();
      await source.events.close();
    },
  );

  testWidgets('custom cap restores, changes immediately and persists', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'camera_practice_duration': 'custom',
      'camera_practice_custom_ms': 7500,
    });
    final source = FakeLandmarkSource();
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
              onReviewSample: () {},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final dynamic state = tester.state(find.byType(CameraPracticePanel));
    final c = state.c as CameraPracticeController;
    expect(c.recordingDuration.inMilliseconds, 7500);
    expect(find.text('7.5 giây'), findsOneWidget);
    final input = find.byKey(const ValueKey('camera-custom-duration'));
    await tester.ensureVisible(input);
    await tester.enterText(input, '2');
    await tester.pumpAndSettle();
    expect(c.recordingDuration.inMilliseconds, 2000);
    await tester.enterText(input, '9');
    await tester.pumpAndSettle();
    expect(c.recordingDuration.inMilliseconds, 2000);
    expect(find.text('Nhập 2–8 giây'), findsOneWidget);
    await tester.enterText(input, '2');
    await tester.pumpAndSettle();
    expect(find.text('2.0 giây'), findsOneWidget);
    expect(
      (await SharedPreferences.getInstance()).getInt(
        'camera_practice_custom_ms',
      ),
      2000,
    );
    await tester.pumpWidget(const SizedBox());
    await source.events.close();
  });
}
