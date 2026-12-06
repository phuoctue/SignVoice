import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/features/notifications/notification_screens.dart';
import 'package:sign_voice/services/learning/first_run_store.dart';
import 'package:sign_voice/widgets/notification_bell.dart';

import 'admin_workspace_test.dart' show pumpApp;
import 'auth_fixtures.dart';

void main() {
  for (final role in [UserRole.admin, UserRole.user]) {
    testWidgets('home bell opens popover then full inbox for $role', (
      tester,
    ) async {
      final user = testUser(role: role);
      SharedPreferences.setMockInitialValues({firstRunKey(user.id): 'done'});
      await pumpApp(tester, screen: 'S08', user: user);
      await tester.tap(find.byIcon(Icons.notifications_none));
      await tester.pumpAndSettle();
      expect(find.byType(NotificationInboxDialog), findsOneWidget);
      final panel = tester.getRect(find.byType(NotificationInboxDialog));
      expect(panel.width, lessThanOrEqualTo(340));
      expect(
        panel.top,
        greaterThan(tester.getRect(find.byType(NotificationBell)).bottom),
      );
      await tester.tap(
        find.descendant(
          of: find.byType(NotificationInboxDialog),
          matching: find.text('Xem tất cả'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(NotificationInboxDialog), findsNothing);
      expect(find.byType(NotificationsScreen), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Trang chủ'), findsWidgets);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
