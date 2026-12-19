import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/auth/auth_screens.dart';
import 'package:sign_voice/features/classrooms/my_classes_screen.dart';
import 'package:sign_voice/features/library/library_screens.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/appearance/appearance_service.dart';
import 'package:sign_voice/services/user/guest_preferences.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'auth_fixtures.dart';
import 'classroom_fixtures.dart';

String? _findMaterialFontsDir() {
  final candidates = <String>[
    if (Platform.environment['FLUTTER_ROOT'] case final root?)
      '$root/bin/cache/artifacts/material_fonts',
    'E:/WorkSpace/flutter/bin/cache/artifacts/material_fonts',
  ];
  var dir = File(Platform.resolvedExecutable).parent;
  for (var i = 0; i < 8; i++) {
    candidates.add('${dir.path}/artifacts/material_fonts');
    candidates.add('${dir.path}/bin/cache/artifacts/material_fonts');
    final parent = dir.parent;
    if (parent.path == dir.path) break;
    dir = parent;
  }
  for (final path in candidates) {
    if (File('$path/roboto-regular.ttf').existsSync()) return path;
  }
  return null;
}

Future<bool> _loadRealFonts() async {
  final fonts = _findMaterialFontsDir();
  if (fonts == null) return false;
  final text = FontLoader('Roboto');
  final fallback = FontLoader('Ahem');
  for (final name in [
    'roboto-regular.ttf',
    'roboto-medium.ttf',
    'roboto-bold.ttf',
  ]) {
    final bytes = File('$fonts/$name')
        .readAsBytes()
        .then(ByteData.sublistView);
    text.addFont(bytes);
    fallback.addFont(bytes);
  }
  await text.load();
  await fallback.load();
  final iconsFile = File('$fonts/materialicons-regular.otf');
  if (iconsFile.existsSync()) {
    await (FontLoader('MaterialIcons')..addFont(
          iconsFile.readAsBytes().then(ByteData.sublistView),
        ))
        .load();
  }
  return true;
}

Future<void> _saveCapture(
  WidgetTester tester,
  GlobalKey boundary,
  String name,
) async {
  await tester.runAsync(() async {
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final file = File('E:/WorkSpace/SignVoice/Image/APPSHELL-$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(() async {
    await _loadRealFonts();
  });

  Future<void> mountApp(
    WidgetTester tester,
    String screen, {
    ThemeMode themeMode = ThemeMode.dark,
    double scale = 1,
    bool authenticated = true,
    String language = 'vi',
    GlobalKey? boundary,
    bool settle = true,
  }) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.platformBrightnessTestValue =
        themeMode == ThemeMode.dark ? Brightness.dark : Brightness.light;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);

    final user = testUser(role: UserRole.user);
    SharedPreferences.setMockInitialValues({
      firstRunKey(user.id): 'done',
      'signvoice-locale': language,
    });
    final auth = AuthProvider(
      authService: FakeAuthService(restoredUser: authenticated ? user : null),
    );
    await auth.initialize();
    final state = AppState();
    if (authenticated) {
      state.bindAccount(
        user.id,
        asGuest: false,
        displayName: 'Nguyễn Minh Anh',
        userEmail: 'minhanh@signvoice.vn',
      );
    }
    state
      ..fontScale = scale
      ..themeMode = themeMode;
    await state.setLocale(Locale(language));
    addTearDown(auth.dispose);
    addTearDown(state.dispose);

    final app = SignVoiceApp(
      initialScreen: screen,
      auth: auth,
      state: state,
      learningService: DemoLearningService(),
    );
    await tester.pumpWidget(
      boundary == null ? app : RepaintBoundary(key: boundary, child: app),
    );
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump(const Duration(milliseconds: 300));
    }
  }

  for (final language in ['vi', 'en']) {
    testWidgets(
      'bottom nav has 5 tabs in exact order and Lớp học hosts MyClassesScreen as tab root ($language)',
      (tester) async {
        await mountApp(tester, 'S25', language: language);
        final nav = tester.widget<NavigationBar>(find.byType(NavigationBar));
        final labels = nav.destinations
            .cast<NavigationDestination>()
            .map((d) => d.label)
            .toList();
        expect(
          labels,
          language == 'vi'
              ? ['Trang chủ', 'Học tập', 'Lớp học', 'Lịch sử', 'Cá nhân']
              : ['Home', 'Learning', 'Classes', 'History', 'Profile'],
        );
        expect(nav.selectedIndex, 4);

        // Tap Lớp học tab -> hosts MyClassesScreen as a tab root without back arrow.
        await tester.tap(
          find.widgetWithText(
            NavigationDestination,
            language == 'vi' ? 'Lớp học' : 'Classes',
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pump(const Duration(milliseconds: 500));
        expect(find.byType(MyClassesScreen), findsOneWidget);
        expect(
          find.byTooltip(language == 'vi' ? 'Quay lại' : 'Back'),
          findsNothing,
        );
        final classesNav = tester.widget<NavigationBar>(
          find.byType(NavigationBar),
        );
        expect(classesNav.selectedIndex, 2);

        // Tap Lịch sử tab -> index 3.
        await tester.tap(
          find.widgetWithText(
            NavigationDestination,
            language == 'vi' ? 'Lịch sử' : 'History',
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(HistoryScreen), findsOneWidget);
        expect(
          tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
          3,
        );
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }

  testWidgets(
    'deep link to /app/lop-cua-toi?code=ABCD-2345 still lands on MyClassesScreen',
    (tester) async {
      await mountApp(
        tester,
        '/app/lop-cua-toi?code=ABCD-2345',
        settle: false,
      );
      expect(find.byType(MyClassesScreen), findsOneWidget);
      final field = tester.widget<TextField>(find.byKey(const Key('class-code')));
      expect(field.controller?.text, 'ABCD-2345');
      expect(find.byTooltip('Quay lại'), findsNothing);
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        2,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  for (final language in ['vi', 'en']) {
    testWidgets(
      'Cá nhân list matches exact 9-item order, removes 3 items, and meets 48dp targets at 360x780 ($language)',
      (tester) async {
        await mountApp(tester, 'S25', language: language);
        final tiles = tester.widgetList<IconTile>(find.byType(IconTile)).toList();
        expect(
          tiles.map((t) => t.title).toList(),
          language == 'vi'
              ? [
                  'Chỉnh sửa hồ sơ',
                  'Phần thưởng',
                  'Cài đặt giọng nói',
                  'Giao diện & Trợ năng',
                  'Lịch nhắc học',
                  'Đồng bộ dữ liệu',
                  'Quyền riêng tư',
                  'Thông tin ứng dụng',
                  'Đăng xuất',
                ]
              : [
                  'Edit profile',
                  'Rewards',
                  'Voice settings',
                  'Appearance & Accessibility',
                  'Study reminders',
                  'Data sync',
                  'Privacy',
                  'About',
                  'Sign out',
                ],
        );
        // Removed items must not exist in ProfileScreen.
        expect(find.text('Lớp của tôi'), findsNothing);
        expect(find.text('My classes'), findsNothing);
        expect(find.text('Học ngoại tuyến'), findsNothing);
        expect(find.text('Offline learning'), findsNothing);
        expect(find.text('Xem lại hướng dẫn bắt đầu'), findsNothing);
        expect(find.text('View the getting started guide'), findsNothing);

        // Updated Appearance subtitle.
        expect(
          tiles[3].subtitle,
          language == 'vi'
              ? 'Chế độ tối, cỡ chữ và ngôn ngữ'
              : 'Dark mode, text size and language',
        );

        // Touch target >= 48dp on all 9 profile rows.
        for (final tile in tiles) {
          final size = tester.getSize(find.byWidget(tile));
          expect(
            size.height,
            greaterThanOrEqualTo(48),
            reason: 'row=${tile.title}',
          );
        }
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }

  testWidgets(
    'Cá nhân and bottom nav remain layout-safe at 360x780 with 200% text scale',
    (tester) async {
      await mountApp(tester, 'S25', scale: 2);
      expect(find.byType(ProfileScreen), findsOneWidget);
      expect(find.byType(NavigationDestination), findsNWidgets(5));
      final tiles = tester.widgetList<IconTile>(find.byType(IconTile)).toList();
      expect(tiles, hasLength(9));
      for (final tile in tiles) {
        expect(
          tester.getSize(find.byWidget(tile)).height,
          greaterThanOrEqualTo(48),
          reason: '2x row=${tile.title}',
        );
      }
      await tester.drag(find.byType(SingleChildScrollView), const Offset(0, -400));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'Appearance screen omits high contrast switch and ignores legacy stored highContrast value',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        GuestPreferences.key: jsonEncode({
          'theme': 'DARK',
          'highContrast': false,
        }),
      });
      await GuestPreferences.restore();
      expect(await GuestPreferences.read(), isEmpty);

      await mountApp(tester, 'S28', themeMode: ThemeMode.light);
      expect(find.byType(AppearanceScreen), findsOneWidget);
      expect(find.byType(SwitchListTile), findsNothing);
      expect(find.text('Tương phản cao'), findsNothing);
      expect(find.text('High contrast'), findsNothing);
      await tester.tap(find.text('Tối'));
      await tester.pumpAndSettle();
      final saved = await AppearanceService.loadAccountThemePrefsFor(
        testUser(role: UserRole.user).id,
      );
      expect(saved['theme'], 'DARK');
      expect(saved, isNot(contains('highContrast')));
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets('SignVoice logo renders on Login, Register, Splash, and About', (
    tester,
  ) async {
    for (final (screen, authed) in [
      ('S05', false),
      ('S06', false),
      ('S31', true),
    ]) {
      await mountApp(tester, screen, authenticated: authed);
      expect(find.byType(Logo), findsOneWidget, reason: 'screen=$screen');
      expect(tester.takeException(), isNull, reason: 'screen=$screen');
      await tester.pumpWidget(const SizedBox.shrink());
    }

    // Verify Splash renders the white frosted SignVoice logo variant.
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = AuthProvider(authService: FakeAuthService());
    addTearDown(auth.dispose);
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: auth,
        child: MaterialApp(
          locale: const Locale('vi'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: makeTheme(dark: true),
          home: const SplashScreen(),
        ),
      ),
    );
    await tester.pump();
    expect(find.byType(SplashScreen), findsOneWidget);
    final splashLogo = tester.widget<Logo>(find.byType(Logo));
    expect(splashLogo.white, isTrue);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('captures APPSHELL screenshots when APPSHELL_PHASE is set', (
    tester,
  ) async {
    const phase = String.fromEnvironment('APPSHELL_PHASE');
    if (phase.isEmpty) return;

    final boundary = GlobalKey();
    await mountApp(tester, 'S05', authenticated: false, boundary: boundary);
    await _saveCapture(tester, boundary, '$phase-login-dark');
    await tester.pumpWidget(const SizedBox.shrink());

    await mountApp(tester, 'S25', boundary: boundary);
    await _saveCapture(tester, boundary, '$phase-profile-dark');
    await tester.pumpWidget(const SizedBox.shrink());

    await mountApp(tester, 'S28', boundary: boundary);
    await _saveCapture(tester, boundary, '$phase-appearance-dark');
    await tester.pumpWidget(const SizedBox.shrink());

    if (phase == 'after') {
      final fixture = ClassroomFixture()
        ..items = [myClassJson(state: 'ACTIVE')];
      final user = testUser(role: UserRole.user);
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: user),
      );
      await auth.initialize();
      final state = AppState()..themeMode = ThemeMode.dark;
      addTearDown(fixture.api.dispose);
      addTearDown(auth.dispose);
      addTearDown(state.dispose);
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: ChangeNotifierProvider.value(
            value: auth,
            child: AppScope(
              state: state,
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                locale: const Locale('vi'),
                supportedLocales: AppLocalizations.supportedLocales,
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                theme: makeTheme(dark: true),
                home: MyClassesScreen(service: fixture.service),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _saveCapture(tester, boundary, '$phase-classes-tab-dark');
      await tester.pumpWidget(const SizedBox.shrink());

      await mountApp(
        tester,
        'S05',
        authenticated: false,
        themeMode: ThemeMode.light,
        boundary: boundary,
      );
      await _saveCapture(tester, boundary, '$phase-login-light');
      await tester.pumpWidget(const SizedBox.shrink());

      await mountApp(tester, 'S06', authenticated: false, boundary: boundary);
      await _saveCapture(tester, boundary, '$phase-register-dark');
      await tester.pumpWidget(const SizedBox.shrink());

      await mountApp(
        tester,
        'S25',
        themeMode: ThemeMode.light,
        boundary: boundary,
      );
      await _saveCapture(tester, boundary, '$phase-profile-light');
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });
}
