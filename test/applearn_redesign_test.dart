import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_visuals.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/today_queue_card.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'camera_practice/controller_test.dart'
    show CameraService, FakeLandmarkSource, policy, ref;

const _parentCommId = '650000000000000000000100';
String _commChildId(int index) =>
    '650000000000000000001${index.toString().padLeft(3, '0')}';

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
  for (final name in [
    'roboto-regular.ttf',
    'roboto-medium.ttf',
    'roboto-bold.ttf',
  ]) {
    final bytes = File('$fonts/$name').readAsBytes().then(ByteData.sublistView);
    text.addFont(bytes);
    fallback.addFont(bytes);
  }
  await text.load();
  await fallback.load();
  final iconsFile = File('$fonts/materialicons-regular.otf');
  if (iconsFile.existsSync()) {
    await (FontLoader(
      'MaterialIcons',
    )..addFont(iconsFile.readAsBytes().then(ByteData.sublistView))).load();
  }
}

Future<void> _saveShot(
  WidgetTester tester,
  GlobalKey boundary,
  String phase,
  String name,
) async {
  await tester.runAsync(() async {
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final file = File('E:/WorkSpace/SignVoice/Image/APPLEARN-$phase-$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

class _ApplearnAdminService extends AdminWorkspaceService {
  @override
  Future<List<AdminRecord>> activeCategories() async => [
    {
      '_id': _parentCommId,
      'name': 'Giao tiếp và câu hỏi',
      'slug': 'giao-tiep-va-cau-hoi',
      'description': 'Chủ đề của kho ảnh/video ký hiệu tham khảo.',
      'sortOrder': 1,
      'wordCount': 0,
    },
    for (var i = 1; i <= 19; i++)
      {
        '_id': _commChildId(i),
        'name': i == 1
            ? 'Giao tiếp: Câu hỏi thường ngày 1'
            : i == 2
            ? 'Giao tiếp: Chào hỏi và phép lịch sự 1'
            : 'Giao tiếp: Bài học $i',
        'slug': 'giao-tiep-$i',
        'sortOrder': i,
        'wordCount': i == 1 ? 12 : 10,
        'parentId': _parentCommId,
      },
  ];
}

class _ApplearnLearningService extends DemoLearningService {
  _ApplearnLearningService({
    this.dueCount = 0,
    this.remaining = 10,
    this.reviewedToday = 0,
    this.dailyLimit = 10,
    this.mistakeTotal = 0,
  });

  int dueCount;
  int remaining;
  int reviewedToday;
  int dailyLimit;
  int mistakeTotal;
  final mistakePages = <int>[];

  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async =>
      LearningPage(
        items: [
          {
            'topic': {
              '_id': _commChildId(1),
              'name': 'Giao tiếp: Câu hỏi thường ngày 1',
            },
            'summary': {
              'total': 12,
              'remembered': 2,
              'learning': 10,
              'review': 0,
            },
          },
        ],
        total: 1,
        pages: 1,
        summary: {
          'total': 12,
          'remembered': 2,
          'learning': 10,
          'review': 0,
          'sentenceReview': 0,
        },
      );

  @override
  Future<List<LearningRecord>> progressSummary({String? parentId}) async => [];

  @override
  Future<ReviewQueue> reviewQueue() async {
    final itemCount = dueCount < remaining ? dueCount : remaining;
    return ReviewQueue.decode({
      'items': [
        for (var i = 0; i < itemCount; i++)
          {
            'type': 'WORD',
            'entryId': (i + 1).toRadixString(16).padLeft(24, '0'),
            'topicId': _commChildId(1),
            'topicTitle': 'Giao tiếp',
            'word': i == 0 ? 'Xin chào' : 'Từ $i',
            'stage': 'REVIEW',
            'dueAt': null,
            'stubborn': i == 0,
          },
      ],
      'counts': {
        'words': dueCount,
        'sentences': 0,
        'total': dueCount,
        'reviewedToday': reviewedToday,
        'remaining': remaining,
      },
      'dailyLimit': dailyLimit,
      'timeZone': 'Asia/Ho_Chi_Minh',
      'date': '2026-12-15',
      'estimatedMinutes': (itemCount / 2).ceil(),
      'degraded': false,
      'message': itemCount > 0
          ? ''
          : remaining == 0 && reviewedToday > 0
          ? 'Bạn đã đạt mục tiêu ôn hôm nay. Hẹn gặp bạn ngày mai!'
          : 'Hôm nay chưa có từ hoặc câu cần ôn. Hãy tiếp tục học nhé!',
    });
  }

  @override
  Future<MistakesPage> mistakes({int page = 1}) async {
    mistakePages.add(page);
    final totalPages = mistakeTotal == 0 ? 0 : (mistakeTotal / 20).ceil();
    final start = (page - 1) * 20;
    final end = start + 20 > mistakeTotal ? mistakeTotal : start + 20;
    final items = start >= mistakeTotal
        ? <Map<String, dynamic>>[]
        : [
            for (var i = start; i < end; i++)
              {
                '_id': (i + 1).toRadixString(16).padLeft(24, '0'),
                'entryId': (i + 1).toRadixString(16).padLeft(24, '0'),
                'word': 'Từ lỗi ${i + 1}',
                'topicId': _commChildId(1),
                'topicName': 'Giao tiếp',
                'attempts': 3,
                'misses': 2,
                'missRate': 67,
                'resolved': false,
                'latestMatched': false,
                'lastWrongAt': '2026-12-14T06:00:00.000Z',
                'lastReviewedAt': '2026-12-14T07:00:00.000Z',
              },
          ];
    return MistakesPage.decode({
      'items': items,
      'windowDays': 90,
      'counts': {
        'total': mistakeTotal,
        'unresolved': mistakeTotal,
        'resolved': 0,
      },
      'pagination': {
        'page': page,
        'pageSize': 20,
        'total': mistakeTotal,
        'totalPages': totalPages,
      },
    });
  }

  @override
  Future<SentenceMistakesPage> sentenceMistakes({int page = 1}) async =>
      SentenceMistakesPage.decode({
        'windowDays': 7,
        'items': <dynamic>[],
        'counts': {
          'total': 0,
          'resolved': 0,
          'unresolved': 0,
          'unavailable': 0,
        },
        'pagination': {'page': 1, 'pageSize': 20, 'total': 0, 'totalPages': 0},
      });
}

void main() {
  setUpAll(_loadRealFonts);

  testWidgets('captures APPLEARN screenshots when APPLEARN_SHOTS is set', (
    tester,
  ) async {
    const phase = String.fromEnvironment('APPLEARN_SHOTS');
    if (phase.isEmpty) return;

    final boundary = GlobalKey();
    Future<void> mountScreen(
      String screen, {
      required _ApplearnLearningService learning,
      double scale = 1,
    }) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final user = testUser(role: UserRole.user);
      SharedPreferences.setMockInitialValues({
        firstRunKey(user.id): 'done',
        'signvoice-locale': 'vi',
        'camera_practice_duration': 'custom',
        'camera_practice_custom_ms': 2000,
      });
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: user),
      );
      await auth.initialize();
      final state = AppState()
        ..bindAccount(user.id, asGuest: false)
        ..fontScale = scale
        ..themeMode = ThemeMode.dark;
      await state.setLocale(const Locale('vi'));
      addTearDown(auth.dispose);
      addTearDown(state.dispose);
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: SignVoiceApp(
            initialScreen: screen,
            auth: auth,
            state: state,
            learningService: learning,
            adminService: _ApplearnAdminService(),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    // 1. Home Ôn hôm nay (nothing due)
    await mountScreen('S08', learning: _ApplearnLearningService(dueCount: 0));
    await _saveShot(tester, boundary, phase, 'home-today-empty');
    await tester.pumpWidget(const SizedBox.shrink());

    // 2. Home Ôn hôm nay (items due)
    await mountScreen('S08', learning: _ApplearnLearningService(dueCount: 3));
    await _saveShot(tester, boundary, phase, 'home-today-due');
    await tester.pumpWidget(const SizedBox.shrink());

    // 3. Learning Hub (Khám phá)
    await mountScreen('S22', learning: _ApplearnLearningService(dueCount: 0));
    await _saveShot(tester, boundary, phase, 'hub');

    // 4. Tùy chọn học tập sheet
    await tester.tap(find.byKey(const ValueKey('learning-menu')));
    await tester.pumpAndSettle();
    await _saveShot(tester, boundary, phase, 'options-sheet');
    await tester.pumpWidget(const SizedBox.shrink());

    // 5. Sổ lỗi screen
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: makeTheme(dark: true, highContrast: false),
          locale: const Locale('vi'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: MistakesScreen(service: _ApplearnLearningService()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _saveShot(tester, boundary, phase, 'mistakes');
    await tester.pumpWidget(const SizedBox.shrink());

    // 6. Topic group detail ("Giao tiếp và câu hỏi")
    await mountScreen(
      '/learn/topic/$_parentCommId',
      learning: _ApplearnLearningService(),
    );
    await _saveShot(tester, boundary, phase, 'topic-group');
    await tester.pumpWidget(const SizedBox.shrink());

    // 7. Lesson camera practice panel
    SharedPreferences.setMockInitialValues({
      'camera_practice_duration': 'custom',
      'camera_practice_custom_ms': 2000,
    });
    final source = FakeLandmarkSource();
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: makeTheme(dark: true, highContrast: false),
          locale: const Locale('vi'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(14),
              child: CameraPracticePanel(
                topicId: _commChildId(1),
                word: {
                  '_id': 'entry-1',
                  'word': 'bạn khỏe không',
                  'signTemplate': {
                    'status': 'READY',
                    'url': ref.url,
                    'version': '1',
                  },
                },
                service: CameraService(),
                policy: policy,
                source: source,
                onReviewSample: () {},
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _saveShot(tester, boundary, phase, 'camera-practice');
    await tester.pumpWidget(const SizedBox.shrink());
    await source.events.close();
  });

  for (final locale in ['vi', 'en']) {
    for (final scale in [1.0, 2.0]) {
      testWidgets(
        'APPLEARN #47/#48/#50/#49/#57/#51/#52 verified ($locale, ${scale}x, 360x780)',
        (tester) async {
          tester.view.physicalSize = const Size(360, 780);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          final user = testUser(role: UserRole.user);
          SharedPreferences.setMockInitialValues({
            firstRunKey(user.id): 'done',
            'signvoice-locale': locale,
            'camera_practice_duration': 'custom',
            'camera_practice_custom_ms': 4500,
          });
          final auth = AuthProvider(
            authService: FakeAuthService(restoredUser: user),
          );
          await auth.initialize();
          final state = AppState()
            ..bindAccount(user.id, asGuest: false)
            ..fontScale = scale
            ..themeMode = ThemeMode.dark;
          await state.setLocale(Locale(locale));
          addTearDown(auth.dispose);
          addTearDown(state.dispose);

          // #47 Home Ôn hôm nay: nothing-due state has chip, no disabled CTA, no Sổ lỗi button
          await tester.pumpWidget(
            SignVoiceApp(
              initialScreen: 'S08',
              auth: auth,
              state: state,
              learningService: _ApplearnLearningService(dueCount: 0),
              adminService: _ApplearnAdminService(),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(TodayQueueCard), findsOneWidget);
          expect(
            find.byKey(const ValueKey('today-queue-chip')),
            findsOneWidget,
          );
          expect(
            find.text(locale == 'vi' ? '0 đến hạn' : '0 due'),
            findsOneWidget,
          );
          expect(find.byKey(const ValueKey('today-queue-start')), findsNothing);
          expect(
            find.text(locale == 'vi' ? 'Sổ lỗi' : 'Mistakes notebook'),
            findsNothing,
          );
          expect(tester.takeException(), isNull);

          // #47 Home Ôn hôm nay: due state shows count/min chip + 1 primary button (48dp)
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pumpWidget(
            SignVoiceApp(
              initialScreen: 'S08',
              auth: auth,
              state: state,
              learningService: _ApplearnLearningService(dueCount: 3),
              adminService: _ApplearnAdminService(),
            ),
          );
          await tester.pumpAndSettle();
          expect(
            find.text(
              locale == 'vi' ? '3 đến hạn · ~2 phút' : '3 due · ~2 min',
            ),
            findsOneWidget,
          );
          final startBtn = find.byKey(const ValueKey('today-queue-start'));
          expect(startBtn, findsOneWidget);
          expect(tester.getSize(startBtn).height, greaterThanOrEqualTo(48));
          expect(tester.takeException(), isNull);

          // #48 Hub has no TodayQueueCard; #50 options sheet opens MistakesScreen
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pumpWidget(
            SignVoiceApp(
              initialScreen: 'S22',
              auth: auth,
              state: state,
              learningService: _ApplearnLearningService(dueCount: 3),
              adminService: _ApplearnAdminService(),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byType(TodayQueueCard), findsNothing);
          await tester.tap(find.byKey(const ValueKey('learning-menu')));
          await tester.pumpAndSettle();
          final mistakesOption = find.byKey(
            const ValueKey('learning-option-mistakes'),
          );
          expect(mistakesOption, findsOneWidget);
          expect(
            tester.getSize(mistakesOption).height,
            greaterThanOrEqualTo(48),
          );
          await tester.ensureVisible(mistakesOption);
          await tester.tap(mistakesOption);
          await tester.pumpAndSettle();

          // #49 Sổ lỗi redesigned screen
          expect(find.byType(MistakesScreen), findsOneWidget);
          expect(
            find.byKey(const ValueKey('mistakes-stat-chips')),
            findsOneWidget,
          );
          expect(find.byKey(const ValueKey('mistakes-filter')), findsOneWidget);
          expect(
            find.byKey(const ValueKey('mistakes-refresh')),
            findsOneWidget,
          );
          expect(
            find.byKey(const ValueKey('sentence-mistakes-refresh')),
            findsOneWidget,
          );
          expect(find.text('Trang 1/1'), findsNothing);
          expect(
            find.text(
              locale == 'vi'
                  ? 'Lượt chấm gần nhất trong 7 ngày, tự động hết hạn.'
                  : 'Server-scored answers from the last 7 days; older items expire.',
            ),
            findsOneWidget,
          );
          expect(tester.takeException(), isNull);

          // #57 Topic group detail compact header + horizontal filter rail
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pumpWidget(
            SignVoiceApp(
              initialScreen: '/learn/topic/$_parentCommId',
              auth: auth,
              state: state,
              learningService: _ApplearnLearningService(),
              adminService: _ApplearnAdminService(),
            ),
          );
          await tester.pumpAndSettle();
          expect(
            find.byKey(const ValueKey('parent-topic-header')),
            findsOneWidget,
          );
          expect(
            find.text(
              locale == 'vi'
                  ? '19 chủ đề · 192 ký hiệu · 0/19 xong'
                  : '19 topics · 192 signs · 0/19 done',
            ),
            findsOneWidget,
          );
          expect(
            find.text(locale == 'vi' ? 'Từ điển' : 'Dictionary'),
            findsNothing,
          );
          expect(
            find.text('Chủ đề của kho ảnh/video ký hiệu tham khảo.'),
            findsNothing,
          );
          expect(
            find.byKey(const ValueKey('parent-status-filter-rail')),
            findsOneWidget,
          );
          expect(tester.takeException(), isNull);

          // #51/#52 Camera practice frame & compact duration stepper
          final source = FakeLandmarkSource();
          await tester.pumpWidget(
            MaterialApp(
              theme: makeTheme(dark: true, highContrast: false),
              locale: Locale(locale),
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              supportedLocales: AppLocalizations.supportedLocales,
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(scale)),
                child: child!,
              ),
              home: Scaffold(
                body: SingleChildScrollView(
                  padding: const EdgeInsets.all(14),
                  child: CameraPracticePanel(
                    topicId: _commChildId(1),
                    word: {
                      '_id': 'entry-1',
                      'word': 'bạn khỏe không',
                      'signTemplate': {
                        'status': 'READY',
                        'url': ref.url,
                        'version': '1',
                      },
                    },
                    service: CameraService(),
                    policy: policy,
                    source: source,
                    onReviewSample: () {},
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(
            find.text(
              locale == 'vi'
                  ? 'Sẵn sàng thực hành “bạn khỏe không”'
                  : 'Ready to practise “bạn khỏe không”',
            ),
            findsOneWidget,
          );
          expect(find.textContaining('ngồi lùi ra'), findsNothing);
          expect(
            find.text(
              locale == 'vi'
                  ? 'Sẵn sàng bật camera'
                  : 'Ready to turn on the camera',
            ),
            findsNothing,
          );
          expect(
            find.text(locale == 'vi' ? '2–8 giây' : '2–8 seconds'),
            findsNothing,
          );
          final decBtn = find.byKey(const ValueKey('camera-duration-dec'));
          final incBtn = find.byKey(const ValueKey('camera-duration-inc'));
          final durationField = find.byKey(
            const ValueKey('camera-custom-duration'),
          );
          expect(tester.getSize(decBtn).shortestSide, greaterThanOrEqualTo(48));
          expect(tester.getSize(incBtn).shortestSide, greaterThanOrEqualTo(48));
          expect(
            tester.getSize(durationField).shortestSide,
            greaterThanOrEqualTo(48),
          );
          await tester.ensureVisible(incBtn);
          await tester.tap(incBtn);
          await tester.pumpAndSettle();
          expect(
            tester.widget<TextFormField>(durationField).controller!.text,
            '5,0',
          );
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox.shrink());
          await source.events.close();
        },
      );

      testWidgets(
        'APPLEARN FIX1 regressions: daily limit due count, pager shrink, 48dp bounds, idle stage ($locale, ${scale}x)',
        (tester) async {
          tester.view.physicalSize = const Size(360, 780);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          SharedPreferences.setMockInitialValues({
            'camera_practice_duration': 'custom',
            'camera_practice_custom_ms': 4500,
          });
          final semantics = tester.ensureSemantics();
          try {
            Widget wrapApp(Widget home) => MaterialApp(
              theme: makeTheme(dark: true, highContrast: false),
              locale: Locale(locale),
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              supportedLocales: AppLocalizations.supportedLocales,
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(scale)),
                child: child!,
              ),
              home: home,
            );

            // 1. Daily limit with total=3, remaining=0, reviewedToday=10, limit=10: no false zero, CTA absent
            await tester.pumpWidget(
              wrapApp(
                Scaffold(
                  body: SingleChildScrollView(
                    padding: const EdgeInsets.all(14),
                    child: TodayQueueCard(
                      service: _ApplearnLearningService(
                        dueCount: 3,
                        remaining: 0,
                        reviewedToday: 10,
                        dailyLimit: 10,
                      ),
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(
              find.text(
                locale == 'vi'
                    ? '3 đến hạn · Đạt mục tiêu'
                    : '3 due · Goal met',
              ),
              findsOneWidget,
            );
            expect(
              find.text(locale == 'vi' ? '0 đến hạn' : '0 due'),
              findsNothing,
            );
            expect(
              find.byKey(const ValueKey('today-queue-start')),
              findsNothing,
            );
            expect(
              find.text(
                'Bạn đã đạt mục tiêu ôn hôm nay. Hẹn gặp bạn ngày mai!',
              ),
              findsOneWidget,
            );
            expect(tester.takeException(), isNull);

            // 2 & 3A. Mistakes pagination shrink (21 -> 20) clamps back to page 1 + populated CheckboxListTile >= 48dp
            final mistakesService = _ApplearnLearningService(mistakeTotal: 21);
            await tester.pumpWidget(
              wrapApp(MistakesScreen(service: mistakesService)),
            );
            await tester.pumpAndSettle();
            final firstTile = find.byType(CheckboxListTile).first;
            expect(tester.getSize(firstTile).height, greaterThanOrEqualTo(48));
            expect(
              tester.getSemantics(firstTile).rect.height,
              greaterThanOrEqualTo(48),
            );
            expect(
              tester
                  .getSize(find.byKey(const ValueKey('mistakes-refresh')))
                  .shortestSide,
              greaterThanOrEqualTo(48),
            );
            final nextBtn = find.text(
              locale == 'vi' ? 'Trang sau' : 'Next page',
            );
            await tester.ensureVisible(nextBtn);
            await tester.tap(nextBtn);
            await tester.pumpAndSettle();
            expect(mistakesService.mistakePages, [1, 2]);
            expect(find.text('Từ lỗi 21'), findsOneWidget);

            mistakesService.mistakeTotal = 20;
            await tester.tap(find.byKey(const ValueKey('mistakes-refresh')));
            await tester.pumpAndSettle();
            expect(mistakesService.mistakePages, [1, 2, 2, 1]);
            expect(find.text('Từ lỗi 1'), findsOneWidget);
            expect(
              find.text(locale == 'vi' ? 'Trang 1/1' : 'Page 1/1'),
              findsNothing,
            );
            await tester.tap(find.byKey(const ValueKey('mistakes-refresh')));
            await tester.pumpAndSettle();
            expect(mistakesService.mistakePages, [1, 2, 2, 1, 1]);
            expect(tester.takeException(), isNull);

            // 3B & 4. Duration field >= 48dp (widget + semantics) and idle CameraStageFrame shows only ready prompt
            final source = FakeLandmarkSource();
            await tester.pumpWidget(
              wrapApp(
                Scaffold(
                  body: SingleChildScrollView(
                    padding: const EdgeInsets.all(14),
                    child: CameraPracticePanel(
                      topicId: _commChildId(1),
                      word: {
                        '_id': 'entry-1',
                        'word': 'bạn khỏe không',
                        'signTemplate': {
                          'status': 'READY',
                          'url': ref.url,
                          'version': '1',
                        },
                      },
                      service: CameraService(),
                      policy: policy,
                      source: source,
                      onReviewSample: () {},
                    ),
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();

            final durationField = find.byKey(
              const ValueKey('camera-custom-duration'),
            );
            expect(
              tester.getSize(durationField).shortestSide,
              greaterThanOrEqualTo(48),
            );
            expect(
              tester.getSemantics(durationField).rect.height,
              greaterThanOrEqualTo(48),
            );

            final stageTexts = find.descendant(
              of: find.byType(CameraStageFrame),
              matching: find.byType(Text),
            );
            final expectedReady = locale == 'vi'
                ? 'Sẵn sàng thực hành “bạn khỏe không”'
                : 'Ready to practise “bạn khỏe không”';
            expect(stageTexts, findsOneWidget);
            expect(tester.widget<Text>(stageTexts).data, expectedReady);
            expect(
              find.descendant(
                of: find.byType(CameraStageFrame),
                matching: find.textContaining('82%'),
              ),
              findsNothing,
            );

            // Active camera phase preserves threshold chip, phase badge, and framing guidance inside CameraStageFrame
            final openCameraBtn = find.text(
              locale == 'vi' ? 'Thực hành bằng camera' : 'Practise with camera',
            );
            await tester.ensureVisible(openCameraBtn);
            await tester.tap(openCameraBtn);
            await tester.pumpAndSettle();
            expect(
              find.descendant(
                of: find.byType(CameraStageFrame),
                matching: find.textContaining('82%'),
              ),
              findsOneWidget,
            );
            expect(
              find.descendant(
                of: find.byType(CameraStageFrame),
                matching: find.text(locale == 'vi' ? 'Sẵn sàng' : 'Ready'),
              ),
              findsOneWidget,
            );
            expect(
              find.descendant(
                of: find.byType(CameraStageFrame),
                matching: find.textContaining(
                  locale == 'vi' ? 'ngồi lùi ra' : 'Sit back',
                ),
              ),
              findsOneWidget,
            );
            expect(tester.takeException(), isNull);
            await tester.pumpWidget(const SizedBox.shrink());
            await source.events.close();
          } finally {
            semantics.dispose();
          }
        },
      );
    }
  }
}
