import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/widgets.dart';

import '../../l10n/app_localizations.dart';

import 'push_notice.dart';

Future<void> showPushNotice(
  FlutterLocalNotificationsPlugin plugin,
  PushNotice notice, {
  Locale locale = const Locale('vi'),
  bool silent = false,
  String? owner,
}) async {
  if (notice.unreadCount == 0) {
    await plugin.cancel(id: PushNotice.systemId, tag: PushNotice.systemTag);
    return;
  }
  await plugin.show(
    id: notice.id,
    title: notice.silent
        ? lookupAppLocalizations(locale).notifications
        : notice.title,
    body: notice.silent
        ? lookupAppLocalizations(locale).unreadNotifications(notice.unreadCount)
        : notice.body,
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        PushNotice.channelId,
        lookupAppLocalizations(locale).noticeUpdatesChannel,
        icon: 'ic_stat_study',
        tag: PushNotice.systemTag,
        importance: Importance.high,
        priority: Priority.high,
        channelShowBadge: true,
        number: notice.unreadCount,
        autoCancel: false,
        onlyAlertOnce: silent || notice.silent,
        silent: silent || notice.silent,
      ),
    ),
    payload:
        !notice.silent &&
            owner != null &&
            RegExp(r'^[a-f0-9]{24}$').hasMatch(notice.notificationId) &&
            notice.notificationId != '000000000000000000000000'
        ? jsonEncode({
            'route': notice.route,
            'notificationId': notice.notificationId,
            'owner': owner,
          })
        : notice.silent
        ? '/notifications'
        : notice.route,
  );
  // Android's active-notification query omits payload; share tap data across isolates.
  final preferences = await SharedPreferences.getInstance();
  await preferences.setString(
    'notification_inbox_notice',
    jsonEncode({
      'route': notice.silent ? '/notifications' : notice.route,
      'summary': notice.silent,
      'notificationId': notice.notificationId,
    }),
  );
}

/// Rejects notifications for an old account after logout, including messages
/// already queued by FCM while the device was offline.
@pragma('vm:entry-point')
Future<void> handleBackgroundPush(RemoteMessage message) async {
  await Firebase.initializeApp();
  final preferences = await SharedPreferences.getInstance();
  await preferences.reload();
  final owner = preferences.getString('notification_owner');
  final notice = pushNoticeFor(message.data, owner);
  if (notice == null) return;
  final plugin = FlutterLocalNotificationsPlugin();
  await plugin.initialize(
    settings: const InitializationSettings(
      android: AndroidInitializationSettings('ic_stat_study'),
    ),
  );
  final android = plugin
      .resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin
      >();
  if (await android?.areNotificationsEnabled() != true) return;
  await preferences.reload();
  if (preferences.getString('notification_owner') != owner) return;
  await showPushNotice(
    plugin,
    notice,
    locale: Locale(
      preferences.getString('signvoice-locale') == 'en' ? 'en' : 'vi',
    ),
    owner: owner,
  );
}
