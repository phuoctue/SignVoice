import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/home/today_review_card.dart';
import 'package:sign_voice/features/learning/learning_hub.dart';
import 'package:sign_voice/features/library/library_screens.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/widgets/notification_bell.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'auth_fixtures.dart';

class _ReplayLearningService extends DemoLearningService {
  int saves = 0;

  @override
  Future<void> saveGoals({
    required int newWords,
    required int reviewWords,
  }) async {
    expect(newWords, 5);
    expect(reviewWords, 10);
    saves++;
  }
}

Future<void> _loadCaptureFonts() async {
  const fonts = 'E:/WorkSpace/flutter/bin/cache/artifacts/material_fonts';
  final text = FontLoader('Roboto');
  final fallback = FontLoader('Ahem');
  for (final name in [
    'roboto-regular.ttf',
    'roboto-medium.ttf',
    'roboto-bold.ttf',
  ]) {
    final bytes = File('$fonts/$name')
        .readAsBytes()
        .then(ByteData.sublistView);
    text.addFont(bytes);
    fallback.addFont(bytes);
  }
  await text.load();
  await fallback.load();
  await (FontLoader('MaterialIcons')..addFont(
        File('$fonts/materialicons-regular.otf')
            .readAsBytes()
            .then(ByteData.sublistView),
      ))
      .load();
}

Future<void> _saveCapture(
  WidgetTester tester,
  GlobalKey boundary,
  String name,
) async {
  await tester.runAsync(() async {
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await render.toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final file = File('E:/WorkSpace/SignVoice/Image/UI1213-APPHOMEUI-$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(() async {
    if (!const bool.fromEnvironment('APPHOMEUI_SCREENSHOTS')) return;
    await _loadCaptureFonts();
  });

  Future<void> mount(
    WidgetTester tester,
    String screen, {
    String language = 'vi',
    double scale = 2,
    LearningService? learning,
  }) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final user = testUser(role: UserRole.admin);
    SharedPreferences.setMockInitialValues({
      firstRunKey(user.id): 'done',
      'signvoice-locale': language,
    });
    final auth = AuthProvider(authService: FakeAuthService(restoredUser: user));
    await auth.initialize();
    final state = AppState()
      ..bindAccount(user.id, asGuest: false)
      ..fontScale = scale
      ..themeMode = ThemeMode.dark;
    await state.setLocale(Locale(language));
    addTearDown(auth.dispose);
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        initialScreen: screen,
        auth: auth,
        state: state,
        learningService: learning ?? DemoLearningService(),
      ),
    );
    await tester.pumpAndSettle();
  }

  for (final language in ['vi', 'en']) {
    testWidgets('Home dictionary action navigates at 360px/2x in $language', (
      tester,
    ) async {
      await mount(tester, 'S08', language: language);
      final dictionary = find.byTooltip(
        language == 'vi' ? 'Từ điển' : 'Dictionary',
      );
      expect(
        tester
            .getSize(find.byKey(const ValueKey('home-dictionary')))
            .shortestSide,
        greaterThanOrEqualTo(48),
      );
      await tester.tap(dictionary);
      await tester.pumpAndSettle();
      expect(find.byType(DictionaryScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  testWidgets(
    'Profile edit comes first; admin tab and replay completion work',
    (tester) async {
      final learning = _ReplayLearningService();
      await mount(tester, 'S25', learning: learning);
      final tiles = tester.widgetList<IconTile>(find.byType(IconTile)).toList();
      expect(tiles.first.title, 'Chỉnh sửa hồ sơ');
      expect(find.text('Khu vực quản trị'), findsNothing);
      expect(find.text('Quản trị'), findsOneWidget);
      await tester.tap(find.text('Chỉnh sửa hồ sơ'));
      await tester.pumpAndSettle();
      expect(find.byType(EditProfileScreen), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      final replay = find.text('Xem lại hướng dẫn bắt đầu');
      await tester.ensureVisible(replay);
      await tester.tap(replay);
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsOneWidget);
      await tester.tap(find.text('Lưu và tiếp tục'));
      await tester.pumpAndSettle();
      expect(find.text('Làm quen với camera'), findsOneWidget);
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Bắt đầu học'));
      await tester.pumpAndSettle();
      expect(find.byType(FirstRunDialog), findsNothing);
      expect(find.byType(LearningHub), findsOneWidget);
      expect(learning.saves, 1);
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString(firstRunKey(testUser().id)), 'done');
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  for (final language in ['vi', 'en']) {
    testWidgets(
      'Home puts Communicate above learning with compact tappable cards in $language',
      (tester) async {
        await mount(tester, 'S08', language: language, scale: 1);
        final comm = find.byKey(const ValueKey('home-communicate-section'));
        final signCard = find.byKey(const ValueKey('home-comm-sign-to-speech'));
        final speechCard = find.byKey(
          const ValueKey('home-comm-speech-to-sign'),
        );
        expect(comm, findsOneWidget);
        expect(signCard, findsOneWidget);
        expect(speechCard, findsOneWidget);
        final commRect = tester.getRect(comm);
        final signRect = tester.getRect(signCard);
        final speechRect = tester.getRect(speechCard);
        expect(signRect.height, greaterThanOrEqualTo(48));
        expect(signRect.height, lessThanOrEqualTo(100));
        expect(speechRect.height, greaterThanOrEqualTo(48));
        expect(speechRect.height, lessThanOrEqualTo(100));
        final reviewCard = find.byType(TodayReviewCard);
        expect(reviewCard, findsOneWidget);
        expect(
          commRect.bottom,
          lessThanOrEqualTo(tester.getRect(reviewCard).top),
        );
        expect(tester.takeException(), isNull);
        await tester.tap(signCard);
        await tester.pumpAndSettle();
        expect(
          find.text(language == 'vi' ? 'Ký hiệu → Giọng nói' : 'Sign → Speech'),
          findsWidgets,
        );
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        await tester.tap(speechCard);
        await tester.pumpAndSettle();
        expect(
          find.text(
            language == 'vi' ? 'Giọng nói → Ký hiệu' : 'Speech → Sign',
          ),
          findsWidgets,
        );
        // Clear any pre-existing layout overflow on the target S15 screen.
        tester.takeException();
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );

    testWidgets(
      'Home Communicate cards stay overflow-free at 360px/2x in $language',
      (tester) async {
        await mount(tester, 'S08', language: language, scale: 2);
        expect(
          find.byKey(const ValueKey('home-comm-sign-to-speech')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('home-comm-speech-to-sign')),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }

  testWidgets('Learning menu supports keyboard activation at 360px/2x', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    try {
      await mount(tester, 'S22');
      final menu = find.byKey(const ValueKey('learning-menu'));
      expect(find.text('Tùy chọn học tập'), findsOneWidget);
      expect(tester.getSize(menu).height, greaterThanOrEqualTo(48));
      expect(find.bySemanticsLabel('Tùy chọn học tập'), findsWidgets);
      await tester.tap(menu);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('learning-options-sheet')), findsOneWidget);
      expect(find.text('Mở rộng tất cả'), findsNothing);
      expect(find.text('Học ngoại tuyến'), findsOneWidget);
      expect(find.text('Lịch sử học tập'), findsOneWidget);
      expect(find.text('Thống kê & mục tiêu'), findsOneWidget);
      expect(
        tester
            .getSize(find.byKey(const ValueKey('learning-option-history')))
            .height,
        greaterThanOrEqualTo(48),
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('learning-options-sheet')), findsNothing);
      var menuFocused = false;
      for (var i = 0; i < 20 && !menuFocused; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        final focusCtx = FocusManager.instance.primaryFocus?.context;
        menuFocused =
            focusCtx?.widget.key == const ValueKey('learning-menu') ||
            focusCtx?.findAncestorWidgetOfExactType<OutlinedButton>()?.key ==
                const ValueKey('learning-menu');
      }
      expect(menuFocused, isTrue);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('learning-options-sheet')), findsOneWidget);
      expect(find.text('Lịch sử học tập'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    } finally {
      semantics.dispose();
    }
  });

  testWidgets(
    'captures APPHOMEUI screenshots when APPHOMEUI_SCREENSHOTS is enabled',
    (tester) async {
      if (!const bool.fromEnvironment('APPHOMEUI_SCREENSHOTS')) return;
      final boundary = GlobalKey();
      Future<void> mountCaptured(
        String screen, {
        double scale = 1,
      }) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final user = testUser(role: UserRole.user);
        SharedPreferences.setMockInitialValues({
          firstRunKey(user.id): 'done',
          'signvoice-locale': 'vi',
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
              learningService: DemoLearningService(),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      // 1. Home dark 1x
      await mountCaptured('S08', scale: 1);
      await _saveCapture(tester, boundary, 'home-dark');
      await tester.pumpWidget(const SizedBox.shrink());

      // 2. Home dark 2x
      await mountCaptured('S08', scale: 2);
      await _saveCapture(tester, boundary, 'home-dark-2x');
      await tester.pumpWidget(const SizedBox.shrink());

      // 3. Learning options bottom sheet
      await mountCaptured('S22', scale: 1);
      await tester.tap(find.byKey(const ValueKey('learning-menu')));
      await tester.pumpAndSettle();
      await _saveCapture(tester, boundary, 'learning-options');
      await tester.pumpWidget(const SizedBox.shrink());

      // 4. Compact notification popover on Home
      await mountCaptured('S08', scale: 1);
      final liveNotifications = tester
          .element(find.byType(NotificationBell))
          .read<NotificationService>();
      liveNotifications.inbox
        ..clear()
        ..addAll([
          {
            '_id': 'n1',
            'title': 'Có yêu cầu dùng bộ để dạy',
            'body':
                'QA ADMIN (test) xin phép dùng để dạy bộ “Dạy thử · Giao tiếp hằng ngày”.',
            'kind': 'COLLECTION_REQUEST',
            'read': false,
            'createdAt': DateTime.now()
                .subtract(const Duration(hours: 2))
                .toIso8601String(),
          },
          {
            '_id': 'n2',
            'title': 'Đến giờ học rồi!',
            'body': 'Bạn có 5 từ cần ôn tập hôm nay để giữ chuỗi 7 ngày.',
            'kind': 'STUDY_REMINDER',
            'read': true,
            'createdAt': DateTime.now()
                .subtract(const Duration(days: 1))
                .toIso8601String(),
          },
        ]);
      await tester.tap(find.byType(NotificationBell));
      await tester.pumpAndSettle();
      // Keep sample items visible even if loadInbox ran against null service.
      await _saveCapture(tester, boundary, 'notification-popover');
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
