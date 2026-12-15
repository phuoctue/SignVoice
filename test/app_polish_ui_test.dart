import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/classrooms/my_classes_screen.dart';
import 'package:sign_voice/features/learning/collection_permissions.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'classroom_fixtures.dart';

const _captureStage = String.fromEnvironment('APPPOLISH_STAGE');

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

Future<bool> _loadRealFonts() async {
  final fonts = _findMaterialFontsDir();
  if (fonts == null) return false;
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
  return true;
}

Future<void> _saveCapture(
  WidgetTester tester,
  GlobalKey boundary,
  String name,
) async {
  if (_captureStage.isEmpty) return;
  await tester.runAsync(() async {
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final file = File(
      'E:/WorkSpace/SignVoice/Image/APPPOLISH-$_captureStage-$name.png',
    );
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

class _PolishCollectionService extends LearningService {
  static const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  static const code = 'dddddddddddddddddddddddddddddddd';

  LearningRecord settings = {
    '_id': id,
    'name': 'Đi khám bệnh',
    'description': 'Bộ ký hiệu cho tình huống hằng ngày.',
    'shared': true,
    'shareCode': code,
    'discoverable': false,
    'wordCount': 3,
    'libraryWordCount': 3,
    'personalWordCount': 0,
    'reviewCount': 1,
    'allowSaveForLearning': true,
    'allowTeaching': false,
  };

  LearningRecord permissionStatus = {
    'own': false,
    'allowed': false,
    'grant': {
      'status': 'PENDING',
    },
  };

  final requests = <LearningRecord>[
    {
      'id': 'req-1',
      'teacherName': 'Minh Anh',
      'kind': 'LEARN',
      'status': 'PENDING',
      'version': 2,
      'message': 'Mình muốn lưu bộ này để tự ôn hằng ngày.',
    },
    {
      'id': 'req-2',
      'teacherName': 'Cô Lan',
      'kind': 'TEACH',
      'status': 'APPROVED',
      'version': 3,
    },
  ];

  @override
  Future<LearningRecord> collectionRead(
    String path, {
    int page = 1,
    String search = '',
  }) async => {
    'collection': {...settings},
    'items': [
      {
        '_id': 'bbbbbbbbbbbbbbbbbbbbbbbb',
        'word': 'xin chào',
        'thumbnailUrl': '',
        'imageUrls': <String>[],
        'videoUrl': '',
        'definition': 'Lời chào hỏi cơ bản.',
        'stage': 'REVIEW',
      },
      {
        '_id': 'cccccccccccccccccccccccc',
        'word': 'cảm ơn',
        'thumbnailUrl': '',
        'imageUrls': <String>[],
        'videoUrl': '',
        'definition': 'Bày tỏ lòng biết ơn.',
        'stage': 'LEARNING',
      },
    ],
    'pagination': {'page': 1, 'pages': 1, 'total': 2},
    'summary': {'total': 2, 'review': 1, 'remembered': 0},
  };

  @override
  Future<LearningRecord> collectionPermissionStatus(String code) async => {
    ...permissionStatus,
  };

  @override
  Future<LearningRecord> collectionPermissionRequests(
    String id, {
    int page = 1,
  }) async => {
    'items': requests.map((row) => {...row}).toList(),
    'pages': 1,
  };
}

void main() {
  setUpAll(() async {
    await _loadRealFonts();
  });

  testWidgets('MyClassesScreen dark 360x780 visual and accessibility checks', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final fixture = ClassroomFixture()
      ..invitations = [
        {...classPreviewJson(), 'id': invitationId},
      ]
      ..items = [
        myClassJson(state: 'ACTIVE', current: false),
        {
          ...myClassJson(state: 'PENDING'),
          'classId': 'cccccccccccccccccccccccc',
          'name': 'Lớp giao tiếp cơ bản',
          'teacherName': 'Thầy Minh',
        },
      ];
    final auth = AuthProvider(
      authService: FakeAuthService(restoredUser: testUser()),
    );
    await auth.initialize();
    final state = AppState()..themeMode = ThemeMode.dark;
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
              locale: const Locale('vi'),
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: makeTheme(dark: true, highContrast: false),
              home: MyClassesScreen(service: fixture.service),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _saveCapture(tester, boundary, 'my-classes');

    final semantics = tester.ensureSemantics();
    try {
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    } finally {
      semantics.dispose();
    }

    // Scroll to show class cards clearly and capture
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -420));
    await tester.pumpAndSettle();
    await _saveCapture(tester, boundary, 'my-classes-cards');
  });

  testWidgets('MyClassesScreen consent panel dark 360x780 and 2x scale', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final fixture = ClassroomFixture();
    final auth = AuthProvider(
      authService: FakeAuthService(restoredUser: testUser()),
    );
    await auth.initialize();
    final state = AppState()..themeMode = ThemeMode.dark;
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
              locale: const Locale('vi'),
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              theme: makeTheme(dark: true, highContrast: false),
              home: MyClassesScreen(service: fixture.service, code: 'ABCD-2345'),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Trước khi tham gia lớp'));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -280));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _saveCapture(tester, boundary, 'class-consent');
  });

  testWidgets('Collection share, publish, requests and shared permission dark 360x780', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final service = _PolishCollectionService();
    final auth = await authenticatedProvider();
    final state = AppState()..themeMode = ThemeMode.dark;
    addTearDown(auth.dispose);
    addTearDown(state.dispose);

    final boundary = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: SignVoiceApp(
          auth: auth,
          state: state,
          learningService: service,
          initialScreen: '/collections/${_PolishCollectionService.id}',
        ),
      ),
    );
    await tester.pumpAndSettle();
    state.update(() => state.themeMode = ThemeMode.dark);
    await tester.pumpAndSettle();

    // Open Share dialog
    await tester.tap(find.byTooltip('Quản lý bộ'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Chia sẻ bộ'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _saveCapture(tester, boundary, 'collection-share');

    // Open Publish dialog (with 2 permission switches)
    final publishSwitch = find.text('Hiện trong khám phá công khai');
    await tester.ensureVisible(publishSwitch);
    await tester.pumpAndSettle();
    await tester.tap(publishSwitch);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _saveCapture(tester, boundary, 'collection-publish');

    final semantics = tester.ensureSemantics();
    try {
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    } finally {
      semantics.dispose();
    }

    // Close Publish and Share dialogs
    await tester.tap(find.text('Để riêng tư'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đóng'));
    await tester.pumpAndSettle();

    // Open Requests dialog
    final reqBtn = find.text('Yêu cầu quyền dùng bộ');
    await tester.ensureVisible(reqBtn);
    await tester.pumpAndSettle();
    await tester.tap(reqBtn);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _saveCapture(tester, boundary, 'collection-requests');

    final reqSemantics = tester.ensureSemantics();
    try {
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    } finally {
      reqSemantics.dispose();
    }
  });

  testWidgets('Shared collection permission card dark 360x780 and 2x scale', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final service = _PolishCollectionService();
    final auth = await authenticatedProvider();
    final state = AppState()..themeMode = ThemeMode.dark;
    addTearDown(auth.dispose);
    addTearDown(state.dispose);

    final boundary = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: SignVoiceApp(
          auth: auth,
          state: state,
          learningService: service,
          initialScreen: '/collections/shared/${_PolishCollectionService.code}',
        ),
      ),
    );
    await tester.pumpAndSettle();
    state.update(() => state.themeMode = ThemeMode.dark);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _saveCapture(tester, boundary, 'shared-permission');

    final semantics = tester.ensureSemantics();
    try {
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    } finally {
      semantics.dispose();
    }

    // Also verify 200% text scale renders cleanly without overflow
    state.update(() => state.fontScale = 2.0);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    if (_captureStage == 'after') {
      await _saveCapture(tester, boundary, 'shared-permission-2x');
    }
  });

  testWidgets('CollectionPublishDialog and CollectionRequestsDialog at 2x dark', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final service = _PolishCollectionService();
    final boundary = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          locale: const Locale('vi'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: makeTheme(dark: true, highContrast: false),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: const TextScaler.linear(2.0)),
            child: child!,
          ),
          home: Scaffold(
            body: Builder(
              builder: (context) => Center(
                child: FilledButton(
                  onPressed: () => showDialog<void>(
                    context: context,
                    builder: (_) => CollectionPublishDialog(
                      id: _PolishCollectionService.id,
                      initial: service.settings,
                      service: service,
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
    expect(tester.takeException(), isNull);
    if (_captureStage == 'after') {
      await _saveCapture(tester, boundary, 'collection-publish-2x');
    }
  });
}
