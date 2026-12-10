import '../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/notifications/notification_service.dart';

void deleteInboxNotification(
  BuildContext context,
  Map<String, dynamic> item, {
  bool closePopover = false,
}) {
  final copy = context.l10n;
  final inbox = context.read<NotificationService>();
  final epoch = inbox.state.accountEpoch;
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (closePopover) Navigator.of(context).pop();
  final deletion = inbox.deleteNotification(item);
  var undone = false, visible = true;
  messenger?.clearSnackBars();
  final notice = messenger?.showSnackBar(
    SnackBar(
      content: Text(context.l10n.restNotificationDeleted),
      duration: const Duration(seconds: 5),
      action: SnackBarAction(
        label: context.l10n.restUndo,
        onPressed: () {
          undone = true;
          deletion.undo();
        },
      ),
    ),
  );
  notice?.closed.then((_) => visible = false);
  deletion.done.then((success) {
    if (messenger?.mounted != true || !inbox.state.isCurrent(epoch)) return;
    if (!undone && visible) notice?.close();
    if (!success &&
        messenger?.mounted == true &&
        inbox.state.isCurrent(epoch)) {
      messenger!.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(content: Text(copy.restUnableToDeleteNotificationPleaseRetry)),
      );
    }
  });
}

Future<void> clearInboxNotifications(BuildContext context) async {
  final copy = context.l10n;
  final inbox = context.read<NotificationService>();
  final epoch = inbox.state.accountEpoch;
  final count = inbox.inboxTotal ?? inbox.inbox.length;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(context.l10n.restDeleteNotification),
      content: Text(
        context.l10n.restDeleteAllP0NotificationsThisCannotBeUndone(count),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: Text(context.l10n.cancel),
        ),
        TextButton(
          onPressed: () => Navigator.pop(context, true),
          child: Text(context.l10n.restDeleteAll),
        ),
      ],
    ),
  );
  if (confirmed != true || !context.mounted || !inbox.state.isCurrent(epoch)) {
    return;
  }
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (!await inbox.clearNotifications() &&
      messenger?.mounted == true &&
      inbox.state.isCurrent(epoch)) {
    messenger!.showSnackBar(
      SnackBar(content: Text(copy.restUnableToDeleteNotificationPleaseRetry)),
    );
  }
}
