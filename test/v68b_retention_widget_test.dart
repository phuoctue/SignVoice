import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_retention.dart';

import 'v47_learning_performance_test.dart' show loadV47Fonts;

void main() {
  setUpAll(loadV47Fonts);
  for (final dark in [false, true]) {
    testWidgets(
      'V68B weekly ring and milestone fit 390dp at large text, reduced motion dark=$dark',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final boundary = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundary,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: ThemeData(
                brightness: dark ? Brightness.dark : Brightness.light,
                fontFamily: 'Roboto',
              ),
              home: MediaQuery(
                data: const MediaQueryData(
                  disableAnimations: true,
                  textScaler: TextScaler.linear(2),
                ),
                child: Scaffold(
                  appBar: AppBar(title: const Text('Mục tiêu học tập')),
                  body: const SingleChildScrollView(
                    padding: EdgeInsets.all(24),
                    child: RetentionSummary(
                      data: {
                        'timeZone': 'Asia/Ho_Chi_Minh',
                        'weekly': {'unit': 'words', 'target': 35, 'done': 40},
                        'streak': {'days': 7, 'milestone': 7},
                      },
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          tester
              .widget<CircularProgressIndicator>(
                find.byType(CircularProgressIndicator),
              )
              .value,
          1,
        );
        expect(find.text('Bạn đã hoàn thành mục tiêu tuần!'), findsOneWidget);
        expect(
          find.textContaining('Bạn đã học liên tiếp 7 ngày.'),
          findsOneWidget,
        );
        expect(find.text('Asia/Ho_Chi_Minh'), findsNothing);
        expect(tester.takeException(), isNull);
        if (const bool.fromEnvironment('V68B_CAPTURE')) {
          await tester.runAsync(() async {
            final render =
                boundary.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await render.toImage(pixelRatio: 2);
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            image.dispose();
            final file = File(
              'E:/WorkSpace/SignVoice/Image/V68B-flutter-retention-${dark ? 'dark' : 'light'}.png',
            );
            await file.parent.create(recursive: true);
            await file.writeAsBytes(bytes!.buffer.asUint8List());
          });
        }
      },
    );
  }
}
