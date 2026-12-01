import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'auth_fixtures.dart';
import 'sentence_fixtures.dart';

const _writeScreenshots = bool.fromEnvironment('WRITE_V28_SCREENSHOTS');
const _outputDir = r'E:\WorkSpace\SignVoice\Image';

bool _fontsLoaded = false;

Future<void> _loadRealFonts() async {
  if (_fontsLoaded) return;
  _fontsLoaded = true;

  // Locate Flutter SDK material_fonts (Roboto + MaterialIcons) for crisp Vietnamese text.
  final flutterBin = Platform.resolvedExecutable;
  final candidates = <String>[
    '${File(flutterBin).parent.parent.parent.path}${Platform.pathSeparator}artifacts${Platform.pathSeparator}material_fonts',
    '${File(flutterBin).parent.parent.path}${Platform.pathSeparator}artifacts${Platform.pathSeparator}material_fonts',
  ];
  String? materialDir;
  for (final dir in candidates) {
    if (Directory(dir).existsSync()) {
      materialDir = dir;
      break;
    }
  }
  if (materialDir == null) {
    final envRoot = Platform.environment['FLUTTER_ROOT'];
    if (envRoot != null) {
      final dir =
          '$envRoot${Platform.pathSeparator}bin${Platform.pathSeparator}cache${Platform.pathSeparator}artifacts${Platform.pathSeparator}material_fonts';
      if (Directory(dir).existsSync()) materialDir = dir;
    }
  }

  Future<void> loadFont(String family, List<String> paths) async {
    final loader = FontLoader(family);
    var added = 0;
    for (final path in paths) {
      final file = File(path);
      if (file.existsSync()) {
        final bytes = await file.readAsBytes();
        loader.addFont(Future.value(ByteData.sublistView(bytes)));
        added++;
      }
    }
    if (added > 0) await loader.load();
  }

  if (materialDir != null) {
    final robotoFiles = [
      '$materialDir${Platform.pathSeparator}roboto-regular.ttf',
      '$materialDir${Platform.pathSeparator}roboto-medium.ttf',
      '$materialDir${Platform.pathSeparator}roboto-bold.ttf',
      '$materialDir${Platform.pathSeparator}roboto-black.ttf',
    ];
    for (final family in const ['Roboto', 'Segoe UI', 'FlutterTest', 'Ahem']) {
      await loadFont(family, robotoFiles);
    }
    await loadFont('MaterialIcons', [
      '$materialDir${Platform.pathSeparator}materialicons-regular.otf',
    ]);
  }
}

Future<void> _captureBoundary(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String filename,
) async {
  if (!_writeScreenshots) return;
  await tester.runAsync(() async {
    final dir = Directory(_outputDir);
    if (!dir.existsSync()) dir.createSync(recursive: true);
    final boundary =
        boundaryKey.currentContext!.findRenderObject()!
            as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2.0);
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    if (byteData == null) return;
    final file = File('$_outputDir${Platform.pathSeparator}$filename');
    await file.writeAsBytes(byteData.buffer.asUint8List(), flush: true);
  });
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<GlobalKey> mountCaptureApp(
    WidgetTester tester, {
    required String screen,
    required FakeSentenceService sentenceService,
    Size size = const Size(390, 844),
    ThemeMode themeMode = ThemeMode.light,
    double fontScale = 1.0,
  }) async {
    if (_writeScreenshots) {
      await tester.runAsync(_loadRealFonts);
    }
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..themeMode = themeMode
      ..fontScale = fontScale;
    addTearDown(state.dispose);

    final boundaryKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundaryKey,
        child: SignVoiceApp(
          auth: auth,
          state: state,
          initialScreen: screen,
          learningService: SentenceTopicLearningService(),
          adminService: SentenceTopicAdminService(),
          sentenceService: sentenceService,
        ),
      ),
    );
    await tester.pumpAndSettle();
    return boundaryKey;
  }

  testWidgets('render V28 screenshots for all sentence unit states', (
    tester,
  ) async {
    // 1 & 2. Topic card (mobile light & dark)
    for (final (mode, suffix) in [
      (ThemeMode.light, 'light'),
      (ThemeMode.dark, 'dark'),
    ]) {
      final key = await mountCaptureApp(
        tester,
        screen: '/learn/topic/$kSentenceTopicId',
        sentenceService: FakeSentenceService(),
        themeMode: mode,
      );
      final card = find.byKey(const ValueKey('topic-sentence-card'));
      await tester.ensureVisible(card);
      await tester.pumpAndSettle();
      expect(card, findsOneWidget);
      await _captureBoundary(tester, key, 'V28-topic-card-mobile-$suffix.png');
    }

    // 3 & 4. Watch & Pick Meaning before submission (mobile light & dark)
    for (final (mode, suffix) in [
      (ThemeMode.light, 'light'),
      (ThemeMode.dark, 'dark'),
    ]) {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        themeMode: mode,
      );
      expect(find.byKey(const ValueKey('sentence-watch-question')), findsOneWidget);
      await _captureBoundary(tester, key, 'V28-watch-mobile-$suffix.png');
    }

    // 5. Watch & Pick Meaning wide 2-column layout (light)
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    try {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        size: const Size(1180, 900),
        themeMode: ThemeMode.light,
      );
      expect(find.byKey(const ValueKey('sentence-watch-question')), findsOneWidget);
      await _captureBoundary(tester, key, 'V28-watch-wide-light.png');
    } finally {
      debugDefaultTargetPlatformOverride = null;
    }

    // 6. Correct feedback + Đúng ngay lần đầu chip (mobile light)
    {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        themeMode: ThemeMode.light,
      );
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-0')));
      await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-feedback')));
      await tester.pumpAndSettle();
      expect(find.text('Đúng ngay lần đầu'), findsOneWidget);
      await _captureBoundary(tester, key, 'V28-correct-mobile-light.png');
    }

    // 7. Wrong answer + Lần thử đầu chưa đạt + Thử lại với lượt mới (mobile dark)
    {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        themeMode: ThemeMode.dark,
      );
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-1')));
      await tester.tap(find.byKey(const ValueKey('sentence-option-1')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-feedback')));
      await tester.pumpAndSettle();
      expect(find.text('Lần thử đầu chưa đạt'), findsOneWidget);
      await _captureBoundary(tester, key, 'V28-wrong-retry-mobile-dark.png');
    }

    // 8. Conditional ARRANGE_SIGNS (mobile dark)
    {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        themeMode: ThemeMode.dark,
      );
      await tester.tap(find.byKey(const ValueKey('sentence-mobile-list-toggle')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('sentence-unit-row-2')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('sentence-mode-ARRANGE_SIGNS')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-bank-$kArrangeEntry1Id')),
      );
      await tester.tap(
        find.byKey(const ValueKey('sentence-bank-$kArrangeEntry1Id')),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-bank-$kArrangeEntry2Id')),
      );
      await tester.tap(
        find.byKey(const ValueKey('sentence-bank-$kArrangeEntry2Id')),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-arrange-submit-btn')),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sentence-arrange-question')), findsOneWidget);
      await _captureBoundary(tester, key, 'V28-arrange-mobile-dark.png');
    }

    // 9 & 10. Locked state (mobile dark + mobile light with 1.4x large text)
    for (final (mode, scale, filename) in [
      (ThemeMode.dark, 1.0, 'V28-locked-mobile-dark.png'),
      (ThemeMode.light, 1.4, 'V28-locked-mobile-light-largetext.png'),
    ]) {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        themeMode: mode,
        fontScale: scale,
      );
      await tester.tap(find.byKey(const ValueKey('sentence-mobile-list-toggle')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('sentence-unit-row-3')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sentence-locked-panel')), findsOneWidget);
      await _captureBoundary(tester, key, filename);
    }

    // 11 & 12. Completion screen (mobile light & dark)
    for (final (mode, suffix) in [
      (ThemeMode.light, 'light'),
      (ThemeMode.dark, 'dark'),
    ]) {
      final key = await mountCaptureApp(
        tester,
        screen: topicSentencesRoute(kSentenceTopicId),
        sentenceService: FakeSentenceService(),
        themeMode: mode,
      );
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-0')));
      await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-next-unit-btn')));
      await tester.tap(find.byKey(const ValueKey('sentence-next-unit-btn')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-1')));
      await tester.tap(find.byKey(const ValueKey('sentence-option-1')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('sentence-finish-btn')));
      await tester.tap(find.byKey(const ValueKey('sentence-finish-btn')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sentence-completion')), findsOneWidget);
      await _captureBoundary(tester, key, 'V28-completion-mobile-$suffix.png');
    }

    expect(tester.takeException(), isNull);
  });
}
