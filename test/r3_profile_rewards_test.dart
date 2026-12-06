import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/screens/admin/admin_ui.dart';
import 'package:sign_voice/widgets/user_avatar.dart';

import 'admin_workspace_test.dart' show serviceFor, response;
import 'auth_fixtures.dart';

const badge = <String, dynamic>{
  '_id': '111111111111111111111111',
  'name': 'Chăm học',
  'kind': 'BADGE',
  'active': true,
  'criteria': {'type': 'STREAK_DAYS', 'threshold': 7},
  'oncePerUser': true,
  'grantedCount': 1,
};

Future<AuthProvider> openRewards(
  WidgetTester tester,
  Future<http.Response> Function(http.Request) handler, {
  bool write = true,
  double scale = 1,
  bool settle = true,
}) async {
  tester.view.physicalSize = const Size(320, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final auth = AuthProvider(
    authService: FakeAuthService(
      restoredUser: testUser(role: UserRole.staff).copyWith(
        customRoleId: 'rewards-editor',
        permissions: [
          'staff:access',
          'rewards:read',
          if (write) 'rewards:write',
        ],
      ),
    ),
  );
  await auth.initialize();
  addTearDown(auth.dispose);
  final state = AppState();
  addTearDown(state.dispose);
  await tester.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: auth),
        Provider<AdminWorkspaceService>.value(value: serviceFor(handler)),
      ],
      child: AppScope(
        state: state,
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: const RewardsScreen(),
        ),
      ),
    ),
  );
  await tester.pump();
  if (write) {
    await tester.tap(find.text('Quản lý'));
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      await tester.pump();
    }
  }
  return auth;
}

Future<void> show(WidgetTester tester, Finder finder) async {
  tester.testTextInput.hide();
  await tester.pumpAndSettle();
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('pending catalog shows loading and blocks create until ready', (
    tester,
  ) async {
    final pending = Completer<http.Response>();
    await openRewards(tester, (_) => pending.future, settle: false);
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    expect(
      tester
          .widget<TextButton>(find.widgetWithText(TextButton, 'Thêm'))
          .onPressed,
      isNull,
    );
    pending.complete(response({'enabled': true, 'items': []}));
    await tester.pumpAndSettle();
    expect(find.byType(LinearProgressIndicator), findsNothing);
    expect(find.textContaining('Chưa có phần thưởng'), findsOneWidget);
  });
  for (final kind in {
    'TITLE': 'Danh hiệu',
    'AVATAR_FRAME': 'Khung avatar',
    'AVATAR_PICTURE': 'Ảnh avatar',
  }.entries) {
    testWidgets(
      'create ${kind.key} inline with live preview and advanced validation',
      (tester) async {
        Map<String, dynamic>? saved;
        await openRewards(tester, (request) async {
          if (request.method == 'POST') {
            saved = jsonDecode(request.body) as Map<String, dynamic>;
            return response({'_id': badge['_id'], ...saved!});
          }
          return response({'enabled': true, 'items': []});
        }, scale: 1.5);
        await tester.tap(find.text(kind.value));
        await tester.pumpAndSettle();
        expect(find.textContaining('Chưa có phần thưởng'), findsOneWidget);
        await tester.tap(find.text('Thêm'));
        await tester.pumpAndSettle();
        await show(tester, find.text('Lưu phần thưởng'));
        await tester.tap(find.text('Lưu phần thưởng'));
        await tester.pumpAndSettle();
        expect(saved, isNull);
        expect(find.text('Nhập tên phần thưởng.'), findsOneWidget);
        await show(tester, find.byKey(const Key('reward-name')));
        await tester.enterText(
          find.byKey(const Key('reward-name')),
          'Thưởng mới',
        );
        if (kind.key == 'TITLE') {
          await show(tester, find.byKey(const Key('reward-icon')));
          await tester.enterText(find.byKey(const Key('reward-icon')), 'SV');
          await tester.pump();
          expect(
            find.byWidgetPredicate(
              (widget) => widget is Text && widget.data == 'SV',
            ),
            findsOneWidget,
          );
        }
        if (kind.key != 'TITLE') {
          final select = find.byWidgetPredicate(
            (widget) =>
                widget is AdminSelectField &&
                widget.label ==
                    (kind.key == 'AVATAR_FRAME'
                        ? 'Kiểu khung'
                        : 'Ảnh đại diện'),
          );
          await show(tester, select);
          await tester.tap(select);
          await tester.pumpAndSettle();
          await tester.tap(
            find.text(kind.key == 'AVATAR_FRAME' ? 'Vàng' : 'Ảnh 2').last,
          );
          await tester.pumpAndSettle();
          if (kind.key == 'AVATAR_FRAME') {
            expect(
              tester.widget<UserAvatar>(find.byType(UserAvatar)).frameStyle,
              'gold',
            );
          } else {
            expect(
              tester
                  .widget<RewardAvatarPicture>(find.byType(RewardAvatarPicture))
                  .avatarKey,
              'avatar-02',
            );
          }
        }
        // The failed name validation opens advanced fields so errors cannot stay hidden.
        await show(tester, find.byKey(const Key('reward-validFrom')));
        await tester.enterText(
          find.byKey(const Key('reward-validFrom')),
          '2026-02-30 10:00',
        );
        await show(tester, find.text('Lưu phần thưởng'));
        await tester.tap(find.text('Lưu phần thưởng'));
        await tester.pumpAndSettle();
        expect(saved, isNull);
        expect(find.text('Nhập ngày giờ hợp lệ.'), findsOneWidget);
        await show(tester, find.byKey(const Key('reward-validFrom')));
        await tester.enterText(find.byKey(const Key('reward-validFrom')), '');
        await show(tester, find.text('Lưu phần thưởng'));
        await tester.tap(find.text('Lưu phần thưởng'));
        await tester.pumpAndSettle();
        expect(saved?['kind'], kind.key);
        expect(saved?['active'], true);
        expect(saved?['name'], 'Thưởng mới');
        if (kind.key == 'AVATAR_FRAME') {
          expect(saved?['frameStyle'], 'gold');
        }
        if (kind.key == 'AVATAR_PICTURE') {
          expect(saved?['avatarKey'], 'avatar-02');
        }
        expect(tester.takeException(), isNull);
      },
    );
  }
  testWidgets('list error is mapped safely and retry recovers', (tester) async {
    var fail = true;
    await openRewards(tester, (request) async {
      if (fail) {
        return http.Response(
          jsonEncode({
            'success': false,
            'message': 'https://private:8001 STACK_TRACE',
          }),
          503,
          headers: {'content-type': 'application/json'},
        );
      }
      return response({'enabled': false, 'items': []});
    });
    expect(find.text('Máy chủ đang bận, thử lại sau ít phút.'), findsOneWidget);
    expect(find.textContaining('STACK_TRACE'), findsNothing);
    fail = false;
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Chưa có phần thưởng'), findsOneWidget);
    expect(find.textContaining('Hệ thống đang tắt'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets('permission hides management and sends no admin requests', (
    tester,
  ) async {
    var calls = 0;
    await openRewards(tester, (request) async {
      calls++;
      return response({});
    }, write: false);
    expect(find.text('Quản lý'), findsNothing);
    expect(calls, 0);
  });
  testWidgets('list, inline save and active-only toggle at 320dp 1.5x', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final writes = <Map<String, dynamic>>[];
    await openRewards(tester, (request) async {
      if (request.method == 'PATCH') {
        writes.add(jsonDecode(request.body) as Map<String, dynamic>);
        return response(badge);
      }
      return response({
        'enabled': true,
        'items': [badge],
      });
    }, scale: 1.5);
    expect(find.text('Chăm học'), findsOneWidget);
    expect(find.textContaining('7 ngày'), findsOneWidget);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    semantics.dispose();
    await tester.tap(find.byType(Switch).first);
    await tester.pumpAndSettle();
    expect(writes.single, {'active': false});
    await tester.tap(find.byTooltip('Sửa Chăm học'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('reward-name')), findsOneWidget);
    await show(tester, find.byKey(const Key('reward-name')));
    await tester.enterText(find.byKey(const Key('reward-name')), 'Tên mới');
    await show(tester, find.text('Lưu phần thưởng'));
    await tester.tap(find.text('Lưu phần thưởng'));
    await tester.pumpAndSettle();
    expect(writes.last['name'], 'Tên mới');
    expect(writes.last['criteria'], {'type': 'STREAK_DAYS', 'threshold': 7});
    expect(tester.takeException(), isNull);
  });
  testWidgets('delete is canceled after account leaves the screen', (
    tester,
  ) async {
    var deletes = 0;
    final auth = await openRewards(tester, (request) async {
      if (request.method == 'DELETE') deletes++;
      return response({
        'enabled': true,
        'items': [badge],
      });
    });
    await tester.tap(find.byTooltip('Xóa Chăm học'));
    await tester.pumpAndSettle();
    await auth.logout();
    await tester.pump();
    await tester.tap(find.text('Xác nhận xóa'));
    await tester.pump(const Duration(milliseconds: 500));
    expect(deletes, 0);
    expect(find.text('Quản lý'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  testWidgets('delete failure retains row and maps server error', (
    tester,
  ) async {
    await openRewards(tester, (request) async {
      if (request.method == 'DELETE') {
        return http.Response(
          jsonEncode({'success': false, 'message': 'https://private:8001'}),
          500,
          headers: {'content-type': 'application/json'},
        );
      }
      return response({
        'enabled': true,
        'items': [badge],
      });
    });
    await tester.tap(find.byTooltip('Xóa Chăm học'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xác nhận xóa'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Xóa Chăm học'), findsOneWidget);
    expect(find.text('Máy chủ đang bận, thử lại sau ít phút.'), findsOneWidget);
  });
  for (final archive in [true, false]) {
    testWidgets(
      'delete shows real ${archive ? 'archive' : 'hard delete'} result',
      (tester) async {
        var removed = false;
        await openRewards(tester, (request) async {
          if (request.method == 'DELETE') {
            removed = true;
            return response({
              'id': badge['_id'],
              'deleted': !archive,
              'archived': archive,
            });
          }
          return response({
            'enabled': true,
            'items': [if (!removed) badge],
          });
        }, scale: 1.5);
        await tester.tap(find.byTooltip('Xóa Chăm học'));
        await tester.pumpAndSettle();
        expect(find.textContaining('đã cấp'), findsWidgets);
        expect(removed, false);
        await tester.tap(find.text('Xác nhận xóa'));
        await tester.pumpAndSettle();
        expect(removed, true);
        expect(
          find.text(
            archive
                ? 'Đã lưu trữ phần thưởng. Lượt đã cấp vẫn được giữ.'
                : 'Đã xóa vĩnh viễn phần thưởng chưa từng cấp.',
          ),
          findsOneWidget,
        );
        expect(find.byTooltip('Xóa Chăm học'), findsNothing);
      },
    );
  }
}
