import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_theme_models.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';
import 'package:sign_voice/features/learning/camera_review_model.dart';
import 'package:sign_voice/features/learning/camera_review_widgets.dart';

import 'controller_test.dart';

// Warm gold-on-charcoal custom theme matching the owner's lesson screenshot.
final _warmDarkTheme = makeTheme(
  dark: true,
  highContrast: false,
  activeTheme: const AppThemeItem(
    key: 'warm_gold_test',
    name: 'Warm Gold',
    tagline: '',
    order: 1,
    enabled: true,
    kind: 'STANDARD',
    artworkKey: 'none',
    motif: 'none',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFFB45309),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFD97706),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFFEF3C7),
        background: Color(0xFFFFFBEB),
        text: Color(0xFF1C1917),
        mutedText: Color(0xFF57534E),
        border: Color(0xFFD6D3D1),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFF3D57C),
        primaryContrast: Color(0xFF1A1508),
        accent: Color(0xFFF5B7A3),
        surface: Color(0xFF1C180B),
        surfaceAlt: Color(0xFF2B2410),
        background: Color(0xFF120F07),
        text: Color(0xFFF8F4E6),
        mutedText: Color(0xFFCBBF9B),
        border: Color(0xFF6B5B32),
      ),
    ),
  ),
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    final artifacts = File(Platform.resolvedExecutable).parent.parent.parent;
    final loader = FontLoader('Roboto');
    for (final name in ['regular', 'medium', 'bold', 'black']) {
      final bytes = await File.fromUri(
        artifacts.uri.resolve('material_fonts/roboto-$name.ttf'),
      ).readAsBytes();
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
    final icons = FontLoader('MaterialIcons');
    final iconBytes = await File.fromUri(
      artifacts.uri.resolve('material_fonts/MaterialIcons-Regular.otf'),
    ).readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(iconBytes)));
    await icons.load();
  });

  testWidgets('CAMUI clean panel: themed idle, retry, pass, and review card', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final boundaryKey = GlobalKey();
    final source = FakeLandmarkSource();
    addTearDown(source.events.close);

    Future<void> capture(String filename) async {
      final dir = Platform.environment['CAMUI_SHOTS'];
      if (dir == null || dir.isEmpty) return;
      final boundary =
          boundaryKey.currentContext!.findRenderObject()!
              as RenderRepaintBoundary;
      await tester.runAsync(() async {
        Directory(dir).createSync(recursive: true);
        final image = await boundary.toImage(pixelRatio: 2);
        final data = await image.toByteData(format: ui.ImageByteFormat.png);
        await File('$dir/$filename').writeAsBytes(data!.buffer.asUint8List());
        image.dispose();
      });
    }

    Widget wrap(Widget child, {ThemeData? theme}) => MaterialApp(
      theme: (theme ?? _warmDarkTheme).copyWith(
        textTheme: (theme ?? _warmDarkTheme).textTheme.apply(
          fontFamily: 'Roboto',
        ),
      ),
      home: Scaffold(
        body: RepaintBoundary(
          key: boundaryKey,
          child: SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: child,
            ),
          ),
        ),
      ),
    );

    const word = {
      '_id': 'entry-chuc-tet',
      'word': 'Chúc tết',
      'signTemplate': {
        'status': 'READY',
        'url':
            '/sign-media/tpl/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json',
        'version': '1',
      },
    };

    await tester.pumpWidget(
      wrap(
        CameraPracticePanel(
          topicId: 'topic',
          word: word,
          service: CameraService(),
          policy: const CameraPolicy(
            enabled: true,
            requiredForProgress: true,
            scoreThreshold: 0.5,
            qualityThreshold: 0.8,
            scorerVersion: 'landmark-dtw-v2',
            bypassReasons: cameraBypassReasons,
          ),
          source: source,
          onReviewSample: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Idle: clean single card, no framing guide, no empty stage frame, no idle score meter.
    expect(find.byKey(const ValueKey('camera-practice-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('camera-framing-guide')), findsNothing);
    expect(find.byKey(const ValueKey('camera-stage-frame')), findsNothing);
    expect(find.byType(CameraScoreThresholdMeter), findsNothing);
    expect(find.text('Thực hành bằng camera'), findsOneWidget);
    expect(find.text('Xem lại video mẫu'), findsOneWidget);
    await capture('camui-flutter-idle-dark.png');

    // Result: retry with single short tip & compact report icon.
    final dynamic state = tester.state(find.byType(CameraPracticePanel));
    final c = state.c as CameraPracticeController;
    c.phase = CameraPracticePhase.result;
    c.reasons = ['HAND_GAP', 'TOO_SHORT'];
    c.reportAttempt = {
      'attemptId': 'camui-retry',
      'entryId': 'entry-chuc-tet',
      'outcome': 'FAIL',
      'score': 0.42,
      'quality': 0.9,
      'reasons': ['HAND_GAP', 'TOO_SHORT'],
      'templateVersion': '1',
    };
    c.match = const MatchResult(
      distance: 0.58,
      score: 0.42,
      quality: MatchQuality(usable: true, fps: 18),
      reasons: ['HAND_GAP', 'TOO_SHORT'],
    );
    c.verdict = const CameraAttemptVerdict(
      passed: false,
      bypass: false,
      unlocked: false,
      bestScore: 0.42,
    );
    c.notifyListeners();
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('camera-result-retry')), findsOneWidget);
    expect(find.byKey(const ValueKey('camera-result-tip')), findsOneWidget);
    expect(find.byTooltip('Báo chấm sai'), findsOneWidget);
    expect(find.byType(Chip), findsNothing);
    await capture('camui-flutter-result-retry-dark.png');

    // A scored missing-hand failure has one correction even without reason codes.
    for (final side in ['left', 'right']) {
      c.reasons = [];
      c.match = MatchResult(
        distance: 0.51,
        score: 0.49,
        quality: const MatchQuality(usable: true, fps: 18),
        reasons: const [],
        components: {'missingHand': side},
      );
      c.notifyListeners();
      await tester.pumpAndSettle();
      final tip = find.byKey(const ValueKey('camera-result-tip'));
      expect(tip, findsOneWidget);
      expect(
        tester.widget<Text>(tip).data,
        startsWith(
          '${side == 'left' ? 'Tay trái' : 'Tay phải'} chưa vào đủ khung camera: đưa cả hai tay',
        ),
      );
      expect(find.byKey(const ValueKey('camera-result-retry')), findsOneWidget);
      expect(c.verdict!.unlocked, isFalse);
      expect(c.match!.score, 0.49);
    }

    c.reasons = ['LOW_FPS'];
    c.notifyListeners();
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('camera-result-tip')), findsNothing);
    expect(find.textContaining('Tay phải chưa vào đủ'), findsNothing);
    expect(find.textContaining('khung/giây'), findsOneWidget);

    // Result: pass state.
    c.reasons = [];
    c.reportAttempt = {
      'attemptId': 'camui-pass',
      'entryId': 'entry-chuc-tet',
      'outcome': 'PASS',
      'score': 0.84,
      'quality': 0.95,
      'reasons': <String>[],
      'templateVersion': '1',
    };
    c.match = const MatchResult(
      distance: 0.16,
      score: 0.84,
      quality: MatchQuality(usable: true, fps: 20),
      reasons: [],
    );
    c.verdict = const CameraAttemptVerdict(
      passed: true,
      bypass: false,
      unlocked: true,
      bestScore: 0.84,
    );
    c.notifyListeners();
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('camera-result-pass')), findsOneWidget);
    expect(find.byKey(const ValueKey('camera-result-tip')), findsNothing);
    await capture('camui-flutter-result-pass-dark.png');

    // Light theme idle check.
    await tester.pumpWidget(
      wrap(
        CameraPracticePanel(
          topicId: 'topic',
          word: word,
          service: CameraService(),
          policy: const CameraPolicy(
            enabled: true,
            requiredForProgress: true,
            scoreThreshold: 0.5,
            qualityThreshold: 0.8,
            scorerVersion: 'landmark-dtw-v2',
            bypassReasons: cameraBypassReasons,
          ),
          source: source,
          onReviewSample: () {},
        ),
        theme: makeTheme(dark: false, highContrast: false),
      ),
    );
    await tester.pumpAndSettle();
    await capture('camui-flutter-idle-light.png');

    // Review stage card idle (no giant fake viewfinder before turning camera on).
    await tester.pumpWidget(
      wrap(
        CameraReviewStageCard(
          word: const CameraReviewWord(
            entryId: 'entry-chuc-tet',
            topicId: 'topic',
            word: 'Chúc tết',
            definition: 'Đến thăm và nói lời chúc đầu năm mới.',
            signTemplate: {
              'status': 'READY',
              'url':
                  '/sign-media/tpl/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json',
              'version': '1',
            },
          ),
          service: CameraService(),
          policy: const CameraPolicy(
            enabled: true,
            requiredForProgress: false,
            scoreThreshold: 0.5,
            qualityThreshold: 0.8,
            scorerVersion: 'landmark-dtw-v2',
            bypassReasons: cameraBypassReasons,
          ),
          stage: ReviewStage.prepare,
          checkMode: WordCheckMode.camera,
          onStageChanged: (_) {},
          onResult: (_) {},
          onNext: () {},
          nextLabel: 'Tiếp theo',
          onForceSelfCheck: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('camera-stage-frame')), findsNothing);
    expect(find.byKey(const ValueKey('camera-review-enable-btn')), findsOneWidget);
    await capture('camui-flutter-review-idle-dark.png');

    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
