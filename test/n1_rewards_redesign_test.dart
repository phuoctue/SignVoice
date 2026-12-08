import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';

import 'admin_workspace_test.dart'
    show pumpApp, serviceFor, response, basicHandler;

void main() {
  for (final dark in [true, false]) {
    testWidgets(
      'hero card shows gradient tier, expandable quote, toggle pill and 0-day streak (${dark ? 'dark' : 'light'} 360dp 1.5x)',
      (tester) async {
        tester.view.physicalSize = const Size(360, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        bool? toggledTo;
        await tester.pumpWidget(
          MaterialApp(
            theme: makeTheme(dark: dark, highContrast: false),
            home: MediaQuery(
              data: const MediaQueryData(
                disableAnimations: true,
                textScaler: TextScaler.linear(1.5),
              ),
              child: Scaffold(
                body: SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: RewardsView(
                    data: const {
                      'enabled': true,
                      'streakDays': 0,
                      'next': {'name': 'Hạt mầm đầu tiên', 'threshold': 3},
                      'grants': [
                        {
                          '_id': 'title-365',
                          'name': 'Huyền thoại một năm',
                          'kind': 'TITLE',
                          'tier': 'LEGEND',
                          'icon': 'badge-24',
                          'description': 'Học liên tục 365 ngày không gián đoạn',
                          'message':
                              'Chúc mừng Minh đã chinh phục hành trình một năm rực rỡ cùng SignVoice! Sự bền bỉ mỗi ngày của bạn là nguồn cảm hứng tuyệt vời cho toàn bộ cộng đồng học ngôn ngữ ký hiệu Việt Nam.',
                          'grantedAt': '2026-12-08T08:00:00.000Z',
                          'equipped': true,
                          'seenAt': 'seen',
                        },
                      ],
                    },
                    codes: const {},
                    busy: false,
                    onReveal: (_) {},
                    onCopy: (_) {},
                    onSeen: () {},
                    onEquip: (id, nextValue) => toggledTo = nextValue,
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('reward-hero-title-365')), findsOneWidget);
        expect(find.text('Huyền thoại một năm'), findsOneWidget);
        expect(find.text('Huyền thoại'), findsOneWidget);
        expect(find.text('Đã nhận 2026-12-08'), findsOneWidget);
        expect(find.text('Xem thêm'), findsOneWidget);
        await tester.tap(find.text('Xem thêm'));
        await tester.pumpAndSettle();
        expect(find.text('Thu gọn'), findsOneWidget);

        expect(find.text('Đang dùng'), findsOneWidget);
        await tester.ensureVisible(find.text('Đang dùng'));
        await tester.tap(find.text('Đang dùng'));
        expect(toggledTo, false);

        expect(find.byKey(const Key('rewards-streak-strip')), findsOneWidget);
        expect(find.text('Còn 3 ngày để nhận Hạt mầm đầu tiên'), findsOneWidget);
        expect(
          find.text('Hoàn thành 1 bài học hôm nay để bắt đầu chuỗi mới.'),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'roadmap vertical timeline groups ranges, auto-expands next milestone, shows thumbnails +n and expands on tap',
    (tester) async {
      tester.view.physicalSize = const Size(360, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(dark: true, highContrast: false),
          home: MediaQuery(
            data: const MediaQueryData(
              disableAnimations: true,
              textScaler: TextScaler.linear(1.5),
            ),
            child: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: RewardsView(
                  data: {
                    'enabled': true,
                    'streakDays': 4,
                    'next': {'name': 'Tuần lửa', 'threshold': 7},
                    'grants': const [],
                    'catalog': [
                      {
                        '_id': 'r3a',
                        'name': 'Mầm xanh',
                        'kind': 'BADGE',
                        'tier': 'COMMON',
                        'icon': 'badge-01',
                        'criteria': {'type': 'STREAK_DAYS', 'threshold': 3},
                      },
                      {
                        '_id': 'r7a',
                        'name': 'Tuần lửa',
                        'kind': 'BADGE',
                        'tier': 'RARE',
                        'icon': 'badge-02',
                        'criteria': {'type': 'STREAK_DAYS', 'threshold': 7},
                      },
                      for (var i = 1; i <= 6; i++)
                        {
                          '_id': 'r14-$i',
                          'name': 'Quà mốc 14 số $i',
                          'kind': 'BADGE',
                          'tier': 'COMMON',
                          'icon': 'badge-0$i',
                          'criteria': {'type': 'STREAK_DAYS', 'threshold': 14},
                        },
                      {
                        '_id': 'r60',
                        'name': 'Bền bỉ 60',
                        'kind': 'TITLE',
                        'tier': 'EPIC',
                        'icon': 'badge-10',
                        'criteria': {'type': 'STREAK_DAYS', 'threshold': 60},
                      },
                      {
                        '_id': 'r365',
                        'name': 'Huyền thoại 365',
                        'kind': 'TITLE',
                        'tier': 'LEGEND',
                        'icon': 'badge-24',
                        'criteria': {'type': 'STREAK_DAYS', 'threshold': 365},
                      },
                    ],
                  },
                  codes: const {},
                  busy: false,
                  onReveal: (_) {},
                  onCopy: (_) {},
                  onSeen: () {},
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Next milestone (7) is auto-expanded -> its reward name is visible.
      expect(find.text('Tuần lửa'), findsOneWidget);
      // Milestone 14 is in the same expanded section (3-14) but collapsed -> shows +2 badge, not its names.
      expect(find.text('+2'), findsOneWidget);
      expect(find.text('Quà mốc 14 số 1'), findsNothing);

      // Sections beyond next 2 milestones (60 and 365) are collapsed by default.
      expect(find.text('Bền bỉ 60'), findsNothing);
      expect(find.text('Huyền thoại 365'), findsNothing);

      // Tap collapsed milestone 14 -> expands reward names.
      await tester.ensureVisible(
        find.byKey(const ValueKey('roadmap-node-toggle-14')),
      );
      await tester.tap(find.byKey(const ValueKey('roadmap-node-toggle-14')));
      await tester.pumpAndSettle();
      expect(find.text('Quà mốc 14 số 1'), findsOneWidget);

      // Tap collapsed section "steady" -> shows 60 ngày node.
      await tester.ensureVisible(
        find.byKey(const ValueKey('roadmap-section-toggle-steady')),
      );
      await tester.tap(
        find.byKey(const ValueKey('roadmap-section-toggle-steady')),
      );
      await tester.pumpAndSettle();
      expect(find.text('60 ngày'), findsOneWidget);

      // Roadmap uses zero horizontal scrollables.
      final horizontalScrollables = find.descendant(
        of: find.byKey(const Key('rewards-roadmap-timeline')),
        matching: find.byWidgetPredicate(
          (w) => w is Scrollable && w.axis == Axis.horizontal,
        ),
      );
      expect(horizontalScrollables, findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'admin header shows first reward above the fold, filter sheet applies single chip row, and bulk stepper handles success & retry',
    (tester) async {
      final rewards = [
        {
          '_id': 'r1',
          'name': 'Khung vàng rực rỡ',
          'kind': 'AVATAR_FRAME',
          'frameStyle': 'gold',
          'tier': 'EPIC',
          'active': true,
          'criteria': {'type': 'STREAK_DAYS', 'threshold': 30},
          'grantedCount': 5,
        },
        {
          '_id': 'r2',
          'name': 'Huy hiệu khởi đầu',
          'kind': 'BADGE',
          'icon': 'badge-01',
          'tier': 'COMMON',
          'active': true,
          'criteria': {'type': 'STREAK_DAYS', 'threshold': 3},
          'grantedCount': 12,
        },
      ];
      Map<String, dynamic>? bulkPayload;
      var failFirstBulk = true;

      await pumpApp(
        tester,
        screen: '/admin/rewards',
        service: serviceFor((request) async {
          if (request.url.path.endsWith('/admin/rewards')) {
            return response({'enabled': true, 'items': rewards});
          }
          if (request.url.path.endsWith('/admin/rewards/stats')) {
            return response({'grantedThisWeek': 9});
          }
          if (request.url.path.endsWith('/students')) {
            return response({
              'items': [
                {
                  '_id': 'u1',
                  'displayName': 'An Nguyễn',
                  'email': 'an@example.com',
                },
                {
                  '_id': 'u2',
                  'displayName': 'Bình Trần',
                  'email': 'binh@example.com',
                },
              ],
            });
          }
          if (request.url.path.endsWith('/grant-bulk')) {
            bulkPayload = jsonDecode(request.body) as Map<String, dynamic>;
            if (failFirstBulk) {
              failFirstBulk = false;
              return response({
                'granted': 3,
                'skipped': [],
                'failed': [
                  {
                    'userId': 'u2',
                    'rewardId': 'r2',
                    'error': 'Kho mã đã hết.',
                  },
                ],
              });
            }
            return response({
              'granted': 2,
              'skipped': [
                {
                  'userId': 'u1',
                  'rewardId': 'r1',
                  'reason': 'Học viên đã có phần thưởng này.',
                },
              ],
              'failed': [],
            });
          }
          return basicHandler(request);
        }),
      );

      // Compact header leaves first reward visible within initial viewport.
      expect(find.byKey(const Key('admin-rewards-stats-row')), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Khung vàng rực rỡ')).dy,
        lessThan(600),
      );

      // Open filter bottom sheet and filter by BADGE.
      await tester.tap(find.byKey(const Key('admin-rewards-filter-btn')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Huy hiệu').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Áp dụng'));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('admin-rewards-active-filters')),
        findsOneWidget,
      );
      expect(find.text('Loại: Huy hiệu'), findsOneWidget);
      expect(find.text('Huy hiệu khởi đầu'), findsOneWidget);
      expect(find.text('Khung vàng rực rỡ'), findsNothing);

      // Clear filter via chip.
      await tester.tap(find.text('Xóa lọc'));
      await tester.pumpAndSettle();
      expect(find.text('Khung vàng rực rỡ'), findsOneWidget);

      // Open bulk grant stepper.
      await tester.tap(find.byKey(const Key('admin-rewards-grant-btn')));
      await tester.pumpAndSettle();

      // Step 1: search + select 2 rewards.
      await tester.tap(find.byKey(const ValueKey('grant-reward-item-r1')));
      await tester.tap(find.byKey(const ValueKey('grant-reward-item-r2')));
      await tester.pumpAndSettle();
      expect(find.text('Đã chọn 2/20 phần thưởng'), findsOneWidget);
      await tester.tap(find.byKey(const Key('grant-step1-next')));
      await tester.pumpAndSettle();

      // Step 2: search learners and select 2 learners.
      await tester.enterText(
        find.byKey(const Key('grant-student-search')),
        'an',
      );
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('grant-student-item-u1')));
      await tester.tap(find.byKey(const ValueKey('grant-student-item-u2')));
      await tester.pumpAndSettle();
      expect(find.text('Đã chọn 2/50 học viên'), findsOneWidget);
      expect(find.byKey(const ValueKey('grant-learner-chip-u1')), findsOneWidget);
      expect(find.byKey(const ValueKey('grant-learner-chip-u2')), findsOneWidget);
      await tester.tap(find.byKey(const Key('grant-step2-next')));
      await tester.pumpAndSettle();

      // Step 3: summary "2 phần thưởng x 2 học viên" + preset reason.
      expect(find.text('2 phần thưởng x 2 học viên'), findsOneWidget);
      await tester.tap(find.text('Sự kiện'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-confirm-btn')));
      await tester.pumpAndSettle();

      expect(bulkPayload?['rewardIds'], ['r1', 'r2']);
      expect(bulkPayload?['userIds'], ['u1', 'u2']);
      expect(bulkPayload?['reason'], 'Sự kiện');

      // Partial failure shows dialog with retry.
      expect(find.byKey(const Key('grant-result-dialog')), findsOneWidget);
      expect(find.textContaining('Kho mã đã hết.'), findsWidgets);

      // Tap retry in dialog -> succeeds and returns to list with SnackBar.
      await tester.tap(
        find.descendant(
          of: find.byKey(const Key('grant-result-dialog')),
          matching: find.text('Thử lại'),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Đã cấp 2 lượt phần thưởng, bỏ qua 1 lượt đã có.'),
        findsWidgets,
      );
      expect(tester.takeException(), isNull);
    },
  );
}
