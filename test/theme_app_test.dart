import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/app_theme_models.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/features/profile/theme_picker_sheet.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/screens/admin/admin_themes_screen.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/appearance/appearance_service.dart';
import 'package:sign_voice/services/user/guest_preferences.dart';
import 'package:sign_voice/widgets/theme_motif_backdrop.dart';

import 'auth_fixtures.dart';
import 'toast_fixtures.dart';
import 'user_data_integration_test.dart' show UserDataFixture, ok;

class _ThemeUserFixture extends UserDataFixture {
  Map<String, dynamic> appearancePayload = builtInAppearanceConfig.toJson();
  bool offlineSettings = false;
  final List<Map<String, dynamic>> patchBodies = [];

  @override
  Future<http.Response> handle(http.Request request) async {
    final path = request.url.path;
    if (path.endsWith('/appearance') && request.method == 'GET') {
      return ok(appearancePayload);
    }
    if (path.endsWith('/users/settings') && request.method == 'PATCH') {
      if (offlineSettings) return http.Response('{}', 503);
      final body = Map<String, dynamic>.from(
        jsonDecode(request.body) as Map,
      );
      patchBodies.add(body);
      settings = {...settings, ...body};
      return ok(settings);
    }
    return super.handle(request);
  }
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await GuestPreferences.restore();
  });

  group('Built-in themes WCAG AA contrast and ThemeData generation', () {
    test('every built-in theme meets WCAG AA in light and dark modes', () {
      for (final item in builtInThemes) {
        expect(
          item.palette.light.meetsWcagAA,
          isTrue,
          reason: '${item.key} light tokens must meet WCAG AA',
        );
        expect(
          item.palette.dark.meetsWcagAA,
          isTrue,
          reason: '${item.key} dark tokens must meet WCAG AA',
        );
        for (final dark in [false, true]) {
          final theme = makeTheme(dark: dark, activeTheme: item);
          final scheme = theme.colorScheme;
          expect(
            contrastRatio(scheme.onSurface, scheme.surface),
            greaterThanOrEqualTo(4.5),
            reason: '${item.key} dark=$dark onSurface/surface',
          );
          expect(
            contrastRatio(scheme.onSurfaceVariant, scheme.surface),
            greaterThanOrEqualTo(4.5),
            reason: '${item.key} dark=$dark onSurfaceVariant/surface',
          );
          expect(
            contrastRatio(scheme.primary, scheme.surface),
            greaterThanOrEqualTo(4.5),
            reason: '${item.key} dark=$dark primary/surface',
          );
          expect(
            contrastRatio(scheme.onPrimary, scheme.primary),
            greaterThanOrEqualTo(4.5),
            reason: '${item.key} dark=$dark onPrimary/primary',
          );
          expect(
            contrastRatio(scheme.onPrimaryContainer, scheme.primaryContainer),
            greaterThanOrEqualTo(4.5),
            reason: '${item.key} dark=$dark onPrimaryContainer',
          );
          expect(
            contrastRatio(scheme.error, scheme.surface),
            greaterThanOrEqualTo(4.5),
            reason: '${item.key} dark=$dark error/surface',
          );
        }
      }
    });

    test('makeTheme falls back to safe default tokens if server palette fails contrast', () {
      final lowContrast = AppThemeItem(
        key: 'broken',
        name: 'Broken',
        tagline: '',
        order: 9,
        enabled: true,
        kind: 'STANDARD',
        palette: ThemePaletteSet(
          light: const ThemePaletteTokens(
            primary: Color(0xFFEEEEEE),
            primaryContrast: Color(0xFFFFFFFF),
            accent: Color(0xFFEEEEEE),
            surface: Color(0xFFFFFFFF),
            surfaceAlt: Color(0xFFFFFFFF),
            background: Color(0xFFFFFFFF),
            text: Color(0xFFDDDDDD),
            mutedText: Color(0xFFEEEEEE),
            border: Color(0xFFEEEEEE),
          ),
          dark: builtInDefaultTheme.palette.dark,
        ),
        artworkKey: 'default',
        motif: 'none',
      );
      final theme = makeTheme(dark: false, activeTheme: lowContrast);
      expect(
        contrastRatio(theme.colorScheme.onSurface, theme.colorScheme.surface),
        greaterThanOrEqualTo(4.5),
      );
    });
  });

  group('Theme resolution rules', () {
    test('resolves default, seasonal by Vietnam month, explicit activeSeasonalThemeKey, disabled fallback, and high-contrast override', () {
      const config = AppearanceConfig(
        themes: builtInThemes,
        seasonalEnabled: true,
        defaultThemeKey: 'default',
      );

      // Specific enabled theme
      expect(resolveActiveTheme(config, 'sen-hong').key, 'sen-hong');

      // Auto seasonal by Asia/Ho_Chi_Minh month
      expect(
        resolveActiveTheme(config, 'seasonal', now: DateTime.utc(2026, 4, 10)).key,
        'xuan',
      );
      expect(
        resolveActiveTheme(config, 'seasonal', now: DateTime.utc(2026, 7, 10)).key,
        'ha',
      );
      expect(
        resolveActiveTheme(config, 'seasonal', now: DateTime.utc(2026, 10, 10)).key,
        'thu',
      );
      expect(
        resolveActiveTheme(config, 'seasonal', now: DateTime.utc(2026, 12, 17)).key,
        'dong',
      );

      // Explicit activeSeasonalThemeKey overrides month
      const pinnedSpring = AppearanceConfig(
        themes: builtInThemes,
        seasonalEnabled: true,
        activeSeasonalThemeKey: 'xuan',
      );
      expect(
        resolveActiveTheme(pinnedSpring, 'seasonal', now: DateTime.utc(2026, 12, 17)).key,
        'xuan',
      );

      // Disabled or deleted user theme falls back to seasonal when enabled
      final withDisabledSen = AppearanceConfig(
        themes: [
          for (final t in builtInThemes)
            if (t.key == 'sen-hong')
              AppThemeItem(
                key: t.key,
                name: t.name,
                tagline: t.tagline,
                order: t.order,
                enabled: false,
                kind: t.kind,
                palette: t.palette,
                artworkKey: t.artworkKey,
                motif: t.motif,
              )
            else
              t,
        ],
        seasonalEnabled: true,
        activeSeasonalThemeKey: 'dong',
      );
      expect(resolveActiveTheme(withDisabledSen, 'sen-hong').key, 'dong');
      expect(resolveActiveTheme(withDisabledSen, 'deleted-slug').key, 'dong');

      // Pinned disabled/deleted seasonal falls back to default, NOT another automatic season
      const pinnedUnavailable = AppearanceConfig(
        themes: builtInThemes,
        seasonalEnabled: true,
        activeSeasonalThemeKey: 'deleted-season',
      );
      expect(
        resolveActiveTheme(
          pinnedUnavailable,
          'seasonal',
          now: DateTime.utc(2026, 12, 17),
        ).key,
        'default',
      );

      // When seasonal is disabled, seasonal or deleted falls back to default
      const seasonalOff = AppearanceConfig(
        themes: builtInThemes,
        seasonalEnabled: false,
      );
      expect(resolveActiveTheme(seasonalOff, 'seasonal').key, 'default');
      expect(resolveActiveTheme(seasonalOff, 'deleted-slug').key, 'default');

      // OS high-contrast overrides decorative colours
      expect(
        resolveActiveTheme(config, 'sen-hong', highContrastOverride: true).key,
        'default',
      );
    });
  });

  group('Appearance fetch, caching, and settings persistence', () {
    test('AppearanceService fetches /appearance and restores from offline cache', () async {
      final api = ApiClient(
        client: MockClient((request) async {
          expect(request.url.path.endsWith('/appearance'), isTrue);
          return ok({
            'seasonalEnabled': true,
            'activeSeasonalThemeKey': null,
            'defaultThemeKey': 'default',
            'season': 'WINTER',
            'resolvedSeasonalThemeKey': 'dong',
            'themes': [
              builtInDefaultTheme.toJson(),
              builtInThemes[1].toJson(),
              builtInThemes[8].toJson(),
            ],
          });
        }),
        tokenStorage: MemoryTokenStore(),
      );
      addTearDown(api.dispose);

      final service = AppearanceService(apiClient: api);
      final fetched = await service.fetchAppearance();
      expect(fetched.seasonalEnabled, isTrue);
      expect(fetched.resolvedSeasonalThemeKey, 'dong');
      expect(resolveActiveTheme(fetched, 'seasonal').key, 'dong');
      expect(fetched.themes.map((t) => t.key), contains('sen-hong'));

      final cached = await AppearanceService.loadCachedAppearance();
      expect(cached.seasonalEnabled, isTrue);
      expect(cached.resolvedSeasonalThemeKey, 'dong');
      expect(cached.themes.map((t) => t.key), contains('sen-hong'));
    });

    test('signed-in saveAppearance persists via PATCH /users/settings and survives offline cache', () async {
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-1', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);
      expect(
        await state.saveAppearance(
          themeKey: 'sen-hong',
          themeMode: ThemeMode.dark,
          backgroundMotion: false,
        ),
        isTrue,
      );
      expect(state.themeKey, 'sen-hong');
      expect(state.themeMode, ThemeMode.dark);
      expect(state.backgroundMotion, isFalse);
      expect(fixture.settings['themeKey'], 'sen-hong');
      expect(fixture.settings['theme'], 'DARK');
      expect(fixture.settings['backgroundMotion'], isFalse);

      // Local offline cache reflects the saved choice for next cold start
      final local = await AppearanceService.loadLocalThemePrefs();
      expect(local['themeKey'], 'sen-hong');
      expect(local['theme'], 'DARK');
      expect(local['backgroundMotion'], isFalse);

      // Offline PATCH still keeps local choice and returns false
      fixture.offlineSettings = true;
      expect(
        await state.saveAppearance(themeKey: 'bien-xanh'),
        isFalse,
      );
      expect(state.themeKey, 'bien-xanh');
      expect((await AppearanceService.loadLocalThemePrefs())['themeKey'], 'bien-xanh');
    });

    test('guest appearance choices save locally and transfer once on sign-in', () async {
      final guest = AppState()..guest = true;
      expect(
        await guest.saveAppearance(
          themeKey: 'ruong-bac-thang',
          themeMode: ThemeMode.light,
          backgroundMotion: false,
        ),
        isTrue,
      );
      guest.dispose();

      await GuestPreferences.restore();
      final fixture = _ThemeUserFixture();
      final authed = AppState(service: fixture.service)
        ..bindAccount('user-2', asGuest: false);
      addTearDown(() {
        authed.dispose();
        fixture.api.dispose();
      });

      expect(await authed.synchronize(), isTrue);
      expect(authed.themeKey, 'ruong-bac-thang');
      expect(authed.themeMode, ThemeMode.light);
      expect(authed.backgroundMotion, isFalse);
      expect(fixture.settings['themeKey'], 'ruong-bac-thang');
      expect(await GuestPreferences.read(), isEmpty);
    });
  });

  group('ThemePickerSheet & AppearanceScreen widget tests', () {
    testWidgets('opens picker sheet from AppearanceScreen, switches theme/mode/motion, and closes with Hoàn tất', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final auth = await authenticatedProvider();
      final state = AppState()
        ..name = 'Minh'
        ..backgroundMotion = false;
      addTearDown(() {
        auth.dispose();
        state.dispose();
      });

      await tester.pumpWidget(
        SignVoiceApp(initialScreen: 'S28', state: state, auth: auth),
      );
      await tester.pumpAndSettle();

      expect(find.byType(AppearanceScreen), findsOneWidget);
      expect(find.byKey(const ValueKey('appearance-open-theme-picker')), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('appearance-open-theme-picker')));
      await tester.pumpAndSettle();

      expect(find.byType(ThemePickerSheet), findsOneWidget);
      expect(find.byKey(const ValueKey('theme-option-seasonal')), findsOneWidget);
      expect(find.byKey(const ValueKey('theme-option-default')), findsOneWidget);
      expect(find.byKey(const ValueKey('theme-option-sen-hong')), findsOneWidget);
      expect(find.byKey(const ValueKey('theme-option-den-long')), findsOneWidget);
      expect(find.byKey(const ValueKey('theme-option-ruong-bac-thang')), findsOneWidget);
      expect(find.byKey(const ValueKey('theme-option-bien-xanh')), findsOneWidget);

      // Pick Sen hồng (starts ambient motif animation when backgroundMotion is on)
      await tester.ensureVisible(find.byKey(const ValueKey('theme-option-sen-hong')));
      await tester.tap(find.byKey(const ValueKey('theme-option-sen-hong')));
      // Pump twice so MaterialApp's 200ms AnimatedTheme completes its transition.
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(state.themeKey, 'sen-hong');
      expect(find.text('Đang chọn: Sen hồng'), findsOneWidget);

      // Verify ThemeData updated to Sen hồng primary
      final context = tester.element(find.byType(ThemePickerSheet));
      expect(
        Theme.of(context).colorScheme.primary,
        builtInThemeByKey('sen-hong')!.palette.light.primary,
      );

      // Toggle background motion OFF so animation stops cleanly
      await tester.ensureVisible(find.byKey(const ValueKey('theme-picker-motion')));
      await tester.tap(find.byKey(const ValueKey('theme-picker-motion-switch')));
      await tester.pumpAndSettle();
      expect(state.backgroundMotion, isFalse);

      // Switch display mode to Dark
      await tester.ensureVisible(find.byKey(const ValueKey('theme-picker-mode')));
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('theme-picker-mode')),
          matching: find.text('Tối'),
        ),
      );
      await tester.pumpAndSettle();
      expect(state.themeMode, ThemeMode.dark);

      // Close with Hoàn tất
      await tester.tap(find.byKey(const ValueKey('theme-picker-done')));
      await tester.pumpAndSettle();
      expect(find.byType(ThemePickerSheet), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('background motion is forced off when OS reduce-motion is active', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final state = AppState()
        ..themeKey = 'sen-hong'
        ..backgroundMotion = true;
      addTearDown(state.dispose);

      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            locale: const Locale('vi'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(
              dark: false,
              activeTheme: builtInThemeByKey('sen-hong'),
            ),
            home: MediaQuery(
              data: const MediaQueryData(
                size: Size(390, 844),
                disableAnimations: true,
              ),
              child: const Scaffold(
                body: ThemeMotifBackdrop(
                  enabled: true,
                  child: ThemePickerSheet(),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.byKey(const ValueKey('theme-picker-motion')));
      final sw = tester.widget<Switch>(
        find.byKey(const ValueKey('theme-picker-motion-switch')),
      );
      expect(sw.value, isFalse);
      expect(sw.onChanged, isNull);
      expect(
        find.text('Đang tắt theo cài đặt giảm chuyển động của thiết bị.'),
        findsOneWidget,
      );
      // No repeating motif CustomPaint animated when disableAnimations is true.
      expect(tester.takeException(), isNull);
    });

    testWidgets('ThemePickerSheet renders cleanly at 360dp and 412dp in light/dark with large text scale', (tester) async {
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);

      final state = AppState()..backgroundMotion = false;
      addTearDown(state.dispose);

      for (final width in [360.0, 412.0]) {
        tester.view.physicalSize = Size(width, 800);
        for (final dark in [false, true]) {
          for (final scale in [1.0, 1.3, 1.8]) {
            await tester.pumpWidget(
              AppScope(
                state: state,
                child: MaterialApp(
                  locale: const Locale('vi'),
                  supportedLocales: AppLocalizations.supportedLocales,
                  localizationsDelegates:
                      AppLocalizations.localizationsDelegates,
                  theme: makeTheme(dark: dark),
                  builder: (context, child) => MediaQuery(
                    data: MediaQuery.of(context).copyWith(
                      textScaler: TextScaler.linear(scale),
                    ),
                    child: child!,
                  ),
                  home: const Scaffold(body: ThemePickerSheet()),
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(
              tester.takeException(),
              isNull,
              reason: 'width=$width dark=$dark scale=$scale',
            );
          }
        }
      }
    });
  });

  group('AdminThemesScreen permissions & actions', () {
    AdminWorkspaceService makeAdminService({
      List<Map<String, dynamic>>? patches,
    }) => AdminWorkspaceService(
      apiClient: ApiClient(
        client: MockClient((request) async {
          final path = request.url.path;
          if (path.endsWith('/admin/themes') && request.method == 'GET') {
            return ok(builtInThemes.map((t) => t.toJson()).toList());
          }
          if (path.endsWith('/admin/appearance') && request.method == 'GET') {
            return ok({
              'seasonalEnabled': true,
              'activeSeasonalThemeKey': 'dong',
              'defaultThemeKey': 'default',
            });
          }
          if (path.endsWith('/admin/appearance') && request.method == 'PATCH') {
            final body = Map<String, dynamic>.from(
              jsonDecode(request.body) as Map,
            );
            patches?.add(body);
            return ok(body);
          }
          return ok({});
        }),
        tokenStorage: MemoryTokenStore(),
      ),
    );

    testWidgets('admin with themes:write can save seasonal settings; read-only staff cannot edit', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final patches = <Map<String, dynamic>>[];
      final adminAuth = AuthProvider(
        authService: FakeAuthService(restoredUser: testUser(role: UserRole.admin)),
      );
      await adminAuth.initialize();
      addTearDown(adminAuth.dispose);

      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: '/admin/themes',
          state: AppState(),
          auth: adminAuth,
          adminService: makeAdminService(patches: patches),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(AdminThemesScreen), findsOneWidget);
      expect(find.text('Lưu cài đặt theo mùa'), findsOneWidget);
      expect(find.byTooltip('Thêm chủ đề'), findsOneWidget);

      await tester.tap(find.text('Lưu cài đặt theo mùa'));
      await tester.pumpAndSettle();
      expect(patches, hasLength(1));
      expect(patches.first['seasonalEnabled'], isTrue);
      await dismissTestToasts(tester);

      // Read-only staff (themes:read only)
      final reader = testUser(role: UserRole.user).copyWith(
        customRoleId: 'theme-viewer',
        permissions: ['staff:access', 'themes:read'],
      );
      final readerAuth = AuthProvider(
        authService: FakeAuthService(restoredUser: reader),
      );
      await readerAuth.initialize();
      addTearDown(readerAuth.dispose);

      await tester.pumpWidget(
        SignVoiceApp(
          key: const ValueKey('admin-themes-reader'),
          initialScreen: '/admin/themes',
          state: AppState(),
          auth: readerAuth,
          adminService: makeAdminService(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(AdminThemesScreen), findsOneWidget);
      expect(find.text('Lưu cài đặt theo mùa'), findsNothing);
      expect(find.byTooltip('Thêm chủ đề'), findsNothing);
    });
  });
}
