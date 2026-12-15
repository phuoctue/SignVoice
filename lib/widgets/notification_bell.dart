import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../l10n/l10n.dart';

import 'package:provider/provider.dart';

import '../core/navigation.dart';
import 'user_avatar.dart';
import 'notification_delete.dart';
import '../services/notifications/notification_service.dart';
import '../services/notifications/notification_destination.dart';
import '../services/notifications/notification_navigation.dart';

Future<void> showNotificationInbox(BuildContext context) async {
  final service = context.read<NotificationService>();
  final box = context.findRenderObject() as RenderBox?;
  final origin = box?.localToGlobal(Offset.zero) ?? Offset.zero;
  final size = MediaQuery.sizeOf(context);
  final safe = MediaQuery.paddingOf(context);
  const margin = 12.0;
  final bottom = size.height - safe.bottom - margin;
  final top = (origin.dy + (box?.size.height ?? 48) + 4).clamp(
    safe.top + 8,
    bottom,
  );
  final width = (size.width - margin * 2).clamp(0.0, 312.0);
  final right = size.width <= 400
      ? ((size.width - width) / 2).clamp(margin, double.infinity)
      : (size.width - origin.dx - (box?.size.width ?? 48)).clamp(
          margin,
          (size.width - width - margin).clamp(margin, double.infinity),
        );
  await showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: context.l10n.restCloseNotification,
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
              maxHeight: (bottom - top).clamp(0.0, size.height * .55),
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
      final device = context.read<NotificationService>();
      if (device.supported && state.ready && state.notificationsEnabled) {
        await device.initialize();
        final preferences = await SharedPreferences.getInstance();
        if (!mounted || !state.isCurrent(owner)) return;
        if (!device.permissionGranted &&
            preferences.getBool('notification_permission_explained') != true) {
          await preferences.setBool('notification_permission_explained', true);
          if (!mounted || !state.isCurrent(owner)) return;
          final allow = await showDialog<bool>(
            context: context,
            builder: (context) => AlertDialog(
              title: Text(context.l10n.restAllowNotifications),
              content: Text(context.l10n.noticePermissionExplanation),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(context, false),
                  child: Text(context.l10n.cancel),
                ),
                TextButton(
                  onPressed: () => Navigator.pop(context, true),
                  child: Text(context.l10n.restAllowNotifications),
                ),
              ],
            ),
          );
          if (!mounted || !state.isCurrent(owner)) return;
          if (allow == true) {
            await device.requestPermission();
            await device.retry();
          }
        }
      }
      if (!mounted || !state.isCurrent(owner)) return;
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
            title: Text(context.l10n.restYouEarnedANewReward),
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
                child: Text(context.l10n.restViewReward),
              ),
              if ([
                'AVATAR_PICTURE',
                'AVATAR_FRAME',
                'TITLE',
              ].contains(grant['kind']))
                TextButton(
                  onPressed: () => Navigator.pop(context, 'equip'),
                  child: Text(context.l10n.restEquipNow),
                ),
              TextButton(
                onPressed: () => Navigator.pop(context, 'seen'),
                child: Text(context.l10n.restClaim),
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
            content: Text(context.l10n.restP0MoreNewRewards(grants.length - 3)),
            action: SnackBarAction(
              label: context.l10n.restViewAll,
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
        backgroundColor: const Color(0xFFB3261E),
        textColor: Colors.white,
        label: Text(unread > 20 ? '20+' : '$unread'),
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
    if (age.inMinutes < 1) return context.l10n.restJustNow;
    if (age.inHours < 1) return context.l10n.restP0MinutesAgo(age.inMinutes);
    if (age.inDays < 1) return context.l10n.restP0HoursAgo(age.inHours);
    return context.l10n.restP0DaysAgo(age.inDays);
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
            () => readError =
                context.l10n.restUnableToMarkNotificationPleaseRetry,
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
      setState(
        () => readError = context.l10n.restUnableToMarkNotificationPleaseRetry,
      );
      return;
    }
    final route = notificationDestination(item);
    // Capture the navigator before dismissing the popover's context.
    final navigator = Navigator.of(context);
    navigator.pop();
    try {
      await openNotificationRoute(
        navigator,
        route,
        languageCode: inbox.state.locale.languageCode,
      );
    } catch (_) {
      if (navigator.mounted) navigator.pushNamed('/notifications');
    }
  }

  @override
  Widget build(BuildContext context) {
    final inbox = context.watch<NotificationService>();
    final theme = Theme.of(context), colors = Theme.of(context).colorScheme;
    final buttonStyle = TextButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 10),
      textStyle: theme.textTheme.labelLarge?.copyWith(
        fontSize: 12.5,
        fontWeight: FontWeight.w600,
      ),
    );
    return Semantics(
      namesRoute: true,
      label: context.l10n.notifications,
      child: Material(
        elevation: 6,
        shadowColor: Colors.black.withValues(alpha: 0.35),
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
                padding: const EdgeInsets.only(left: 12, right: 2),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        context.l10n.notifications,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    IconButton(
                      key: const ValueKey('notif-mark-all-read'),
                      tooltip: context.l10n.restMarkAsRead,
                      constraints: const BoxConstraints(
                        minWidth: 48,
                        minHeight: 48,
                      ),
                      padding: EdgeInsets.zero,
                      icon: const Icon(Icons.done_all_rounded, size: 18),
                      onPressed:
                          marking ||
                              inbox.inboxLoading ||
                              inbox.unreadCount == 0
                          ? null
                          : markAll,
                    ),
                    IconButton(
                      key: const ValueKey('notif-clear-all'),
                      tooltip: context.l10n.restDeleteAll,
                      constraints: const BoxConstraints(
                        minWidth: 48,
                        minHeight: 48,
                      ),
                      padding: EdgeInsets.zero,
                      icon: const Icon(Icons.delete_sweep_outlined, size: 18),
                      onPressed:
                          inbox.deleting ||
                              inbox.inboxLoading ||
                              inbox.inbox.isEmpty
                          ? null
                          : () => clearInboxNotifications(context),
                    ),
                    IconButton(
                      key: const ValueKey('notif-close'),
                      tooltip: context.l10n.restCloseNotification,
                      constraints: const BoxConstraints(
                        minWidth: 48,
                        minHeight: 48,
                      ),
                      padding: EdgeInsets.zero,
                      icon: const Icon(Icons.close_rounded, size: 18),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              if (inbox.inboxLoading)
                LinearProgressIndicator(
                  semanticsLabel: context.l10n.restLoadingNotifications,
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
                              child: Text(context.l10n.retry),
                            ),
                          ],
                        ),
                      ),
                    if (readError != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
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
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 18,
                        ),
                        child: Text(
                          context.l10n.restNoNotificationsYet,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                      ),
                    for (var i = 0; i < inbox.inbox.length; i++) ...[
                      if (i > 0)
                        Divider(
                          height: 1,
                          indent: 44,
                          endIndent: 10,
                          color: colors.outlineVariant.withValues(alpha: 0.45),
                        ),
                      _buildPopoverItem(context, inbox, inbox.inbox[i]),
                    ],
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
                child: Text(context.l10n.restViewAll),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPopoverItem(
    BuildContext context,
    NotificationService inbox,
    Map<String, dynamic> item,
  ) {
    final theme = Theme.of(context), colors = theme.colorScheme;
    final isRead = item['read'] == true;
    final time = timestamp(item);
    return ColoredBox(
      color: isRead
          ? Colors.transparent
          : colors.primaryContainer.withValues(alpha: 0.14),
      child: InkWell(
        onTap: marking ? null : () => openItem(item),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(10, 7, 2, 7),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ExcludeSemantics(
                  child: Container(
                    width: 28,
                    height: 28,
                    margin: const EdgeInsets.only(top: 1),
                    decoration: BoxDecoration(
                      color: colors.primary.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(
                      item['kind'] == 'STUDY_REMINDER'
                          ? Icons.alarm
                          : Icons.notifications_outlined,
                      size: 16,
                      color: colors.primary,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${item['title'] ?? ''}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodySmall?.copyWith(
                                fontSize: 13,
                                color: colors.onSurface,
                                fontWeight: isRead
                                    ? FontWeight.w500
                                    : FontWeight.w700,
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Semantics(
                            label: isRead
                                ? context.l10n.restRead
                                : context.l10n.restUnread,
                            child: SizedBox(
                              width: 7,
                              height: 14,
                              child: isRead
                                  ? null
                                  : Center(
                                      child: Container(
                                        width: 6,
                                        height: 6,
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
                      const SizedBox(height: 2),
                      Text(
                        '${item['body'] ?? ''}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontSize: 12,
                          height: 1.3,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                      if (time.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          time,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.labelSmall?.copyWith(
                            fontSize: 10.5,
                            color: colors.onSurfaceVariant.withValues(
                              alpha: 0.85,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                IconButton(
                  tooltip: context.l10n.restDeleteNotification,
                  constraints: const BoxConstraints(
                    minWidth: 48,
                    minHeight: 48,
                  ),
                  padding: EdgeInsets.zero,
                  onPressed: marking || inbox.deleting
                      ? null
                      : () => deleteInboxNotification(
                          context,
                          item,
                          closePopover: true,
                        ),
                  icon: Icon(
                    Icons.delete_outline,
                    size: 17,
                    color: colors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
