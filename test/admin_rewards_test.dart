import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:sign_voice/screens/admin/admin_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/models/user_model.dart';

import 'admin_workspace_test.dart'
    show pumpApp, serviceFor, response, basicHandler;
import 'auth_fixtures.dart';

const reward = <String, dynamic>{
  '_id': '111111111111111111111111',
  'name': 'Khung bền bỉ',
  'description': 'Cấp vàng',
  'icon': '',
  'kind': 'AVATAR_FRAME',
  'frameStyle': 'gold',
  'criteria': {'type': 'STREAK_DAYS', 'threshold': 45},
  'active': true,
  'oncePerUser': true,
  'grantedCount': 0,
  'maxGrants': null,
  'validFrom': null,
  'validTo': null,
  'message': 'Chúc mừng {ten}',
};
Future<void> reveal(WidgetTester tester, Finder finder) async {
  tester.testTextInput.hide();
  await tester.pumpAndSettle();
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'rewards route lists grouped milestones and opens bottom sheet editor',
    (tester) async {
      Map<String, dynamic>? saved;
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        service: serviceFor((request) async {
          if (request.url.path.endsWith('/admin/rewards')) {
            return response({
              'enabled': true,
              'items': [reward],
            });
          }
          if (request.method == 'PATCH') {
            saved = jsonDecode(request.body) as Map<String, dynamic>;
            return response(reward);
          }
          return basicHandler(request);
        }),
      );
      expect(find.text('Khung avatar'), findsOneWidget);
      expect(find.text('45 ngày liên tục'), findsOneWidget);
      await reveal(tester, find.text('Khung bền bỉ'));
      await tester.tap(find.text('Khung bền bỉ'));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('reward-editor-111111111111111111111111')),
        findsOneWidget,
      );
      expect(find.text('Khung bền bỉ'), findsWidgets);
      await tester.enterText(find.byKey(const Key('reward-name')), 'Khung mới');
      await reveal(tester, find.text('Lưu phần thưởng'));
      await tester.tap(find.text('Lưu phần thưởng'));
      await tester.pumpAndSettle();
      expect(saved?['name'], 'Khung mới');
      expect(saved?['criteria'], {'type': 'STREAK_DAYS', 'threshold': 45});
      expect(saved?.containsKey('grantedCount'), false);
      expect(find.text('Đã lưu phần thưởng.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'manual grant stepper picks reward, searches student, sends reason and shows result',
    (tester) async {
      Map<String, dynamic>? granted;
      var rejectGrant = false;
      String? query;
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        service: serviceFor((request) async {
          if (request.url.path.endsWith('/admin/rewards')) {
            return response({
              'enabled': true,
              'items': [reward],
            });
          }
          if (request.url.path.endsWith('/students')) {
            query = request.url.queryParameters['q'];
            return response({
              'items': [
                {
                  '_id': '222222222222222222222222',
                  'displayName': 'An Nguyễn',
                  'email': 'an@example.com',
                },
              ],
            });
          }
          if (request.url.path.endsWith('/grant-bulk')) {
            return http.Response(
              jsonEncode({'success': false, 'message': 'Not found'}),
              404,
              headers: {'content-type': 'application/json'},
            );
          }
          if (request.url.path.endsWith('/grant')) {
            if (rejectGrant) {
              return http.Response(
                jsonEncode({
                  'success': false,
                  'message': 'Đã cấp, đã hết hoặc ngoài thời hạn.',
                  'code': 'REWARD_UNAVAILABLE',
                }),
                409,
                headers: {'content-type': 'application/json'},
              );
            }
            granted = jsonDecode(request.body) as Map<String, dynamic>;
            return response({'id': 'grant'});
          }
          return basicHandler(request);
        }),
      );
      await reveal(tester, find.byKey(const Key('admin-rewards-grant-btn')));
      await tester.tap(find.byKey(const Key('admin-rewards-grant-btn')));
      await tester.pumpAndSettle();

      // Step 1: pick reward
      await tester.tap(
        find.byKey(const ValueKey('grant-reward-item-111111111111111111111111')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-step1-next')));
      await tester.pumpAndSettle();

      // Step 2: search and pick learner
      final search = find.byKey(const Key('grant-student-search'));
      await tester.enterText(search, 'An');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(query, 'An');
      await tester.tap(
        find.byKey(const ValueKey('grant-student-item-222222222222222222222222')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-step2-next')));
      await tester.pumpAndSettle();

      // Step 3: summary + reason + confirm (fallback to single /grant on 404)
      expect(find.text('1 phần thưởng x 1 học viên'), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('grant-reason-field')),
        'Thưởng thêm',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-confirm-btn')));
      await tester.pumpAndSettle();
      expect(granted, {
        'userId': '222222222222222222222222',
        'reason': 'Thưởng thêm',
      });
      expect(
        find.text('Đã cấp thành công 1 lượt phần thưởng.'),
        findsWidgets,
      );
      expect(
        tester
            .getCenter(find.text('Đã cấp thành công 1 lượt phần thưởng.').first)
            .dy,
        inInclusiveRange(0, 844),
        reason: 'Grant result must be visible on a phone',
      );

      // Failure case shows visible error dialog with retry
      rejectGrant = true;
      await tester.tap(find.byKey(const Key('admin-rewards-grant-btn')));
      await tester.pumpAndSettle();
      await tester.tap(
        find.byKey(const ValueKey('grant-reward-item-111111111111111111111111')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-step1-next')));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('grant-student-search')),
        'An',
      );
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      await tester.tap(
        find.byKey(const ValueKey('grant-student-item-222222222222222222222222')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-step2-next')));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('grant-reason-field')),
        'Thưởng thêm',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('grant-confirm-btn')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('grant-result-dialog')), findsOneWidget);
      expect(
        find.textContaining('Đã cấp, đã hết hoặc ngoài thời hạn.'),
        findsWidgets,
      );
      expect(find.text('Thử lại'), findsWidgets);
    },
  );
  for (final role in [UserRole.user, UserRole.staff]) {
    testWidgets('$role without rewards read is denied before API calls', (
      tester,
    ) async {
      var requests = 0;
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        user: testUser(role: role),
        service: serviceFor((request) async {
          requests++;
          return response({});
        }),
      );
      expect(find.text('403'), findsOneWidget);
      expect(requests, 0);
    });
  }
  testWidgets(
    'staff with read permission can view but cannot change or grant',
    (tester) async {
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        user: testUser(role: UserRole.staff).copyWith(
          customRoleId: 'viewer',
          permissions: ['staff:access', 'rewards:read'],
        ),
        service: serviceFor(
          (request) async => response({
            'enabled': true,
            'items': [reward],
          }),
        ),
      );
      expect(find.text('Khung bền bỉ'), findsOneWidget);
      expect(find.byTooltip('Thêm phần thưởng'), findsNothing);
      expect(find.text('Cấp thưởng'), findsNothing);
      await reveal(tester, find.text('Khung bền bỉ'));
      await tester.tap(find.text('Khung bền bỉ'));
      await tester.pumpAndSettle();
      expect(find.text('Lưu phần thưởng'), findsNothing);
      final field = tester.widget<TextFormField>(
        find.byKey(const Key('reward-name')),
      );
      expect(field.enabled, false);
    },
  );
  testWidgets(
    'create badge validates name and threshold before saving automatic rule',
    (tester) async {
      Map<String, dynamic>? saved;
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        service: serviceFor((request) async {
          if (request.method == 'POST') {
            saved = jsonDecode(request.body) as Map<String, dynamic>;
            return response(reward);
          }
          return response({'enabled': true, 'items': []});
        }),
      );
      await tester.tap(find.byTooltip('Thêm phần thưởng'));
      await tester.pumpAndSettle();
      await reveal(tester, find.text('Lưu phần thưởng'));
      await tester.tap(find.text('Lưu phần thưởng'));
      await tester.pumpAndSettle();
      expect(saved, isNull);
      expect(find.text('Nhập tên phần thưởng.'), findsOneWidget);
      await reveal(tester, find.byKey(const Key('reward-name')));
      await tester.enterText(
        find.byKey(const Key('reward-name')),
        'Bước đầu tiên',
      );
      final condition = find.widgetWithText(
        AdminSelectField,
        'Điều kiện tự động cấp',
      );
      await reveal(tester, condition);
      await tester.tap(condition);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Bài học đầu tiên').last);
      await tester.pumpAndSettle();
      await reveal(tester, find.byKey(const Key('reward-threshold')));
      await tester.enterText(find.byKey(const Key('reward-threshold')), '0');
      await reveal(tester, find.text('Lưu phần thưởng'));
      await tester.tap(find.text('Lưu phần thưởng'));
      await tester.pumpAndSettle();
      expect(saved, isNull);
      expect(find.text('Nhập số nguyên dương hợp lệ.'), findsOneWidget);
      await reveal(tester, find.byKey(const Key('reward-threshold')));
      await tester.enterText(find.byKey(const Key('reward-threshold')), '1');
      await reveal(tester, find.byKey(const Key('reward-validFrom')));
      await tester.enterText(
        find.byKey(const Key('reward-validFrom')),
        '2026-02-30 10:00',
      );
      await reveal(tester, find.text('Lưu phần thưởng'));
      await tester.tap(find.text('Lưu phần thưởng'));
      await tester.pumpAndSettle();
      expect(
        saved,
        isNull,
        reason: 'Invalid calendar dates must not roll into March',
      );
      await reveal(tester, find.byKey(const Key('reward-validFrom')));
      await tester.enterText(find.byKey(const Key('reward-validFrom')), '');
      await reveal(tester, find.text('Lưu phần thưởng'));
      await tester.tap(find.text('Lưu phần thưởng'));
      await tester.pumpAndSettle();
      expect(saved?['criteria'], {'type': 'FIRST_LESSON', 'threshold': 1});
      expect(saved?['oncePerUser'], true);
      expect(
        saved?['active'],
        false,
        reason: 'The dedicated admin editor keeps new definitions off until enabled',
      );
      expect(saved?['validFrom'], isNull);
    },
  );
  testWidgets(
    'friendly mapper hides transport details on failed list and retry works',
    (tester) async {
      var failed = true;
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        service: serviceFor((request) async {
          if (failed) {
            return http.Response(
              jsonEncode({
                'success': false,
                'message': 'STACK_TRACE https://private.example',
                'code': 'INTERNAL',
              }),
              500,
              headers: {'content-type': 'application/json'},
            );
          }
          return response({
            'enabled': true,
            'items': [reward],
          });
        }),
      );
      expect(
        find.text('Máy chủ đang bận, thử lại sau ít phút.'),
        findsOneWidget,
      );
      expect(find.textContaining('STACK_TRACE'), findsNothing);
      failed = false;
      await tester.tap(find.byTooltip('Làm mới'));
      await tester.pumpAndSettle();
      expect(find.text('Khung bền bỉ'), findsOneWidget);
    },
  );
  testWidgets('rewards admin menu opens the dedicated route', (tester) async {
    await pumpApp(
      tester,
      screen: 'admin',
      service: serviceFor((request) async {
        if (request.url.path.endsWith('/admin/rewards')) {
          return response({
            'enabled': true,
            'items': [reward],
          });
        }
        return basicHandler(request);
      }),
    );
    await tester.scrollUntilVisible(
      find.text('Phần thưởng'),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Phần thưởng'));
    await tester.pumpAndSettle();
    expect(find.text('Khung bền bỉ'), findsOneWidget);
  });
  for (final scale in [1.0, 2.0]) {
    testWidgets(
      'rewards rows and bottom sheet edit fit 360dp at text scale $scale',
      (tester) async {
        await pumpApp(
          tester,
          screen: '/admin/rewards',
          service: serviceFor(
            (request) async => response({
              'enabled': true,
              'items': [reward],
            }),
          ),
        );
        tester.view.physicalSize = const Size(360, 844);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await tester.pumpAndSettle();
        await reveal(tester, find.text('Khung bền bỉ'));
        await tester.tap(find.text('Khung bền bỉ'));
        await tester.pumpAndSettle();
        await reveal(tester, find.text('Bật phần thưởng'));
        await tester.tap(find.text('Bật phần thưởng'));
        await tester.pumpAndSettle();
        expect(
          tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value,
          false,
        );
        expect(tester.takeException(), isNull);
      },
    );
  }
  testWidgets(
    'history shows learner identity, confirms revoke, and hides legacy goal definitions',
    (tester) async {
      Map<String, dynamic>? revoked;
      await pumpApp(
        tester,
        screen: '/admin/rewards',
        service: serviceFor((request) async {
          if (request.url.path.endsWith('/admin/rewards')) {
            return response({
              'enabled': true,
              'items': [
                reward,
                {...reward, '_id': 'old', 'name': 'Mục cũ ẩn', 'kind': 'GOAL'},
              ],
            });
          }
          if (request.url.path.endsWith('/grants')) {
            return response({
              'items': [
                {
                  '_id': '333333333333333333333333',
                  'userId': '222222222222222222222222',
                  'name': 'Khung bền bỉ',
                  'kind': 'AVATAR_FRAME',
                  'learner': {
                    'displayName': 'An Nguyễn',
                    'email': 'an@example.com',
                  },
                  'reason': 'Sự kiện',
                  'status': 'GRANTED',
                  'grantedBy': {'displayName': 'Quản trị viên'},
                  'reward': {
                    'id': reward['_id'],
                    'name': 'Vòng đồng khởi đầu',
                    'kind': 'AVATAR_FRAME',
                    'frameStyle': 'bronze',
                    'tier': 'COMMON',
                  },
                },
              ],
              'total': 1,
            });
          }
          if (request.url.path.endsWith('/revoke')) {
            revoked = jsonDecode(request.body) as Map<String, dynamic>;
            return response({'revoked': true});
          }
          return basicHandler(request);
        }),
      );
      expect(find.text('Mục cũ ẩn'), findsNothing);
      await reveal(tester, find.text('Xem lịch sử'));
      await tester.tap(find.text('Xem lịch sử'));
      await tester.pumpAndSettle();
      expect(find.text('An Nguyễn'), findsOneWidget);
      expect(find.text('an@example.com'), findsOneWidget);
      expect(find.text('Vòng đồng khởi đầu'), findsOneWidget);
      expect(find.text('222222222222222222222222'), findsNothing);
      await reveal(tester, find.text('Thu hồi'));
      await tester.tap(find.text('Thu hồi'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reward-revoke-dialog')), findsOneWidget);
      expect(revoked, isNull);
      await tester.enterText(
        find.byKey(const Key('reward-revoke-reason')),
        'Bù lỗi hệ thống',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('reward-revoke-confirm')));
      await tester.pumpAndSettle();
      expect(revoked, {'reason': 'Bù lỗi hệ thống'});
      expect(tester.takeException(), isNull);
    },
  );
}
