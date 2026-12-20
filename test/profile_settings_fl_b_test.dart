import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/notifications/notification_screens.dart';
import 'package:sign_voice/features/profile/legal_info_screens.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/features/profile/session_format.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/notifications/study_reminder.dart';

import 'auth_fixtures.dart';
import 'user_data_integration_test.dart' show UserDataFixture, ok;

class _FakeDeviceNotifications extends NotificationService {
  _FakeDeviceNotifications(super.state) : super(onOpen: (_) {});
  @override
  bool get supported => false;
}

class _SessionFixture extends UserDataFixture {
  int sessionReads = 0;
  List<Map<String, dynamic>> activeSessions = [
    {
      '_id': 'a' * 24,
      'current': true,
      'deviceInfo':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      'lastUsedAt': '2026-11-25T04:30:00.000Z',
    },
    {
      '_id': 'b' * 24,
      'current': false,
      'deviceInfo':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0',
      'lastUsedAt': '2026-11-24T13:15:00.000Z',
    },
  ];

  @override
  Future<http.Response> handle(http.Request request) async {
    final path = request.url.path;
    if (path.endsWith('/users/sessions') && request.method == 'GET') {
      sessionReads++;
      return ok(activeSessions);
    }
    if (path.contains('/users/sessions/') && request.method == 'DELETE') {
      final id = path.split('/').last;
      final removed = activeSessions.where((s) => s['_id'] == id).toList();
      activeSessions.removeWhere((s) => s['_id'] == id);
      return ok({'revokedCurrent': removed.isNotEmpty && removed.first['current'] == true});
    }
    return super.handle(request);
  }
}

void main() {
  testWidgets('account closure notice says that data is retained', (tester) async {
    final auth = AuthProvider(authService: FakeAuthService());
    final state = AppState();
    addTearDown(() {
      auth.dispose();
      state.dispose();
    });
    await auth.initialize();
    await tester.pumpWidget(SignVoiceApp(
      initialScreen: 'S05?reason=account-deleted',
      auth: auth,
      state: state,
    ));
    await tester.pumpAndSettle();
    expect(find.text('Tài khoản đã được đóng. Dữ liệu vẫn được giữ.'), findsOneWidget);
    expect(find.text('Tài khoản đã được xóa'), findsNothing);
  });
  group('session_format', () {
    test('shortens common User-Agent strings into Device · Browser', () {
      expect(
        formatDeviceLabel(
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        ),
        'iPhone · Safari',
      );
      expect(
        formatDeviceLabel(
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0',
        ),
        'Windows · Edge',
      );
      expect(
        formatDeviceLabel(
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
        ),
        'Android · Chrome',
      );
      expect(formatDeviceLabel('SignVoice Android'), 'SignVoice Android');
      expect(formatDeviceLabel('   '), 'Không rõ thiết bị');
      expect(formatDeviceLabel(null), 'Không rõ thiết bị');
    });

    test('formats ISO timestamps in readable local 24h time', () {
      const iso = '2026-11-25T04:30:00.000Z';
      final expected = DateFormat(
        'dd/MM/yyyy · HH:mm',
      ).format(DateTime.parse(iso).toLocal());
      expect(formatSessionTime(iso), expected);
      expect(formatSessionTime(''), '');
      expect(formatSessionTime('not-a-date'), 'not-a-date');
    });
  });

  testWidgets(
    'PrivacyScreen hides Camera/Mic/Export/Duplicate delete, toggles sessions, and returns from legal pages to PrivacyScreen',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final fixture = _SessionFixture();
      final auth = await authenticatedProvider();
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      await state.synchronize();
      addTearDown(() {
        state.dispose();
        auth.dispose();
        fixture.api.dispose();
      });

      await tester.pumpWidget(
        SignVoiceApp(initialScreen: 'S25', state: state, auth: auth),
      );
      await tester.pumpAndSettle();

      // Profile header has no refresh button and no theme toggle button.
      expect(find.byIcon(Icons.refresh), findsNothing);
      expect(find.byIcon(Icons.dark_mode_outlined), findsNothing);
      expect(find.byIcon(Icons.light_mode_outlined), findsNothing);
      expect(find.text('Lịch nhắc học'), findsOneWidget);

      // Navigate Profile -> Quyền riêng tư
      await tester.ensureVisible(find.text('Quyền riêng tư'));
      await tester.tap(find.text('Quyền riêng tư'));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsOneWidget);

      // Removed items must not exist.
      expect(find.text('Camera'), findsNothing);
      expect(find.text('Microphone'), findsNothing);
      expect(find.text('Thử thiết bị'), findsNothing);
      expect(find.textContaining('Camera và microphone chỉ được yêu cầu'), findsNothing);
      expect(find.text('Xuất dữ liệu cá nhân (JSON)'), findsNothing);
      expect(find.text('Xóa dữ liệu cá nhân'), findsNothing);

      // Required items must exist.
      expect(find.text('Chính sách quyền riêng tư'), findsOneWidget);
      expect(find.text('Hướng dẫn xóa dữ liệu'), findsOneWidget);
      expect(find.text('Phiên đăng nhập'), findsOneWidget);
      expect(find.text('Xóa lịch sử hội thoại'), findsOneWidget);
      expect(find.text('Xóa tài khoản'), findsNothing);
      expect(find.text('Xóa vĩnh viễn tài khoản'), findsOneWidget);
      await tester.ensureVisible(find.text('Xóa vĩnh viễn tài khoản'));
      await tester.tap(find.text('Xóa vĩnh viễn tài khoản'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Sau 7 ngày'), findsOneWidget);
      expect(find.textContaining('Không thể khôi phục'), findsOneWidget);
      await tester.tap(find.text('Hủy'));
      await tester.pumpAndSettle();

      // Back from Chính sách quyền riêng tư returns directly to PrivacyScreen (not home).
      await tester.ensureVisible(find.text('Chính sách quyền riêng tư'));
      await tester.tap(find.text('Chính sách quyền riêng tư'));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyPolicyScreen), findsOneWidget);
      expect(find.textContaining('7 ngày chờ'), findsOneWidget);
      expect(find.textContaining('Thời hạn xóa bản sao lưu chưa được người vận hành xác nhận'), findsOneWidget);
      await tester.tap(find.byTooltip('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsOneWidget);

      // Back from Hướng dẫn xóa dữ liệu returns directly to PrivacyScreen (not home).
      await tester.tap(find.text('Hướng dẫn xóa dữ liệu'));
      await tester.pumpAndSettle();
      expect(find.byType(DataDeletionGuideScreen), findsOneWidget);
      expect(find.textContaining('Các phiên khác bị thu hồi'), findsOneWidget);
      expect(find.textContaining('yêu cầu xóa sau 7 ngày'), findsOneWidget);
      expect(find.textContaining('email hỗ trợ trên trang web /data-deletion'), findsOneWidget);
      expect(find.textContaining('snapshot khôi phục'), findsOneWidget);
      await tester.tap(find.byTooltip('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsOneWidget);

      // Phiên đăng nhập expands on first tap and collapses on second tap.
      await tester.tap(find.text('Phiên đăng nhập'));
      await tester.pumpAndSettle();
      expect(fixture.sessionReads, 1);
      expect(find.text('iPhone · Safari'), findsOneWidget);
      expect(find.text('Windows · Edge'), findsOneWidget);
      expect(find.text('Hiện tại'), findsOneWidget);
      expect(find.text('Thu hồi'), findsNWidgets(2));

      // Tap again collapses without another API call.
      await tester.tap(find.text('Phiên đăng nhập'));
      await tester.pumpAndSettle();
      expect(fixture.sessionReads, 1);
      expect(find.text('iPhone · Safari'), findsNothing);
      expect(find.text('Windows · Edge'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'single-row controls and removed warnings across Appearance, Reminder, EditProfile, and About',
    (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final auth = await authenticatedProvider();
      final state = AppState()
        ..name = 'Nguyễn Văn A'
        ..email = 'a@example.com'
        ..studyReminder = const StudyReminder(
          enabled: true,
          hour: 19,
          minute: 30,
          weekdays: [1, 3, 5, 7],
        );
      final device = _FakeDeviceNotifications(state);
      addTearDown(() {
        device.dispose();
        state.dispose();
        auth.dispose();
      });

      Widget wrap(Widget child) => MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: auth),
          ChangeNotifierProvider<NotificationService>.value(value: device),
        ],
        child: AppScope(
          state: state,
          child: MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            home: child,
          ),
        ),
      );

      // 1) AppearanceScreen: 5 font size buttons on 1 row, 3 theme segments on 1 row.
      await tester.pumpWidget(wrap(const AppearanceScreen()));
      await tester.pumpAndSettle();
      expect(find.text('22'), findsNothing);
      final sizeTops = [14, 16, 18, 20, 24]
          .map((s) => tester.getTopLeft(find.text('$s')).dy)
          .toSet();
      expect(sizeTops, hasLength(1), reason: '5 font size buttons share 1 row');
      final themeCenters = ['Hệ thống', 'Sáng', 'Tối']
          .map((label) => tester.getCenter(find.text(label)).dy.round())
          .toSet();
      expect(themeCenters, hasLength(1), reason: '3 theme buttons share 1 row');

      // 2) StudyReminderScreen: no duplicate heading, no sync/Android blurb, 7 day buttons on 1 row.
      await tester.pumpWidget(wrap(const StudyReminderScreen()));
      await tester.pumpAndSettle();
      expect(find.text('Lịch nhắc học'), findsOneWidget); // AppBar title only
      expect(
        find.textContaining('Lịch được đồng bộ theo tài khoản'),
        findsNothing,
      );
      expect(
        find.textContaining('Android có thể nhắc cả khi ứng dụng đóng'),
        findsNothing,
      );
      final dayTops = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
          .map((label) => tester.getTopLeft(find.text(label)).dy)
          .toSet();
      expect(dayTops, hasLength(1), reason: '7 weekday buttons share 1 row');

      // 3) EditProfileScreen: no 'Chọn ảnh đại diện' button, 4 color buttons on 1 row.
      await tester.pumpWidget(wrap(const EditProfileScreen()));
      await tester.pumpAndSettle();
      expect(find.text('Chọn ảnh đại diện'), findsNothing);
      expect(find.byKey(const ValueKey('profile-avatar-pick')), findsOneWidget);
      final colorTops = [1, 2, 3, 4]
          .map((i) => tester.getTopLeft(find.byTooltip('Màu đại diện $i')).dy)
          .toSet();
      expect(colorTops, hasLength(1), reason: '4 avatar color swatches share 1 row');

      // 4) AboutScreen: no yellow vocabulary warning banner.
      await tester.pumpWidget(wrap(const AboutScreen()));
      await tester.pumpAndSettle();
      expect(find.textContaining(RegExp(r'\d+ từ')), findsNothing);
      expect(find.byIcon(Icons.warning_amber_outlined), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'all profile/settings screens render cleanly at 360dp and 412dp in light and dark with TextScale 1.3',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);

      final auth = await authenticatedProvider();
      final state = AppState()
        ..name = 'Nguyễn Văn A'
        ..email = 'nguyenvana@signvoice.vn'
        ..lastSync = DateTime(2026, 11, 25, 12, 10)
        ..studyReminder = const StudyReminder(
          enabled: true,
          hour: 19,
          minute: 30,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
        );
      final device = _FakeDeviceNotifications(state);
      addTearDown(() {
        device.dispose();
        state.dispose();
        auth.dispose();
      });

      final screens = <(String, Widget)>[
        ('ProfileScreen', const ProfileScreen()),
        ('EditProfileScreen', const EditProfileScreen()),
        ('VoiceSettingsScreen', const VoiceSettingsScreen()),
        ('AppearanceScreen', const AppearanceScreen()),
        ('StudyReminderScreen', const StudyReminderScreen()),
        ('SyncScreen', const SyncScreen()),
        ('PrivacyScreen', const PrivacyScreen()),
        ('AboutScreen', const AboutScreen()),
        ('PrivacyPolicyScreen', const PrivacyPolicyScreen()),
        ('DataDeletionGuideScreen', const DataDeletionGuideScreen()),
      ];

      for (final width in [360.0, 412.0]) {
        tester.view.physicalSize = Size(width, 800);
        for (final dark in [false, true]) {
          for (final (label, page) in screens) {
            await tester.pumpWidget(
              MultiProvider(
                providers: [
                  ChangeNotifierProvider.value(value: auth),
                  ChangeNotifierProvider<NotificationService>.value(
                    value: device,
                  ),
                ],
                child: AppScope(
                  state: state,
                  child: MaterialApp(
                    theme: makeTheme(dark: dark, highContrast: false),
                    builder: (context, child) => MediaQuery(
                      data: MediaQuery.of(context).copyWith(
                        textScaler: const TextScaler.linear(1.3),
                      ),
                      child: child!,
                    ),
                    home: page,
                  ),
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(
              tester.takeException(),
              isNull,
              reason: '$label at ${width.toInt()}dp dark=$dark textScale=1.3',
            );
          }
        }
      }
    },
  );
}
