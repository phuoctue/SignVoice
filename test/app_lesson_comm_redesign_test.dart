import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'camera_practice/controller_test.dart' show ref;

const _captureScreenshots = bool.fromEnvironment('CAPTURE_APPLESSONUI');
const _screenshotDir = r'E:\WorkSpace\SignVoice\Image';

const _policy50 = CameraPolicy(
  enabled: true,
  requiredForProgress: true,
  scoreThreshold: 0.50,
  qualityThreshold: 0.80,
  scorerVersion: 'landmark-dtw-v1',
  bypassReasons: cameraBypassReasons,
);

const _thumb =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==';

class _RedesignLessonService extends DemoLearningService {
  _RedesignLessonService({this.thumbs = const [_thumb, _thumb, _thumb]}) {
    enrolled = true;
  }

  final List<String> thumbs;

  @override
  Future<CameraPolicy> getCameraPolicy() async => _policy50;

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    final labels = ['bạn khỏe không', 'chào', 'chào mừng'];
    return LearningPage(
      items: [
        for (var i = 0; i < labels.length; i++)
          {
            '_id': 'w-${i + 1}',
            'word': labels[i],
            'definition':
                'Lời hoặc cử chỉ để gặp mặt, hỏi thăm hay từ biệt.',
            'usageExample': 'Em chào cô khi vào lớp.',
            'notes': 'Giữ cổ tay thả lỏng và nhìn thẳng người đối diện.',
            'source': 'KhangCN/Video_VSL',
            'contentSource': 'HUMAN',
            'stage': i == 0 ? 'REMEMBERED' : 'LEARNING',
            'videoUrl': 'https://example.com/sign-${i + 1}.mp4',
            'thumbnailUrl': thumbs.first,
            'imageUrls': thumbs,
            'cameraExempt': false,
            'cameraStatus': i == 0 ? 'PASSED' : 'NONE',
            'unlocked': i <= 1,
            'signTemplate': {
              'status': 'READY',
              'url': ref.url,
              'version': '1',
            },
          },
      ],
      page: 1,
      pages: 1,
      pageSize: 11,
      total: 11,
      summary: {'total': 11, 'learning': 10, 'remembered': 1, 'review': 0},
      topic: {'name': 'Giao tiếp: Chào hỏi và phép lịch sự 1'},
      enrolled: true,
    );
  }
}

Future<void> _loadFontsForScreenshots() async {
  const materialFontsDir =
      r'E:\WorkSpace\flutter\bin\cache\artifacts\material_fonts';
  final fontBytes = <Uint8List>[];
  for (final name in [
    'roboto-regular.ttf',
    'roboto-medium.ttf',
    'roboto-bold.ttf',
    'roboto-black.ttf',
  ]) {
    final file = File('$materialFontsDir\\$name');
    if (file.existsSync()) fontBytes.add(file.readAsBytesSync());
  }
  final segoeRegular = File(r'C:\Windows\Fonts\segoeui.ttf');
  final segoeBold = File(r'C:\Windows\Fonts\segoeuib.ttf');
  final uiFonts = segoeRegular.existsSync()
      ? [
          segoeRegular.readAsBytesSync(),
          if (segoeBold.existsSync()) segoeBold.readAsBytesSync(),
        ]
      : fontBytes;
  for (final family in ['Roboto', 'Ahem', 'FlutterTest', 'Segoe UI']) {
    final loader = FontLoader(family);
    for (final bytes in uiFonts) {
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
  }
  final iconsFile = File('$materialFontsDir\\materialicons-regular.otf');
  if (iconsFile.existsSync()) {
    final iconLoader = FontLoader('MaterialIcons');
    iconLoader.addFont(
      Future.value(ByteData.sublistView(iconsFile.readAsBytesSync())),
    );
    await iconLoader.load();
  }
}

Future<String> _renderStudioThumb() async {
  const w = 320.0;
  const h = 210.0;
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder, const Rect.fromLTWH(0, 0, w, h));
  canvas.drawRect(
    const Rect.fromLTWH(0, 0, w, h),
    Paint()
      ..shader = ui.Gradient.linear(
        Offset.zero,
        const Offset(w, h),
        const [Color(0xFF14213D), Color(0xFF1E3A8A)],
      ),
  );
  canvas.drawCircle(
    const Offset(w * 0.5, h * 0.34),
    22,
    Paint()..color = const Color(0xFF93C5FD),
  );
  canvas.drawRRect(
    RRect.fromRectAndCorners(
      Rect.fromCenter(center: const Offset(w * 0.5, h * 0.78), width: 108, height: 80),
      topLeft: const Radius.circular(36),
      topRight: const Radius.circular(36),
    ),
    Paint()..color = const Color(0xFF93C5FD).withValues(alpha: 0.85),
  );
  final picture = recorder.endRecording();
  final image = await picture.toImage(w.toInt(), h.toInt());
  final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  picture.dispose();
  return 'data:image/png;base64,${base64Encode(bytes!.buffer.asUint8List())}';
}

ThemeData _themed({required bool dark, bool roboto = false}) {
  final base = makeTheme(dark: dark, highContrast: false);
  if (!roboto) return base;
  return base.copyWith(
    textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
    primaryTextTheme: base.primaryTextTheme.apply(fontFamily: 'Roboto'),
    appBarTheme: base.appBarTheme.copyWith(
      titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
        fontFamily: 'Roboto',
      ),
    ),
  );
}

Future<void> _savePng(
  WidgetTester tester,
  GlobalKey key,
  String fileName,
) async {
  await tester.runAsync(
    () => Future<void>.delayed(const Duration(milliseconds: 50)),
  );
  await tester.pump();
  final boundary =
      key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  final bytes = await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: 2.0);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return data!.buffer.asUint8List();
  });
  final dir = Directory(_screenshotDir);
  if (!dir.existsSync()) dir.createSync(recursive: true);
  File('$_screenshotDir\\$fileName').writeAsBytesSync(bytes!);
}

void main() {
  setUpAll(_loadFontsForScreenshots);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets(
    'APPLESSONUI lesson screen: full-width, unclipped segmented control, 2-line title, collapsible tips, 360x780 & 2.0 scale',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        for (final cfg in [
          (scale: 1.0, locale: const Locale('vi'), dark: true),
          (scale: 2.0, locale: const Locale('vi'), dark: true),
          (scale: 1.0, locale: const Locale('en'), dark: true),
          (scale: 2.0, locale: const Locale('en'), dark: false),
        ]) {
          tester.view.physicalSize = const Size(360, 780);
          tester.view.devicePixelRatio = 1.0;
          tester.view.padding = const FakeViewPadding(bottom: 18);

          final auth = await authenticatedProvider();
          final state = AppState()
            ..bindAccount(auth.user!.id, asGuest: false)
            ..themeMode = cfg.dark ? ThemeMode.dark : ThemeMode.light
            ..fontScale = cfg.scale;
          final keyPrefix =
              'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
          SharedPreferences.setMockInitialValues({
            '$keyPrefix:seen': ['w-1'],
            '$keyPrefix:position': ['1', 'w-2'],
          });

          await tester.pumpWidget(
            MultiProvider(
              providers: [
                ChangeNotifierProvider<AuthProvider>.value(value: auth),
                ChangeNotifierProvider<AppState>.value(value: state),
                Provider<LearningService>.value(value: _RedesignLessonService()),
              ],
              child: MaterialApp(
                locale: cfg.locale,
                supportedLocales: const [Locale('vi'), Locale('en')],
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                theme: _themed(dark: false),
                darkTheme: _themed(dark: true),
                themeMode: cfg.dark ? ThemeMode.dark : ThemeMode.light,
                builder: (context, widget) => MediaQuery(
                  data: MediaQuery.of(context).copyWith(
                    textScaler: TextScaler.linear(cfg.scale),
                  ),
                  child: widget!,
                ),
                home: const TopicLearningScreen(
                  topicId: DemoLearningService.topicId,
                  study: true,
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Full-width segmented control, unclipped under AppBar.
          final appBarRect = tester.getRect(find.byType(AppBar));
          final modeRect = tester.getRect(
            find.byKey(const ValueKey('lesson-mode-control')),
          );
          expect(modeRect.left, closeTo(16, 2));
          expect(360 - modeRect.right, closeTo(16, 2));
          expect(modeRect.top, greaterThan(appBarRect.bottom));

          // Verify single semantic labels (no double announcement) and tap action.
          final videoLabel = cfg.locale.languageCode == 'en'
              ? 'Review sample video'
              : 'Xem lại video mẫu';
          final camLabel = cfg.locale.languageCode == 'en'
              ? 'Camera practice'
              : 'Thực hành camera';
          final videoSem = tester.getSemantics(
            find.byKey(const ValueKey('lesson-mode-video')),
          );
          final camSem = tester.getSemantics(
            find.byKey(const ValueKey('lesson-mode-camera')),
          );
          expect(videoSem.label, videoLabel);
          expect(camSem.label, camLabel);
          expect(camSem.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);

          // FAB sits strictly outside the scroll viewport and above bottom bar at 1.0 & 2.0 scale.
          final listFinder = find
              .byWidgetPredicate((w) => w is ListView && w.controller != null)
              .first;
          final listRect = tester.getRect(listFinder);
          final fabTooltip = cfg.locale.languageCode == 'en'
              ? 'Ask assistant'
              : 'Hỏi trợ lý';
          final fabRect = tester.getRect(find.byTooltip(fabTooltip));
          final bottomBarRect = tester.getRect(
            find.byKey(const ValueKey('lesson-bottom-bar')),
          );
          expect(listRect.bottom, lessThanOrEqualTo(fabRect.top));
          expect(fabRect.bottom, lessThan(bottomBarRect.top));

          // Scroll through start, middle and end in video mode: FAB never covers tips or content.
          final pos = tester.widget<ListView>(listFinder).controller!.position;
          for (final frac in [0.0, 0.5, 1.0]) {
            pos.jumpTo((pos.maxScrollExtent * frac).clamp(0, pos.maxScrollExtent));
            await tester.pump();
            final tipsFinder = find.byKey(const ValueKey('lesson-tips-toggle'));
            if (tipsFinder.evaluate().isNotEmpty) {
              final tipsVisible = tester.getRect(tipsFinder).intersect(listRect);
              if (!tipsVisible.isEmpty) {
                expect(tipsVisible.overlaps(fabRect), isFalse);
              }
            }
          }
          expect(
            tester.getRect(find.byKey(const ValueKey('lesson-tips-toggle'))).overlaps(fabRect),
            isFalse,
          );
          pos.jumpTo(0);
          await tester.pump();

          // Title tooltip is wired for long topic names.
          expect(
            find.byTooltip('Giao tiếp: Chào hỏi và phép lịch sự 1'),
            findsOneWidget,
          );

          // 48dp touch targets & labels.
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));

          // Switch to camera practice and verify collapsible tips start collapsed and clear FAB.
          await tester.tap(find.text(camLabel));
          await tester.pumpAndSettle();
          expect(find.byType(CameraPracticePanel), findsOneWidget);
          expect(
            find.byKey(const ValueKey('camera-framing-guide-toggle')),
            findsOneWidget,
          );
          expect(
            find.byKey(const ValueKey('camera-framing-guide-details')),
            findsNothing,
          );
          for (final frac in [0.0, 0.5, 1.0]) {
            pos.jumpTo((pos.maxScrollExtent * frac).clamp(0, pos.maxScrollExtent));
            await tester.pump();
            final guideVisible = tester
                .getRect(find.byKey(const ValueKey('camera-framing-guide-toggle')))
                .intersect(listRect);
            if (!guideVisible.isEmpty) {
              expect(guideVisible.overlaps(fabRect), isFalse);
            }
          }

          // Expand camera tips and verify lighting/eye-level tips appear.
          final toggle = find.byKey(const ValueKey('camera-framing-guide-toggle'));
          await tester.ensureVisible(toggle);
          await tester.pumpAndSettle();
          await tester.tap(toggle);
          await tester.pumpAndSettle();
          expect(
            find.byKey(const ValueKey('camera-framing-guide-details')),
            findsOneWidget,
          );

          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump();
          auth.dispose();
          state.dispose();
        }
      } finally {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
        tester.view.resetPadding();
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'APPLESSONUI Giao tiếp screen: compact layout, single-line toggle at 1.0, stacked at 2.0, VI/EN, 48dp targets',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        for (final cfg in [
          (scale: 1.0, locale: const Locale('vi'), dark: true),
          (scale: 2.0, locale: const Locale('vi'), dark: true),
          (scale: 1.0, locale: const Locale('en'), dark: true),
          (scale: 2.0, locale: const Locale('en'), dark: false),
        ]) {
          SharedPreferences.setMockInitialValues({
            'sign_camera_guide_seen': true,
          });
          tester.view.physicalSize = const Size(360, 780);
          tester.view.devicePixelRatio = 1.0;

          final state = AppState();
          await tester.pumpWidget(
            AppScope(
              state: state,
              child: MaterialApp(
                locale: cfg.locale,
                supportedLocales: const [Locale('vi'), Locale('en')],
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                theme: _themed(dark: cfg.dark, roboto: true),
                builder: (context, widget) => MediaQuery(
                  data: MediaQuery.of(context).copyWith(
                    textScaler: TextScaler.linear(cfg.scale),
                  ),
                  child: widget!,
                ),
                home: const LiveCameraScreen(),
              ),
            ),
          );
          await tester.pumpAndSettle();

          final switchRect = tester.getRect(
            find.byKey(const ValueKey('communication-mode-switch')),
          );
          final signRect = tester.getRect(
            find.byKey(const ValueKey('comm-mode-sign-to-speech')),
          );
          final speechRect = tester.getRect(
            find.byKey(const ValueKey('comm-mode-speech-to-sign')),
          );
          expect(signRect.height, greaterThanOrEqualTo(48));
          expect(speechRect.height, greaterThanOrEqualTo(48));

          // Exact single semantic labels (no double announcement) and tap action preserved.
          final signLabel = cfg.locale.languageCode == 'en'
              ? 'Sign → Speech'
              : 'Ký hiệu → Giọng nói';
          final speechLabel = cfg.locale.languageCode == 'en'
              ? 'Speech → Sign'
              : 'Giọng nói → Ký hiệu';
          final modeTriggerLabel = AppLocalizations.of(
            tester.element(find.byType(LiveCameraScreen)),
          ).restRecognitionSettings;
          final signSem = tester.getSemantics(
            find.byKey(const ValueKey('comm-mode-sign-to-speech')),
          );
          final speechSem = tester.getSemantics(
            find.byKey(const ValueKey('comm-mode-speech-to-sign')),
          );
          final modeTriggerSem = tester.getSemantics(
            find.byKey(const ValueKey('camera-settings-trigger')),
          );
          final settingsRect = tester.getRect(
            find.byKey(const ValueKey('camera-settings-trigger')),
          );
          expect(settingsRect.width, greaterThanOrEqualTo(48));
          expect(settingsRect.height, greaterThanOrEqualTo(48));
          expect(signSem.label, signLabel);
          expect(speechSem.label, speechLabel);
          expect(
            speechSem.getSemanticsData().hasAction(SemanticsAction.tap),
            isTrue,
          );
          expect(modeTriggerSem.getSemanticsData().tooltip, modeTriggerLabel);
          expect(
            modeTriggerSem.getSemanticsData().hasAction(SemanticsAction.tap),
            isTrue,
          );

          if (cfg.scale == 1.0) {
            // Side-by-side single-line compact mode switch.
            expect((signRect.center.dy - speechRect.center.dy).abs(), lessThan(2));
            expect(switchRect.height, lessThanOrEqualTo(60));
            // Entire result card including bottom actions fits cleanly on 360x780!
            final resultRect = tester.getRect(
              find.byKey(const ValueKey('camera-result-section')),
            );
            expect(resultRect.bottom, lessThanOrEqualTo(780));
          } else {
            // Stacked vertically at 2.0 text scale so labels never squeeze/clip.
            expect(speechRect.top, greaterThanOrEqualTo(signRect.bottom));
          }

          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          expect(tester.takeException(), isNull);

          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump();
          state.dispose();
        }
      } finally {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'capture APPLESSONUI screenshots when enabled',
    (tester) async {
      if (!_captureScreenshots) return;
      await tester.runAsync(_loadFontsForScreenshots);
      final thumb = await tester.runAsync(_renderStudioThumb);

      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1.0;
      tester.view.padding = const FakeViewPadding(bottom: 18);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPadding);

      // 1 & 2: Lesson screen (video step + camera step) at 360x780 dark VI
      {
        final auth = await authenticatedProvider();
        final state = AppState()
          ..bindAccount(auth.user!.id, asGuest: false)
          ..themeMode = ThemeMode.dark;
        final keyPrefix =
            'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
        SharedPreferences.setMockInitialValues({
          '$keyPrefix:seen': ['w-1'],
          '$keyPrefix:position': ['1', 'w-2'],
        });
        final boundary = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundary,
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<AuthProvider>.value(value: auth),
                ChangeNotifierProvider<AppState>.value(value: state),
                Provider<LearningService>.value(
                  value: _RedesignLessonService(
                    thumbs: [thumb!, thumb, thumb, thumb, thumb],
                  ),
                ),
              ],
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                locale: const Locale('vi'),
                supportedLocales: const [Locale('vi'), Locale('en')],
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                theme: _themed(dark: true, roboto: true),
                home: const TopicLearningScreen(
                  topicId: DemoLearningService.topicId,
                  study: true,
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await _savePng(tester, boundary, 'UI1213-APPLESSONUI-lesson-video-360-dark.png');

        await tester.tap(find.text('Thực hành camera'));
        await tester.pumpAndSettle();
        await _savePng(tester, boundary, 'UI1213-APPLESSONUI-lesson-camera-360-dark.png');

        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        auth.dispose();
        state.dispose();
      }

      // 3: Giao tiếp screen at 360x780 dark VI
      {
        SharedPreferences.setMockInitialValues({
          'sign_camera_guide_seen': true,
        });
        final state = AppState();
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
                theme: _themed(dark: true, roboto: true),
                home: const LiveCameraScreen(),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await _savePng(tester, boundary, 'UI1213-APPLESSONUI-comm-360-dark.png');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        state.dispose();
      }

      // 4: Giao tiếp screen at 360x780 text scale 2.0 dark VI
      {
        SharedPreferences.setMockInitialValues({
          'sign_camera_guide_seen': true,
        });
        final state = AppState();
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
                theme: _themed(dark: true, roboto: true),
                builder: (context, widget) => MediaQuery(
                  data: MediaQuery.of(context).copyWith(
                    textScaler: const TextScaler.linear(2.0),
                  ),
                  child: widget!,
                ),
                home: const LiveCameraScreen(),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await _savePng(tester, boundary, 'UI1213-APPLESSONUI-comm-360-scale2-dark.png');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        state.dispose();
      }
    },
  );
}
