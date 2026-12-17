import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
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
import 'package:sign_voice/screens/admin/admin_dashboard_screen.dart';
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
  bool offlineBootstrap = false;
  final List<Map<String, dynamic>> patchBodies = [];
  int settingsGetCount = 0;
  Future<http.Response?> Function(int index)? onSettingsGet;
  Future<http.Response?> Function(
    int index,
    Map<String, dynamic> body,
  )? onSettingsPatch;

  @override
  Future<http.Response> handle(http.Request request) async {
    final path = request.url.path;
    if (offlineBootstrap &&
        (path.endsWith('/users/bootstrap') ||
            path.endsWith('/users/profile') ||
            path.endsWith('/users/settings'))) {
      return http.Response('{}', 503);
    }
    if (path.endsWith('/appearance') && request.method == 'GET') {
      return ok(appearancePayload);
    }
    if (path.endsWith('/users/settings') && request.method == 'GET') {
      final index = settingsGetCount++;
      if (onSettingsGet != null) {
        final custom = await onSettingsGet!(index);
        if (custom != null) return custom;
      }
      return ok(Map<String, dynamic>.from(settings));
    }
    if (path.endsWith('/users/settings') && request.method == 'PATCH') {
      final body = Map<String, dynamic>.from(
        jsonDecode(request.body) as Map,
      );
      final index = patchBodies.length;
      patchBodies.add(body);
      if (onSettingsPatch != null) {
        final custom = await onSettingsPatch!(index, body);
        if (custom != null) return custom;
      }
      if (offlineSettings) return http.Response('{}', 503);
      final mode = (body['themeMode'] ?? body['theme'] ?? settings['theme'] ?? 'SYSTEM') as String;
      final requestedKey = (body['themeKey'] ?? settings['themeKey'] ?? 'seasonal') as String;
      final resolvedKey = resolveActiveTheme(
        AppearanceConfig.fromJson(appearancePayload),
        requestedKey,
      ).key;
      settings = {
        ...settings,
        ...body,
        'theme': mode,
        'themeMode': mode,
        'themeKey': requestedKey,
        'backgroundMotion': body['backgroundMotion'] ?? settings['backgroundMotion'] ?? true,
        'resolvedThemeKey': resolvedKey,
      };
      return ok(settings);
    }
    return super.handle(request);
  }
}

class _DelayedAppearanceService extends AppearanceService {
  _DelayedAppearanceService({
    required super.apiClient,
    required this.delayedAccountId,
    required this.writeStarted,
    required this.writeGate,
  });

  final String delayedAccountId;
  final Completer<void> writeStarted;
  final Completer<void> writeGate;

  @override
  Future<bool> persistAccountThemePrefs(
    String accountId, {
    required String themeKey,
    required String themeMode,
    required bool backgroundMotion,
    Map<String, dynamic>? pending,
    bool Function()? shouldWrite,
  }) async {
    if (accountId == delayedAccountId) {
      if (!writeStarted.isCompleted) writeStarted.complete();
      await writeGate.future;
    }
    return super.persistAccountThemePrefs(
      accountId,
      themeKey: themeKey,
      themeMode: themeMode,
      backgroundMotion: backgroundMotion,
      pending: pending,
      shouldWrite: shouldWrite,
    );
  }
}

void _expectThemeDataWcagAA(
  ThemeData theme, {
  required String label,
  bool requirePrimaryTextContrast = true,
}) {
  final scheme = theme.colorScheme;
  final surfaces = [
    ('surface', scheme.surface),
    ('scaffoldBackground', theme.scaffoldBackgroundColor),
    ('surfaceContainerHighest', scheme.surfaceContainerHighest),
  ];
  for (final (name, bg) in surfaces) {
    expect(
      contrastRatio(scheme.onSurface, bg),
      greaterThanOrEqualTo(4.5),
      reason: '$label onSurface/$name',
    );
    expect(
      contrastRatio(scheme.onSurfaceVariant, bg),
      greaterThanOrEqualTo(4.5),
      reason: '$label onSurfaceVariant/$name',
    );
    expect(
      contrastRatio(scheme.primary, bg),
      greaterThanOrEqualTo(requirePrimaryTextContrast ? 4.5 : 3.0),
      reason: '$label primary/$name',
    );
    expect(
      contrastRatio(scheme.outlineVariant, bg),
      greaterThanOrEqualTo(3.0),
      reason: '$label outlineVariant/$name',
    );
  }
  expect(
    contrastRatio(scheme.onPrimary, scheme.primary),
    greaterThanOrEqualTo(4.5),
    reason: '$label onPrimary/primary (FilledButton)',
  );
  expect(
    contrastRatio(scheme.onPrimaryContainer, scheme.primaryContainer),
    greaterThanOrEqualTo(4.5),
    reason: '$label onPrimaryContainer/primaryContainer',
  );
  expect(
    contrastRatio(scheme.onSecondary, scheme.secondary),
    greaterThanOrEqualTo(4.5),
    reason: '$label onSecondary/secondary',
  );
  expect(
    contrastRatio(scheme.error, scheme.surface),
    greaterThanOrEqualTo(4.5),
    reason: '$label error/surface',
  );
  expect(
    contrastRatio(scheme.error, theme.scaffoldBackgroundColor),
    greaterThanOrEqualTo(4.5),
    reason: '$label error/scaffoldBackground',
  );
  expect(
    contrastRatio(scheme.onError, scheme.error),
    greaterThanOrEqualTo(4.5),
    reason: '$label onError/error',
  );
  final textButtonFg =
      theme.textButtonTheme.style?.foregroundColor?.resolve({}) ??
      scheme.primary;
  final outlinedButtonFg =
      theme.outlinedButtonTheme.style?.foregroundColor?.resolve({}) ??
      scheme.primary;
  for (final (name, bg) in [
    ('surface', scheme.surface),
    ('scaffoldBackground', theme.scaffoldBackgroundColor),
  ]) {
    expect(
      contrastRatio(textButtonFg, bg),
      greaterThanOrEqualTo(4.5),
      reason: '$label TextButton foreground/$name',
    );
    expect(
      contrastRatio(outlinedButtonFg, bg),
      greaterThanOrEqualTo(4.5),
      reason: '$label OutlinedButton foreground/$name',
    );
  }
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await GuestPreferences.restore();
  });

  group('Built-in themes WCAG AA contrast and ThemeData generation', () {
    test('every theme x light/dark meets WCAG AA for all main text/surface/button pairs', () {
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
          _expectThemeDataWcagAA(theme, label: '${item.key} dark=$dark');
        }
      }

      // Also verify backend seed palettes (dark primaryContrast #0B1228).
      const backendSeedColors = [
        ('default', '#1d4ed8', '#93b4ff', '#0f766e', '#5eead4'),
        ('sen-hong', '#9d174d', '#f9a8d4', '#166534', '#86efac'),
        ('den-long', '#991b1b', '#fca5a5', '#92400e', '#fcd34d'),
        ('ruong-bac-thang', '#166534', '#86efac', '#854d0e', '#fde047'),
        ('bien-xanh', '#155e75', '#67e8f9', '#1e40af', '#93c5fd'),
        ('xuan', '#166534', '#86efac', '#9d174d', '#f9a8d4'),
        ('ha', '#075985', '#7dd3fc', '#9a3412', '#fdba74'),
        ('thu', '#9a3412', '#fdba74', '#854d0e', '#fde047'),
        ('dong', '#3730a3', '#c7d2fe', '#155e75', '#67e8f9'),
      ];
      for (final (key, lp, dp, la, da) in backendSeedColors) {
        final seedTheme = AppThemeItem.fromJson({
          'key': key,
          'name': key,
          'tagline': '',
          'order': 0,
          'enabled': true,
          'kind': 'STANDARD',
          'artworkKey': key,
          'motif': key == 'default' ? 'none' : key,
          'palette': {
            'light': {
              'primary': lp,
              'primaryContrast': '#ffffff',
              'accent': la,
              'surface': '#ffffff',
              'surfaceAlt': '#f1f5f9',
              'background': '#f8fafc',
              'text': '#020617',
              'mutedText': '#334155',
              'border': '#64748b',
            },
            'dark': {
              'primary': dp,
              'primaryContrast': '#0b1228',
              'accent': da,
              'surface': '#0a0f29',
              'surfaceAlt': '#10173a',
              'background': '#02040e',
              'text': '#ffffff',
              'mutedText': '#e2e8f0',
              'border': '#94a3b8',
            },
          },
        });
        expect(seedTheme.palette.light.meetsWcagAA, isTrue);
        expect(seedTheme.palette.dark.meetsWcagAA, isTrue);
        for (final dark in [false, true]) {
          _expectThemeDataWcagAA(
            makeTheme(dark: dark, activeTheme: seedTheme),
            label: 'backend-seed:$key dark=$dark',
          );
        }
      }
    });

    testWidgets('borderline 3:1 primary palette maintains >= 4.5:1 text contrast on AppearanceScreen card and buttons', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      const borderlineLight = ThemePaletteTokens(
        primary: Color(0xFF888888),
        primaryContrast: Color(0xFF000000),
        accent: Color(0xFF888888),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFFFFFFF),
        background: Color(0xFFFFFFFF),
        text: Color(0xFF000000),
        mutedText: Color(0xFF000000),
        border: Color(0xFF000000),
      );
      const borderlineDark = ThemePaletteTokens(
        primary: Color(0xFF666666),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF666666),
        surface: Color(0xFF000000),
        surfaceAlt: Color(0xFF000000),
        background: Color(0xFF000000),
        text: Color(0xFFFFFFFF),
        mutedText: Color(0xFFFFFFFF),
        border: Color(0xFFFFFFFF),
      );
      expect(borderlineLight.meetsWcagAA, isTrue);
      expect(borderlineDark.meetsWcagAA, isTrue);
      expect(
        contrastRatio(borderlineLight.primary, borderlineLight.surface),
        lessThan(4.5),
      );

      const borderlineTheme = AppThemeItem(
        key: 'borderline',
        name: 'Borderline',
        tagline: 'Valid 3:1 control primary',
        order: 1,
        enabled: true,
        kind: 'STANDARD',
        palette: ThemePaletteSet(light: borderlineLight, dark: borderlineDark),
        artworkKey: 'default',
        motif: 'none',
      );

      for (final dark in [false, true]) {
        _expectThemeDataWcagAA(
          makeTheme(dark: dark, activeTheme: borderlineTheme),
          label: 'borderline dark=$dark',
          requirePrimaryTextContrast: false,
        );
      }

      for (final mode in [ThemeMode.light, ThemeMode.dark]) {
        final auth = await authenticatedProvider();
        final state = AppState()
          ..appearance = const AppearanceConfig(
            themes: [builtInDefaultTheme, borderlineTheme],
            seasonalEnabled: false,
          )
          ..themeKey = 'borderline'
          ..themeMode = mode
          ..backgroundMotion = false;
        addTearDown(() {
          auth.dispose();
          state.dispose();
        });

        await tester.pumpWidget(
          SignVoiceApp(
            key: ValueKey('borderline-$mode'),
            initialScreen: 'S28',
            state: state,
            auth: auth,
          ),
        );
        await tester.pumpAndSettle();

        final entryFinder = find.byKey(
          const ValueKey('appearance-open-theme-picker'),
        );
        final cardMaterial = tester.widget<Material>(
          find
              .ancestor(of: entryFinder, matching: find.byType(Material))
              .first,
        );
        final actionText = tester.widget<Text>(find.text('Đổi giao diện'));
        expect(
          contrastRatio(actionText.style!.color!, cardMaterial.color!),
          greaterThanOrEqualTo(4.5),
          reason: 'themeChangeAction must be >= 4.5:1 on card ($mode)',
        );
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

    test('ThemePaletteTokens decodes THEMEBE-FIX1 compact palette keys identically to full keys', () {
      final senHong = builtInThemeByKey('sen-hong')!;
      Map<String, String> compact(ThemePaletteTokens t) => {
        'p': toHexColor(t.primary),
        'pc': toHexColor(t.primaryContrast),
        'a': toHexColor(t.accent),
        's': toHexColor(t.surface),
        'sa': toHexColor(t.surfaceAlt),
        'bg': toHexColor(t.background),
        't': toHexColor(t.text),
        'mt': toHexColor(t.mutedText),
        'b': toHexColor(t.border),
      };
      final decoded = AppThemeItem.fromJson({
        ...senHong.toJson(),
        'palette': {
          'light': compact(senHong.palette.light),
          'dark': compact(senHong.palette.dark),
        },
      });
      expect(decoded.palette.light, senHong.palette.light);
      expect(decoded.palette.dark, senHong.palette.dark);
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

      // Local offline cache reflects the saved choice for this owner
      final local = await AppearanceService.loadAccountThemePrefsFor('user-1');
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
      expect(
        (await AppearanceService.loadAccountThemePrefsFor('user-1'))['themeKey'],
        'bien-xanh',
      );
    });

    test('offline restart restores by owner with failing bootstrap, isolates account switches, and keeps guest prefs separate', () async {
      // Save preferences for user-1, user-2, and guest separately
      final fixture1 = _ThemeUserFixture();
      final user1State = AppState(service: fixture1.service)
        ..bindAccount('user-1', asGuest: false);
      expect(await user1State.synchronize(), isTrue);
      expect(
        await user1State.saveAppearance(
          themeKey: 'sen-hong',
          themeMode: ThemeMode.dark,
          backgroundMotion: false,
        ),
        isTrue,
      );
      user1State.dispose();
      fixture1.api.dispose();

      final fixture2 = _ThemeUserFixture();
      final user2State = AppState(service: fixture2.service)
        ..bindAccount('user-2', asGuest: false);
      expect(await user2State.synchronize(), isTrue);
      expect(
        await user2State.saveAppearance(
          themeKey: 'bien-xanh',
          themeMode: ThemeMode.light,
          backgroundMotion: true,
        ),
        isTrue,
      );
      user2State.dispose();
      fixture2.api.dispose();

      final guestState = AppState()..bindAccount('guest-1', asGuest: true);
      expect(
        await guestState.saveAppearance(
          themeKey: 'ruong-bac-thang',
          themeMode: ThemeMode.dark,
          backgroundMotion: false,
        ),
        isTrue,
      );
      guestState.dispose();

      // Simulate cold restart completely offline (bootstrap fails with 503)
      await GuestPreferences.restore();
      final offlineFixture = _ThemeUserFixture()..offlineBootstrap = true;
      final restarted = AppState(service: offlineFixture.service);
      addTearDown(() {
        restarted.dispose();
        offlineFixture.api.dispose();
      });
      await restarted.restoreAppearance();

      // Bind user-1 offline: restores user-1 preferences and keeps them after failing bootstrap
      restarted.bindAccount('user-1', asGuest: false);
      expect(restarted.themeKey, 'sen-hong');
      expect(restarted.themeMode, ThemeMode.dark);
      expect(restarted.backgroundMotion, isFalse);
      expect(await restarted.synchronize(), isFalse);
      expect(restarted.themeKey, 'sen-hong');
      expect(restarted.themeMode, ThemeMode.dark);
      expect(restarted.backgroundMotion, isFalse);

      // Switch to user-2 offline: restores user-2 preferences, never leaks user-1
      restarted.bindAccount('user-2', asGuest: false);
      expect(restarted.themeKey, 'bien-xanh');
      expect(restarted.themeMode, ThemeMode.light);
      expect(restarted.backgroundMotion, isTrue);
      expect(await restarted.synchronize(), isFalse);
      expect(restarted.themeKey, 'bien-xanh');
      expect(restarted.themeMode, ThemeMode.light);
      expect(restarted.backgroundMotion, isTrue);

      // Switch to uncached user-3 offline: defaults, never leaks user-1/user-2/guest
      restarted.bindAccount('user-3', asGuest: false);
      expect(restarted.themeKey, 'default');
      expect(restarted.themeMode, ThemeMode.system);
      expect(restarted.backgroundMotion, isTrue);

      // Bind guest offline: restores separate guest preferences even with failing bootstrap
      restarted.bindAccount('guest-1', asGuest: true);
      expect(restarted.themeKey, 'ruong-bac-thang');
      expect(restarted.themeMode, ThemeMode.dark);
      expect(restarted.backgroundMotion, isFalse);
      expect(await restarted.synchronize(), isFalse);
      expect(restarted.themeKey, 'ruong-bac-thang');
      expect(restarted.backgroundMotion, isFalse);

      // Unbind keeps guest preferences and never leaks signed-in account preferences
      restarted.bindAccount('user-1', asGuest: false);
      expect(restarted.themeKey, 'sen-hong');
      restarted.unbindAccount();
      expect(restarted.themeKey, 'ruong-bac-thang');
      expect(restarted.backgroundMotion, isFalse);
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

    test('delayed first PATCH response does not clobber newer motion toggle when second PATCH fails, including offline restart', () async {
      final patch1Started = Completer<void>();
      final releasePatch1 = Completer<void>();
      final fixture = _ThemeUserFixture();
      fixture.onSettingsPatch = (index, body) async {
        if (index == 0) {
          patch1Started.complete();
          await releasePatch1.future;
          // Earlier server response still has backgroundMotion: true.
          return ok({
            ...fixture.settings,
            'themeKey': 'sen-hong',
            'theme': 'SYSTEM',
            'themeMode': 'SYSTEM',
            'backgroundMotion': true,
            'resolvedThemeKey': 'sen-hong',
          });
        }
        return http.Response('{}', 503);
      };

      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);
      expect(state.backgroundMotion, isTrue);

      // Start PATCH 1 (pick theme) and wait until it is in-flight.
      final firstSave = state.saveAppearance(themeKey: 'sen-hong');
      await patch1Started.future;

      // Disable motion while PATCH 1 is still pending; PATCH 2 will fail (503).
      final secondSave = state.saveAppearance(backgroundMotion: false);
      await Future<void>.delayed(Duration.zero);
      expect(state.themeKey, 'sen-hong');
      expect(state.backgroundMotion, isFalse);

      // Release stale PATCH 1 response, then await both saves.
      releasePatch1.complete();
      expect(await firstSave, isTrue);
      expect(await secondSave, isFalse);
      expect(fixture.patchBodies.length, 2);

      // Live state and persisted cache retain newer motion=false despite stale PATCH 1 and failed PATCH 2.
      expect(state.themeKey, 'sen-hong');
      expect(state.backgroundMotion, isFalse);
      final cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(cached['themeKey'], 'sen-hong');
      expect(cached['backgroundMotion'], isFalse);

      // Cold offline restart (failing bootstrap) restores themeKey='sen-hong' and backgroundMotion=false.
      final offlineFixture = _ThemeUserFixture()..offlineBootstrap = true;
      final restarted = AppState(service: offlineFixture.service);
      addTearDown(() {
        restarted.dispose();
        offlineFixture.api.dispose();
      });
      await restarted.restoreAppearance();
      restarted.bindAccount('user-a', asGuest: false);
      expect(restarted.themeKey, 'sen-hong');
      expect(restarted.backgroundMotion, isFalse);
      expect(await restarted.synchronize(), isFalse);
      expect(restarted.themeKey, 'sen-hong');
      expect(restarted.backgroundMotion, isFalse);
    });

    test('superseded queued appearance saves are cancelled and latest coalesced save wins', () async {
      final patch1Started = Completer<void>();
      final releasePatch1 = Completer<void>();
      final fixture = _ThemeUserFixture();
      fixture.onSettingsPatch = (index, body) async {
        if (index == 0) {
          patch1Started.complete();
          await releasePatch1.future;
        }
        return null;
      };

      final state = AppState(service: fixture.service)
        ..bindAccount('user-coalesce', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);

      final p1 = state.saveAppearance(themeKey: 'sen-hong');
      await patch1Started.future;

      // Queue two rapid edits while PATCH 1 is in-flight; p2 must be cancelled before HTTP.
      final p2 = state.saveAppearance(
        themeKey: 'den-long',
        themeMode: ThemeMode.dark,
      );
      final p3 = state.saveAppearance(
        themeKey: 'bien-xanh',
        backgroundMotion: false,
      );

      releasePatch1.complete();
      expect(await p1, isTrue);
      expect(await p2, isFalse);
      expect(await p3, isTrue);

      // Only PATCH 1 and the coalesced latest PATCH 3 hit the network; p2 was cancelled.
      expect(fixture.patchBodies.length, 2);
      expect(fixture.patchBodies[1]['themeKey'], 'bien-xanh');
      expect(fixture.patchBodies[1]['theme'], 'DARK');
      expect(fixture.patchBodies[1]['backgroundMotion'], isFalse);

      expect(state.themeKey, 'bien-xanh');
      expect(state.themeMode, ThemeMode.dark);
      expect(state.backgroundMotion, isFalse);
      expect(fixture.settings['themeKey'], 'bien-xanh');
      expect(fixture.settings['theme'], 'DARK');
      expect(fixture.settings['backgroundMotion'], isFalse);
    });

    test('delayed local storage across account switch to a ready second owner never PATCHes or caches A onto B', () async {
      final writeStarted = Completer<void>();
      final writeGate = Completer<void>();
      final fixture = _ThemeUserFixture();
      final appearanceService = _DelayedAppearanceService(
        apiClient: fixture.api,
        delayedAccountId: 'user-a',
        writeStarted: writeStarted,
        writeGate: writeGate,
      );
      final state = AppState(
        service: fixture.service,
        appearanceService: appearanceService,
      )..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);

      // Start save for user-a and pause during local preference storage.
      final saveA = state.saveAppearance(
        themeKey: 'sen-hong',
        themeMode: ThemeMode.dark,
        backgroundMotion: false,
      );
      await writeStarted.future;

      // Switch to user-b and let user-b finish bootstrap so ready == true for user-b.
      fixture.settings = {
        ...fixture.settings,
        'themeKey': 'bien-xanh',
        'theme': 'LIGHT',
        'themeMode': 'LIGHT',
        'backgroundMotion': true,
      };
      state.bindAccount('user-b', asGuest: false);
      expect(await state.synchronize(), isTrue);
      expect(state.accountId, 'user-b');
      expect(state.ready, isTrue);
      expect(state.themeKey, 'bien-xanh');
      expect(state.themeMode, ThemeMode.light);
      expect(state.backgroundMotion, isTrue);

      // Release user-a's delayed local storage write.
      writeGate.complete();
      expect(await saveA, isFalse);
      await Future<void>.delayed(Duration.zero);

      // No PATCH request was sent for user-b, and neither user-a's stale write nor user-b's cache was corrupted.
      expect(fixture.patchBodies, isEmpty);
      expect(state.themeKey, 'bien-xanh');
      expect(state.themeMode, ThemeMode.light);
      expect(state.backgroundMotion, isTrue);
      expect(await AppearanceService.loadAccountThemePrefsFor('user-a'), isEmpty);
      final cachedB = await AppearanceService.loadAccountThemePrefsFor('user-b');
      expect(cachedB['themeKey'], 'bien-xanh');
      expect(cachedB['theme'], 'LIGHT');
      expect(cachedB['backgroundMotion'], isTrue);
    });

    test('delayed PATCH response from previous owner is ignored after switching to ready second owner', () async {
      final patchStarted = Completer<void>();
      final releasePatch = Completer<void>();
      final fixture = _ThemeUserFixture();
      fixture.onSettingsPatch = (index, body) async {
        if (index == 0) {
          patchStarted.complete();
          await releasePatch.future;
          return ok({
            ...fixture.settings,
            'themeKey': 'sen-hong',
            'theme': 'DARK',
            'themeMode': 'DARK',
            'backgroundMotion': false,
          });
        }
        return null;
      };

      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);

      final saveA = state.saveAppearance(
        themeKey: 'sen-hong',
        themeMode: ThemeMode.dark,
        backgroundMotion: false,
      );
      await patchStarted.future;

      fixture.settings = {
        ...fixture.settings,
        'themeKey': 'bien-xanh',
        'theme': 'LIGHT',
        'themeMode': 'LIGHT',
        'backgroundMotion': true,
      };
      state.bindAccount('user-b', asGuest: false);
      expect(await state.synchronize(), isTrue);
      expect(state.themeKey, 'bien-xanh');

      releasePatch.complete();
      expect(await saveA, isFalse);
      expect(fixture.patchBodies.length, 1);

      // Account B's live state and cache remain untouched by A's delayed PATCH response.
      expect(state.themeKey, 'bien-xanh');
      expect(state.themeMode, ThemeMode.light);
      expect(state.backgroundMotion, isTrue);
      final cachedB = await AppearanceService.loadAccountThemePrefsFor('user-b');
      expect(cachedB['themeKey'], 'bien-xanh');
      expect(cachedB['theme'], 'LIGHT');
      expect(cachedB['backgroundMotion'], isTrue);
    });

    test('offline backgroundMotion edit survives later online unrelated saveSettings and flushes to server', () async {
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);
      expect(state.backgroundMotion, isTrue);

      fixture.offlineSettings = true;
      expect(await state.saveAppearance(backgroundMotion: false), isFalse);
      expect(state.backgroundMotion, isFalse);

      fixture.offlineSettings = false;
      expect(await state.saveSettings({'fontSize': 18}), isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      final cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(state.backgroundMotion, isFalse);
      expect(cached['backgroundMotion'], isFalse);
      expect(cached['pending'], isNull);
      expect(state.fontScale, closeTo(18 / 16, 0.001));
      expect(fixture.settings['backgroundMotion'], isFalse);
      expect(fixture.settings['fontSize'], 18);
    });

    test('offline themeKey and themeMode edits merge field-by-field across online saveSettings and flush pending fields', () async {
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);
      expect(state.themeKey, 'default');
      expect(state.themeMode, ThemeMode.system);
      expect(state.backgroundMotion, isTrue);

      // Edit themeKey and themeMode while offline.
      fixture.offlineSettings = true;
      expect(await state.saveAppearance(themeKey: 'sen-hong'), isFalse);
      expect(await state.saveAppearance(themeMode: ThemeMode.dark), isFalse);
      expect(state.themeKey, 'sen-hong');
      expect(state.themeMode, ThemeMode.dark);

      // Simulate another device updating the non-pending backgroundMotion field on the server.
      fixture.settings = {...fixture.settings, 'backgroundMotion': false};

      // Online unrelated settings save merges server response field-by-field and flushes pending edits.
      fixture.offlineSettings = false;
      expect(await state.saveSettings({'fontSize': 18}), isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      final cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(state.themeKey, 'sen-hong');
      expect(state.themeMode, ThemeMode.dark);
      expect(state.backgroundMotion, isFalse);
      expect(state.fontScale, closeTo(18 / 16, 0.001));
      expect(cached['themeKey'], 'sen-hong');
      expect(cached['theme'], 'DARK');
      expect(cached['backgroundMotion'], isFalse);
      expect(cached['pending'], isNull);

      expect(fixture.settings['themeKey'], 'sen-hong');
      expect(fixture.settings['theme'], 'DARK');
      expect(fixture.settings['backgroundMotion'], isFalse);
      expect(fixture.settings['fontSize'], 18);
      // Final flush PATCH sent only the pending fields (themeKey + theme), not backgroundMotion.
      expect(fixture.patchBodies.last, {
        'themeKey': 'sen-hong',
        'theme': 'DARK',
      });
    });

    test('pending offline edits survive cold restart, isolate other accounts, and flush on online synchronize', () async {
      final fixtureA = _ThemeUserFixture();
      final stateA = AppState(service: fixtureA.service)
        ..bindAccount('user-a', asGuest: false);
      expect(await stateA.synchronize(), isTrue);

      fixtureA.offlineSettings = true;
      expect(
        await stateA.saveAppearance(
          themeKey: 'bien-xanh',
          backgroundMotion: false,
        ),
        isFalse,
      );
      stateA.dispose();
      fixtureA.api.dispose();

      // Cold restart: sign into user-b online first — user-a's pending edits must not leak.
      final fixtureB = _ThemeUserFixture();
      fixtureB.settings = {
        ...fixtureB.settings,
        'themeKey': 'den-long',
        'theme': 'LIGHT',
        'themeMode': 'LIGHT',
        'backgroundMotion': true,
      };
      final restarted = AppState(service: fixtureB.service);
      addTearDown(() {
        restarted.dispose();
        fixtureB.api.dispose();
      });
      await restarted.restoreAppearance();
      restarted.bindAccount('user-b', asGuest: false);
      expect(await restarted.synchronize(), isTrue);
      expect(restarted.themeKey, 'den-long');
      expect(restarted.themeMode, ThemeMode.light);
      expect(restarted.backgroundMotion, isTrue);
      expect(fixtureB.patchBodies, isEmpty);

      // Now bind user-a online with a server-side themeMode change while user-a was offline.
      fixtureB.settings = {
        ...fixtureB.settings,
        'themeKey': 'default',
        'theme': 'DARK',
        'themeMode': 'DARK',
        'backgroundMotion': true,
      };
      restarted.bindAccount('user-a', asGuest: false);
      expect(await restarted.synchronize(), isTrue);

      expect(restarted.themeKey, 'bien-xanh');
      expect(restarted.themeMode, ThemeMode.dark);
      expect(restarted.backgroundMotion, isFalse);
      expect(fixtureB.settings['themeKey'], 'bien-xanh');
      expect(fixtureB.settings['theme'], 'DARK');
      expect(fixtureB.settings['backgroundMotion'], isFalse);
      expect(fixtureB.patchBodies.single, {
        'themeKey': 'bien-xanh',
        'backgroundMotion': false,
      });
      final cachedA = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(cachedA['themeKey'], 'bien-xanh');
      expect(cachedA['theme'], 'DARK');
      expect(cachedA['backgroundMotion'], isFalse);
      expect(cachedA['pending'], isNull);
    });

    test('unrelated saveSettings preserves pending edits even if flush fails, and explicit saveSettings theme overrides older pending themeMode', () async {
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);

      fixture.offlineSettings = true;
      expect(
        await state.saveAppearance(
          themeMode: ThemeMode.dark,
          backgroundMotion: false,
        ),
        isFalse,
      );

      // Allow fontSize PATCH to succeed, but fail the immediate background flush with 503.
      fixture.offlineSettings = false;
      fixture.onSettingsPatch = (index, body) async {
        if (!body.containsKey('fontSize')) {
          return http.Response('{}', 503);
        }
        return null;
      };

      expect(await state.saveSettings({'fontSize': 18}), isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      var cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(state.themeMode, ThemeMode.dark);
      expect(state.backgroundMotion, isFalse);
      expect(cached['theme'], 'DARK');
      expect(cached['backgroundMotion'], isFalse);
      expect(cached['pending'], {
        'theme': 'DARK',
        'backgroundMotion': false,
      });

      // Now fully online: explicit saveSettings({'theme': 'LIGHT'}) overrides pending themeMode
      // while preserving and flushing pending backgroundMotion=false.
      fixture.onSettingsPatch = null;
      expect(await state.saveSettings({'theme': 'LIGHT'}), isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(state.themeMode, ThemeMode.light);
      expect(state.backgroundMotion, isFalse);
      expect(cached['theme'], 'LIGHT');
      expect(cached['backgroundMotion'], isFalse);
      expect(cached['pending'], isNull);
      expect(fixture.settings['theme'], 'LIGHT');
      expect(fixture.settings['backgroundMotion'], isFalse);
    });

    test('stale bootstrap GET /users/settings landing after successful retryAppearance preserves backgroundMotion in memory and cache (R4)', () async {
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);
      expect(state.backgroundMotion, isTrue);

      // Fail saveAppearance(backgroundMotion: false) offline.
      fixture.offlineSettings = true;
      expect(await state.saveAppearance(backgroundMotion: false), isFalse);
      expect(state.backgroundMotion, isFalse);

      // Reconnect and hold the already-serialized GET /users/settings response (motion: true).
      fixture.offlineSettings = false;
      final getStarted = Completer<void>();
      final releaseGet = Completer<void>();
      fixture.onSettingsGet = (index) async {
        final serialized = ok(Map<String, dynamic>.from(fixture.settings));
        if (!getStarted.isCompleted) getStarted.complete();
        await releaseGet.future;
        return serialized;
      };

      final sync = state.synchronize();
      await getStarted.future;

      // Background retry flushes backgroundMotion=false while bootstrap GET is still held.
      expect(await state.retryAppearance(), isTrue);
      expect(fixture.settings['backgroundMotion'], isFalse);

      // Release stale bootstrap GET response and finish sync.
      releaseGet.complete();
      await sync;

      final cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [state.backgroundMotion, cached['backgroundMotion'], cached['pending']],
        [false, false, null],
      );
    });

    test('flipped-order retry before bootstrap, independent concurrent saveSettings/saveAppearance fields, and late restoreAppearance preserve latest choices', () async {
      // 1. Flipped start order: retry starts before synchronize, GET reads old server state
      //    before PATCH commits, PATCH completes first, then higher-seq stale GET lands.
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);
      fixture.offlineSettings = true;
      expect(await state.saveAppearance(backgroundMotion: false), isFalse);
      fixture.offlineSettings = false;

      final patchStarted = Completer<void>();
      final releasePatch = Completer<void>();
      fixture.onSettingsPatch = (index, body) async {
        if (!patchStarted.isCompleted) patchStarted.complete();
        await releasePatch.future;
        return null;
      };
      final getStarted = Completer<void>();
      final releaseGet = Completer<void>();
      fixture.onSettingsGet = (index) async {
        final serialized = ok(Map<String, dynamic>.from(fixture.settings));
        if (!getStarted.isCompleted) getStarted.complete();
        await releaseGet.future;
        return serialized;
      };

      final retry = state.retryAppearance();
      await patchStarted.future;
      final sync = state.synchronize();
      await getStarted.future;

      releasePatch.complete();
      expect(await retry, isTrue);
      expect(fixture.settings['backgroundMotion'], isFalse);

      releaseGet.complete();
      await sync;
      var cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [state.backgroundMotion, cached['backgroundMotion'], cached['pending']],
        [false, false, null],
      );

      // 2. Concurrent independent fields: saveSettings({'theme': 'DARK'}) in flight
      //    while saveAppearance(themeKey: 'sen-hong') runs — both fields must survive.
      fixture.onSettingsGet = null;
      final themePatchStarted = Completer<void>();
      final releaseThemePatch = Completer<void>();
      fixture.onSettingsPatch = (index, body) async {
        if (body.containsKey('theme') && !themePatchStarted.isCompleted) {
          themePatchStarted.complete();
          await releaseThemePatch.future;
        }
        return null;
      };

      final saveTheme = state.saveSettings({'theme': 'DARK'});
      await themePatchStarted.future;
      final saveKey = state.saveAppearance(themeKey: 'sen-hong');
      releaseThemePatch.complete();
      expect(await saveTheme, isTrue);
      expect(await saveKey, isTrue);

      cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(state.themeMode, ThemeMode.dark);
      expect(state.themeKey, 'sen-hong');
      expect(state.backgroundMotion, isFalse);
      expect(cached['theme'], 'DARK');
      expect(cached['themeKey'], 'sen-hong');
      expect(cached['backgroundMotion'], isFalse);
      expect(cached['pending'], isNull);

      // 3. Late offline cache restore must not overwrite a local edit or synced server state.
      await AppearanceService.saveAccountThemePrefs(
        'user-late',
        themeKey: 'den-long',
        themeMode: 'LIGHT',
        backgroundMotion: true,
      );
      final lateFixture = _ThemeUserFixture()
        ..offlineBootstrap = true
        ..offlineSettings = true;
      final lateState = AppState(service: lateFixture.service);
      addTearDown(() {
        lateState.dispose();
        lateFixture.api.dispose();
      });
      lateState.bindAccount('user-late', asGuest: false);
      expect(await lateState.saveAppearance(themeKey: 'sen-hong'), isFalse);
      await lateState.restoreAppearance();
      await Future<void>.delayed(Duration.zero);
      expect(lateState.themeKey, 'sen-hong');
      expect(lateState.themeMode, ThemeMode.light);

      lateFixture.offlineBootstrap = false;
      lateFixture.offlineSettings = false;
      lateFixture.settings = {
        ...lateFixture.settings,
        'themeKey': 'default',
        'theme': 'DARK',
        'themeMode': 'DARK',
        'backgroundMotion': false,
      };
      expect(await lateState.synchronize(), isTrue);
      expect(lateState.themeKey, 'sen-hong');
      expect(lateState.themeMode, ThemeMode.dark);
      expect(lateState.backgroundMotion, isFalse);

      // Overwrite disk cache with stale data and call restoreAppearance again — synced state stays intact.
      await AppearanceService.saveAccountThemePrefs(
        'user-late',
        themeKey: 'bien-xanh',
        themeMode: 'LIGHT',
        backgroundMotion: true,
      );
      await lateState.restoreAppearance();
      expect(lateState.themeKey, 'sen-hong');
      expect(lateState.themeMode, ThemeMode.dark);
      expect(lateState.backgroundMotion, isFalse);
    });

    test('queued retryAppearance followed without yielding by saveSettings theme override keeps LIGHT in memory, cache, and server with null pending (R5)', () async {
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);

      fixture.offlineSettings = true;
      expect(await state.saveAppearance(themeMode: ThemeMode.dark), isFalse);

      fixture.offlineSettings = false;
      final patchesBefore = fixture.patchBodies.length;
      final retry = state.retryAppearance();
      final save = state.saveSettings({'theme': 'LIGHT'});
      expect(await retry, isTrue);
      expect(await save, isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      final cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [
          fixture.settings['theme'],
          state.themeMode.name,
          cached['theme'],
          cached['pending'],
        ],
        ['LIGHT', 'light', 'LIGHT', null],
      );
      // Superseded DARK retry intent was dropped before sending.
      expect(fixture.patchBodies.sublist(patchesBefore), [
        {'theme': 'LIGHT'},
      ]);
    });

    test('failed override after queued retry or standalone preserves pending edit for recovery, partial multi-field override keeps other pending fields, and in-flight retry yields to override', () async {
      // 1. Queued retry + failing saveSettings override still recovers pending DARK on next retry.
      final fixture = _ThemeUserFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount('user-a', asGuest: false);
      addTearDown(() {
        state.dispose();
        fixture.api.dispose();
      });

      expect(await state.synchronize(), isTrue);

      fixture.offlineSettings = true;
      expect(await state.saveAppearance(themeMode: ThemeMode.dark), isFalse);

      fixture.offlineSettings = false;
      fixture.onSettingsPatch = (index, body) async {
        if (body['theme'] == 'LIGHT') return http.Response('{}', 503);
        return null;
      };
      final retry = state.retryAppearance();
      final failedOverride = state.saveSettings({'theme': 'LIGHT'});
      expect(await retry, isTrue);
      expect(await failedOverride, isFalse);

      var cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(state.themeMode, ThemeMode.dark);
      expect(cached['theme'], 'DARK');
      expect(cached['pending'], {'theme': 'DARK'});

      // Standalone failed override without a preceding retry also leaves DARK recoverable.
      expect(await state.saveSettings({'theme': 'LIGHT'}), isFalse);
      fixture.onSettingsPatch = null;
      expect(await state.retryAppearance(), isTrue);
      cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [
          fixture.settings['theme'],
          state.themeMode.name,
          cached['theme'],
          cached['pending'],
        ],
        ['DARK', 'dark', 'DARK', null],
      );

      // 2. Partial multi-field queued retry + single-field override drops only the overridden field.
      fixture.offlineSettings = true;
      expect(
        await state.saveAppearance(
          themeMode: ThemeMode.system,
          backgroundMotion: false,
        ),
        isFalse,
      );
      fixture.offlineSettings = false;
      final patchesBeforePartial = fixture.patchBodies.length;
      final partialRetry = state.retryAppearance();
      final partialOverride = state.saveSettings({'theme': 'LIGHT'});
      expect(await partialRetry, isTrue);
      expect(await partialOverride, isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [
          fixture.settings['theme'],
          state.themeMode.name,
          cached['theme'],
          fixture.settings['backgroundMotion'],
          state.backgroundMotion,
          cached['backgroundMotion'],
          cached['pending'],
        ],
        ['LIGHT', 'light', 'LIGHT', false, false, false, null],
      );
      expect(fixture.patchBodies.sublist(patchesBeforePartial), [
        {'backgroundMotion': false},
        {'theme': 'LIGHT'},
      ]);

      // 3. In-flight retry overlapped by saveSettings override: succeeds cleanly, and
      //    if the queued override fails after the in-flight retry committed, synced state holds.
      fixture.offlineSettings = true;
      expect(await state.saveAppearance(themeMode: ThemeMode.dark), isFalse);
      fixture.offlineSettings = false;

      final retryStarted = Completer<void>();
      final releaseRetry = Completer<void>();
      fixture.onSettingsPatch = (index, body) async {
        if (body['theme'] == 'DARK' && !retryStarted.isCompleted) {
          retryStarted.complete();
          await releaseRetry.future;
        }
        return null;
      };
      final inFlightRetry = state.retryAppearance();
      await retryStarted.future;
      final queuedOverride = state.saveSettings({'theme': 'LIGHT'});
      releaseRetry.complete();
      expect(await inFlightRetry, isTrue);
      expect(await queuedOverride, isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [
          fixture.settings['theme'],
          state.themeMode.name,
          cached['theme'],
          cached['pending'],
        ],
        ['LIGHT', 'light', 'LIGHT', null],
      );

      // Repeat with queued override failing after the in-flight retry already synced DARK.
      fixture.onSettingsPatch = null;
      fixture.offlineSettings = true;
      expect(await state.saveAppearance(themeMode: ThemeMode.dark), isFalse);
      fixture.offlineSettings = false;

      final retryStarted2 = Completer<void>();
      final releaseRetry2 = Completer<void>();
      fixture.onSettingsPatch = (index, body) async {
        if (body['theme'] == 'DARK' && !retryStarted2.isCompleted) {
          retryStarted2.complete();
          await releaseRetry2.future;
          return null;
        }
        if (body['theme'] == 'LIGHT') return http.Response('{}', 503);
        return null;
      };
      final inFlightRetry2 = state.retryAppearance();
      await retryStarted2.future;
      final failedQueuedOverride = state.saveSettings({'theme': 'LIGHT'});
      releaseRetry2.complete();
      expect(await inFlightRetry2, isTrue);
      expect(await failedQueuedOverride, isFalse);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      cached = await AppearanceService.loadAccountThemePrefsFor('user-a');
      expect(
        [
          fixture.settings['theme'],
          state.themeMode.name,
          cached['theme'],
          cached['pending'],
        ],
        ['DARK', 'dark', 'DARK', null],
      );
    });

    test('deterministic seeded permutations interleaving bootstrap, refresh, save, retry, queued same-field overrides, cache restore, and offline failures preserve per-step invariants', () async {
      const themeKeys = [
        'default',
        'sen-hong',
        'den-long',
        'ruong-bac-thang',
        'bien-xanh',
        'seasonal',
      ];
      const themeModes = ThemeMode.values;

      for (var seed = 1; seed <= 50; seed++) {
        SharedPreferences.setMockInitialValues({});
        await GuestPreferences.restore();

        final rng = math.Random(seed);
        final accountId = 'user-perm-$seed';
        final fixture = _ThemeUserFixture();
        fixture.settings = {
          ...fixture.settings,
          'themeKey': 'default',
          'theme': 'SYSTEM',
          'themeMode': 'SYSTEM',
          'backgroundMotion': true,
        };
        final state = AppState(service: fixture.service)
          ..bindAccount(accountId, asGuest: false);

        expect(await state.synchronize(), isTrue);

        var expectedThemeKey = state.themeKey;
        var expectedThemeMode = state.themeMode;
        var expectedMotion = state.backgroundMotion;
        var dirtyThemeKey = false;
        var dirtyThemeMode = false;
        var dirtyMotion = false;
        var keyOpSeq = 0;
        var modeOpSeq = 0;
        var motionOpSeq = 0;
        var committedKeySeq = 0;
        var committedModeSeq = 0;
        var committedMotionSeq = 0;

        final heldGets = <Completer<void>>[];
        final heldPatches = <Completer<void>>[];
        final inFlight = <Future<dynamic>>[];
        var holdNextGets = false;
        var holdNextPatches = false;

        fixture.onSettingsGet = (index) async {
          final serialized = ok(Map<String, dynamic>.from(fixture.settings));
          if (holdNextGets) {
            final gate = Completer<void>();
            heldGets.add(gate);
            await gate.future;
          }
          return serialized;
        };

        fixture.onSettingsPatch = (index, body) async {
          final sendKeySeq = committedKeySeq;
          final sendModeSeq = committedModeSeq;
          final sendMotionSeq = committedMotionSeq;
          if (holdNextPatches) {
            final gate = Completer<void>();
            heldPatches.add(gate);
            await gate.future;
          }
          if (!fixture.offlineSettings) {
            if (body.containsKey('themeKey') &&
                sendKeySeq == committedKeySeq &&
                body['themeKey'] == expectedThemeKey) {
              dirtyThemeKey = false;
            }
            if ((body.containsKey('theme') || body.containsKey('themeMode')) &&
                sendModeSeq == committedModeSeq &&
                (body['themeMode'] ?? body['theme']) ==
                    expectedThemeMode.name.toUpperCase()) {
              dirtyThemeMode = false;
            }
            if (body.containsKey('backgroundMotion') &&
                sendMotionSeq == committedMotionSeq &&
                body['backgroundMotion'] == expectedMotion) {
              dirtyMotion = false;
            }
          }
          return null;
        };

        Future<void> drainHeld() async {
          while (heldPatches.isNotEmpty || heldGets.isNotEmpty) {
            if (heldPatches.isNotEmpty &&
                (heldGets.isEmpty || rng.nextBool())) {
              final idx = rng.nextInt(heldPatches.length);
              final gate = heldPatches.removeAt(idx);
              if (!gate.isCompleted) gate.complete();
            } else if (heldGets.isNotEmpty) {
              final idx = rng.nextInt(heldGets.length);
              final gate = heldGets.removeAt(idx);
              if (!gate.isCompleted) gate.complete();
            }
            await Future<void>.delayed(Duration.zero);
          }
        }

        Future<void> settleAll() async {
          holdNextGets = false;
          holdNextPatches = false;
          await drainHeld();
          await Future.wait(List.of(inFlight));
          inFlight.clear();
          // Drain any auto-triggered background retries and serialized cache writes.
          for (var i = 0; i < 6; i++) {
            await drainHeld();
            await Future<void>.delayed(Duration.zero);
          }
        }

        void queueSaveAppearance({
          String? themeKey,
          ThemeMode? themeMode,
          bool? backgroundMotion,
        }) {
          if (themeKey != null) {
            expectedThemeKey = themeKey;
            committedKeySeq = ++keyOpSeq;
            dirtyThemeKey = true;
          }
          if (themeMode != null) {
            expectedThemeMode = themeMode;
            committedModeSeq = ++modeOpSeq;
            dirtyThemeMode = true;
          }
          if (backgroundMotion != null) {
            expectedMotion = backgroundMotion;
            committedMotionSeq = ++motionOpSeq;
            dirtyMotion = true;
          }
          inFlight.add(
            state.saveAppearance(
              themeKey: themeKey,
              themeMode: themeMode,
              backgroundMotion: backgroundMotion,
            ),
          );
        }

        void queueExplicitSaveField(int fieldIndex) {
          switch (fieldIndex) {
            case 0:
              final nextKey = themeKeys[rng.nextInt(themeKeys.length)];
              final opSeq = ++keyOpSeq;
              inFlight.add(
                state.saveSettings({'themeKey': nextKey}).then((okResult) {
                  if (okResult && opSeq > committedKeySeq) {
                    expectedThemeKey = nextKey;
                    committedKeySeq = opSeq;
                    dirtyThemeKey = false;
                  }
                }),
              );
            case 1:
              final nextMode = themeModes[rng.nextInt(themeModes.length)];
              final opSeq = ++modeOpSeq;
              inFlight.add(
                state
                    .saveSettings({'theme': nextMode.name.toUpperCase()})
                    .then((okResult) {
                      if (okResult && opSeq > committedModeSeq) {
                        expectedThemeMode = nextMode;
                        committedModeSeq = opSeq;
                        dirtyThemeMode = false;
                      }
                    }),
              );
            default:
              final nextMotion = rng.nextBool();
              final opSeq = ++motionOpSeq;
              inFlight.add(
                state
                    .saveSettings({'backgroundMotion': nextMotion})
                    .then((okResult) {
                      if (okResult && opSeq > committedMotionSeq) {
                        expectedMotion = nextMotion;
                        committedMotionSeq = opSeq;
                        dirtyMotion = false;
                      }
                    }),
              );
          }
        }

        Future<void> assertSettledInvariant(String label) async {
          final cached = await AppearanceService.loadAccountThemePrefsFor(
            accountId,
          );
          expect(state.themeKey, expectedThemeKey, reason: '$label live key');
          expect(
            state.themeMode,
            expectedThemeMode,
            reason: '$label live mode',
          );
          expect(
            state.backgroundMotion,
            expectedMotion,
            reason: '$label live motion',
          );
          expect(
            cached['themeKey'],
            expectedThemeKey,
            reason: '$label cache key',
          );
          expect(
            cached['theme'],
            expectedThemeMode.name.toUpperCase(),
            reason: '$label cache mode',
          );
          expect(
            cached['backgroundMotion'],
            expectedMotion,
            reason: '$label cache motion',
          );

          final expectedPending = <String, dynamic>{
            if (dirtyThemeKey) 'themeKey': expectedThemeKey,
            if (dirtyThemeMode) 'theme': expectedThemeMode.name.toUpperCase(),
            if (dirtyMotion) 'backgroundMotion': expectedMotion,
          };
          expect(
            cached['pending'],
            expectedPending.isEmpty ? isNull : expectedPending,
            reason: '$label pending == unsynced fields only',
          );

          if (!dirtyThemeKey) {
            expect(
              fixture.settings['themeKey'],
              expectedThemeKey,
              reason: '$label synced server key',
            );
          }
          if (!dirtyThemeMode) {
            expect(
              fixture.settings['theme'],
              expectedThemeMode.name.toUpperCase(),
              reason: '$label synced server mode',
            );
          }
          if (!dirtyMotion) {
            expect(
              fixture.settings['backgroundMotion'],
              expectedMotion,
              reason: '$label synced server motion',
            );
          }
        }

        final steps = 14 + rng.nextInt(5);
        for (var step = 0; step < steps; step++) {
          final action = rng.nextInt(12);
          switch (action) {
            case 0:
            case 1:
              final editKey = rng.nextBool();
              final editMode = rng.nextBool();
              final editMotion = rng.nextBool() || (!editKey && !editMode);
              queueSaveAppearance(
                themeKey: editKey
                    ? themeKeys[rng.nextInt(themeKeys.length)]
                    : null,
                themeMode: editMode
                    ? themeModes[rng.nextInt(themeModes.length)]
                    : null,
                backgroundMotion: editMotion ? rng.nextBool() : null,
              );
            case 2:
              holdNextGets = rng.nextBool();
              inFlight.add(state.synchronize());
            case 3:
              inFlight.add(state.retryAppearance());
            case 4:
              inFlight.add(
                state.saveSettings({'fontSize': 14 + rng.nextInt(9)}),
              );
            case 5:
              queueExplicitSaveField(rng.nextInt(3));
            case 6:
              // Toggle offline/online and hold flags.
              fixture.offlineSettings = rng.nextBool();
              fixture.offlineBootstrap = rng.nextInt(4) == 0;
              holdNextPatches = rng.nextBool();
            case 7:
              inFlight.add(state.restoreAppearance());
            case 8:
              // Queued retry followed immediately (no yield) by same-field explicit override (R5 pattern).
              fixture.offlineSettings = rng.nextInt(4) == 0;
              fixture.offlineBootstrap = false;
              inFlight.add(state.retryAppearance());
              queueExplicitSaveField(rng.nextInt(3));
            case 9:
              // Queued retry followed immediately (no yield) by same-field saveAppearance override.
              fixture.offlineSettings = rng.nextInt(3) == 0;
              fixture.offlineBootstrap = false;
              inFlight.add(state.retryAppearance());
              final targetField = rng.nextInt(3);
              queueSaveAppearance(
                themeKey: targetField == 0
                    ? themeKeys[rng.nextInt(themeKeys.length)]
                    : null,
                themeMode: targetField == 1
                    ? themeModes[rng.nextInt(themeModes.length)]
                    : null,
                backgroundMotion: targetField == 2 ? rng.nextBool() : null,
              );
            case 10:
              // Same-field saveAppearance + saveSettings (or reversed) without yielding.
              final targetField = rng.nextInt(3);
              if (rng.nextBool()) {
                queueSaveAppearance(
                  themeKey: targetField == 0
                      ? themeKeys[rng.nextInt(themeKeys.length)]
                      : null,
                  themeMode: targetField == 1
                      ? themeModes[rng.nextInt(themeModes.length)]
                      : null,
                  backgroundMotion: targetField == 2 ? rng.nextBool() : null,
                );
                queueExplicitSaveField(targetField);
              } else {
                queueExplicitSaveField(targetField);
                queueSaveAppearance(
                  themeKey: targetField == 0
                      ? themeKeys[rng.nextInt(themeKeys.length)]
                      : null,
                  themeMode: targetField == 1
                      ? themeModes[rng.nextInt(themeModes.length)]
                      : null,
                  backgroundMotion: targetField == 2 ? rng.nextBool() : null,
                );
              }
            case 11:
              // Two back-to-back same-field explicit saves + optional held bootstrap GET without yielding.
              final targetField = rng.nextInt(3);
              if (rng.nextBool()) {
                holdNextGets = true;
                inFlight.add(state.synchronize());
              }
              queueExplicitSaveField(targetField);
              queueExplicitSaveField(targetField);
          }

          await settleAll();
          await assertSettledInvariant('seed=$seed step=$step action=$action');
        }

        // Checkpoint 2 (every 4th seed): cold offline restart restores exact last choices.
        if (seed % 4 == 0) {
          final offlineFixture = _ThemeUserFixture()..offlineBootstrap = true;
          final restarted = AppState(service: offlineFixture.service);
          await restarted.restoreAppearance();
          restarted.bindAccount(accountId, asGuest: false);
          expect(await restarted.synchronize(), isFalse);
          expect(
            restarted.themeKey,
            expectedThemeKey,
            reason: 'seed=$seed restart themeKey',
          );
          expect(
            restarted.themeMode,
            expectedThemeMode,
            reason: 'seed=$seed restart themeMode',
          );
          expect(
            restarted.backgroundMotion,
            expectedMotion,
            reason: 'seed=$seed restart backgroundMotion',
          );
          restarted.dispose();
          offlineFixture.api.dispose();
        }

        // Checkpoint 3: reconnect, flush pending edits, and synchronize — memory, cache, and server all converge.
        fixture.offlineSettings = false;
        fixture.offlineBootstrap = false;
        fixture.onSettingsGet = null;
        fixture.onSettingsPatch = null;
        expect(await state.retryAppearance(), isTrue);
        expect(await state.synchronize(), isTrue);
        await Future<void>.delayed(Duration.zero);
        dirtyThemeKey = false;
        dirtyThemeMode = false;
        dirtyMotion = false;
        await assertSettledInvariant('seed=$seed final');

        state.dispose();
        fixture.api.dispose();
      }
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

    testWidgets('background motion switch groups accessible name and disabled state under OS reduce-motion', (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final state = AppState()
          ..themeKey = 'sen-hong'
          ..backgroundMotion = true;
        addTearDown(state.dispose);

        Future<void> pumpSheet({required bool disableAnimations}) async {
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
                  data: MediaQueryData(
                    size: const Size(390, 844),
                    disableAnimations: disableAnimations,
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
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 50));
        }

        // Active (enabled) switch exposes merged label + enabled/toggled semantics
        await pumpSheet(disableAnimations: false);
        await tester.ensureVisible(
          find.byKey(const ValueKey('theme-picker-motion')),
        );
        await tester.pump();
        final enabledTile = tester.widget<SwitchListTile>(
          find.byKey(const ValueKey('theme-picker-motion-switch')),
        );
        expect(enabledTile.value, isTrue);
        expect(enabledTile.onChanged, isNotNull);
        final enabledNode = tester.getSemantics(
          find.byKey(const ValueKey('theme-picker-motion-switch')),
        );
        expect(enabledNode.label, contains('Chuyển động nền'));
        expect(
          enabledNode.label,
          contains('Họa tiết nền chuyển động nhẹ theo chủ đề.'),
        );
        expect(
          enabledNode,
          matchesSemantics(
            label:
                'Chuyển động nền\nHọa tiết nền chuyển động nhẹ theo chủ đề.',
            hasToggledState: true,
            isToggled: true,
            hasSelectedState: true,
            hasEnabledState: true,
            isEnabled: true,
            hasTapAction: true,
            hasFocusAction: true,
            isFocusable: true,
          ),
        );

        // OS reduce-motion disables switch and merges disabled state + explanation
        await pumpSheet(disableAnimations: true);
        await tester.ensureVisible(
          find.byKey(const ValueKey('theme-picker-motion')),
        );
        await tester.pump();
        final disabledTile = tester.widget<SwitchListTile>(
          find.byKey(const ValueKey('theme-picker-motion-switch')),
        );
        expect(disabledTile.value, isFalse);
        expect(disabledTile.onChanged, isNull);
        expect(
          tester.getSemantics(
            find.byKey(const ValueKey('theme-picker-motion-switch')),
          ),
          matchesSemantics(
            label:
                'Chuyển động nền\nĐang tắt theo cài đặt giảm chuyển động của thiết bị.',
            hasToggledState: true,
            isToggled: false,
            hasSelectedState: true,
            hasEnabledState: true,
            isEnabled: false,
          ),
        );
        expect(tester.takeException(), isNull);
      } finally {
        semantics.dispose();
      }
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
      List<({String path, Map<String, dynamic> body})>? themePatches,
      List<Map<String, dynamic>>? themesPayload,
    }) => AdminWorkspaceService(
      apiClient: ApiClient(
        client: MockClient((request) async {
          final path = request.url.path;
          if (path.endsWith('/admin/stats') && request.method == 'GET') {
            return ok({
              'users': {'total': 10},
              'sessions': {'active': 2},
              'content': {'total': 50, 'published': 40, 'pendingReview': 3},
            });
          }
          if (path.endsWith('/admin/themes') && request.method == 'GET') {
            return ok(
              themesPayload ?? builtInThemes.map((t) => t.toJson()).toList(),
            );
          }
          if (path.contains('/admin/themes/') && request.method == 'PATCH') {
            final body = Map<String, dynamic>.from(
              jsonDecode(request.body) as Map,
            );
            themePatches?.add((path: path, body: body));
            return ok(body);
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

    testWidgets('admin rename PATCH omits unchanged palette and unrelated colour edit preserves backend dark primaryContrast #0B1228', (tester) async {
      tester.view.physicalSize = const Size(412, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final seeded = builtInThemes.map((t) => t.toJson()).toList();
      // Backend seed dark primaryContrast is #0B1228 (theme-seed.service.ts:21).
      final senPalette = Map<String, dynamic>.from(seeded[1]['palette'] as Map);
      final senDark = Map<String, dynamic>.from(senPalette['dark'] as Map)
        ..['primaryContrast'] = '#0B1228';
      senPalette['dark'] = senDark;
      seeded[1] = {...seeded[1], 'palette': senPalette};

      final themePatches = <({String path, Map<String, dynamic> body})>[];
      final adminAuth = AuthProvider(
        authService: FakeAuthService(
          restoredUser: testUser(role: UserRole.admin),
        ),
      );
      await adminAuth.initialize();
      addTearDown(adminAuth.dispose);

      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: '/admin/themes',
          state: AppState(),
          auth: adminAuth,
          adminService: makeAdminService(
            themePatches: themePatches,
            themesPayload: seeded,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // 1) Name-only edit must omit palette completely from PATCH
      final editBtn = find.byKey(const ValueKey('admin-theme-edit-sen-hong'));
      await tester.ensureVisible(editBtn);
      await tester.tap(editBtn);
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('admin-theme-field-name')),
        'Sen hồng mới',
      );
      await tester.ensureVisible(
        find.byKey(const ValueKey('admin-theme-submit')),
      );
      await tester.tap(find.byKey(const ValueKey('admin-theme-submit')));
      await tester.pumpAndSettle();

      expect(themePatches, hasLength(1));
      expect(themePatches.first.path, endsWith('/admin/themes/sen-hong'));
      expect(themePatches.first.body, {'name': 'Sen hồng mới'});
      expect(themePatches.first.body.containsKey('palette'), isFalse);
      await dismissTestToasts(tester);

      // 2) Changing an unrelated colour (light accent) preserves dark primaryContrast #0B1228
      await tester.ensureVisible(editBtn);
      await tester.tap(editBtn);
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('admin-theme-light-accent')),
        '#0F766E',
      );
      await tester.ensureVisible(
        find.byKey(const ValueKey('admin-theme-submit')),
      );
      await tester.tap(find.byKey(const ValueKey('admin-theme-submit')));
      await tester.pumpAndSettle();

      expect(themePatches, hasLength(2));
      final second = themePatches[1].body;
      expect(second.keys, ['palette']);
      final patchedDark =
          (second['palette'] as Map)['dark'] as Map<String, dynamic>;
      expect(patchedDark['primaryContrast'], '#0B1228');
      await dismissTestToasts(tester);
    });

    testWidgets('English locale renders localized admin themes navigation, screen, delete dialog, and editor form', (tester) async {
      tester.view.physicalSize = const Size(412, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final adminAuth = AuthProvider(
        authService: FakeAuthService(
          restoredUser: testUser(role: UserRole.admin),
        ),
      );
      await adminAuth.initialize();
      addTearDown(adminAuth.dispose);

      final enState = AppState()..locale = const Locale('en');
      addTearDown(enState.dispose);

      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'admin',
          state: enState,
          auth: adminAuth,
          adminService: makeAdminService(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(AdminDashboardScreen), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Themes'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      expect(find.text('Themes'), findsOneWidget);
      expect(
        find.text('Themes, palettes, and seasonal schedule'),
        findsOneWidget,
      );
      expect(find.text('Chủ đề, bảng màu và lịch theo mùa'), findsNothing);

      // Open AdminThemesScreen from dashboard
      await tester.tap(find.text('Themes'));
      await tester.pumpAndSettle();

      expect(find.byType(AdminThemesScreen), findsOneWidget);
      expect(find.text('Manage themes'), findsOneWidget);
      expect(find.text('Seasonal theme'), findsOneWidget);
      expect(find.text('Enable seasonal themes'), findsOneWidget);
      expect(find.text('Active seasonal theme'), findsOneWidget);
      expect(find.text('Save seasonal settings'), findsOneWidget);
      expect(find.text('Theme list (${builtInThemes.length})'), findsOneWidget);
      expect(find.byTooltip('Add theme'), findsOneWidget);
      expect(find.text('Lưu cài đặt theo mùa'), findsNothing);

      // Delete dialog is localized in English
      final deleteBtn = find.byKey(
        const ValueKey('admin-theme-delete-sen-hong'),
      );
      await tester.ensureVisible(deleteBtn);
      await tester.tap(deleteBtn);
      await tester.pumpAndSettle();
      expect(find.text('Delete theme?'), findsOneWidget);
      expect(find.text('Cancel'), findsOneWidget);
      expect(find.text('Xóa chủ đề giao diện?'), findsNothing);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();

      // Editor sheet is localized in English
      final editBtn = find.byKey(const ValueKey('admin-theme-edit-sen-hong'));
      await tester.ensureVisible(editBtn);
      await tester.pumpAndSettle();
      await tester.tap(editBtn);
      await tester.pumpAndSettle();
      expect(find.text('Edit theme: Sen hồng'), findsOneWidget);
      expect(find.text('Theme name'), findsOneWidget);
      expect(find.text('Short tagline'), findsOneWidget);
      expect(find.text('Light palette (Hex)'), findsOneWidget);
      expect(find.text('Dark palette (Hex)'), findsOneWidget);
      expect(find.text('Save'), findsOneWidget);
      expect(find.text('Cancel'), findsOneWidget);
      expect(find.text('Tên chủ đề'), findsNothing);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
    });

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

  group('Wave 2 THEMEMOREUI: 8 new themes, tinted neutrals, hero band, motifs, and cover picker', () {
    test('builtInThemes registers all 17 themes (8 new keys in order 9..16) with tinted neutrals and bundled SVGs', () {
      expect(bundledThemeArtworkKeys, hasLength(17));
      expect(
        bundledThemeArtworkKeys.sublist(9),
        equals([
          'trang-ram',
          'ca-phe',
          'rung-tre',
          'bang-lang',
          'dieu-giay',
          'vinh-da',
          'dem-sao',
          'hoa-mai',
        ]),
      );
      expect(builtInThemes, hasLength(17));
      expect(builtInAppearanceConfig.enabledStandardThemes, hasLength(12));

      for (var i = 0; i < 8; i++) {
        final item = builtInThemes[9 + i];
        expect(item.order, 9 + i);
        expect(item.kind, 'STANDARD');
      }

      for (final item in builtInThemes) {
        final artPath = themeArtworkAsset(item.artworkKey);
        expect(artPath, isNotNull, reason: '${item.key} artwork asset registered');
        final artFile = File(artPath!);
        expect(artFile.existsSync(), isTrue, reason: '$artPath exists');
        expect(artFile.lengthSync(), lessThan(60 * 1024));

        if (!item.isDefault) {
          final motifPath = themeMotifAsset(item.motif);
          expect(motifPath, isNotNull, reason: '${item.key} motif asset registered');
          final motifFile = File(motifPath!);
          expect(motifFile.existsSync(), isTrue, reason: '$motifPath exists');
          expect(motifFile.lengthSync(), lessThan(60 * 1024));
          expect(
            item.palette.dark.background,
            isNot(equals(builtInDefaultTheme.palette.dark.background)),
            reason: '${item.key} dark background must be hue-tinted',
          );
          expect(
            item.palette.light.background,
            isNot(equals(builtInDefaultTheme.palette.light.background)),
            reason: '${item.key} light background must be hue-tinted',
          );
        }
      }
    });

    testWidgets('ThemeHeroBanner renders artwork normally and hides artwork in OS high-contrast mode', (tester) async {
      Widget buildBanner({required bool highContrast}) => MaterialApp(
        theme: makeTheme(
          dark: true,
          activeTheme: builtInThemeByKey('trang-ram'),
        ),
        home: MediaQuery(
          data: MediaQueryData(
            size: const Size(390, 844),
            highContrast: highContrast,
          ),
          child: const Scaffold(
            body: ThemeHeroBanner(
              key: ValueKey('test-hero'),
              child: Text('Xin chào SignVoice'),
            ),
          ),
        ),
      );

      await tester.pumpWidget(buildBanner(highContrast: false));
      await tester.pump();
      expect(find.byKey(const ValueKey('theme-hero-artwork')), findsOneWidget);
      expect(find.text('Xin chào SignVoice'), findsOneWidget);

      await tester.pumpWidget(buildBanner(highContrast: true));
      await tester.pump();
      expect(find.byKey(const ValueKey('theme-hero-artwork')), findsNothing);
      expect(find.text('Xin chào SignVoice'), findsOneWidget);
    });

    testWidgets('ThemeMotifBackdrop stays visible statically when motion is off and hides in high-contrast', (tester) async {
      Widget buildMotif({
        required bool enabled,
        bool highContrast = false,
      }) => MaterialApp(
        theme: makeTheme(
          dark: false,
          activeTheme: builtInThemeByKey('hoa-mai'),
        ),
        home: MediaQuery(
          data: MediaQueryData(
            size: const Size(390, 844),
            highContrast: highContrast,
          ),
          child: Scaffold(
            body: ThemeMotifBackdrop(
              enabled: enabled,
              child: const Text('Nội dung'),
            ),
          ),
        ),
      );

      await tester.pumpWidget(buildMotif(enabled: false));
      await tester.pump();
      expect(
        find.descendant(
          of: find.byType(ThemeMotifBackdrop),
          matching: find.byType(CustomPaint),
        ),
        findsOneWidget,
      );

      await tester.pumpWidget(buildMotif(enabled: true, highContrast: true));
      await tester.pump();
      expect(
        find.descendant(
          of: find.byType(ThemeMotifBackdrop),
          matching: find.byType(CustomPaint),
        ),
        findsNothing,
      );
    });

    testWidgets('ThemePickerSheet displays all 12 standard cover cards including the 8 new themes and selects one', (tester) async {
      final state = AppState();
      addTearDown(state.dispose);

      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            locale: const Locale('vi'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(dark: false, activeTheme: state.resolvedTheme()),
            home: const MediaQuery(
              data: MediaQueryData(size: Size(420, 900)),
              child: Scaffold(body: ThemePickerSheet()),
            ),
          ),
        ),
      );
      await tester.pump();

      final hoaMaiCard = find.byKey(const ValueKey('theme-option-hoa-mai'));
      await tester.ensureVisible(hoaMaiCard);
      await tester.pump();
      expect(find.text('Hoa mai'), findsOneWidget);
      expect(find.text('12'), findsOneWidget);

      await tester.tap(hoaMaiCard);
      await tester.pump();
      expect(state.themeKey, 'hoa-mai');
      expect(state.resolvedTheme().key, 'hoa-mai');
    });

    testWidgets('Primary FilledButton uses theme gradient while FilledButton.tonal keeps tonal surface', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(
            dark: false,
            activeTheme: builtInThemeByKey('sen-hong'),
          ),
          home: Scaffold(
            body: Column(
              children: [
                FilledButton(
                  key: const ValueKey('primary-btn'),
                  onPressed: () {},
                  child: const Text('Chính'),
                ),
                FilledButton.tonal(
                  key: const ValueKey('tonal-btn'),
                  onPressed: () {},
                  child: const Text('Lọc'),
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pump();

      expect(
        find.descendant(
          of: find.byKey(const ValueKey('primary-btn')),
          matching: find.byType(Ink),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('tonal-btn')),
          matching: find.byType(Ink),
        ),
        findsNothing,
      );
    });

    testWidgets('THEMEMOREUIFIX1 B1: custom primary gradient falls back to solid primary when any stop fails AA', (tester) async {
      // 1. All 17 built-in themes pass full-gradient sampling in light and dark
      for (final item in builtInThemes) {
        for (final dark in [false, true]) {
          final tokens = dark ? item.palette.dark : item.palette.light;
          expect(
            minGradientContrastRatio(
              tokens.primary,
              tokens.accent,
              tokens.primaryContrast,
            ),
            greaterThanOrEqualTo(kPrimaryGradientMinContrast),
            reason:
                '${item.key} dark=$dark gradient stops must meet WCAG AA with safety margin',
          );
          final ext = makeTheme(
            dark: dark,
            activeTheme: item,
          ).extension<SignVoiceThemeExtension>()!;
          expect(ext.hasSafePrimaryGradient, isTrue);
          expect(ext.gradientEnd, tokens.accent);
        }
      }

      // 2. Reviewer's valid custom palette case: #0f766e primary + white label + white accent
      final whiteAccentTheme = AppThemeItem(
        key: 'custom-white-accent',
        name: 'Custom White Accent',
        tagline: 'Test',
        order: 99,
        enabled: true,
        kind: 'STANDARD',
        artworkKey: 'default',
        motif: 'none',
        palette: ThemePaletteSet(
          light: ThemePaletteTokens(
            primary: const Color(0xFF0F766E),
            primaryContrast: Colors.white,
            accent: Colors.white,
            surface: builtInDefaultTheme.palette.light.surface,
            surfaceAlt: builtInDefaultTheme.palette.light.surfaceAlt,
            background: builtInDefaultTheme.palette.light.background,
            text: builtInDefaultTheme.palette.light.text,
            mutedText: builtInDefaultTheme.palette.light.mutedText,
            border: builtInDefaultTheme.palette.light.border,
          ),
          dark: builtInDefaultTheme.palette.dark,
        ),
      );
      expect(whiteAccentTheme.palette.light.meetsWcagAA, isTrue);
      final lightTheme = makeTheme(dark: false, activeTheme: whiteAccentTheme);
      final lightExt = lightTheme.extension<SignVoiceThemeExtension>()!;
      expect(lightExt.hasSafePrimaryGradient, isFalse);
      expect(lightExt.gradientEnd, const Color(0xFF0F766E));
      expect(
        lightExt.primaryGradient.colors,
        const [Color(0xFF0F766E), Color(0xFF0F766E)],
      );

      // Rendered FilledButton omits gradient Ink and stays solid validated primary
      await tester.pumpWidget(
        MaterialApp(
          theme: lightTheme,
          home: Scaffold(
            body: FilledButton(
              key: const ValueKey('unsafe-grad-btn'),
              onPressed: () {},
              child: const Text('Nút chính'),
            ),
          ),
        ),
      );
      await tester.pump();
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('unsafe-grad-btn')),
          matching: find.byType(Ink),
        ),
        findsNothing,
      );

      // 3. Mid-gradient sRGB convexity dip: endpoints pass >= 4.5:1 against dark #0B1228
      //    but midpoint (#734D73) drops to ~2.7:1 (< 4.5:1) -> must fall back to solid primary.
      const endpointA = Color(0xFF009A00);
      const endpointB = Color(0xFFE600E6);
      const darkLabel = Color(0xFF0B1228);
      expect(contrastRatio(darkLabel, endpointA), greaterThanOrEqualTo(4.5));
      expect(contrastRatio(darkLabel, endpointB), greaterThanOrEqualTo(4.5));
      expect(
        minGradientContrastRatio(endpointA, endpointB, darkLabel),
        lessThan(4.5),
      );
      final midDipTheme = AppThemeItem(
        key: 'custom-mid-dip',
        name: 'Custom Mid Dip',
        tagline: 'Test',
        order: 100,
        enabled: true,
        kind: 'STANDARD',
        artworkKey: 'default',
        motif: 'none',
        palette: ThemePaletteSet(
          light: builtInDefaultTheme.palette.light,
          dark: ThemePaletteTokens(
            primary: endpointA,
            primaryContrast: darkLabel,
            accent: endpointB,
            surface: builtInDefaultTheme.palette.dark.surface,
            surfaceAlt: builtInDefaultTheme.palette.dark.surfaceAlt,
            background: builtInDefaultTheme.palette.dark.background,
            text: builtInDefaultTheme.palette.dark.text,
            mutedText: builtInDefaultTheme.palette.dark.mutedText,
            border: builtInDefaultTheme.palette.dark.border,
          ),
        ),
      );
      final dipExt = makeTheme(
        dark: true,
        activeTheme: midDipTheme,
      ).extension<SignVoiceThemeExtension>()!;
      expect(dipExt.hasSafePrimaryGradient, isFalse);
      expect(dipExt.gradientEnd, endpointA);
      expect(dipExt.primaryGradient.colors, const [endpointA, endpointA]);

      // 4. THEMEMOREUIFIX2 B1 R2 regression: reviewer's exact narrow-dip dark palette
      //    (#00C3DB -> #FF24D0 on #0B1228 passes 17-point sampling at 4.5029
      //    but dips to 4.4845 at 41/64 -> must fall back to solid validated primary).
      const reviewerR2Dark = ThemePaletteTokens(
        primary: Color(0xFF00C3DB),
        primaryContrast: Color(0xFF0B1228),
        accent: Color(0xFFFF24D0),
        surface: Color(0xFF101010),
        surfaceAlt: Color(0xFF202020),
        background: Color(0xFF000000),
        text: Color(0xFFFFFFFF),
        mutedText: Color(0xFFDDDDDD),
        border: Color(0xFF888888),
      );
      expect(reviewerR2Dark.meetsWcagAA, isTrue);
      expect(kPrimaryGradientSampleSteps, greaterThanOrEqualTo(64));
      expect(kPrimaryGradientMinContrast, 4.7);
      expect(
        minGradientContrastRatio(
          reviewerR2Dark.primary,
          reviewerR2Dark.accent,
          reviewerR2Dark.primaryContrast,
        ),
        lessThan(4.5),
      );
      expect(
        isPrimaryGradientSafe(
          primary: reviewerR2Dark.primary,
          accent: reviewerR2Dark.accent,
          label: reviewerR2Dark.primaryContrast,
        ),
        isFalse,
      );
      final reviewerR2Theme = AppThemeItem(
        key: 'custom-r2-narrow-dip',
        name: 'Custom R2 Narrow Dip',
        tagline: 'Test',
        order: 101,
        enabled: true,
        kind: 'STANDARD',
        artworkKey: 'default',
        motif: 'none',
        palette: ThemePaletteSet(
          light: builtInDefaultTheme.palette.light,
          dark: reviewerR2Dark,
        ),
      );
      final r2DarkTheme = makeTheme(dark: true, activeTheme: reviewerR2Theme);
      final r2Ext = r2DarkTheme.extension<SignVoiceThemeExtension>()!;
      expect(r2Ext.hasSafePrimaryGradient, isFalse);
      expect(r2Ext.gradientEnd, const Color(0xFF00C3DB));
      expect(
        r2Ext.primaryGradient.colors,
        const [Color(0xFF00C3DB), Color(0xFF00C3DB)],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: r2DarkTheme,
          home: Scaffold(
            body: FilledButton(
              key: const ValueKey('r2-narrow-dip-btn'),
              onPressed: () {},
              child: const Text('Tiếp tục'),
            ),
          ),
        ),
      );
      await tester.pump();
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('r2-narrow-dip-btn')),
          matching: find.byType(Ink),
        ),
        findsNothing,
      );

      // 5. Seeded property-style test: any accepted gradient has dense-sampled
      //    (512 intervals, both 8-bit rounded and unrounded Color.lerp) min >= 4.5.
      final rng = math.Random(0x51A0CAFE);
      Color randRgb() =>
          Color.fromARGB(255, rng.nextInt(256), rng.nextInt(256), rng.nextInt(256));
      var acceptedCount = 0;
      for (var i = 0; i < 2000; i++) {
        final primary = randRgb();
        final accent = randRgb();
        final label = i.isEven
            ? randRgb()
            : (i % 4 == 1
                  ? Color.fromARGB(
                      255,
                      rng.nextInt(29),
                      rng.nextInt(29),
                      rng.nextInt(37),
                    )
                  : Color.fromARGB(
                      255,
                      224 + rng.nextInt(32),
                      224 + rng.nextInt(32),
                      224 + rng.nextInt(32),
                    ));
        if (!isPrimaryGradientSafe(
          primary: primary,
          accent: accent,
          label: label,
        )) {
          continue;
        }
        acceptedCount++;
        expect(
          minGradientContrastRatio(primary, accent, label, steps: 512),
          greaterThanOrEqualTo(4.5),
          reason:
              'Accepted gradient $primary -> $accent on $label dropped below 4.5 (rounded 512)',
        );
        var minUnrounded = double.infinity;
        for (var s = 0; s <= 512; s++) {
          final ratio = contrastRatio(label, Color.lerp(primary, accent, s / 512)!);
          if (ratio < minUnrounded) minUnrounded = ratio;
        }
        expect(
          minUnrounded,
          greaterThanOrEqualTo(4.5),
          reason:
              'Accepted gradient $primary -> $accent on $label dropped below 4.5 (unrounded 512)',
        );
      }
      expect(acceptedCount, greaterThanOrEqualTo(100));
    });

    testWidgets('THEMEMOREUIFIX1 (a)(b)+motion: ThemeHeroBanner fits focal art cleanly across all 17 themes at narrow and wide widths and ThemeMotifBackdrop avoids AnimatedBuilder', (tester) async {
      // Every one of the 17 built-in themes has a matching hero backdrop gradient
      // and renders SvgPicture with BoxFit.contain (zero focal cropping) at both
      // narrow (360dp) and wide (1200dp) layouts.
      for (final item in builtInThemes) {
        final gradient = themeHeroBackdropGradient(item.artworkKey);
        expect(gradient.colors.length, greaterThanOrEqualTo(3));
      }

      for (final width in [360.0, 1200.0]) {
        await tester.pumpWidget(
          MaterialApp(
            theme: makeTheme(
              dark: true,
              activeTheme: builtInThemeByKey('trang-ram'),
            ),
            home: MediaQuery(
              data: MediaQueryData(size: Size(width, 800)),
              child: const Scaffold(
                body: SizedBox(
                  width: double.infinity,
                  child: ThemeHeroBanner(child: Text('Xin chào')),
                ),
              ),
            ),
          ),
        );
        await tester.pump();
        final svgFinder = find.descendant(
          of: find.byKey(const ValueKey('theme-hero-artwork')),
          matching: find.byType(SvgPicture),
        );
        expect(svgFinder, findsOneWidget);
        final svgWidget = tester.widget<SvgPicture>(svgFinder);
        expect(svgWidget.fit, BoxFit.contain);
      }

      // ThemeMotifBackdrop animates via CustomPainter(repaint: animation),
      // never wrapping CustomPaint in an AnimatedBuilder that rebuilds per tick.
      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(
            dark: true,
            activeTheme: builtInThemeByKey('trang-ram'),
          ),
          home: const MediaQuery(
            data: MediaQueryData(disableAnimations: false, highContrast: false),
            child: ThemeMotifBackdrop(
              enabled: true,
              child: Scaffold(body: Text('Nội dung')),
            ),
          ),
        ),
      );
      await tester.pump();
      expect(
        find.descendant(
          of: find.byType(ThemeMotifBackdrop),
          matching: find.byType(AnimatedBuilder),
        ),
        findsNothing,
      );
      expect(
        find.descendant(
          of: find.byType(ThemeMotifBackdrop),
          matching: find.byType(CustomPaint),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byType(ThemeMotifBackdrop),
          matching: find.byType(ShaderMask),
        ),
        findsOneWidget,
      );
    });
  });
}
