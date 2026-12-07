import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'dart:convert';

import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/auth/auth_service.dart';

import 'auth_fixtures.dart';

void main() {
  setUpAll(() async {
    final icons = FontLoader('MaterialIcons');
    icons.addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    await icons.load();
    final font = Platform.environment['V82B_FONT'];
    if (font != null) {
      final loader = FontLoader('V82B');
      loader.addFont(
        Future.value(ByteData.sublistView(await File(font).readAsBytes())),
      );
      await loader.load();
    }
  });
  test(
    'V82B: registration, completion and reset are isolated per account',
    () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      expect(needsFirstRun(prefs, 'old'), false);
      await markFirstRun('new');
      expect(needsFirstRun(prefs, 'new'), true);
      expect(needsFirstRun(prefs, 'old'), false);
      await prefs.setString(firstRunKey('new'), 'done');
      await markFirstRun('new');
      expect(needsFirstRun(prefs, 'new'), false);
      await prefs.setString(firstRunKey('new'), 'pending');
      expect(needsFirstRun(prefs, 'new'), true);
    },
  );
  test('V82B: confirmed registration schedules onboarding for the returned account', () async {
    SharedPreferences.setMockInitialValues({});
    final store = MemoryTokenStore();
    final api = ApiClient(
      tokenStorage: store,
      client: MockClient(
        (_) async => http.Response(
          jsonEncode({
            'success': true,
            'data': {'loginRequired': true, 'user': testUser().toJson()},
          }),
          201,
        ),
      ),
    );
    final service = AuthService(apiClient: api, tokenStorage: store);
    final user = await service.register(
      email: 'fixture@example.invalid',
      password: 'Fixture1234',
      displayName: 'Người học',
    );
    expect(needsFirstRun(await SharedPreferences.getInstance(), user.id), true);
    api.dispose();
  });
  testWidgets('V82B: explicit goal save, camera denial, tour and skip', (
    tester,
  ) async {
    var requests = 0, saves = 0, closes = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: FirstRunDialog(
          saveGoal: (fresh, review) async {
            expect(fresh, 5);
            expect(review, 10);
            saves++;
          },
          requestCamera: () async {
            requests++;
            throw Exception('denied');
          },
          close: () async {
            closes++;
          },
        ),
      ),
    );
    expect(requests, 0);
    await tester.tap(find.text('Lưu và tiếp tục'));
    await tester.pumpAndSettle();
    expect(saves, 1);
    expect(requests, 0);
    await tester.tap(find.text('Cho phép camera'));
    await tester.pumpAndSettle();
    expect(requests, 1);
    expect(
      find.text(
        'Chưa mở được camera. Bạn vẫn có thể xem video mẫu và luyện tập không dùng camera.',
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Tiếp tục'));
    await tester.pumpAndSettle();
    expect(find.text('Bài học → Luyện tập'), findsOneWidget);
    await tester.tap(find.text('Bắt đầu học'));
    await tester.pumpAndSettle();
    expect(closes, 1);
  });
  testWidgets(
    'V82B: skip is available without requesting camera or saving goals',
    (tester) async {
      var closes = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: FirstRunDialog(
            saveGoal: (_, _) async => fail('must not save'),
            requestCamera: () async => fail('must not request'),
            close: () async {
              closes++;
            },
          ),
        ),
      );
      await tester.tap(find.text('Bỏ qua hướng dẫn'));
      await tester.pumpAndSettle();
      expect(closes, 1);
    },
  );
  for (final dark in [false, true]) {
    testWidgets(
      'V82B: compact dialog at 200% text, semantics and screenshots dark=$dark',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final semantics = tester.ensureSemantics();
        final key = GlobalKey();
        Future<void> capture(String step) async {
          final output = Platform.environment['V82B_SCREENSHOTS'];
          if (output == null) return;
          await tester.runAsync(() async {
            final boundary =
                key.currentContext!.findRenderObject() as RenderRepaintBoundary;
            final image = await boundary.toImage();
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            await Directory(output).create(recursive: true);
            await File(
              '$output/V82B-flutter-$step-${dark ? 'dark' : 'light'}.png',
            ).writeAsBytes(bytes!.buffer.asUint8List());
            image.dispose();
          });
        }

        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: makeTheme(dark: dark, highContrast: false).copyWith(
                textTheme:
                    ThemeData(
                      brightness: dark ? Brightness.dark : Brightness.light,
                    ).textTheme.apply(
                      fontFamily: Platform.environment['V82B_FONT'] == null
                          ? null
                          : 'V82B',
                    ),
              ),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                  textScaler: const TextScaler.linear(2),
                  disableAnimations: true,
                ),
                child: child!,
              ),
              home: FirstRunDialog(
                saveGoal: (_, _) async {},
                requestCamera: () async {},
                close: () async {},
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          find.bySemanticsLabel(RegExp('Chọn mục tiêu mỗi ngày')),
          findsWidgets,
        );
        await capture('goal-200pct');
        await tester.ensureVisible(find.text('Bỏ qua bước này'));
        await tester.tap(find.text('Bỏ qua bước này'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await capture('camera-200pct');
        await tester.ensureVisible(find.text('Tiếp tục'));
        await tester.tap(find.text('Tiếp tục'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await capture('tour-200pct');
        expect(
          tester
              .getSize(find.widgetWithText(FilledButton, 'Bắt đầu học'))
              .height,
          greaterThanOrEqualTo(48),
        );
        semantics.dispose();
      },
    );
  }
  testWidgets(
    'A3: 360dp at 1.5x text scale shows goal estimates, Gợi ý tag, rewards ladder and back navigation',
    (tester) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      int? savedFresh, savedReview;

      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(dark: true, highContrast: false),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.5),
            ),
            child: child!,
          ),
          home: FirstRunDialog(
            saveGoal: (fresh, review) async {
              savedFresh = fresh;
              savedReview = review;
            },
            requestCamera: () async {},
            close: () async {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('3 từ mới · 5 từ ôn'), findsOneWidget);
      expect(find.text('Khoảng 5 phút/ngày'), findsOneWidget);
      expect(find.text('Gợi ý'), findsOneWidget);

      await tester.ensureVisible(find.text('3 từ mới · 5 từ ôn'));
      await tester.tap(find.text('3 từ mới · 5 từ ôn'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Lưu và tiếp tục'));
      await tester.tap(find.text('Lưu và tiếp tục'));
      await tester.pumpAndSettle();
      expect(savedFresh, 3);
      expect(savedReview, 5);
      expect(find.text('Làm quen với camera'), findsOneWidget);

      await tester.ensureVisible(find.text('Quay lại'));
      await tester.tap(find.text('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsOneWidget);

      await tester.ensureVisible(find.text('Bỏ qua bước này'));
      await tester.tap(find.text('Bỏ qua bước này'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Tiếp tục'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Phần thưởng khi học'), findsOneWidget);
      expect(find.text('3 ngày liên tiếp'), findsOneWidget);
      expect(find.text('1 năm · 365 ngày'), findsOneWidget);
      expect(find.textContaining('Mầm xanh'), findsNothing);
      expect(find.textContaining('Tuần 1'), findsNothing);
    },
  );
}
