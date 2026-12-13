import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/learning_hub.dart';
import 'package:sign_voice/features/library/library_screens.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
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

void main() {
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
      expect(find.text('Mở rộng tất cả'), findsNothing);
      expect(find.text('Lịch sử học tập'), findsOneWidget);
      expect(find.text('Thống kê & mục tiêu'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.text('Lịch sử học tập'), findsNothing);
      var menuFocused = false;
      for (var i = 0; i < 20 && !menuFocused; i++) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
        menuFocused =
            FocusManager.instance.primaryFocus?.context
                ?.findAncestorWidgetOfExactType<PopupMenuButton<String>>()
                ?.key ==
            const ValueKey('learning-menu');
      }
      expect(menuFocused, isTrue);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(find.text('Lịch sử học tập'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    } finally {
      semantics.dispose();
    }
  });
}
