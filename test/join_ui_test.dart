import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/classrooms/class_qr_scanner.dart';
import 'package:sign_voice/features/classrooms/my_classes_screen.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'auth_fixtures.dart';
import 'classroom_fixtures.dart';

const _stage = String.fromEnvironment('JOINUI_STAGE');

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

Future<void> _loadRealFonts() async {
  final fonts = _findMaterialFontsDir();
  if (fonts == null) return;
  final text = FontLoader('Roboto');
  final fallback = FontLoader('Ahem');
  final testFont = FontLoader('FlutterTest');
  for (final name in [
    'roboto-regular.ttf',
    'roboto-medium.ttf',
    'roboto-bold.ttf',
  ]) {
    final bytes = File(
      '$fonts/$name',
    ).readAsBytes().then(ByteData.sublistView);
    text.addFont(bytes);
    fallback.addFont(bytes);
    testFont.addFont(bytes);
  }
  await text.load();
  await fallback.load();
  await testFont.load();
  final iconsFile = File('$fonts/materialicons-regular.otf');
  if (iconsFile.existsSync()) {
    await (FontLoader('MaterialIcons')..addFont(
          iconsFile.readAsBytes().then(ByteData.sublistView),
        ))
        .load();
  }
}

Future<void> _saveCapture(
  WidgetTester tester,
  GlobalKey boundary,
  String name,
) async {
  if (_stage.isEmpty) return;
  await tester.runAsync(() async {
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final file = File('E:/WorkSpace/SignVoice/Image/JOINUI-$_stage-$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(() async {
    if (_stage.isNotEmpty) await _loadRealFonts();
  });

  Future<GlobalKey> mountClasses(
    WidgetTester tester, {
    required bool dark,
    double scale = 1.0,
    String locale = 'vi',
  }) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final fixture = ClassroomFixture()
      ..items = [
        {
          ...myClassJson(state: 'ACTIVE'),
          'name': 'Test',
          'teacherName': 'QA ADMIN (test)',
          'classAlias': 'Tuệ',
        },
        {
          ...myClassJson(state: 'PENDING'),
          'classId': 'cccccccccccccccccccccccc',
          'name': 'Lớp giao tiếp cơ bản',
          'teacherName': 'Thầy Minh',
          'classAlias': 'Minh Anh',
        },
      ];
    final auth = AuthProvider(
      authService: FakeAuthService(restoredUser: testUser()),
    );
    await auth.initialize();
    final state = AppState()
      ..themeMode = dark ? ThemeMode.dark : ThemeMode.light;
    addTearDown(auth.dispose);
    addTearDown(state.dispose);
    addTearDown(fixture.api.dispose);

    final boundary = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: ChangeNotifierProvider.value(
          value: auth,
          child: AppScope(
            state: state,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              locale: Locale(locale),
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: makeTheme(dark: dark, highContrast: false),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(
                  context,
                ).copyWith(textScaler: TextScaler.linear(scale)),
                child: child!,
              ),
              home: MyClassesScreen(service: fixture.service),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return boundary;
  }

  for (final dark in [true, false]) {
    testWidgets(
      'MyClassesScreen 360x780 ${dark ? "dark" : "light"} compact layout',
      (tester) async {
        final boundary = await mountClasses(tester, dark: dark);
        final t = lookupAppLocalizations(const Locale('vi'));
        expect(find.text(t.classMyIntro), findsNothing);
        expect(find.text(t.classCodeShortHint), findsOneWidget);

        // Join input, QR scan button and Preview button sit on one row at 1x.
        final codeRect = tester.getRect(find.byKey(const Key('class-code')));
        final previewRect = tester.getRect(
          find.widgetWithText(AppButton, t.classPreview),
        );
        expect((codeRect.center.dy - previewRect.center.dy).abs(), lessThan(6));
        expect(previewRect.height, greaterThanOrEqualTo(48));

        final editBtn = find.byKey(const Key('class-alias-edit')).first;
        final leaveBtn = find.byKey(const Key('class-leave')).first;
        expect(tester.getSize(editBtn).shortestSide, greaterThanOrEqualTo(48));
        expect(tester.getSize(leaveBtn).shortestSide, greaterThanOrEqualTo(48));
        expect(tester.takeException(), isNull);

        await _saveCapture(
          tester,
          boundary,
          'my-classes-${dark ? "dark" : "light"}',
        );
        final semantics = tester.ensureSemantics();
        try {
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        } finally {
          semantics.dispose();
        }
      },
    );
  }

  for (final locale in ['vi', 'en']) {
    testWidgets(
      'MyClassesScreen 360x780 $locale at 200% text scale has 48dp targets',
      (tester) async {
        final boundary = await mountClasses(
          tester,
          dark: true,
          scale: 2.0,
          locale: locale,
        );
        final t = lookupAppLocalizations(Locale(locale));
        expect(find.text(t.classMyIntro), findsNothing);
        expect(find.text(t.classCodeShortHint), findsOneWidget);
        expect(tester.takeException(), isNull);
        if (locale == 'vi') {
          await _saveCapture(tester, boundary, 'my-classes-2x');
        }
        final semantics = tester.ensureSemantics();
        try {
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        } finally {
          semantics.dispose();
        }
      },
    );
  }

  for (final locale in ['vi', 'en']) {
    testWidgets(
      'ClassQrScanner 360x780 $locale has overlay, torch, close and hint',
      (tester) async {
        tester.view.physicalSize = const Size(360, 780);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final messenger =
            TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
        const methods = MethodChannel(
          'dev.steenbakker.mobile_scanner/scanner/method',
        );
        const events = MethodChannel(
          'dev.steenbakker.mobile_scanner/scanner/event',
        );
        const orientation = MethodChannel(
          'dev.steenbakker.mobile_scanner/scanner/deviceOrientation',
        );
        var torchToggles = 0;
        messenger.setMockMethodCallHandler(methods, (call) async {
          switch (call.method) {
            case 'state':
              return 1;
            case 'start':
              return {
                'textureId': 1,
                'cameraDirection': 0,
                'numberOfCameras': 1,
                'currentTorchState': 0,
                'handlesCropAndRotation': true,
                'naturalDeviceOrientation': 'PORTRAIT_UP',
                'sensorOrientation': 90,
                'size': {'width': 640.0, 'height': 480.0},
              };
            case 'toggleTorch':
              torchToggles++;
              return null;
            default:
              return null;
          }
        });
        messenger.setMockMethodCallHandler(events, (_) async => null);
        messenger.setMockMethodCallHandler(orientation, (_) async => null);
        addTearDown(() {
          for (final channel in [methods, events, orientation]) {
            messenger.setMockMethodCallHandler(channel, null);
          }
        });

        final boundary = GlobalKey();
        final t = lookupAppLocalizations(Locale(locale));
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundary,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              locale: Locale(locale),
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: makeTheme(dark: true, highContrast: false),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                  textScaler: TextScaler.linear(locale == 'en' ? 2.0 : 1.0),
                ),
                child: child!,
              ),
              home: Builder(
                builder: (context) => Scaffold(
                  body: Center(
                    child: FilledButton(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<String>(
                          builder: (_) => const ClassQrScanner(),
                        ),
                      ),
                      child: const Text('Open'),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Open'));
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('qr-overlay-frame')), findsOneWidget);
        expect(find.text(t.classQrHint), findsOneWidget);
        final closeBtn = find.byKey(const Key('qr-close'));
        final torchBtn = find.byKey(const Key('qr-torch'));
        expect(closeBtn, findsOneWidget);
        expect(torchBtn, findsOneWidget);
        expect(tester.getSize(closeBtn).shortestSide, greaterThanOrEqualTo(48));
        expect(tester.getSize(torchBtn).shortestSide, greaterThanOrEqualTo(48));
        expect(tester.takeException(), isNull);

        if (locale == 'vi') {
          await _saveCapture(tester, boundary, 'qr-scanner');
        }

        final semantics = tester.ensureSemantics();
        try {
          await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        } finally {
          semantics.dispose();
        }

        await tester.tap(torchBtn);
        await tester.pump();
        expect(torchToggles, 1);

        await tester.tap(closeBtn);
        await tester.pumpAndSettle();
        expect(find.byType(ClassQrScanner), findsNothing);
        expect(find.text('Open'), findsOneWidget);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
}
