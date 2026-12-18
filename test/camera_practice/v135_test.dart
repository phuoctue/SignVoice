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

  for (final preset in <String?, int>{
    null: 4500,
    'auto': 4500,
    'short': 3500,
    'long': 5500,
    'unknown': 4500,
  }.entries) {
    testWidgets('legacy ${preset.key} becomes a custom duration', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({
        if (preset.key != null) 'camera_practice_duration': preset.key!,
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
      expect(c.durationMode, RecordingDurationMode.custom);
      expect(c.recordingDuration.inMilliseconds, preset.value);
      final primary = find.widgetWithText(
        FilledButton,
        'Thực hành bằng camera',
      );
      final secondary = find.byKey(const ValueKey('camera-review-sample-btn'));
      expect(tester.widget(secondary), isA<OutlinedButton>());
      expect(tester.getSize(primary).height, tester.getSize(secondary).height);
      await tester.tap(primary);
      await tester.pumpAndSettle();
      expect(find.byType(ChoiceChip), findsNothing);
      expect(
        find.byKey(const ValueKey('camera-custom-duration')),
        findsOneWidget,
      );
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('camera_practice_duration'), 'custom');
      expect(prefs.getInt('camera_practice_custom_ms'), preset.value);
      await tester.pumpWidget(const SizedBox());
      await source.events.close();
    });
  }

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
    await tester.tap(find.text('Thực hành bằng camera'));
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<TextFormField>(
            find.byKey(const ValueKey('camera-custom-duration')),
          )
          .controller!
          .text,
      '7,5',
    );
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
    expect(tester.widget<TextFormField>(input).controller!.text, '2');
    expect(
      (await SharedPreferences.getInstance()).getInt(
        'camera_practice_custom_ms',
      ),
      2000,
    );
    await tester.enterText(input, '4,3');
    await tester.pumpAndSettle();
    expect(c.recordingDuration.inMilliseconds, 4500);
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(tester.widget<TextFormField>(input).controller!.text, '4,5');
    await tester.pumpWidget(const SizedBox());
    await source.events.close();
  });
}
