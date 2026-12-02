import 'dart:io';
import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/topic_lesson_widgets.dart';
import 'package:sign_voice/widgets/ui.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'auth_fixtures.dart';
import 'theme_contrast_test.dart' show contrast;
import 'user_data_integration_test.dart' show UserDataFixture;
import 'v47_learning_performance_test.dart' show loadV47Fonts;
import 'camera_practice/controller_test.dart' as camera;
import 'camera_practice/matcher_test.dart' show raw;

class SlowCameraService extends camera.CameraService {
  final loading = Completer<SignTemplate>();
  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) => loading.future;
}

class RetryOAuthService extends FakeAuthService {
  int reads = 0;
  @override
  Future<Map<String, bool>> oauthProviders() async {
    if (++reads == 1) throw const FormatException('fixture unavailable');
    return {'google': true, 'facebook': false};
  }
}

Future<void> capture(WidgetTester tester, GlobalKey key, String name) async {
  if (!const bool.fromEnvironment('V60_CAPTURE')) return;
  await tester.runAsync(() async {
    final render =
        key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final file = File('E:/WorkSpace/SignVoice/Image/V60-app-$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(loadV47Fonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));
  for (final dark in [false, true]) {
    testWidgets(
      'slow camera gives guidance and retries without unlocking dark=$dark',
      (tester) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final source = camera.FakeLandmarkSource();
        final service = camera.CameraService()
          ..verdict = const CameraAttemptVerdict(
            passed: false,
            bypass: false,
            unlocked: false,
            bestScore: null,
          );
        final key = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: makeTheme(dark: dark, highContrast: false),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: const TextScaler.linear(2)),
                child: child!,
              ),
              home: Scaffold(
                body: SingleChildScrollView(
                  child: CameraPracticePanel(
                    topicId: 'topic',
                    word: {
                      '_id': 'entry',
                      'word': 'Xin chào',
                      'signTemplate': {
                        'status': 'READY',
                        'url': camera.ref.url,
                        'version': '1',
                      },
                    },
                    policy: camera.policy,
                    service: service,
                    source: source,
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final dynamic panel = tester.state(find.byType(CameraPracticePanel));
        final controller = panel.c as CameraPracticeController;
        await controller.prepare();
        controller.record();
        for (var i = 0; i < 3; i++) {
          await tester.pump(const Duration(seconds: 1));
        }
        final samples = raw().frames;
        for (var i = 0; i < 16; i++) {
          final sample = samples[i % samples.length];
          source.events.add(
            LandmarkFrame(
              timestampMs: i * 250,
              aspect: 1,
              hands: sample.hands,
              pose: sample.pose,
              fps: 4,
            ),
          );
        }
        await tester.pump();
        expect(
          find.byKey(const ValueKey('camera-performance-guide')),
          findsOneWidget,
        );
        await tester.runAsync(controller.finish);
        await tester.pumpAndSettle();
        expect(controller.reasons, contains('LOW_FPS'));
        expect(service.bodies.single['outcome'], 'FAIL');
        expect(controller.verdict!.unlocked, isFalse);
        expect(
          find.textContaining('Thiết bị đang xử lý khung hình chậm.'),
          findsOneWidget,
        );
        expect(
          find.textContaining('Bài này vẫn cần đạt thực hành camera'),
          findsOneWidget,
        );
        await tester.ensureVisible(
          find.byKey(const ValueKey('camera-performance-guide')),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await capture(
          tester,
          key,
          'camera-low-fps-2x-${dark ? 'dark' : 'light'}',
        );
        final retry = find.byKey(const ValueKey('camera-performance-retry'));
        await tester.ensureVisible(retry);
        await tester.pumpAndSettle();
        expect(tester.getSize(retry).height, greaterThanOrEqualTo(48));
        await capture(
          tester,
          key,
          'camera-retry-2x-${dark ? 'dark' : 'light'}',
        );
        await tester.tap(retry);
        await tester.pumpAndSettle();
        expect(controller.phase, CameraPracticePhase.ready);
        expect(source.starts, 2);
        expect(service.bodies, hasLength(1));
        expect(controller.verdict, isNull);
        expect(
          find.byKey(const ValueKey('camera-performance-guide')),
          findsNothing,
        );
        await tester.pumpWidget(const SizedBox.shrink());
        await source.events.close();
      },
    );
    testWidgets('success tones meet AA on tinted cards dark=$dark', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(dark: dark, highContrast: false),
          home: Builder(
            builder: (context) {
              final color = lessonToneColor(context, 'pass');
              for (final alpha in [22, 28, if (dark) 41]) {
                final background = Color.alphaBlend(
                  color.withAlpha(alpha),
                  Theme.of(context).colorScheme.surface,
                );
                expect(contrast(color, background), greaterThanOrEqualTo(4.5));
              }
              return const SizedBox();
            },
          ),
        ),
      );
    });
    for (final route in [
      'S05',
      'S06',
      'S25',
      'S26',
      'S27',
      'S28',
      'S30',
      '/notifications',
    ]) {
      testWidgets('$route at 360dp 200% dark=$dark', (tester) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final auth = await authenticatedProvider();
        final fixture = UserDataFixture();
        final state = AppState(service: fixture.service)
          ..bindAccount(auth.user!.id, asGuest: false);
        await state.synchronize();
        state.themeMode = dark ? ThemeMode.dark : ThemeMode.light;
        state.fontScale = 2;
        addTearDown(auth.dispose);
        addTearDown(state.dispose);
        addTearDown(() => tester.pumpWidget(const SizedBox.shrink()));
        final key = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: SignVoiceApp(
              key: UniqueKey(),
              auth: auth,
              state: state,
              learningService: DemoLearningService(),
              adminService: DemoDictionaryService(),
              initialScreen: route,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.byType(ErrorWidget), findsNothing);
        if (route == 'S25') {
          final badge = tester.widget<Text>(find.text('Đã đồng bộ'));
          final foreground = badge.style!.color!;
          final theme = makeTheme(dark: dark, highContrast: false);
          expect(
            contrast(
              foreground,
              Color.alphaBlend(
                foreground.withAlpha(22),
                theme.colorScheme.surface,
              ),
            ),
            greaterThanOrEqualTo(4.5),
          );
        }
        final semantics = tester.ensureSemantics();
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await capture(
          tester,
          key,
          '${route.replaceAll('/', '')}-2x-${dark ? 'dark' : 'light'}',
        );
        final scrollable = find.byType(Scrollable).first;
        final position = tester.state<ScrollableState>(scrollable).position;
        while (position.pixels < position.maxScrollExtent) {
          position.jumpTo(
            (position.pixels + 400).clamp(0, position.maxScrollExtent),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        }
        await capture(
          tester,
          key,
          '${route.replaceAll('/', '')}-bottom-2x-${dark ? 'dark' : 'light'}',
        );
        if (route == '/notifications') {
          final action = find.text('Khám phá bài học');
          await tester.ensureVisible(action);
          await tester.tap(action);
          await tester.pumpAndSettle();
          expect(find.text('Chưa có thông báo'), findsNothing);
          expect(tester.takeException(), isNull);
        }
        semantics.dispose();
      });
    }
  }
  testWidgets(
    'OAuth status error offers retry while keeping email form usable',
    (tester) async {
      final service = RetryOAuthService();
      final auth = AuthProvider(authService: service);
      await auth.initialize();
      final state = AppState();
      addTearDown(auth.dispose);
      addTearDown(state.dispose);
      addTearDown(() => tester.pumpWidget(const SizedBox.shrink()));
      await tester.pumpWidget(
        SignVoiceApp(auth: auth, state: state, initialScreen: 'S05'),
      );
      await tester.pumpAndSettle();
      final email = find.byType(TextFormField).first;
      await tester.enterText(email, 'qa@example.com');
      final retry = find.text('Thử tải lại phương thức đăng nhập');
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(service.reads, 2);
      expect(retry, findsNothing);
      expect(find.text('qa@example.com'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'model preparation offers guidance after ten seconds and clears on cancel',
    (tester) async {
      final service = SlowCameraService();
      final source = camera.FakeLandmarkSource();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: CameraPracticePanel(
                topicId: 'topic',
                word: {
                  '_id': 'entry',
                  'signTemplate': {
                    'status': 'READY',
                    'url': camera.ref.url,
                    'version': '1',
                  },
                },
                policy: camera.policy,
                service: service,
                source: source,
              ),
            ),
          ),
        ),
      );
      final dynamic panel = tester.state(find.byType(CameraPracticePanel));
      final controller = panel.c as CameraPracticeController;
      unawaited(controller.prepare());
      await tester.pump();
      await tester.pump(const Duration(seconds: 9));
      expect(
        find.byKey(const ValueKey('camera-performance-guide')),
        findsNothing,
      );
      await tester.pump(const Duration(seconds: 1));
      expect(
        find.textContaining('Mô hình đang cần thêm thời gian'),
        findsOneWidget,
      );
      await controller.cancel();
      await tester.pump();
      expect(
        find.byKey(const ValueKey('camera-performance-guide')),
        findsNothing,
      );
      expect(service.bodies, isEmpty);
      service.loading.complete(
        await camera.CameraService().getSignTemplate(camera.ref),
      );
      await tester.pumpAndSettle();
      expect(source.starts, 0);
      await tester.pumpWidget(const SizedBox.shrink());
      await source.events.close();
    },
  );
  testWidgets('compact shared action has a 48dp target', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AppButton('Thử lại', compact: true, onPressed: () {}),
        ),
      ),
    );
    expect(
      tester.getSize(find.byType(FilledButton)).height,
      greaterThanOrEqualTo(48),
    );
  });
}
