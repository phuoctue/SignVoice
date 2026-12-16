import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/classrooms/my_classes_screen.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'auth_fixtures.dart';
import 'classroom_fixtures.dart';

void main() {
  Future<AuthProvider> mount(
    WidgetTester tester,
    ClassroomFixture fixture, {
    String? code,
    double scale = 1,
    bool dark = false,
    bool guest = false,
    String locale = 'vi',
    String? gateRoute,
  }) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = AuthProvider(
      authService: FakeAuthService(restoredUser: testUser(guest: guest)),
    );
    await auth.initialize();
    addTearDown(auth.dispose);
    final state = AppState();
    addTearDown(state.dispose);
    addTearDown(fixture.api.dispose);
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: auth,
        child: AppScope(
          state: state,
          child: MaterialApp(
            locale: Locale(locale),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(dark: dark, highContrast: false),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(scale)),
              child: child!,
            ),
            home: gateRoute == null
                ? MyClassesScreen(service: fixture.service, code: code)
                : AccessGate(screenId: gateRoute),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return auth;
  }

  Finder button(String label) => find.widgetWithText(AppButton, label);
  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  for (final locale in ['vi', 'en']) {
    testWidgets(
      '$locale QR denial, invalid scan and valid scan only preview at 200%',
      (tester) async {
        final messenger =
            TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
        const methods = MethodChannel(
          'dev.steenbakker.mobile_scanner/scanner/method',
        );
        const events = MethodChannel(
          'dev.steenbakker.mobile_scanner/scanner/event',
        );
        const orientation = MethodChannel(
          'dev.steenbakker.mobile_scanner/scanner/deviceOrientation',
        );
        const settings = MethodChannel('signvoice/speech');
        var settingsOpened = 0;
        messenger.setMockMethodCallHandler(
          methods,
          (call) async => switch (call.method) {
            'state' => 2,
            'request' => false,
            _ => null,
          },
        );
        messenger.setMockMethodCallHandler(events, (_) async => null);
        messenger.setMockMethodCallHandler(orientation, (_) async => null);
        messenger.setMockMethodCallHandler(settings, (call) async {
          expect(call.method, 'openAppSettings');
          settingsOpened++;
          return true;
        });
        addTearDown(() {
          for (final channel in [methods, events, orientation, settings]) {
            messenger.setMockMethodCallHandler(channel, null);
          }
        });
        final fixture = ClassroomFixture();
        await mount(tester, fixture, scale: 2, locale: locale);
        final t = lookupAppLocalizations(Locale(locale));
        final scanButton = find.byTooltip(t.classScanQr);
        expect(
          tester.getSize(scanButton).shortestSide,
          greaterThanOrEqualTo(48),
        );
        await tap(tester, scanButton);
        expect(find.text(t.classQrPermission), findsOneWidget);
        await tap(tester, find.text(t.classQrOpenSettings));
        expect(settingsOpened, 1);
        final scanner = tester.widget<MobileScanner>(
          find.byType(MobileScanner),
        );
        scanner.onDetect!(
          const BarcodeCapture(barcodes: [Barcode(rawValue: 'invalid')]),
        );
        await tester.pumpAndSettle();
        expect(find.text(t.classQrInvalid), findsOneWidget);
        expect(fixture.writes, isEmpty);
        scanner.onDetect!(
          const BarcodeCapture(
            barcodes: [
              Barcode(
                rawValue:
                    'https://signvoice.id.vn/app/lop-cua-toi?code=ABCD-2345',
              ),
            ],
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(MobileScanner), findsNothing);
        expect(
          tester
              .widget<TextField>(find.byKey(const Key('class-code')))
              .controller!
              .text,
          'ABCD-2345',
        );
        expect(
          fixture.calls.where((call) => call.url.path.endsWith('/preview')),
          hasLength(1),
        );
        expect(fixture.writes, isEmpty);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }

  for (final route in [
    '/app/lop-cua-toi?code=%FF',
    '/app/lop-cua-toi?code=A&code=B',
  ]) {
    testWidgets('AccessGate safely rejects $route', (tester) async {
      final fixture = ClassroomFixture();
      await mount(tester, fixture, gateRoute: route);
      expect(tester.takeException(), isNull);
      expect(find.byType(MyClassesScreen), findsNothing);
      final context = tester.element(find.byType(AccessGate));
      expect(find.text(context.l10n.invalidLink), findsOneWidget);
      expect(fixture.calls, isEmpty);
    });
  }
  testWidgets('missing invitation ID shows retry without invitation actions', (
    tester,
  ) async {
    final fixture = ClassroomFixture()..invitations = [classPreviewJson()];
    await mount(tester, fixture);
    final context = tester.element(find.byType(MyClassesScreen));
    expect(button(context.l10n.retry), findsOneWidget);
    expect(button(context.l10n.classReview), findsNothing);
    expect(button(context.l10n.classDecline), findsNothing);
    expect(fixture.writes, isEmpty);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    'preview failure keeps editable input and retries without joining',
    (tester) async {
      final fixture = ClassroomFixture()
        ..failPath = '/preview'
        ..failureCode = 'CLASS_CODE_INVALID';
      await mount(tester, fixture);
      await tester.enterText(find.byKey(const Key('class-code')), 'ABCD-2345');
      await tap(tester, button('Xem lớp'));
      expect(find.text('Mã lớp không hợp lệ hoặc đã hết hạn.'), findsOneWidget);
      expect(find.text('Trước khi tham gia lớp'), findsNothing);
      fixture.failPath = null;
      await tap(tester, button('Xem lớp'));
      expect(find.text('Trước khi tham gia lớp'), findsOneWidget);
      expect(fixture.writes, isEmpty);
    },
  );

  testWidgets(
    'pasted QR link only previews; explicit eligibility and valid alias join pending',
    (tester) async {
      final fixture = ClassroomFixture();
      await mount(tester, fixture);
      await tester.enterText(
        find.byKey(const Key('class-code')),
        'https://test.example/app/lop-cua-toi?code=ABCD-2345',
      );
      await tap(tester, button('Xem lớp'));
      expect(fixture.writes, isEmpty);
      expect(find.text('Trước khi tham gia lớp'), findsOneWidget);
      final alias = find.byKey(const Key('class-alias'));
      expect(tester.widget<TextField>(alias).controller!.text, 'Test User');
      expect(
        tester.widget<AppButton>(button('Đồng ý và tham gia')).onPressed,
        isNull,
      );
      await tap(tester, find.byType(CheckboxListTile));
      await tester.enterText(alias, 'a@b');
      await tester.pumpAndSettle();
      expect(
        tester.widget<AppButton>(button('Đồng ý và tham gia')).onPressed,
        isNull,
      );
      await tester.enterText(alias, 'Bí danh');
      await tester.pumpAndSettle();
      await tap(tester, button('Đồng ý và tham gia'));
      expect(fixture.writes, hasLength(1));
      expect(
        jsonDecode(fixture.writes.single.body),
        containsPair('consentVersion', classVersion),
      );
      expect(find.text('Chờ duyệt'), findsOneWidget);
      expect(find.text('Trước khi tham gia lớp'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'deep link previews only, cancel sends no membership and OPEN becomes active',
    (tester) async {
      final fixture = ClassroomFixture()..mode = 'OPEN';
      await mount(tester, fixture, code: 'ABCD-2345');
      expect(fixture.writes, isEmpty);
      expect(find.text('Tự vào sau khi đồng ý'), findsOneWidget);
      await tap(tester, button('Hủy'));
      expect(find.byKey(const Key('class-alias')), findsNothing);
      expect(fixture.writes, isEmpty);
      await tap(tester, button('Xem lớp'));
      await tap(tester, find.byType(CheckboxListTile));
      await tap(tester, button('Đồng ý và tham gia'));
      expect(find.text('Đang tham gia'), findsOneWidget);
    },
  );
  testWidgets(
    'invitation acceptance uses the same consent; decline never joins',
    (tester) async {
      final fixture = ClassroomFixture()
        ..invitations = [
          {...classPreviewJson(), 'id': invitationId},
        ];
      await mount(tester, fixture);
      await tap(tester, button('Xem và đồng ý'));
      expect(fixture.writes, isEmpty);
      await tap(tester, find.byType(CheckboxListTile));
      await tap(tester, button('Đồng ý và tham gia'));
      expect(fixture.writes.single.url.path, endsWith('/$invitationId/accept'));
    },
  );
  testWidgets('decline refreshes invitations without consent', (tester) async {
    final fixture = ClassroomFixture()
      ..invitations = [
        {...classPreviewJson(), 'id': invitationId},
      ];
    await mount(tester, fixture);
    await tap(tester, button('Từ chối lời mời'));
    expect(fixture.writes.single.url.path, endsWith('/$invitationId/decline'));
    expect(find.text('Lời mời dành cho bạn'), findsNothing);
  });
  testWidgets(
    'renewal needs a new unchecked confirmation and carries no alias',
    (tester) async {
      final fixture = ClassroomFixture()..items = [myClassJson(current: false)];
      await mount(tester, fixture);
      await tap(tester, button('Xem lại và đồng ý'));
      expect(find.byKey(const Key('class-alias')), findsNothing);
      expect(
        tester.widget<CheckboxListTile>(find.byType(CheckboxListTile)).value,
        isFalse,
      );
      await tap(tester, find.byType(CheckboxListTile));
      await tap(tester, button('Xem lại và đồng ý').first);
      expect(jsonDecode(fixture.writes.single.body), {
        'consentVersion': classVersion,
        'eligibilityConfirmed': true,
      });
      expect(find.text('Trước khi tham gia lớp'), findsNothing);
    },
  );
  testWidgets(
    'leave requires confirmation; failure retains membership and can retry',
    (tester) async {
      final fixture = ClassroomFixture()..items = [myClassJson()];
      await mount(tester, fixture);
      final leaveAction = find.byKey(const Key('class-leave'));
      final confirmLeave = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(TextButton, 'Rời lớp'),
      );
      await tap(tester, leaveAction);
      expect(fixture.writes, isEmpty);
      await tap(tester, find.widgetWithText(TextButton, 'Hủy'));
      expect(fixture.writes, isEmpty);
      await tap(tester, leaveAction);
      fixture.failPath = '/membership';
      await tap(tester, confirmLeave);
      expect(find.text('Lớp ký hiệu'), findsOneWidget);
      expect(
        find.text('Lớp hoặc danh sách chờ đã đầy. Vui lòng liên hệ giáo viên.'),
        findsOneWidget,
      );
      fixture.failPath = null;
      await tap(tester, leaveAction);
      await tap(tester, confirmLeave);
      expect(find.text('Lớp ký hiệu'), findsNothing);
      expect(fixture.items, isEmpty);
    },
  );
  testWidgets('alias editing validates and supports safe-name reset', (
    tester,
  ) async {
    final fixture = ClassroomFixture()..items = [myClassJson()];
    await mount(tester, fixture);
    await tap(tester, find.byTooltip('Đổi tên trong lớp'));
    final field = find.byType(TextField).last;
    await tester.enterText(field, 'http://example.com');
    await tester.pumpAndSettle();
    expect(tester.widget<AppButton>(button('Lưu')).onPressed, isNull);
    await tester.enterText(field, 'Tên mới');
    await tester.pumpAndSettle();
    await tap(tester, button('Lưu'));
    expect(fixture.items.single['classAlias'], 'Tên mới');
    await tap(tester, find.byTooltip('Đổi tên trong lớp'));
    await tap(tester, button('Dùng tên ngẫu nhiên an toàn'));
    expect(jsonDecode(fixture.writes.last.body), {'classAlias': null});
    expect(find.textContaining('Học viên aaaaaa'), findsOneWidget);
  });
  testWidgets('load failure has retry, not an empty success state', (
    tester,
  ) async {
    final fixture = ClassroomFixture()..failReads = true;
    await mount(tester, fixture);
    expect(
      find.text(
        'Bạn chưa tham gia lớp nào. Nhập mã hoặc mở lời mời từ giáo viên để bắt đầu.',
      ),
      findsNothing,
    );
    expect(button('Thử lại'), findsOneWidget);
    fixture.failReads = false;
    await tap(tester, button('Thử lại'));
    expect(
      find.text(
        'Bạn chưa tham gia lớp nào. Nhập mã hoặc mở lời mời từ giáo viên để bắt đầu.',
      ),
      findsOneWidget,
    );
  });
  testWidgets(
    'guest cannot preview or read classes and logout clears content',
    (tester) async {
      final fixture = ClassroomFixture();
      await mount(tester, fixture, guest: true, code: 'ABCD-2345');
      expect(fixture.calls, isEmpty);
      expect(find.byType(TextField), findsNothing);
    },
  );
  testWidgets('logout clears private classes', (tester) async {
    final fixture = ClassroomFixture()..items = [myClassJson()];
    final auth = await mount(tester, fixture);
    expect(find.text('Lớp ký hiệu'), findsOneWidget);
    await auth.logout();
    await tester.pumpAndSettle();
    expect(find.text('Lớp ký hiệu'), findsNothing);
  });
  for (final locale in ['vi', 'en']) {
    testWidgets(
      '360x780 dark $locale at 200% text has usable consent and 48dp controls',
      (tester) async {
        final fixture = ClassroomFixture();
        await mount(
          tester,
          fixture,
          code: 'ABCD-2345',
          scale: 2,
          dark: true,
          locale: locale,
        );
        final semantics = tester.ensureSemantics();
        try {
          await tap(tester, find.byType(CheckboxListTile));
          final accept = button(
            locale == 'vi' ? 'Đồng ý và tham gia' : 'Consent and join',
          );
          await tester.ensureVisible(accept);
          await tester.pumpAndSettle();
          expect(tester.getSize(accept).height, greaterThanOrEqualTo(48));
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await tap(tester, accept);
          expect(fixture.writes, hasLength(1));
          expect(tester.takeException(), isNull);
        } finally {
          semantics.dispose();
        }
      },
    );
  }
}
