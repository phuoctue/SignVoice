import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/rendering.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/screens/admin/scoring_reports_section.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_client.dart';

import 'auth_fixtures.dart';
import 'v47_learning_performance_test.dart' show loadV47Fonts;

void main() {
  testWidgets(
    'admin report aggregation and resolve fit narrow large-text dark layout',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(375, 812));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final boundaryKey = GlobalKey();
      if (const bool.fromEnvironment('V68A_CAPTURE')) {
        await tester.runAsync(loadV47Fonts);
      }
      var resolved = false;
      const through = '2026-12-01T10:00:00.000Z';
      final service = AdminWorkspaceService(
        apiClient: ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient((request) async {
            if (request.method == 'PATCH') {
              expect(jsonDecode(request.body), {'through': through});
              resolved = true;
              return http.Response(
                jsonEncode({
                  'data': {'resolved': 12},
                }),
                200,
              );
            }
            return http.Response(
              jsonEncode({
                'data': {
                  'items': resolved
                      ? []
                      : [
                          {
                            'entryId': 'a' * 24,
                            'word': 'Xin chào',
                            'count': 12,
                            'avgScore': .42,
                            'lastSeen': through,
                          },
                        ],
                  'total': resolved ? 0 : 1,
                },
              }),
              200,
            );
          }),
        ),
      );
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundaryKey,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: ThemeData.dark(),
            home: MediaQuery(
              data: const MediaQueryData(
                size: Size(375, 812),
                textScaler: TextScaler.linear(2),
              ),
              child: Scaffold(
                body: SingleChildScrollView(
                  child: ScoringReportsSection(service: service),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('12 báo cáo'), findsOneWidget);
      expect(find.byType(SegmentedButton<String>), findsOneWidget);
      expect(find.text('Trang 1/1 · 1 từ'), findsOneWidget);
      if (const bool.fromEnvironment('V68A_CAPTURE')) {
        await tester.runAsync(() async {
          final boundary =
              boundaryKey.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          final image = await boundary.toImage(pixelRatio: 2);
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          image.dispose();
          final file = File(
            r'E:\WorkSpace\SignVoice\Image\V68A-flutter-admin-375-dark-large-text.png',
          );
          await file.parent.create(recursive: true);
          await file.writeAsBytes(bytes!.buffer.asUint8List());
        });
      }
      await tester.ensureVisible(find.text('Đánh dấu đã thu lại'));
      await tester.tap(find.text('Đánh dấu đã thu lại'));
      await tester.pumpAndSettle();
      expect(resolved, true);
      expect(find.text('Chưa có báo cáo.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
