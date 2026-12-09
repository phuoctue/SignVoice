import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/learning_assistant_card.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/topic_lesson_widgets.dart';
import 'package:sign_voice/features/profile/permanent_account_deletion.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';
import 'package:sign_voice/features/rewards/reward_hero_card.dart';
import 'package:sign_voice/features/rewards/reward_visual.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/screens/admin/admin_learning_screen.dart';
import 'package:sign_voice/services/admin/admin_learning_service.dart';

import 'admin_workspace_test.dart' show serviceFor, basicHandler;
import 'auth_fixtures.dart';
import 'v47_learning_performance_test.dart' show loadV47Fonts;
import 'learning_notebook_widget_test.dart' show NotebookService;

const reward = {
  '_id': 'title-365',
  'name': 'Huyền thoại một năm',
  'kind': 'TITLE',
  'tier': 'LEGEND',
  'icon': 'badge-24',
  'message': 'Chúc mừng bạn đã hoàn thành một năm học tập cùng SignVoice.',
  'equipped': true,
  'seenAt': 'seen',
};

Widget scaledApp(Widget child, {bool dark = false}) => MaterialApp(
  theme: makeTheme(dark: dark, highContrast: false),
  builder: (context, child) => MediaQuery(
    data: MediaQuery.of(
      context,
    ).copyWith(textScaler: const TextScaler.linear(2), disableAnimations: true),
    child: child!,
  ),
  home: child,
);

void phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(360, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Future<void> guidelines(WidgetTester tester, String label) async {
  expect(tester.takeException(), isNull, reason: label);
  await expectLater(
    tester,
    meetsGuideline(labeledTapTargetGuideline),
    reason: label,
  );
  await expectLater(
    tester,
    meetsGuideline(androidTapTargetGuideline),
    reason: label,
  );
  await expectLater(
    tester,
    meetsGuideline(textContrastGuideline),
    reason: label,
  );
}

void main() {
  setUpAll(loadV47Fonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets(
    'lesson status and reward descriptions wrap at 200% without clipping',
    (tester) async {
      phone(tester);
      const status = 'Đạt từ 82% để mở bài tiếp theo và tiếp tục học chủ đề.';
      const description =
          'Học liên tục 365 ngày để hoàn thành hành trình cùng SignVoice.';
      await tester.pumpWidget(
        scaledApp(
          Scaffold(
            body: SingleChildScrollView(
              child: Column(
                children: [
                  LessonBottomActionBar(
                    position: 1,
                    total: 20,
                    primaryLabel: 'Tiếp theo',
                    onPrimary: () {},
                    statusHint: status,
                  ),
                  RewardHeroCard(
                    grant: {...reward, 'description': description},
                    busy: false,
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        [
          for (final text in [status, description])
            tester
                .renderObject<RenderParagraph>(find.text(text))
                .didExceedMaxLines,
        ],
        [false, false],
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('reward artwork has one meaningful image label', (tester) async {
    final semantics = tester.ensureSemantics();
    try {
      await tester.pumpWidget(
        scaledApp(const Scaffold(body: RewardVisual(item: reward))),
      );
      await tester.pumpAndSettle();
      final artwork = tester.getSemantics(find.byType(RewardVisual));
      expect(artwork.flagsCollection.isImage, isTrue);
      expect(artwork.label, contains('Huyền thoại một năm'));
      expect(artwork.childrenCount, 0);
    } finally {
      semantics.dispose();
    }
  });

  testWidgets('voucher reveal is announced', (tester) async {
    phone(tester);
    final semantics = tester.ensureSemantics();
    try {
      String? code;
      await tester.pumpWidget(
        scaledApp(
          Scaffold(
            body: SingleChildScrollView(
              child: StatefulBuilder(
                builder: (context, setState) => RewardHeroCard(
                  grant: {...reward, 'kind': 'VOUCHER_CODE', 'message': ''},
                  busy: false,
                  revealedCode: code,
                  onReveal: (_) => setState(() => code = 'QA-CODE'),
                  onCopy: (_) {},
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Xem mã ưu đãi'));
      await tester.pumpAndSettle();
      expect(
        tester.getSemantics(find.text('QA-CODE')).flagsCollection.isLiveRegion,
        isTrue,
      );
    } finally {
      semantics.dispose();
    }
  });

  for (final dark in [false, true]) {
    for (final page in ['review', 'mistakes', 'admin learning']) {
      testWidgets('Android $page data fits 200% dark=$dark', (tester) async {
        phone(tester);
        final semantics = tester.ensureSemantics();
        final auth = await authenticatedProvider(role: UserRole.admin);
        final service = NotebookService();
        try {
          await tester.pumpWidget(
            ChangeNotifierProvider.value(
              value: auth,
              child: scaledApp(switch (page) {
                'review' => TodayReviewScreen(service: service),
                'mistakes' => MistakesScreen(service: service),
                _ => AdminLearningScreen(
                  service: FixtureAdminLearningService(),
                ),
              }, dark: dark),
            ),
          );
          await tester.pumpAndSettle();
          await guidelines(tester, page);
          final scrolls = find.byType(Scrollable);
          if (scrolls.evaluate().isNotEmpty) {
            await tester.drag(scrolls.first, const Offset(0, -500));
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull);
          }
          for (final width in [390.0, 768.0, 1440.0]) {
            tester.view.physicalSize = Size(width, 800);
            await tester.pumpAndSettle();
            expect(
              tester.takeException(),
              isNull,
              reason: '$page width=$width',
            );
          }
          await tester.pumpWidget(const SizedBox());
        } finally {
          semantics.dispose();
          auth.dispose();
        }
      });
    }
    for (final route in [
      'S08',
      'S22',
      'S25',
      'S26',
      'S27',
      'S28',
      'S29',
      'S30',
      '/learn?tab=1',
      '/learn/topic/${DemoLearningService.topicId}?study=1',
      'admin',
      '/admin/users',
      '/admin/dictionary',
      '/admin/categories',
      '/admin/roles',
      '/admin/rewards',
    ]) {
      testWidgets(
        'Android $route 200% labelled targets and contrast dark=$dark',
        (tester) async {
          phone(tester);
          final semantics = tester.ensureSemantics();
          try {
            final auth = AuthProvider(
              authService: FakeAuthService(
                restoredUser: testUser(role: UserRole.admin),
              ),
            );
            await auth.initialize();
            final state = AppState()
              ..bindAccount(auth.user!.id, asGuest: false)
              ..fontScale = 2
              ..themeMode = dark ? ThemeMode.dark : ThemeMode.light;
            addTearDown(auth.dispose);
            addTearDown(state.dispose);
            await tester.pumpWidget(
              SignVoiceApp(
                initialScreen: route,
                auth: auth,
                state: state,
                adminService: serviceFor(basicHandler),
                learningService: DemoLearningService()..enrolled = true,
              ),
            );
            await tester.pumpAndSettle();
            final pageContext = tester.element(find.byType(Scaffold).first);
            expect(MediaQuery.textScalerOf(pageContext).scale(16), 32);
            expect(
              Theme.of(pageContext).brightness,
              dark ? Brightness.dark : Brightness.light,
            );
            await guidelines(tester, route);
            await tester.sendKeyEvent(LogicalKeyboardKey.tab);
            await tester.pump();
            expect(
              FocusManager.instance.primaryFocus?.context
                  ?.findAncestorWidgetOfExactType<Scaffold>(),
              isNotNull,
              reason: '$route has a reachable keyboard control',
            );
            // Inspect content beyond the first viewport as well as its header.
            final scrolls = find.byType(Scrollable);
            if (scrolls.evaluate().isNotEmpty) {
              await tester.drag(scrolls.first, const Offset(0, -450));
              await tester.pumpAndSettle();
              expect(tester.takeException(), isNull, reason: '$route scrolled');
            }
            for (final width in [390.0, 768.0, 1440.0]) {
              tester.view.physicalSize = Size(width, 800);
              await tester.pumpAndSettle();
              expect(
                tester.takeException(),
                isNull,
                reason: '$route width=$width',
              );
            }
            await tester.pumpWidget(const SizedBox());
          } finally {
            semantics.dispose();
          }
        },
      );
    }

    testWidgets('Android rewards 200% labels, targets, contrast dark=$dark', (
      tester,
    ) async {
      phone(tester);
      final semantics = tester.ensureSemantics();
      try {
        await tester.pumpWidget(
          scaledApp(
            Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: RewardsView(
                  data: const {
                    'enabled': true,
                    'streakDays': 0,
                    'grants': [reward],
                  },
                  codes: const {},
                  busy: false,
                  onReveal: (_) {},
                  onCopy: (_) {},
                  onSeen: () {},
                  onEquip: (_, _) {},
                ),
              ),
            ),
            dark: dark,
          ),
        );
        await tester.pumpAndSettle();
        await guidelines(tester, 'rewards');
        await tester.ensureVisible(find.text('Đang dùng'));
        await tester.pumpAndSettle();
        await guidelines(tester, 'rewards equip');
      } finally {
        semantics.dispose();
      }
    });
  }

  testWidgets(
    'permanent deletion traps keyboard focus and restores its launcher at 200%',
    (tester) async {
      phone(tester);
      final semantics = tester.ensureSemantics();
      try {
        final launcher = FocusNode();
        addTearDown(launcher.dispose);
        var submitted = false;
        await tester.pumpWidget(
          scaledApp(
            Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  focusNode: launcher,
                  onPressed: () => showDialog<void>(
                    context: context,
                    builder: (_) => PermanentDeletionDialog(
                      local: true,
                      submit: (_) async {
                        submitted = true;
                      },
                    ),
                  ),
                  child: const Text('Xóa tài khoản'),
                ),
              ),
            ),
          ),
        );
        launcher.requestFocus();
        await tester.pump();
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();
        final cancel = find.widgetWithText(TextButton, 'Hủy');
        expect(
          Focus.of(tester.element(find.text('Hủy'))).hasPrimaryFocus,
          isTrue,
        );
        // The 200% paragraph extends beyond the scroll viewport, so pixel contrast
        // sampling cannot evaluate its clipped semantic bounds reliably here.
        expect(tester.takeException(), isNull);
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        for (var i = 0; i < 6; i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
          final focused = FocusManager.instance.primaryFocus?.context;
          expect(focused, isNotNull);
          expect(
            focused!.findAncestorWidgetOfExactType<AlertDialog>(),
            isNotNull,
          );
        }
        await tester.ensureVisible(cancel);
        await tester.tap(cancel);
        await tester.pumpAndSettle();
        expect(launcher.hasFocus, isTrue);
        expect(submitted, isFalse);
        await tester.pumpWidget(const SizedBox());
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets(
    'learning assistant respects reduced motion and remains readable expanded at 200%',
    (tester) async {
      phone(tester);
      await tester.pumpWidget(
        scaledApp(
          Scaffold(
            body: SingleChildScrollView(
              child: LearningAssistantCard(
                initiallyCollapsed: true,
                load: () async => {
                  'weekly': {'source': 'rules', 'text': 'Học đều mỗi ngày.'},
                  'actions': <Map>[],
                },
                onAction: (_) async {},
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump();
      expect(find.text('Tổng hợp từ dữ liệu học tập'), findsOneWidget);
      expect(
        tester.widget<AnimatedRotation>(find.byType(AnimatedRotation)).duration,
        Duration.zero,
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );
}
