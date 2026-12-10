import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import 'package:provider/provider.dart';

import '../core/navigation.dart';
import 'user_avatar.dart';
import 'notification_delete.dart';
import '../services/notifications/notification_service.dart';

Future<void> showNotificationInbox(BuildContext context) async {
  final service = context.read<NotificationService>();
  final box = context.findRenderObject() as RenderBox?;
  final origin = box?.localToGlobal(Offset.zero) ?? Offset.zero;
  final size = MediaQuery.sizeOf(context);
  final safe = MediaQuery.paddingOf(context);
  final bottom = size.height - safe.bottom - 8;
  final top = (origin.dy + (box?.size.height ?? 48) + 8).clamp(
    safe.top + 8,
    bottom,
  );
  final width = (size.width - 16).clamp(0.0, 340.0);
  final right = (size.width - origin.dx - (box?.size.width ?? 48)).clamp(
    8.0,
    (size.width - width - 8).clamp(8.0, double.infinity),
  );
  await showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Đóng thông báo',
    barrierColor: Colors.transparent,
    transitionDuration: MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 160),
    pageBuilder: (_, animation, secondary) => Stack(
      children: [
        Positioned(
          top: top,
          right: right,
          width: width,
          child: ChangeNotifierProvider.value(
            value: service,
            child: NotificationInboxDialog(
              maxHeight: (bottom - top).clamp(0.0, size.height * .6),
            ),
          ),
        ),
      ],
    ),
    transitionBuilder: (_, animation, secondary, child) =>
        FadeTransition(opacity: animation, child: child),
  );
}

class NotificationBell extends StatefulWidget {
  const NotificationBell({super.key});
  @override
  State<NotificationBell> createState() => _NotificationBellState();
}

class _NotificationBellState extends State<NotificationBell>
    with WidgetsBindingObserver {
  int? epoch;
  bool checking = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = context.read<NotificationService>().state;
    if (epoch != state.accountEpoch) {
      epoch = state.accountEpoch;
      WidgetsBinding.instance.addPostFrameCallback((_) => celebrate());
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) celebrate();
  }

  Future<void> celebrate() async {
    if (!mounted || checking) return;
    final state = context.read<NotificationService>().state,
        owner = state.accountEpoch;
    if (state.guest || state.service == null) return;
    checking = true;
    try {
      final result = await state.service!.api.get('/rewards');
      if (!mounted || !state.isCurrent(owner)) return;
      final grants = (((result['data'] as Map?)?['grants'] as List?) ?? [])
          .whereType<Map>()
          .where((g) => g['seenAt'] == null)
          .toList();
      for (final grant in grants.take(3)) {
        if (!mounted || !state.isCurrent(owner)) return;
        final action = await showDialog<String>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Bạn nhận được phần thưởng mới'),
            content: Semantics(
              liveRegion: true,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (grant['avatarKey'] is String)
                    RewardAvatarPicture(
                      avatarKey: grant['avatarKey'] as String,
                    ),
                  Text('${grant['name']}'),
                  Text('${grant['message'] ?? grant['description'] ?? ''}'),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, 'view'),
                child: const Text('Xem phần thưởng'),
              ),
              if ([
                'AVATAR_PICTURE',
                'AVATAR_FRAME',
                'TITLE',
              ].contains(grant['kind']))
                TextButton(
                  onPressed: () => Navigator.pop(context, 'equip'),
                  child: const Text('Đeo ngay'),
                ),
              TextButton(
                onPressed: () => Navigator.pop(context, 'seen'),
                child: const Text('Nhận'),
              ),
            ],
          ),
        );
        if (action == null) return;
        if (!mounted || !state.isCurrent(owner)) return;
        if (action == 'equip') {
          await state.service!.api.post(
            '/rewards/${grant['_id']}/equip',
            body: {'equipped': true},
          );
          await state.loadRewardEquipment();
        }
        await state.service!.api.post(
          '/rewards/${grant['_id']}/seen',
          body: {},
        );
        if (!mounted || !state.isCurrent(owner)) return;
        if (action == 'view') {
          pushAppRoute(context, '/rewards');
          return;
        }
      }
      if (grants.length > 3 && mounted && state.isCurrent(owner)) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Còn ${grants.length - 3} phần thưởng mới'),
            action: SnackBarAction(
              label: 'Xem tất cả',
              onPressed: () => pushAppRoute(context, '/rewards'),
            ),
          ),
        );
      }
    } catch (_) {
      /* Retry on next foreground. */
    } finally {
      checking = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final unread = context.watch<NotificationService>().unreadCount;
    return IconButton(
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      tooltip: context.l10n.unreadNotifications(unread),
      onPressed: () => showNotificationInbox(context),
      icon: Badge(
        isLabelVisible: unread > 0,
        label: Text(unread > 99 ? '99+' : '$unread'),
        child: const Icon(Icons.notifications_none),
      ),
    );
  }
}

class NotificationInboxDialog extends StatefulWidget {
  const NotificationInboxDialog({super.key, this.maxHeight = 560});
  final double maxHeight;
  @override
  State<NotificationInboxDialog> createState() =>
      _NotificationInboxDialogState();
}

class _NotificationInboxDialogState extends State<NotificationInboxDialog> {
  bool marking = false;
  String? readError;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<NotificationService>().loadInbox(force: true);
    });
  }

  String timestamp(Map<String, dynamic> item) {
    final date = DateTime.tryParse('${item['createdAt']}');
    if (date == null) return '';
    final age = DateTime.now().difference(date);
    if (age.inMinutes < 1) return 'Vừa xong';
    if (age.inHours < 1) return '${age.inMinutes} phút trước';
    if (age.inDays < 1) return '${age.inHours} giờ trước';
    return '${age.inDays} ngày trước';
  }

  Future<void> markAll() async {
    if (marking) return;
    final inbox = context.read<NotificationService>();
    final items = inbox.inbox.where((item) => item['read'] != true).toList();
    setState(() {
      marking = true;
      readError = null;
    });
    for (final item in items) {
      if (!await inbox.markRead(item)) {
        if (mounted) {
          setState(
            () => readError = 'Chưa đánh dấu được thông báo. Hãy thử lại.',
          );
        }
        break;
      }
      if (!mounted) return;
    }
    if (mounted) setState(() => marking = false);
  }

  Future<void> openItem(Map<String, dynamic> item) async {
    if (marking) return;
    final inbox = context.read<NotificationService>();
    setState(() {
      marking = true;
      readError = null;
    });
    final read = await inbox.markRead(item);
    if (!mounted) return;
    setState(() => marking = false);
    if (!read) {
      setState(() => readError = 'Chưa đánh dấu được thông báo. Hãy thử lại.');
      return;
    }
    final route = item['route'];
    // Capture the navigator before dismissing the popover's context.
    final navigator = Navigator.of(context);
    navigator.pop();
    if (route == '/learn' || route == '/learn?tab=1' || route == '/rewards') {
      navigator.pushNamed(route as String);
    }
  }

  @override
  Widget build(BuildContext context) {
    final inbox = context.watch<NotificationService>();
    final theme = Theme.of(context), colors = Theme.of(context).colorScheme;
    final buttonStyle = TextButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 8),
      textStyle: const TextStyle(fontSize: 12),
    );
    return Semantics(
      namesRoute: true,
      label: 'Thông báo',
      child: Material(
        elevation: 12,
        color: colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: colors.outlineVariant),
        ),
        clipBehavior: Clip.antiAlias,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: widget.maxHeight),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.only(left: 12, right: 4),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Thông báo',
                        style: theme.textTheme.titleSmall,
                      ),
                    ),
                    Flexible(
                      child: TextButton(
                        style: buttonStyle,
                        onPressed:
                            marking ||
                                inbox.inboxLoading ||
                                inbox.unreadCount == 0
                            ? null
                            : markAll,
                        child: const Text('Đánh dấu đã đọc'),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Đóng thông báo',
                      constraints: const BoxConstraints(
                        minWidth: 48,
                        minHeight: 48,
                      ),
                      icon: const Icon(Icons.close, size: 18),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed:
                      inbox.deleting ||
                          inbox.inboxLoading ||
                          inbox.inbox.isEmpty
                      ? null
                      : () => clearInboxNotifications(context),
                  child: const Text('Xóa tất cả'),
                ),
              ),
              const Divider(height: 1),
              if (inbox.inboxLoading)
                const LinearProgressIndicator(
                  semanticsLabel: 'Đang tải thông báo',
                ),
              Flexible(
                child: ListView(
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  children: [
                    if (inbox.inboxError != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        child: Column(
                          children: [
                            Text(
                              inbox.inboxError!,
                              style: theme.textTheme.bodySmall,
                            ),
                            TextButton(
                              style: buttonStyle,
                              onPressed: () => inbox.loadInbox(force: true),
                              child: const Text('Thử lại'),
                            ),
                          ],
                        ),
                      ),
                    if (readError != null)
                      Padding(
                        padding: const EdgeInsets.all(12),
                        child: Semantics(
                          liveRegion: true,
                          child: Text(
                            readError!,
                            style: theme.textTheme.bodySmall,
                          ),
                        ),
                      ),
                    if (!inbox.inboxLoading &&
                        inbox.inboxError == null &&
                        inbox.inbox.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Text(
                          'Chưa có thông báo',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    for (final item in inbox.inbox)
                      InkWell(
                        onTap: marking ? null : () => openItem(item),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 48),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 10,
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Icon(
                                  item['kind'] == 'STUDY_REMINDER'
                                      ? Icons.alarm
                                      : Icons.notifications_outlined,
                                  size: 20,
                                  color: colors.primary,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${item['title'] ?? ''}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: theme.textTheme.bodyMedium
                                            ?.copyWith(
                                              fontWeight: item['read'] == true
                                                  ? FontWeight.w500
                                                  : FontWeight.w700,
                                            ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '${item['body'] ?? ''}',
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: theme.textTheme.bodySmall,
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        timestamp(item),
                                        style: theme.textTheme.labelSmall
                                            ?.copyWith(
                                              color: colors.onSurfaceVariant,
                                            ),
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Xóa thông báo',
                                  constraints: const BoxConstraints(
                                    minWidth: 48,
                                    minHeight: 48,
                                  ),
                                  onPressed: marking || inbox.deleting
                                      ? null
                                      : () => deleteInboxNotification(
                                          context,
                                          item,
                                          closePopover: true,
                                        ),
                                  icon: const Icon(
                                    Icons.delete_outline,
                                    size: 20,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Semantics(
                                  label: item['read'] == true
                                      ? 'Đã đọc'
                                      : 'Chưa đọc',
                                  child: SizedBox(
                                    width: 8,
                                    height: 16,
                                    child: item['read'] == true
                                        ? null
                                        : Center(
                                            child: Container(
                                              width: 7,
                                              height: 7,
                                              decoration: BoxDecoration(
                                                color: colors.primary,
                                                shape: BoxShape.circle,
                                              ),
                                            ),
                                          ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              const Divider(height: 1),
              TextButton(
                style: buttonStyle,
                onPressed: () {
                  final navigator = Navigator.of(context);
                  navigator.pop();
                  navigator.pushNamed('/notifications');
                },
                child: const Text('Xem tất cả'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
