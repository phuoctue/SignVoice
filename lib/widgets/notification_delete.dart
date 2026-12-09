import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/notifications/notification_service.dart';

void deleteInboxNotification(
  BuildContext context,
  Map<String, dynamic> item, {
  bool closePopover = false,
}) {
  final inbox = context.read<NotificationService>();
  final epoch = inbox.state.accountEpoch;
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (closePopover) Navigator.of(context).pop();
  final deletion = inbox.deleteNotification(item);
  var undone = false, visible = true;
  messenger?.clearSnackBars();
  final notice = messenger?.showSnackBar(
    SnackBar(
      content: const Text('Đã xóa thông báo'),
      duration: const Duration(seconds: 5),
      action: SnackBarAction(
        label: 'Hoàn tác',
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
        const SnackBar(content: Text('Chưa xóa được thông báo. Hãy thử lại.')),
      );
    }
  });
}

Future<void> clearInboxNotifications(BuildContext context) async {
  final inbox = context.read<NotificationService>();
  final epoch = inbox.state.accountEpoch;
  final count = inbox.inboxTotal ?? inbox.inbox.length;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Xóa thông báo'),
      content: Text('Xóa toàn bộ $count thông báo? Không thể hoàn tác.'),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: const Text('Hủy'),
        ),
        TextButton(
          onPressed: () => Navigator.pop(context, true),
          child: const Text('Xóa tất cả'),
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
      const SnackBar(content: Text('Chưa xóa được thông báo. Hãy thử lại.')),
    );
  }
}
