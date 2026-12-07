import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/rewards/avatar_reward_picker.dart';
import 'package:sign_voice/features/rewards/reward_celebration.dart';
import 'package:sign_voice/widgets/avatar_with_frame.dart';

import 'user_data_integration_test.dart' show UserDataFixture, ok;

class RewardFixture extends UserDataFixture {
  final requests = <String>[];
  bool failSeen = false;
  Completer<http.Response>? pending;
  @override
  Future<http.Response> handle(http.Request request) async {
    final path = request.url.path;
    if (path.endsWith('/rewards/unseen')) {
      return pending?.future ??
          ok({
            'items': [
              {
                '_id': 'grant-one',
                'name': 'Người gieo mầm',
                'kind': 'TITLE',
                'icon': 'badge-04',
                'tier': 'RARE',
                'message': 'Minh ơi, bạn đã nhận Người gieo mầm!',
              },
              {
                '_id': 'grant-two',
                'name': 'Tuần lửa',
                'kind': 'BADGE',
                'tier': 'COMMON',
                'message': 'Một tuần học thật đáng tự hào.',
              },
            ],
          });
    }
    if (path.endsWith('/seen') || path.endsWith('/equip')) {
      requests.add(path.split('/rewards/').last);
      return failSeen ? http.Response('{}', 500) : ok({});
    }
    if (path.endsWith('/rewards/equipment')) return ok({'items': []});
    if (path.endsWith('/rewards')) {
      return ok({
        'catalog': [
          {
            '_id': 'pic',
            'kind': 'AVATAR_PICTURE',
            'avatarKey': 'avatar-01',
            'name': 'Bạn nhỏ mầm xanh',
            'tier': 'COMMON',
          },
          {
            '_id': 'locked',
            'kind': 'AVATAR_PICTURE',
            'avatarKey': 'avatar-02',
            'name': 'Bạn nhỏ tuần lửa',
            'description': 'Học 7 ngày liên tục',
            'tier': 'RARE',
          },
        ],
        'grants': [
          {'definitionId': 'pic', 'status': 'GRANTED'},
        ],
      });
    }
    return super.handle(request);
  }
}

Future<AppState> mount(
  WidgetTester tester,
  RewardFixture fixture,
  Widget child,
) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = const Size(360, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final state = AppState(service: fixture.service)
    ..bindAccount('user-one', asGuest: false);
  addTearDown(state.dispose);
  await tester.pumpWidget(
    AppScope(
      state: state,
      child: MaterialApp(
        home: MediaQuery(
          data: const MediaQueryData(
            disableAnimations: true,
            textScaler: TextScaler.linear(1.5),
          ),
          child: Scaffold(body: SingleChildScrollView(child: child)),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return state;
}

void main() {
  testWidgets(
    'celebration queues Q1 grant ids and acknowledges only after explicit action',
    (tester) async {
      final fixture = RewardFixture();
      await mount(
        tester,
        fixture,
        const RewardCelebrationHost(child: Text('Trang chính')),
      );
      expect(find.text('Người gieo mầm'), findsOneWidget);
      expect(fixture.requests, isEmpty);
      await tester.tap(find.text('Dùng ngay'));
      await tester.pumpAndSettle();
      expect(fixture.requests, ['grant-one/seen', 'grant-one/equip']);
      expect(find.text('Tuần lửa'), findsOneWidget);
      await tester.tap(find.text('Tuyệt vời'));
      await tester.pumpAndSettle();
      expect(fixture.requests, [
        'grant-one/seen',
        'grant-one/equip',
        'grant-two/seen',
      ]);
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'a failed seen request leaves a retry and does not advance the queue',
    (tester) async {
      final fixture = RewardFixture()..failSeen = true;
      await mount(
        tester,
        fixture,
        const RewardCelebrationHost(child: Text('Trang chính')),
      );
      await tester.tap(find.text('Tuyệt vời'));
      await tester.pumpAndSettle();
      expect(fixture.requests, ['grant-one/seen']);
      expect(find.text('Tuần lửa'), findsNothing);
      expect(
        find.text('Chưa lưu được phần thưởng. Hãy thử lại.'),
        findsOneWidget,
      );
      fixture.failSeen = false;
      await tester.tap(find.text('Chưa lưu được phần thưởng. Hãy thử lại.'));
      await tester.pumpAndSettle();
      expect(find.text('Người gieo mầm'), findsOneWidget);
      await tester.tap(find.text('Tuyệt vời'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tuyệt vời'));
      await tester.pumpAndSettle();
      expect(fixture.requests, [
        'grant-one/seen',
        'grant-one/seen',
        'grant-two/seen',
      ]);
    },
  );
  testWidgets(
    'logout dismisses an open celebration without acknowledging another account',
    (tester) async {
      final fixture = RewardFixture();
      final state = await mount(
        tester,
        fixture,
        const RewardCelebrationHost(child: Text('Trang chính')),
      );
      state.unbindAccount();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(fixture.requests, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('late celebration response after logout never opens a dialog', (
    tester,
  ) async {
    final fixture = RewardFixture()..pending = Completer<http.Response>();
    final state = await mount(
      tester,
      fixture,
      const RewardCelebrationHost(child: Text('Trang chính')),
    );
    state.unbindAccount();
    fixture.pending!.complete(
      ok({
        'items': [
          {'_id': 'old', 'kind': 'TITLE', 'name': 'Cũ'},
        ],
      }),
    );
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(fixture.requests, isEmpty);
  });
  testWidgets(
    'avatar collapse persists across remount and locked art cannot be selected',
    (tester) async {
      final fixture = RewardFixture();
      final state = await mount(tester, fixture, const AvatarRewardPicker());
      expect(find.text('đã nhận 1/24'), findsOneWidget);
      expect(
        tester
            .widget<OutlinedButton>(
              find.byKey(const ValueKey('avatar-pick-avatar-02')),
            )
            .onPressed,
        isNull,
      );
      await tester.tap(find.byKey(const Key('avatar-picker-toggle')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('avatar-pick-avatar-01')), findsNothing);
      expect(
        (await SharedPreferences.getInstance()).getBool(
          'rewards.avatar.collapsed.user-one',
        ),
        true,
      );
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: const MaterialApp(home: Scaffold(body: AvatarRewardPicker())),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('avatar-pick-avatar-01')), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
  test(
    'all 64 bundled reward illustrations decode with the mobile SVG renderer',
    () async {
      final assets = [
        for (var i = 1; i <= 24; i++) ...[
          'assets/avatars/avatar-${i.toString().padLeft(2, '0')}.svg',
          'assets/rewards/badges/badge-${i.toString().padLeft(2, '0')}.svg',
        ],
        for (final frame in [
          'bronze',
          'silver',
          'gold',
          'emerald',
          'sapphire',
          'ruby',
          'rainbow',
          'legend',
          'aurora',
          'laurel',
          'wings',
          'flame',
          'galaxy',
          'crystal',
          'dragon',
          'phoenix',
        ])
          'assets/rewards/frames/$frame.svg',
      ];
      for (final asset in assets) {
        final picture = await vg.loadPicture(SvgAssetLoader(asset), null);
        expect(picture.size.width, greaterThan(0), reason: asset);
        expect(picture.size.height, greaterThan(0), reason: asset);
        picture.picture.dispose();
      }
    },
  );
  for (final size in [24.0, 40.0, 64.0, 96.0, 128.0]) {
    testWidgets(
      'frame reserves overlay bounds at $size and falls back for absent art',
      (tester) async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: Center(
                child: AvatarWithFrame(
                  size: size,
                  frameStyle: 'missing-frame',
                  child: const ColoredBox(
                    color: Colors.blue,
                    child: SizedBox(width: 80, height: 80),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.getSize(find.byType(AvatarWithFrame)), Size.square(size));
        expect(find.byKey(const Key('avatar-frame-fallback')), findsOneWidget);
        expect(
          tester.widget<Stack>(find.byType(Stack).first).clipBehavior,
          Clip.none,
        );
        expect(tester.takeException(), isNull);
      },
    );
  }
}
