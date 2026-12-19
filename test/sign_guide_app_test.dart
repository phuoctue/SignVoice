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
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/features/onboarding/sign_recognition_guide.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/sign_ai/camera_types.dart';
import 'package:sign_voice/services/sign_ai/media_access_error.dart';

import 'auth_fixtures.dart';

class _BlockedCamera implements SignCamera {
  @override
  bool get front => true;
  @override
  double get aspectRatio => 4 / 3;
  @override
  Future<void> initialize() async => throw mediaAccessError('NotAllowedError');
  @override
  Widget preview() => const SizedBox.shrink();
  @override
  Future<void> start(
    void Function(CapturedFrame) onFrame,
    bool Function() ready,
  ) async {}
  @override
  Future<void> close() async {}
}

UserModel _account(String id, String email) => UserModel(
      id: id,
      email: email,
      displayName: 'Người học $id',
      role: UserRole.user,
      accountType: AccountType.local,
      status: AccountStatus.active,
      isGuest: false,
      createdAt: DateTime(2026, 12, 19),
      updatedAt: DateTime(2026, 12, 19),
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets(
    'SIGNGUIDE-APP: FirstRun wizard has 4 steps placing Sign recognition after Camera with all 7 sections (VI & EN)',
    (tester) async {
      for (final locale in [const Locale('vi'), const Locale('en')]) {
        final isEn = locale.languageCode == 'en';
        await tester.pumpWidget(
          MaterialApp(
            locale: locale,
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(dark: false, activeTheme: builtInThemeByKey('sen-hong')!),
            home: FirstRunDialog(
              saveGoal: (_, _) async {},
              requestCamera: () async {},
              close: () async {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Step 1/4: Goal
        expect(find.text(isEn ? 'Step 1/4' : 'Bước 1/4'), findsOneWidget);
        await tester.tap(find.text(isEn ? 'Skip this step' : 'Bỏ qua bước này'));
        await tester.pumpAndSettle();

        // Step 2/4: Camera
        expect(find.text(isEn ? 'Step 2/4' : 'Bước 2/4'), findsOneWidget);
        await tester.tap(find.text(isEn ? 'Continue' : 'Tiếp tục'));
        await tester.pumpAndSettle();

        // Step 3/4: Sign recognition (7 detailed sections + 1/2/3 finger visuals + truthful privacy line)
        expect(find.text(isEn ? 'Step 3/4' : 'Bước 3/4'), findsOneWidget);
        expect(
          find.text(isEn ? 'Sign recognition' : 'Nhận diện ký hiệu'),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('sign-recognition-guide-content')),
          findsOneWidget,
        );
        for (final id in [
          'prepare',
          'camera',
          'round',
          'select',
          'sentence',
          'troubleshoot',
        ]) {
          expect(find.byKey(ValueKey('sign-guide-section-$id')), findsOneWidget);
        }
        for (final rank in [1, 2, 3]) {
          expect(find.byKey(ValueKey('sign-guide-finger-$rank')), findsOneWidget);
        }
        expect(
          find.byKey(const ValueKey('sign-guide-privacy-note')),
          findsOneWidget,
        );
        // Capture window matches LiveCameraScreen (~3s), both text and visual strip.
        expect(
          find.textContaining(isEn ? 'about 3 seconds' : 'khoảng 3 giây'),
          findsOneWidget,
        );
        expect(find.text('~3s'), findsOneWidget);
        expect(find.text('~4s'), findsNothing);
        expect(
          find.textContaining(isEn ? '4 seconds' : '4 giây'),
          findsNothing,
        );
        // Hand skeleton & finger selection are conditional on supported phones.
        expect(
          find.textContaining(
            isEn
                ? 'on supported phones with skeleton display enabled'
                : 'trên điện thoại hỗ trợ và khi bật hiển thị khung xương',
          ),
          findsOneWidget,
        );
        expect(
          find.textContaining(
            isEn
                ? 'On supported phones, you can hold up 1 / 2 / 3 fingers'
                : 'Trên điện thoại hỗ trợ, bạn có thể giơ 1 / 2 / 3 ngón',
          ),
          findsOneWidget,
        );
        expect(
          find.textContaining(
            isEn ? 'otherwise, tap a result' : 'nếu không, chạm vào kết quả',
          ),
          findsOneWidget,
        );
        // Exact truthful privacy sentences covering both hand points and frame fallback/server-frame modes.
        expect(
          find.text(
            isEn
                ? 'Privacy: to recognize signs, hand points — and camera frames when the device has no on-device hand detector or the service needs frames for the active mode — are sent to the configured SignVoice AI service; they are not stored by default.'
                : 'Quyền riêng tư: để nhận diện, điểm bàn tay — và khi thiết bị không dò tay cục bộ hoặc dịch vụ cần ảnh cho chế độ nhận diện, khung hình từ camera — được gửi tới dịch vụ AI đã cấu hình của SignVoice; mặc định không lưu lại.',
          ),
          findsOneWidget,
        );
        // EN guide and permission text match the real "Retry" button label.
        if (isEn) {
          final l10n = AppLocalizations.of(
            tester.element(find.byType(FirstRunDialog)),
          );
          expect(find.textContaining('“${l10n.retry}”'), findsOneWidget);
          expect(find.textContaining('Try again'), findsNothing);
          expect(l10n.cameraPermissionGuideNative, contains(l10n.retry));
          expect(l10n.cameraPermissionGuideNative, isNot(contains('Try again')));
        }

        // Step 4/4: Roadmap
        await tester.tap(find.text(isEn ? 'Continue' : 'Tiếp tục'));
        await tester.pumpAndSettle();
        expect(find.text(isEn ? 'Step 4/4' : 'Bước 4/4'), findsOneWidget);
        expect(
          find.text(isEn ? 'Start learning' : 'Bắt đầu học'),
          findsOneWidget,
        );

        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      }
    },
  );

  testWidgets(
    'SIGNGUIDE-APP: first-run auto-shows for new account, stays dismissed for same/existing account, shows for another new account',
    (tester) async {
      final userA = _account('acct-a', 'a@example.invalid');
      final userExisting = _account('acct-existing', 'old@example.invalid');
      final userB = _account('acct-b', 'b@example.invalid');

      SharedPreferences.setMockInitialValues({
        firstRunKey(userA.id): 'pending',
        firstRunKey(userExisting.id): 'done',
        firstRunKey(userB.id): 'pending',
      });
      final learning = DemoLearningService();

      // 1. New account A opens Home -> wizard appears automatically and reaches Sign recognition step.
      final authA = AuthProvider(authService: FakeAuthService(restoredUser: userA));
      await authA.initialize();
      addTearDown(authA.dispose);
      final stateA = AppState()..backgroundMotion = false;
      addTearDown(stateA.dispose);

      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: stateA,
          auth: authA,
          learningService: learning,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsOneWidget);
      await tester.tap(find.text('Bỏ qua bước này'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.text('Nhận diện ký hiệu'), findsOneWidget);
      await tester.tap(find.text('Bỏ qua hướng dẫn'));
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsNothing);

      // 2. Same account A reopening Home -> NOT shown again.
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: stateA,
          auth: authA,
          learningService: learning,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsNothing);

      // 3. Existing completed user is NOT forced through the wizard again.
      final authOld = AuthProvider(
        authService: FakeAuthService(restoredUser: userExisting),
      );
      await authOld.initialize();
      addTearDown(authOld.dispose);
      final stateOld = AppState()..backgroundMotion = false;
      addTearDown(stateOld.dispose);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: stateOld,
          auth: authOld,
          learningService: learning,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsNothing);

      // 4. Different new account B DOES see the wizard automatically.
      final authB = AuthProvider(authService: FakeAuthService(restoredUser: userB));
      await authB.initialize();
      addTearDown(authB.dispose);
      final stateB = AppState()..backgroundMotion = false;
      addTearDown(stateB.dispose);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: stateB,
          auth: authB,
          learningService: learning,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  testWidgets(
    'SIGNGUIDE-APP: LiveCameraScreen removes inline box, keeps "?" dialog trigger, and puts blocked-camera help only in error state',
    (tester) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final hoaMai = builtInThemeByKey('hoa-mai')!;
      final theme = makeTheme(dark: true, activeTheme: hoaMai);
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
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(disableAnimations: true),
              child: child!,
            ),
            home: LiveCameraScreen(
              cameraFactory: ({required front}) => _BlockedCamera(),
              ticketLoader: () async => 'unused',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Inline first-time box and permanent camera-blocked box are absent on idle screen.
      expect(find.byKey(const ValueKey('camera-first-guide')), findsNothing);
      expect(find.byKey(const ValueKey('camera-guide-dismiss')), findsNothing);
      expect(find.byKey(const ValueKey('camera-blocked-alert')), findsNothing);

      // '?' button reopens the exact same guide content in a dialog, respecting account theme & reduced motion.
      final trigger = find.byKey(const ValueKey('camera-guide-trigger'));
      expect(trigger, findsOneWidget);
      await tester.tap(trigger);
      await tester.pumpAndSettle();

      expect(find.byKey(const ValueKey('sign-guide-dialog')), findsOneWidget);
      expect(
        find.byKey(const ValueKey('sign-recognition-guide-content')),
        findsOneWidget,
      );
      final dialogWidget = tester.widget<Dialog>(
        find.byKey(const ValueKey('sign-guide-dialog')),
      );
      expect(dialogWidget.backgroundColor, theme.colorScheme.surface);

      // Close via top close button and reopen via trigger, then close via bottom Done button.
      await tester.tap(find.byKey(const ValueKey('sign-guide-close-top')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sign-guide-dialog')), findsNothing);

      await tester.tap(trigger);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sign-guide-dialog')), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('sign-guide-done')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sign-guide-dialog')), findsNothing);

      // Triggering camera permission error reveals blocked-camera help inside the error state only.
      await tester.tap(find.byKey(const ValueKey('camera-allow-button')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-blocked-alert')), findsOneWidget);
      expect(find.text('Hướng dẫn cấp quyền'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'SIGNGUIDE-APP: guide dialog meets accessibility guidelines and does not overflow at 360x780 @ 2.0x text scale (VI & EN)',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        for (final cfg in [
          (locale: const Locale('vi'), dark: true, scale: 1.0, themeKey: 'hoa-mai'),
          (locale: const Locale('vi'), dark: false, scale: 2.0, themeKey: 'sen-hong'),
          (locale: const Locale('en'), dark: true, scale: 2.0, themeKey: 'hoa-mai'),
        ]) {
          tester.view.physicalSize = const Size(360, 780);
          tester.view.devicePixelRatio = 1;
          await tester.pumpWidget(
            MaterialApp(
              locale: cfg.locale,
              supportedLocales: const [Locale('vi'), Locale('en')],
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: makeTheme(
                dark: cfg.dark,
                activeTheme: builtInThemeByKey(cfg.themeKey)!,
              ),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                  textScaler: TextScaler.linear(cfg.scale),
                  disableAnimations: true,
                ),
                child: child!,
              ),
              home: const Scaffold(body: SignRecognitionGuideDialog()),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump();
        }
      } finally {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'SIGNGUIDE-APP: capture portrait screenshots when SIGNGUIDEAPP_SCREENSHOTS is set',
    (tester) async {
      final outDir = Platform.environment['SIGNGUIDEAPP_SCREENSHOTS'];
      if (outDir == null || outDir.isEmpty) return;

      await tester.runAsync(() async {
        final icons = FontLoader('MaterialIcons');
        icons.addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
        await icons.load();
        final fontPath = Platform.environment['SIGNGUIDEAPP_FONT'];
        if (fontPath != null && File(fontPath).existsSync()) {
          final bytes = await File(fontPath).readAsBytes();
          for (final family in ['Roboto', 'Segoe UI']) {
            final loader = FontLoader(family);
            loader.addFont(Future.value(ByteData.sublistView(bytes)));
            await loader.load();
          }
        }
      });

      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      Future<void> capture(GlobalKey key, String name) async {
        await tester.runAsync(() async {
          final boundary =
              key.currentContext!.findRenderObject() as RenderRepaintBoundary;
          final image = await boundary.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          await Directory(outDir).create(recursive: true);
          await File('$outDir/$name.png')
              .writeAsBytes(bytes!.buffer.asUint8List());
          image.dispose();
        });
      }

      // 1. LiveCameraScreen with '?' button (no inline box) on Hoa Mai dark theme.
      final hoaMaiDark = makeTheme(
        dark: true,
        activeTheme: builtInThemeByKey('hoa-mai')!,
      );
      final state = AppState()..backgroundMotion = false;
      addTearDown(state.dispose);
      final key = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: AppScope(
            state: state,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              locale: const Locale('vi'),
              supportedLocales: const [Locale('vi'), Locale('en')],
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: hoaMaiDark,
              home: const LiveCameraScreen(),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await capture(key, 'signguideapp-camera-screen-dark');

      // 2. Open '?' guide dialog (top half).
      await tester.tap(find.byKey(const ValueKey('camera-guide-trigger')));
      await tester.pumpAndSettle();
      await capture(key, 'signguideapp-guide-dialog-top-dark');

      // 3. Scroll down inside guide dialog to show sections 4-7 (finger icons + privacy).
      await tester.drag(
        find.descendant(
          of: find.byKey(const ValueKey('sign-guide-dialog')),
          matching: find.byType(SingleChildScrollView),
        ),
        const Offset(0, -600),
      );
      await tester.pumpAndSettle();
      await capture(key, 'signguideapp-guide-dialog-bottom-dark');

      // 4. FirstRun step 3/4 in light mode (Sen Hồng).
      final key2 = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key2,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            locale: const Locale('vi'),
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(
              dark: false,
              activeTheme: builtInThemeByKey('sen-hong')!,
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
      await tester.tap(find.text('Bỏ qua bước này'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      await capture(key2, 'signguideapp-firstrun-step3-light');

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );
}
