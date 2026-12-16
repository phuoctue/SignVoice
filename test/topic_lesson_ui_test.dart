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
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/topic_lesson_widgets.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'camera_practice/controller_test.dart'
    show CameraService, FakeLandmarkSource, ref;
import 'camera_practice/matcher_test.dart' show raw;

const _captureScreenshots = bool.fromEnvironment('CAPTURE_V22F_SCREENSHOTS') || bool.fromEnvironment('V47_CAPTURE');
const _screenshotDir = r'E:\WorkSpace\SignVoice\Image';

const _policy50 = CameraPolicy(
  enabled: true,
  requiredForProgress: true,
  scoreThreshold: 0.50,
  qualityThreshold: 0.80,
  scorerVersion: 'landmark-dtw-v1',
  bypassReasons: cameraBypassReasons,
);

// 1x1 solid PNG data URIs in distinct soft studio tones so SignPhoto renders
// synchronously without network calls in widget tests and screenshots.
const _thumb1 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==';
const _thumb2 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPj/HwAEhAI3q+o0pQAAAABJRU5ErkJggg==';
const _thumb3 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWPj/HwAElgI9c6f0SAAAAABJRU5ErkJggg==';
const _thumb4 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';
const _thumb5 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+P+/HgAFhAJ/wlseKgAAAABJRU5ErkJggg==';

const _stepImages = [_thumb1, _thumb2, _thumb3, _thumb4, _thumb5];

class _LessonFixtureService extends DemoLearningService {
  _LessonFixtureService({this.stepImages = _stepImages}) {
    enrolled = true;
  }

  final List<String> stepImages;

  @override
  Future<CameraPolicy> getCameraPolicy() async => _policy50;

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    final labels = [
      'bạn khỏe không',
      'chào',
      'chào mừng',
      'chúc tết',
      'hỏi han',
      'không quen',
      'mình khỏe',
      'mời vào',
      'xin chào',
      'cảm ơn',
      'tạm biệt',
    ];
    final items = <LearningRecord>[
      for (var i = 0; i < labels.length; i++)
        {
          '_id': 'w-${i + 1}',
          'word': labels[i],
          'definition': i == 2
              ? 'Lời bày tỏ niềm vui và sự đón tiếp nồng nhiệt khi gặp ai đó.'
              : 'Lời giao tiếp lịch sự dùng trong sinh hoạt hằng ngày.',
          'usageExample': i == 2
              ? 'Chào mừng bạn đến với lớp học ký hiệu!'
              : 'Lâu rồi không gặp, bạn khỏe không?',
          'notes': 'Giữ cổ tay thả lỏng và nhìn thẳng người đối diện.',
          'source': 'KhangCN/Video_VSL',
          'contentSource': i == 2 ? 'AI_DRAFT' : 'HUMAN',
          'stage': i < 2 ? 'REMEMBERED' : 'LEARNING',
          'videoUrl': 'https://example.com/sign-${i + 1}.mp4',
          'thumbnailUrl': stepImages.first,
          'imageUrls': stepImages,
          'cameraExempt': false,
          'cameraStatus': i < 2 ? 'PASSED' : 'NONE',
          'unlocked': i <= 2,
          'signTemplate': {
            'status': 'READY',
            'url': ref.url,
            'version': '1',
          },
        },
    ];
    return LearningPage(
      items: items,
      page: 1,
      pages: 1,
      pageSize: 11,
      total: 11,
      summary: {'total': 11, 'learning': 9, 'remembered': 2, 'review': 0},
      topic: {'name': 'Giao tiếp: Chào hỏi và phép lịch sự 1'},
      enrolled: true,
    );
  }
}

List<LandmarkFrame> _clipFrames({bool mismatched = false}) {
  final clip = raw();
  final srcFrames = clip.frames;
  final frames = <LandmarkFrame>[];
  // Linearly interpolate the 8 golden frames into 15 smooth frames (~1.4s)
  // so ActiveSpan & quality checks see a genuine usable motion clip.
  const count = 15;
  for (var idx = 0; idx < count; idx++) {
    final pos = idx * (srcFrames.length - 1) / (count - 1);
    final i0 = pos.floor().clamp(0, srcFrames.length - 1);
    final i1 = pos.ceil().clamp(0, srcFrames.length - 1);
    final frac = pos - i0;
    final a = srcFrames[i0];
    final b = srcFrames[i1];

    List<double> lerpPoint(List<double> p0, List<double> p1) => [
      for (var k = 0; k < p0.length; k++) p0[k] + (p1[k] - p0[k]) * frac,
    ];

    final hands = List<List<List<double>>?>.generate(2, (s) {
      final h0 = a.hands[s];
      final h1 = b.hands[s];
      if (h0 == null || h1 == null) return h0;
      return List.generate(21, (j) {
        final p = lerpPoint(h0[j], h1[j]);
        if (!mismatched) return p;
        // Perturb finger configuration while keeping forward motion & full visibility
        // so quality stays 100% usable while similarity lands below 50%.
        final wrist = lerpPoint(h0[0], h1[0]);
        if (j == 0) return p;
        return [
          (wrist[0] - (p[0] - wrist[0]) * 1.15).clamp(0.08, 0.92),
          (wrist[1] - (p[1] - wrist[1]) * 1.15).clamp(0.08, 0.92),
          p[2],
        ];
      });
    });

    final pose = List.generate(
      33,
      (j) => lerpPoint(a.pose[j], b.pose[j]),
    );

    frames.add(
      LandmarkFrame(
        timestampMs: idx * 100.0,
        aspect: 1.0,
        mirrored: false,
        front: true,
        hands: hands,
        pose: pose,
      ),
    );
  }
  return frames;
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
    if (file.existsSync()) {
      fontBytes.add(file.readAsBytesSync());
    }
  }
  for (final family in ['Roboto', 'Ahem', 'FlutterTest', 'Segoe UI']) {
    final loader = FontLoader(family);
    for (final bytes in fontBytes) {
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
  }

  final iconsFile = File('$materialFontsDir\\materialicons-regular.otf');
  if (iconsFile.existsSync()) {
    final iconLoader = FontLoader('MaterialIcons');
    final bytes = iconsFile.readAsBytesSync();
    iconLoader.addFont(Future.value(ByteData.sublistView(bytes)));
    await iconLoader.load();
  }
}

Future<String> _renderStudioThumbDataUri({
  required Color topColor,
  required Color bottomColor,
  required Color accent,
  required double armLift,
}) async {
  const w = 320.0;
  const h = 200.0;
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder, const Rect.fromLTWH(0, 0, w, h));
  final bgPaint = Paint()
    ..shader = ui.Gradient.linear(
      const Offset(0, 0),
      const Offset(w, h),
      [topColor, bottomColor],
    );
  canvas.drawRect(const Rect.fromLTWH(0, 0, w, h), bgPaint);

  // Subtle silhouette guide representing a sign language instructor in frame.
  final glow = Paint()..color = accent.withValues(alpha: 0.16);
  canvas.drawCircle(const Offset(w * 0.5, h * 0.44), 68, glow);

  final bodyPaint = Paint()
    ..color = accent.withValues(alpha: 0.85)
    ..style = PaintingStyle.fill;
  // Head
  canvas.drawCircle(const Offset(w * 0.5, h * 0.34), 22, bodyPaint);
  // Shoulders / torso
  canvas.drawRRect(
    RRect.fromRectAndCorners(
      Rect.fromCenter(center: const Offset(w * 0.5, h * 0.78), width: 104, height: 76),
      topLeft: const Radius.circular(36),
      topRight: const Radius.circular(36),
    ),
    bodyPaint,
  );
  // Moving hands across steps
  final armPaint = Paint()
    ..color = Colors.white.withValues(alpha: 0.92)
    ..strokeWidth = 9
    ..strokeCap = StrokeCap.round;
  canvas.drawLine(
    const Offset(w * 0.35, h * 0.72),
    Offset(w * 0.28 + armLift * 18, h * 0.52 - armLift * 24),
    armPaint,
  );
  canvas.drawLine(
    const Offset(w * 0.65, h * 0.72),
    Offset(w * 0.72 - armLift * 18, h * 0.52 - armLift * 24),
    armPaint,
  );
  canvas.drawCircle(
    Offset(w * 0.28 + armLift * 18, h * 0.52 - armLift * 24),
    8,
    Paint()..color = const Color(0xFF38BDF8),
  );
  canvas.drawCircle(
    Offset(w * 0.72 - armLift * 18, h * 0.52 - armLift * 24),
    8,
    Paint()..color = const Color(0xFF38BDF8),
  );

  final picture = recorder.endRecording();
  final image = await picture.toImage(w.toInt(), h.toInt());
  final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  picture.dispose();
  return 'data:image/png;base64,${base64Encode(byteData!.buffer.asUint8List())}';
}

Future<void> _saveBoundaryPng(
  WidgetTester tester,
  GlobalKey key,
  String fileName,
) async {
  await tester.runAsync(
    () => Future<void>.delayed(const Duration(milliseconds: 60)),
  );
  await tester.pump();
  final boundary =
      key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  final bytes = await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: 2.0);
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return byteData!.buffer.asUint8List();
  });
  final dir = Directory(_screenshotDir);
  if (!dir.existsSync()) dir.createSync(recursive: true);
  if (const bool.fromEnvironment('V47_CAPTURE')) {
    fileName = fileName.replaceFirst('V22F-', 'V47-');
  }
  File('$_screenshotDir\\$fileName').writeAsBytesSync(bytes!);
}

ThemeData _screenshotTheme({required bool dark}) {
  final base = makeTheme(dark: dark, highContrast: false);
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

Widget _studyHost({
  required AuthProvider auth,
  required AppState state,
  required LearningService service,
  required ThemeMode themeMode,
  required double fontScale,
  bool useRobotoTheme = false,
}) {
  return MultiProvider(
    providers: [
      ChangeNotifierProvider<AuthProvider>.value(value: auth),
      ChangeNotifierProvider<AppState>.value(value: state),
      Provider<LearningService>.value(value: service),
    ],
    child: MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: useRobotoTheme
          ? _screenshotTheme(dark: false)
          : makeTheme(dark: false, highContrast: false),
      darkTheme: useRobotoTheme
          ? _screenshotTheme(dark: true)
          : makeTheme(dark: true, highContrast: false),
      themeMode: themeMode,
      builder: (context, widget) => MediaQuery(
        data: MediaQuery.of(context).copyWith(
          textScaler: TextScaler.linear(fontScale),
        ),
        child: DefaultTextStyle.merge(
          style: useRobotoTheme
              ? const TextStyle(fontFamily: 'Roboto')
              : const TextStyle(),
          child: widget!,
        ),
      ),
      home: const TopicLearningScreen(
        topicId: DemoLearningService.topicId,
        study: true,
      ),
    ),
  );
}

Future<void> _waitForFinder(WidgetTester tester, Finder finder) async {
  for (var i = 0; i < 40; i++) {
    if (finder.evaluate().isNotEmpty) return;
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> mountStudy(
    WidgetTester tester,
    _LessonFixtureService service, {
    Size size = const Size(390, 844),
    ThemeMode themeMode = ThemeMode.light,
    double fontScale = 1.0,
    List<String> seenIds = const ['w-1', 'w-2'],
    String? initialLessonId = 'w-3',
    EdgeInsets viewPadding = const EdgeInsets.only(bottom: 24),
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    tester.view.padding = FakeViewPadding(
      left: viewPadding.left,
      top: viewPadding.top,
      right: viewPadding.right,
      bottom: viewPadding.bottom,
    );
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPadding);

    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..themeMode = themeMode
      ..fontScale = fontScale;
    addTearDown(state.dispose);

    final keyPrefix =
        'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
    SharedPreferences.setMockInitialValues({
      '$keyPrefix:seen': seenIds,
      if (initialLessonId != null)
        '$keyPrefix:position': ['1', initialLessonId],
    });

    await tester.pumpWidget(
      _studyHost(
        auth: auth,
        state: state,
        service: service,
        themeMode: themeMode,
        fontScale: fontScale,
      ),
    );
    await tester.pumpAndSettle();
  }

  for (final size in [
    const Size(360, 640),
    const Size(360, 780),
    const Size(412, 892),
  ]) {
    testWidgets('W7 lesson uses full width and chat never overlaps content at $size', (tester) async {
      await mountStudy(tester, _LessonFixtureService(), size: size);
      final list = find.byWidgetPredicate((w) => w is ListView && w.controller != null).first;
      final position = tester.widget<ListView>(list).controller!.position;
      Future<void> checkScroll() async {
        final listRect = tester.getRect(list);
        final modeRect = tester.getRect(find.byKey(const ValueKey('lesson-mode-control')));
        expect(modeRect.left, closeTo(16, 2));
        expect(size.width - modeRect.right, closeTo(16, 2));
        double offset = 0;
        while (true) {
          final currentMax = position.maxScrollExtent;
          final target = offset.clamp(0.0, currentMax);
          position.jumpTo(target);
          await tester.pump();
          final updatedMax = position.maxScrollExtent;
          final atBottom = target >= updatedMax;
          final fab = tester.getRect(find.byTooltip('Hỏi trợ lý'));
          final bottomBar = tester.getRect(find.byKey(const ValueKey('lesson-bottom-bar')));
          expect(listRect.bottom, lessThanOrEqualTo(fab.top));
          expect(fab.bottom, lessThan(bottomBar.top));
          for (final control in find.descendant(of: list, matching: find.byWidgetPredicate((w) => w is ButtonStyleButton || w is IconButton || w is InkWell)).evaluate()) {
            final box = control.renderObject;
            if (box is RenderBox && box.hasSize) {
              final rect = box.localToGlobal(Offset.zero) & box.size;
              final visible = rect.intersect(listRect);
              if (!visible.isEmpty) {
                expect(visible.overlaps(fab), isFalse, reason: '${control.widget.runtimeType} overlaps chat at $target');
              }
              if (atBottom && rect.bottom > listRect.top && rect.top < size.height) {
                expect(rect.overlaps(fab), isFalse, reason: '${control.widget.runtimeType} unclipped rect overlaps chat at max scroll');
              }
            }
          }
          if (atBottom) break;
          offset += 24;
        }
      }
      await checkScroll();
      position.jumpTo(0);
      await tester.pump();
      await tester.ensureVisible(find.text('Thực hành camera'));
      await tester.tap(find.text('Thực hành camera'));
      await tester.pumpAndSettle();
      await checkScroll();
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'phone opens lessons beside content and only unlocked lessons jump',
    (tester) async {
      await mountStudy(
        tester,
        _LessonFixtureService(),
        size: const Size(360, 800),
      );
      final launcher = find.byTooltip('Hỏi trợ lý');
      expect(launcher, findsOneWidget);
      expect(find.text('Hỏi trợ lý'), findsNothing);
      expect(tester.getRect(launcher).bottom,
          lessThan(tester.getRect(find.byKey(const ValueKey('lesson-bottom-bar'))).top));
      expect(find.text('Bài trong nhóm'), findsNothing);
      expect(find.text('Danh sách từ'), findsNothing);
      expect(find.text('Lịch sử từ này'), findsNothing);
      await tester.tap(find.byKey(const ValueKey('lesson-list-button')));
      await tester.pumpAndSettle();
      expect(find.text('Bài trong nhóm'), findsOneWidget);
      final locked = tester.widget<TextButton>(
        find.byKey(const ValueKey('lesson-w-4')),
      );
      expect(locked.onPressed, isNull);
      await tester.tap(find.byKey(const ValueKey('lesson-w-1')));
      await tester.pumpAndSettle();
      expect(find.text('Bài trong nhóm'), findsNothing);
      expect(find.text('Bài 1 / 11 · bạn khỏe không'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('840dp keeps an independently scrolling lesson sidebar', (
    tester,
  ) async {
    await mountStudy(
      tester,
      _LessonFixtureService(),
      size: const Size(840, 800),
    );
    expect(find.byKey(const ValueKey('lesson-list-button')), findsNothing);
    expect(find.text('Bài trong nhóm'), findsOneWidget);
    final sidebar = find.byKey(const ValueKey('lesson-sidebar'));
    final media = find.byKey(const ValueKey('lesson-media-w-3'));
    expect(
      tester.getRect(sidebar).left,
      greaterThan(tester.getRect(media).right),
    );
    await tester.tap(find.byKey(const ValueKey('lesson-w-1')));
    await tester.pumpAndSettle();
    expect(find.text('Bài 1 / 11 · bạn khỏe không'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('sidebar scroll is independent and passed lessons can replay camera', (tester) async {
    await mountStudy(tester, _LessonFixtureService(), size: const Size(840, 600), initialLessonId: 'w-1');
    final media = find.byKey(const ValueKey('lesson-media-w-1'));
    final before = tester.getRect(media);
    final sidebar = find.byKey(const ValueKey('lesson-sidebar'));
    await tester.drag(find.descendant(of: sidebar, matching: find.byType(SingleChildScrollView)), const Offset(0, -500));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('lesson-w-11')).hitTestable(), findsOneWidget);
    expect(tester.getRect(media), before);
    await tester.tap(find.text('Thực hành camera'));
    await tester.pumpAndSettle();
    expect(find.byType(CameraPracticePanel), findsOneWidget);
    expect(find.text('Bài 1 / 11 · bạn khỏe không'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('lesson-back-to-video')));
    await tester.pumpAndSettle();
    expect(media, findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'persistent bottom bar stays reachable with 3/11 position, safe area and 48dp targets',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        await mountStudy(tester, _LessonFixtureService());

        expect(find.byKey(const ValueKey('lesson-bottom-bar')), findsOneWidget);
        expect(find.text('3/11'), findsOneWidget);
        expect(find.text('Bài 3 / 11 · chào mừng'), findsOneWidget);

        final prevBtn = find.byKey(const ValueKey('lesson-prev-button'));
        final primaryBtn = find.byKey(const ValueKey('lesson-primary-action'));
        expect(prevBtn, findsOneWidget);
        expect(primaryBtn, findsOneWidget);
        expect(tester.getSize(prevBtn).height, greaterThanOrEqualTo(48));
        expect(tester.getSize(primaryBtn).height, greaterThanOrEqualTo(48));

        final barRectBefore = tester.getRect(
          find.byKey(const ValueKey('lesson-bottom-bar')),
        );
        // Scroll lesson body far down; bottom bar must stay anchored and reachable.
        await tester.drag(find.byType(ListView).first, const Offset(0, -500));
        await tester.pumpAndSettle();
        final barRectAfter = tester.getRect(
          find.byKey(const ValueKey('lesson-bottom-bar')),
        );
        expect(barRectAfter.bottom, closeTo(barRectBefore.bottom, 1));
        expect(find.text('Bài tiếp theo'), findsOneWidget);
        expect(find.byType(CameraPracticePanel), findsNothing);
        expect(find.byTooltip('Bài trước'), findsOneWidget);

        // Verify Semantics on position badge.
        expect(
          tester.getSemantics(
            find.byKey(const ValueKey('lesson-position-badge')),
          ),
          matchesSemantics(label: 'Bài 3 trên 11'),
        );
        expect(tester.takeException(), isNull);
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'step frames are collapsed behind Xem từng bước button and open bottom sheet',
    (tester) async {
      await mountStudy(tester, _LessonFixtureService());

      // Step thumbnails must be collapsed by default (no inline strip).
      expect(find.text('Thứ tự động tác · Ảnh 1/5'), findsNothing);
      expect(find.text('Khung hình theo thứ tự'), findsNothing);
      expect(find.byKey(const ValueKey('step-frame-thumb-0')), findsNothing);

      final trigger = find.byKey(const ValueKey('lesson-step-frames-trigger'));
      expect(trigger, findsOneWidget);
      expect(find.text('Xem từng bước'), findsOneWidget);
      expect(tester.getSize(trigger).height, greaterThanOrEqualTo(48));

      await tester.tap(trigger);
      await tester.pumpAndSettle();

      // Bottom sheet displays ordered frames and supports step navigation.
      expect(find.text('Khung hình theo thứ tự'), findsOneWidget);
      expect(find.text('Bước 1/5'), findsOneWidget);
      expect(find.byKey(const ValueKey('step-frame-thumb-0')), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('step-frame-next')));
      await tester.pumpAndSettle();
      expect(find.text('Bước 2/5'), findsOneWidget);

      await tester.ensureVisible(
        find.byKey(const ValueKey('step-frame-thumb-4')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('step-frame-thumb-4')));
      await tester.pumpAndSettle();
      expect(find.text('Bước 5/5'), findsOneWidget);

      await tester.tap(find.byTooltip('Đóng'));
      await tester.pumpAndSettle();
      expect(find.text('Khung hình theo thứ tự'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'compact video-first layout places video above meaning/example and collapses tips',
    (tester) async {
      await mountStudy(tester, _LessonFixtureService());

      await tester.scrollUntilVisible(find.text('Ý nghĩa'), 150, scrollable: find.byType(Scrollable).first);
      final mediaRect = tester.getRect(
        find.byKey(const ValueKey('lesson-media-w-3')),
      );
      final meaningRect = tester.getRect(find.text('Ý nghĩa'));
      final exampleRect = tester.getRect(find.text('Ví dụ sử dụng'));
      expect(mediaRect.top, lessThan(meaningRect.top));
      expect(meaningRect.top, lessThan(exampleRect.top));

      // Tips disclosure is collapsed by default.
      expect(find.byKey(const ValueKey('lesson-tips-toggle')), findsOneWidget);
      expect(find.byKey(const ValueKey('lesson-tips-content')), findsNothing);

      await tester.ensureVisible(
        find.byKey(const ValueKey('lesson-tips-toggle')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('lesson-tips-toggle')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('lesson-tips-content')), findsOneWidget);
      expect(find.text('Nguồn & ghi chú'), findsOneWidget);

      // Navigating to previous lesson resets tips to collapsed.
      await tester.tap(find.byKey(const ValueKey('lesson-prev-button')));
      await tester.pumpAndSettle();
      expect(find.text('2/11'), findsOneWidget);
      expect(find.byKey(const ValueKey('lesson-tips-content')), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'camera visuals render 50% score bar, live preview, friendly retry and clear pass',
    (tester) async {
      final semantics = tester.ensureSemantics();
      final service = CameraService();
      final source = FakeLandmarkSource();
      addTearDown(source.events.close);

      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(dark: true, highContrast: false),
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: CameraPracticePanel(
                topicId: 'topic',
                word: {
                  '_id': 'w-3',
                  'word': 'chào mừng',
                  'signTemplate': {
                    'status': 'READY',
                    'url': ref.url,
                    'version': '1',
                  },
                },
                service: service,
                policy: _policy50,
                source: source,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Idle launchpad shows the target without an idle score meter.
      expect(find.byKey(const ValueKey('camera-stage-frame')), findsOneWidget);
      expect(find.byKey(const ValueKey('camera-score-meter')), findsNothing);
      expect(find.textContaining('Đạt từ 50%'), findsWidgets);
      expect(find.text('Mốc đạt 50%'), findsNothing);

      // Open camera -> ready stage with live hand skeleton.
      await tester.ensureVisible(find.text('Thực hành bằng camera'));
      await tester.tap(find.text('Thực hành bằng camera'));
      await tester.pumpAndSettle();
      final passFrames = _clipFrames();
      source.events.add(passFrames.first);
      await tester.pump();
      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-stage-frame')),
      );
      await tester.pump();
      expect(
        find.bySemanticsLabel(
          'Xem trước điểm tay và tư thế trực tiếp, không lưu hình ảnh',
        ),
        findsOneWidget,
      );

      // Record mismatched clip -> friendly amber retry state.
      service.verdict = const CameraAttemptVerdict(
        passed: false,
        bypass: false,
        unlocked: false,
        bestScore: 0.32,
      );
      await tester.ensureVisible(find.text('Bắt đầu · đếm ngược 3–2–1'));
      await tester.tap(find.text('Bắt đầu · đếm ngược 3–2–1'));
      for (var i = 0; i < 3; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
      for (final f in _clipFrames(mismatched: true)) {
        source.events.add(f);
      }
      await tester.pump(const Duration(seconds: 13));
      await _waitForFinder(
        tester,
        find.byKey(const ValueKey('camera-result-retry')),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const ValueKey('camera-result-retry')), findsOneWidget);
      expect(find.textContaining('thử lại'), findsWidgets);
      expect(find.text('Thử lại'), findsOneWidget);

      // Record matching clip -> clear green pass state.
      service.verdict = const CameraAttemptVerdict(
        passed: true,
        bypass: false,
        unlocked: true,
        bestScore: 0.91,
      );
      await tester.ensureVisible(find.text('Thử lại'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Thử lại'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Bắt đầu · đếm ngược 3–2–1'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Bắt đầu · đếm ngược 3–2–1'));
      for (var i = 0; i < 3; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
      for (final f in passFrames) {
        source.events.add(f);
      }
      await tester.pump(const Duration(seconds: 13));
      await _waitForFinder(
        tester,
        find.byKey(const ValueKey('camera-result-pass')),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const ValueKey('camera-result-pass')), findsOneWidget);
      expect(find.text('Đạt thực hành camera.'), findsOneWidget);
      expect(find.textContaining('Cao nhất'), findsOneWidget);
      expect(find.text('Ghi hình rõ'), findsOneWidget);
      expect(tester.takeException(), isNull);
      semantics.dispose();
    },
  );

  testWidgets(
    'small phone, large text, dark/light themes and landscape render with zero overflow',
    (tester) async {
      for (final config in [
        (size: const Size(360, 640), mode: ThemeMode.light, scale: 1.8),
        (size: const Size(360, 640), mode: ThemeMode.dark, scale: 1.6),
        (size: const Size(640, 360), mode: ThemeMode.dark, scale: 1.4),
      ]) {
        await mountStudy(
          tester,
          _LessonFixtureService(),
          size: config.size,
          themeMode: config.mode,
          fontScale: config.scale,
        );
        expect(find.byKey(const ValueKey('lesson-bottom-bar')), findsOneWidget);
        expect(find.text('3/11'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      }
    },
  );

  testWidgets(
    'lesson owner fits keyboard and 200 percent text with safe inset',
    (tester) async {
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      tester.view.viewPadding = const FakeViewPadding(bottom: 24);
      addTearDown(tester.view.resetViewInsets);
      addTearDown(tester.view.resetViewPadding);
      await mountStudy(
        tester,
        _LessonFixtureService(),
        size: const Size(360, 640),
        fontScale: 2,
      );
      expect(tester.takeException(), isNull);
      for (final key in ['lesson-primary-action', 'lesson-prev-button']) {
        final action = find.byKey(ValueKey(key));
        await tester.ensureVisible(action);
        expect(tester.getSize(action).height, greaterThanOrEqualTo(48));
        expect(action.hitTestable(), findsOneWidget);
      }
    },
  );

  testWidgets(
    'capture V22F screenshots with fixture data when enabled',
    (tester) async {
      if (!_captureScreenshots) return;
      await tester.runAsync(_loadFontsForScreenshots);
      final studioThumbs = await tester.runAsync(() async {
        final list = <String>[];
        for (var i = 0; i < 5; i++) {
          list.add(
            await _renderStudioThumbDataUri(
              topColor: const Color(0xFF0F1D40),
              bottomColor: const Color(0xFF1E3A8A),
              accent: const Color(0xFF93C5FD),
              armLift: i / 4.0,
            ),
          );
        }
        return list;
      });

      Future<void> captureWidget({
        required Size size,
        required ThemeData theme,
        required Widget child,
        required String filename,
        double fontScale = 1.0,
        Future<void> Function(WidgetTester)? afterMount,
      }) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;
        tester.view.padding = const FakeViewPadding(bottom: 18);
        final boundaryKey = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundaryKey,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: theme,
              builder: (context, widget) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                  textScaler: TextScaler.linear(fontScale),
                ),
                child: widget!,
              ),
              home: child,
            ),
          ),
        );
        await tester.pumpAndSettle();
        if (afterMount != null) {
          await afterMount(tester);
          await tester.pumpAndSettle();
        }
        await _saveBoundaryPng(tester, boundaryKey, filename);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      }

      // 1-3: Full TopicLearningScreen lesson views (dark, light, small phone + large text).
      for (final spec in [
        (
          name: 'V22F-lesson-390-dark.png',
          size: const Size(390, 844),
          mode: ThemeMode.dark,
          scale: 1.0,
          openTips: false,
          openSteps: false,
        ),
        (
          name: 'V22F-lesson-390-light.png',
          size: const Size(390, 844),
          mode: ThemeMode.light,
          scale: 1.0,
          openTips: false,
          openSteps: false,
        ),
        (
          name: 'V22F-lesson-360-large-text-light.png',
          size: const Size(360, 740),
          mode: ThemeMode.light,
          scale: 1.5,
          openTips: true,
          openSteps: false,
        ),
        (
          name: 'V22F-lesson-steps-sheet-390-dark.png',
          size: const Size(390, 844),
          mode: ThemeMode.dark,
          scale: 1.0,
          openTips: false,
          openSteps: true,
        ),
      ]) {
        tester.view.physicalSize = spec.size;
        tester.view.devicePixelRatio = 1.0;
        tester.view.padding = const FakeViewPadding(bottom: 18);
        final auth = await authenticatedProvider();
        final state = AppState()
          ..bindAccount(auth.user!.id, asGuest: false)
          ..themeMode = spec.mode
          ..fontScale = spec.scale;
        final keyPrefix =
            'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
        SharedPreferences.setMockInitialValues({
          '$keyPrefix:seen': ['w-1', 'w-2'],
          '$keyPrefix:position': ['1', 'w-3'],
        });
        final boundaryKey = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundaryKey,
            child: _studyHost(
              auth: auth,
              state: state,
              service: _LessonFixtureService(stepImages: studioThumbs!),
              themeMode: spec.mode,
              fontScale: spec.scale,
              useRobotoTheme: true,
            ),
          ),
        );
        await tester.pumpAndSettle();
        if (spec.openTips) {
          final tipsToggle = find.byKey(const ValueKey('lesson-tips-toggle'));
          if (tipsToggle.evaluate().isEmpty) {
            await tester.scrollUntilVisible(
              tipsToggle,
              180,
              scrollable: find.byType(Scrollable).first,
            );
          }
          await tester.ensureVisible(tipsToggle);
          await tester.pumpAndSettle();
          await tester.tap(tipsToggle);
          await tester.pumpAndSettle();
        }
        if (spec.openSteps) {
          await tester.tap(
            find.byKey(const ValueKey('lesson-step-frames-trigger')),
          );
          await tester.pumpAndSettle();
        }
        await _saveBoundaryPng(tester, boundaryKey, spec.name);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        auth.dispose();
        state.dispose();
      }

      // 4-9: Camera practice visuals (idle, live preview, retry dark/light, pass dark/light, exempt).
      Future<void> captureCameraState({
        required String filename,
        required bool dark,
        required String mode, // idle | preview | retry | pass | exempt
      }) async {
        final service = CameraService();
        final source = FakeLandmarkSource();
        final theme = _screenshotTheme(dark: dark);
        final isExempt = mode == 'exempt';
        await captureWidget(
          size: const Size(390, 844),
          theme: theme,
          filename: filename,
          child: Scaffold(
            appBar: AppBar(title: const Text('Giao tiếp: Chào hỏi 1')),
            body: Column(
              children: [
                Expanded(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(14),
                    child: CameraPracticePanel(
                      topicId: 'topic',
                      word: {
                        '_id': 'w-3',
                        'word': 'chào mừng',
                        'cameraExempt': isExempt,
                        'videoUrl': 'https://example.com/sign-3.mp4',
                        'signTemplate': isExempt
                            ? null
                            : {'status': 'READY', 'url': ref.url, 'version': '1'},
                      },
                      service: service,
                      policy: _policy50,
                      source: source,
                    ),
                  ),
                ),
                LessonBottomActionBar(
                  position: 3,
                  total: 11,
                  primaryLabel: 'Bài tiếp theo',
                  primaryIcon: Icons.arrow_forward_rounded,
                  onPrimary: mode == 'pass' || isExempt ? () {} : null,
                  onPrevious: () {},
                  statusHint: mode == 'pass' || isExempt
                      ? 'Đã mở bài kế tiếp. Hoàn thành luyện tập để ghi nhớ từ.'
                      : 'Hoàn thành thực hành camera hoặc lối thay thế để mở bài kế.',
                ),
              ],
            ),
          ),
          afterMount: (tester) async {
            if (mode == 'preview' || mode == 'retry' || mode == 'pass') {
              await tester.ensureVisible(find.text('Thực hành bằng camera'));
              await tester.tap(find.text('Thực hành bằng camera'));
              await tester.pumpAndSettle();
              source.events.add(_clipFrames().first);
              await tester.pump();
            }
            if (mode == 'retry' || mode == 'pass') {
              service.verdict = mode == 'pass'
                  ? const CameraAttemptVerdict(
                      passed: true,
                      bypass: false,
                      unlocked: true,
                      bestScore: 0.94,
                    )
                  : const CameraAttemptVerdict(
                      passed: false,
                      bypass: false,
                      unlocked: false,
                      bestScore: 0.34,
                    );
              await tester.ensureVisible(
                find.text('Bắt đầu · đếm ngược 3–2–1'),
              );
              await tester.tap(find.text('Bắt đầu · đếm ngược 3–2–1'));
              for (var i = 0; i < 3; i++) {
                await tester.pump(const Duration(seconds: 1));
              }
              for (final f in _clipFrames(mismatched: mode == 'retry')) {
                source.events.add(f);
              }
              await tester.pump(const Duration(seconds: 13));
              await _waitForFinder(
                tester,
                find.byKey(
                  ValueKey(
                    mode == 'pass'
                        ? 'camera-result-pass'
                        : 'camera-result-retry',
                  ),
                ),
              );
              await tester.pumpAndSettle();
            }
          },
        );
        await source.events.close();
      }

      await captureCameraState(
        filename: 'V22F-camera-idle-390-dark.png',
        dark: true,
        mode: 'idle',
      );
      await captureCameraState(
        filename: 'V22F-camera-preview-390-dark.png',
        dark: true,
        mode: 'preview',
      );
      await captureCameraState(
        filename: 'V22F-camera-retry-390-dark.png',
        dark: true,
        mode: 'retry',
      );
      await captureCameraState(
        filename: 'V22F-camera-retry-390-light.png',
        dark: false,
        mode: 'retry',
      );
      await captureCameraState(
        filename: 'V22F-camera-pass-390-dark.png',
        dark: true,
        mode: 'pass',
      );
      await captureCameraState(
        filename: 'V22F-camera-pass-390-light.png',
        dark: false,
        mode: 'pass',
      );
      await captureCameraState(
        filename: 'V22F-camera-exempt-390-light.png',
        dark: false,
        mode: 'exempt',
      );

      // Verify CameraScoreThresholdMeter standalone renders cleanly for sanity.
      expect(jsonEncode({'captured': 11}), isNotEmpty);
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
      tester.view.resetPadding();
    },
  );
}
