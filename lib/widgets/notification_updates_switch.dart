import '../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/notifications/notification_service.dart';
import 'ui.dart' show toast;

class NotificationUpdatesSwitch extends StatefulWidget {
  const NotificationUpdatesSwitch({super.key});
  @override
  State<NotificationUpdatesSwitch> createState() =>
      _NotificationUpdatesSwitchState();
}

class _NotificationUpdatesSwitchState extends State<NotificationUpdatesSwitch> {
  bool saving = false;
  @override
  Widget build(BuildContext context) {
    final state = context.watch<NotificationService>().state;
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(context.l10n.restReceiveUpdates),
      subtitle: Text(
        context.l10n.restNewSignsAndReviewSuggestionsStudySchedulesAre,
      ),
      value: state.notificationsEnabled,
      onChanged: saving
          ? null
          : (value) async {
              final epoch = state.accountEpoch;
              setState(() => saving = true);
              final saved = await state.saveSettings({
                'notificationsEnabled': value,
              });
              if (!mounted || !context.mounted) return;
              setState(() => saving = false);
              if (!saved && state.isCurrent(epoch)) {
                toast(
                  context,
                  context.l10n.restUnableToSaveNotificationSettingsPleaseRetry,
                );
              }
            },
    );
  }
}
