import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/app_theme_models.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/home/communication_hub.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/features/speech/speech_screens.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

const _captureScreenshots = bool.fromEnvironment('HOMEUI_SCREENSHOTS');
const _screenshotDir = String.fromEnvironment('HOMEUI_SCREENSHOT_DIR');

Future<void> _loadFonts() async {
  final sdkRoot = Directory(Platform.resolvedExecutable).parent.parent.parent.parent.path;
  final candidates = <String>[
    if (Platform.environment['FLUTTER_ROOT'] case final root?)
      '$root/bin/cache/artifacts/material_fonts',
    '$sdkRoot/bin/cache/artifacts/material_fonts',
  ];
  String? fontsDir;
  for (final dir in candidates) {
    if (File('$dir/roboto-regular.ttf').existsSync()) {
      fontsDir = dir;
      break;
    }
  }
  final segoeRegular = File(r'C:\Windows\Fonts\segoeui.ttf');
  final segoeBold = File(r'C:\Windows\Fonts\segoeuib.ttf');
  final uiFonts = <Uint8List>[
    if (segoeRegular.existsSync()) segoeRegular.readAsBytesSync(),
    if (segoeBold.existsSync()) segoeBold.readAsBytesSync(),
    if (fontsDir != null)
      for (final f in ['roboto-regular.ttf', 'roboto-medium.ttf', 'roboto-bold.ttf'])
        if (File('$fontsDir/$f').existsSync())
          File('$fontsDir/$f').readAsBytesSync(),
  ];
  if (uiFonts.isNotEmpty) {
    for (final family in ['Roboto', 'Ahem', 'FlutterTest', 'Segoe UI']) {
      final loader = FontLoader(family);
      for (final bytes in uiFonts) {
        loader.addFont(Future.value(ByteData.sublistView(bytes)));
      }
      await loader.load();
    }
  }
  if (fontsDir != null) {
    final iconsFile = File('$fontsDir/materialicons-regular.otf');
    if (iconsFile.existsSync()) {
      final iconLoader = FontLoader('MaterialIcons');
      iconLoader.addFont(
        Future.value(ByteData.sublistView(iconsFile.readAsBytesSync())),
      );
      await iconLoader.load();
    }
  }
}

class _HeroMetricLearningService extends DemoLearningService {
  @override
  Future<LearningRecord> insights({int days = 7, int page = 1}) async => {
    'today': {'newWords': 3, 'reviewed': 5},
    'goals': {'newWords': 5, 'reviewWords': 10},
    'retention': {
      'weekly': {'done': 18, 'target': 25, 'unit': 'words'},
      'streak': {'days': 5, 'studiedToday': true, 'canExtendToday': false},
    },
  };
}

Future<void> _saveShot(
  WidgetTester tester,
  GlobalKey key,
  String name,
) async {
  await tester.runAsync(() async {
    final render =
        key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final outDir = _screenshotDir.isNotEmpty
        ? _screenshotDir
        : Platform.environment['HOMEUI_SCREENSHOT_DIR'] ??
            '${Directory.systemTemp.path}/signvoice-homeui-screenshots';
    final file = File('$outDir/homeui-$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(() async {
    if (_captureScreenshots) {
      await _loadFonts();
    }
  });

  test(
    'HOMEUI contrast audit: communication buttons, icon pills, and speech mic dock meet WCAG AA >= 4.5:1 across all 17 themes light and dark',
    () {
      for (final item in builtInThemes) {
        for (final dark in [false, true]) {
          final theme = makeTheme(dark: dark, activeTheme: item);
          final scheme = theme.colorScheme;
          final ext = theme.extension<SignVoiceThemeExtension>()!;
          final tag = '${item.key} dark=$dark';

          // Sign -> Voice button: solid primary or safe primary gradient with onPrimary.
          expect(
            contrastRatio(scheme.onPrimary, scheme.primary),
            greaterThanOrEqualTo(4.5),
            reason: '$tag sign->voice solid contrast',
          );
          if (ext.hasSafePrimaryGradient) {
            expect(
              minGradientContrastRatio(
                ext.tokens.primary,
                ext.gradientEnd,
                scheme.onPrimary,
              ),
              greaterThanOrEqualTo(4.5),
              reason: '$tag sign->voice gradient contrast',
            );
          }

          // Voice -> Sign button: secondary with onSecondary.
          expect(
            contrastRatio(scheme.onSecondary, scheme.secondary),
            greaterThanOrEqualTo(4.5),
            reason: '$tag voice->sign secondary contrast',
          );

          // Icon & arrow pill contrast inside both buttons.
          for (final (label, bg, fg) in [
            ('sign->voice', scheme.primary, scheme.onPrimary),
            ('voice->sign', scheme.secondary, scheme.onSecondary),
          ]) {
            final pillOverlay = fg.computeLuminance() > 0.5
                ? Colors.black.withValues(alpha: 0.16)
                : Colors.white.withValues(alpha: 0.24);
            final blendedPill = Color.alphaBlend(pillOverlay, bg);
            expect(
              contrastRatio(fg, blendedPill),
              greaterThanOrEqualTo(4.5),
              reason: '$tag $label icon pill contrast',
            );
          }

          // Speech mic dock surface with onSurface text.
          final micPanelBg =
              Color.lerp(scheme.surface, scheme.secondary, dark ? 0.14 : 0.08)!;
          expect(
            contrastRatio(scheme.onSurface, micPanelBg),
            greaterThanOrEqualTo(4.5),
            reason: '$tag speech-mic-panel onSurface contrast',
          );
        }
      }
    },
  );

  testWidgets(
    'HOMEUI Home hero shows avatar initial, greeting, single-line name, sub-line, keeps Giao tiếp above fold at 390x844, and uses theme colours',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final user = testUser(role: UserRole.admin);
      SharedPreferences.setMockInitialValues({
        firstRunKey(user.id): 'done',
        'signvoice-locale': 'vi',
      });
      final auth = AuthProvider(authService: FakeAuthService(restoredUser: user));
      await auth.initialize();
      final hoaMai = builtInThemeByKey('hoa-mai')!;
      final state = AppState()
        ..bindAccount(user.id, asGuest: false)
        ..themeMode = ThemeMode.dark
        ..themeKey = 'hoa-mai'
        ..backgroundMotion = false;
      await state.setLocale(const Locale('vi'));
      addTearDown(auth.dispose);
      addTearDown(state.dispose);

      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          auth: auth,
          state: state,
          learningService: _HeroMetricLearningService(),
        ),
      );
      await tester.pumpAndSettle();

      // Hero structure: avatar initial, greeting label, single-line ellipsis name, sub-line with metrics.
      expect(find.byKey(const ValueKey('home-theme-hero')), findsOneWidget);
      expect(find.byKey(const ValueKey('home-hero-avatar')), findsOneWidget);
      expect(find.byKey(const ValueKey('home-hero-greeting')), findsOneWidget);
      final nameWidget = tester.widget<Text>(
        find.byKey(const ValueKey('home-hero-name')),
      );
      expect(nameWidget.maxLines, 1);
      expect(nameWidget.overflow, TextOverflow.ellipsis);
      final subWidget = tester.widget<Text>(
        find.byKey(const ValueKey('home-hero-sub')),
      );
      expect(subWidget.data, contains('Chuỗi học: 5 ngày'));

      // Giao tiếp section stays above the fold on 390x844 phone (above 72dp bottom nav).
      final commRect = tester.getRect(
        find.byKey(const ValueKey('home-communicate-section')),
      );
      expect(commRect.bottom, lessThanOrEqualTo(844 - 72));

      // Both communication buttons use Hoa Mai dark theme colours, never hard-coded blue/teal.
      final expectedTheme = makeTheme(dark: true, activeTheme: hoaMai);
      final expectedScheme = expectedTheme.colorScheme;
      final expectedExt = expectedTheme.extension<SignVoiceThemeExtension>()!;

      final signInk = tester.widget<Ink>(
        find.descendant(
          of: find.byKey(const ValueKey('home-comm-sign-to-speech')),
          matching: find.byType(Ink),
        ),
      );
      final signDeco = signInk.decoration! as BoxDecoration;
      expect(signDeco.gradient, expectedExt.primaryGradient);
      expect(signDeco.color, isNull);

      final signTitle = tester.widget<Text>(find.text('Ký hiệu → Giọng nói'));
      expect(signTitle.style?.color, expectedScheme.onPrimary);
      expect(signTitle.style?.color, isNot(Colors.white));

      final speechInk = tester.widget<Ink>(
        find.descendant(
          of: find.byKey(const ValueKey('home-comm-speech-to-sign')),
          matching: find.byType(Ink),
        ),
      );
      final speechDeco = speechInk.decoration! as BoxDecoration;
      expect(speechDeco.gradient, isNull);
      expect(speechDeco.color, expectedScheme.secondary);
      expect(speechDeco.color, isNot(const Color(0xFF0D9488)));
      expect(speechDeco.color, isNot(const Color(0xFF0F766E)));

      final speechTitle = tester.widget<Text>(find.text('Giọng nói → Hình ảnh'));
      expect(speechTitle.style?.color, expectedScheme.onSecondary);

      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'HOMEUI Giao tiếp mode switch and primary buttons take active theme colours (no hard-coded blue/teal)',
    (tester) async {
      final hoaMai = builtInThemeByKey('hoa-mai')!;
      final theme = makeTheme(dark: true, activeTheme: hoaMai);
      final scheme = theme.colorScheme;

      // 1. Sign -> Voice screen (LiveCameraScreen) with first-time guide visible.
      SharedPreferences.setMockInitialValues({
        'sign_camera_guide_seen': false,
      });
      final state = AppState()..backgroundMotion = false;
      addTearDown(state.dispose);

      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            locale: const Locale('vi'),
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: theme,
            home: const LiveCameraScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final signPill = tester.widget<Material>(
        find.byKey(const ValueKey('comm-mode-sign-to-speech')),
      );
      expect(signPill.color, scheme.primary);
      expect(signPill.color, isNot(AppColors.blue));

      // "Đã hiểu" and "Cho phép camera" resolve via theme (not hard-coded AppColors.blue).
      final dismissBtn = tester.widget<FilledButton>(
        find.byKey(const ValueKey('camera-guide-dismiss')),
      );
      expect(dismissBtn.style?.backgroundColor?.resolve({}), isNull);

      final allowBtn = tester.widget<FilledButton>(
        find.byKey(const ValueKey('camera-allow-button')),
      );
      expect(allowBtn.style?.backgroundColor?.resolve({}), isNull);

      // 2. Voice -> Sign screen (SpeechCaptureScreen).
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            locale: const Locale('vi'),
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: theme,
            home: const SpeechCaptureScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final speechPill = tester.widget<Material>(
        find.byKey(const ValueKey('comm-mode-speech-to-sign')),
      );
      expect(speechPill.color, scheme.secondary);
      expect(speechPill.color, isNot(const Color(0xFF0F766E)));

      final micBtn = tester.widget<FilledButton>(
        find.byKey(const ValueKey('speech-mic-toggle')),
      );
      expect(micBtn.style?.backgroundColor?.resolve({}), scheme.secondary);
      expect(micBtn.style?.foregroundColor?.resolve({}), scheme.onSecondary);

      final translateBtn = tester.widget<FilledButton>(
        find.byKey(const ValueKey('communicate-submit')),
      );
      expect(translateBtn.style?.backgroundColor?.resolve({}), scheme.secondary);
      expect(
        translateBtn.style?.foregroundColor?.resolve({}),
        scheme.onSecondary,
      );

      // Also check CommunicationModeSwitch in light mode (Sen hồng).
      final senHongLight = makeTheme(
        dark: false,
        activeTheme: builtInThemeByKey('sen-hong')!,
      );
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('vi'),
          supportedLocales: const [Locale('vi'), Locale('en')],
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: senHongLight,
          home: Scaffold(
            body: CommunicationModeSwitch(
              active: CommunicationMode.speechToSign,
              onChanged: (_) {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final lightSpeechPill = tester.widget<Material>(
        find.byKey(const ValueKey('comm-mode-speech-to-sign')),
      );
      expect(lightSpeechPill.color, senHongLight.colorScheme.secondary);

      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets('capture HOMEUI screenshots when HOMEUI_SCREENSHOTS is enabled', (
    tester,
  ) async {
    if (!_captureScreenshots) return;
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    for (final cfg in [
      (key: 'hoa-mai', dark: true, slug: 'app-hoa-mai-dark'),
      (key: 'hoa-mai', dark: false, slug: 'app-hoa-mai-light'),
      (key: 'sen-hong', dark: true, slug: 'app-sen-hong-dark'),
      (key: 'sen-hong', dark: false, slug: 'app-sen-hong-light'),
    ]) {
      final user = testUser(role: UserRole.admin);
      SharedPreferences.setMockInitialValues({
        firstRunKey(user.id): 'done',
        'signvoice-locale': 'vi',
      });
      final auth = AuthProvider(authService: FakeAuthService(restoredUser: user));
      await auth.initialize();
      final state = AppState()
        ..bindAccount(user.id, asGuest: false)
        ..themeMode = cfg.dark ? ThemeMode.dark : ThemeMode.light
        ..themeKey = cfg.key
        ..backgroundMotion = false;
      await state.setLocale(const Locale('vi'));
      final boundary = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: SignVoiceApp(
            initialScreen: 'S08',
            auth: auth,
            state: state,
            learningService: _HeroMetricLearningService(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _saveShot(tester, boundary, cfg.slug);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      auth.dispose();
      state.dispose();
    }

    // Giao tiếp Sign->Voice and Voice->Sign on Hoa Mai dark (matching owner's screenshots).
    final hoaMaiDark = makeTheme(
      dark: true,
      activeTheme: builtInThemeByKey('hoa-mai')!,
    );
    for (final item in [
      (slug: 'app-comm-sign-hoa-mai-dark', screen: const LiveCameraScreen()),
      (slug: 'app-comm-speech-hoa-mai-dark', screen: const SpeechCaptureScreen()),
    ]) {
      SharedPreferences.setMockInitialValues({
        'sign_camera_guide_seen': false,
      });
      final state = AppState()..backgroundMotion = false;
      final boundary = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: AppScope(
            state: state,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              locale: const Locale('vi'),
              supportedLocales: const [Locale('vi'), Locale('en')],
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: hoaMaiDark,
              home: item.screen,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _saveShot(tester, boundary, item.slug);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      state.dispose();
    }
  });
}
