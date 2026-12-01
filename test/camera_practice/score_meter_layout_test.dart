import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    // flutter_tester lives in artifacts/engine/<platform>; use SDK font assets.
    final artifacts = File(Platform.resolvedExecutable).parent.parent.parent;
    final loader = FontLoader('Roboto');
    for (final name in ['regular', 'medium', 'bold', 'black']) {
      final file = File.fromUri(
        artifacts.uri.resolve('material_fonts/roboto-$name.ttf'),
      );
      final bytes = await file.readAsBytes();
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
  });

  for (final dark in [false, true]) {
    for (final passed in [false, true]) {
      testWidgets(
        'camera score fits 360px at 200% Roboto dark=$dark pass=$passed',
        (tester) async {
          tester.view.physicalSize = const Size(360, 640);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          final base = makeTheme(dark: dark, highContrast: false);
          await tester.pumpWidget(
            MaterialApp(
              theme: base.copyWith(
                textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
              ),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(2)),
                child: child!,
              ),
              home: Scaffold(
                body: SingleChildScrollView(
                  // Match the result panel's 244dp inner meter width on a 360dp phone.
                  padding: const EdgeInsets.symmetric(horizontal: 45),
                  child: CameraScoreThresholdMeter(
                    threshold: .5,
                    score: passed ? 1 : .32,
                    bestScore: 1,
                    passed: passed,
                    isRetry: !passed,
                  ),
                ),
              ),
            ),
          );
          await tester.pump();
          expect(tester.takeException(), isNull);
          expect(find.text(passed ? '100/100' : '32/100'), findsOneWidget);
          expect(find.text('Đạt từ 50%'), findsOneWidget);
          expect(
            find.bySemanticsLabel(RegExp('mốc đạt 50 phần trăm')),
            findsOneWidget,
          );
        },
      );
    }
  }
}
