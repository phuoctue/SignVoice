import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
// The installed 22.3.3 native weekly repeat preserves the initial date; its public
// dayOfWeekAndTime API recalculates from today and would undo goal suppression.
// ignore: implementation_imports
import 'package:flutter_local_notifications/src/platform_specifics/android/method_channel_mappers.dart';
import 'package:timezone/timezone.dart' as tz;

import '../../l10n/app_localizations.dart';

/// Narrow bridge to the existing plugin, covered by the native-channel contract test.
/// shortcut: tied to 22.3.3's native weekly wire format; recheck on plugin upgrades.
Future<void> scheduleDeferredStudyReminder(
  int id,
  tz.TZDateTime date,
  bool exact,
  AppLocalizations copy,
) {
  final details = AndroidNotificationDetails(
    'signvoice_study_v2',
    copy.noticeStudyChannel,
    channelDescription: copy.noticeStudyChannelDescription,
    icon: 'ic_stat_study',
    importance: Importance.high,
    channelShowBadge: false,
  );
  return const MethodChannel('dexterous.com/flutter/local_notifications')
      .invokeMethod<void>('zonedSchedule', {
        'id': id, 'title': copy.noticeReminderTitle,
        'body': copy.noticeReminderBody,
        'payload': '/learn?tab=1',
        'scheduledDateTime': DateTime(
          date.year,
          date.month,
          date.day,
          date.hour,
          date.minute,
        ).toIso8601String(),
        'timeZoneName': date.location.name,
        'scheduledNotificationRepeatFrequency':
            1, // Native Weekly, with no date-component recalculation.
        'platformSpecifics': {
          ...details.toMap(),
          'scheduleMode':
              (exact
                      ? AndroidScheduleMode.exactAllowWhileIdle
                      : AndroidScheduleMode.inexactAllowWhileIdle)
                  .name,
        },
      });
}
