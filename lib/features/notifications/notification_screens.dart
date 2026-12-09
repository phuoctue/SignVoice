import '../../core/navigation.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../services/notifications/notification_service.dart';
import '../../services/notifications/study_reminder.dart';
import '../../widgets/ui.dart';
import '../../widgets/notification_updates_switch.dart';
import '../../widgets/notification_delete.dart';
import '../learning/learning_retention.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<Map<String, dynamic>> get items =>
      context.read<NotificationService>().inbox;
  bool loading = true;
  bool testingPush = false;
  int? inboxRevision;
  int loadGeneration = 0;
  String? error;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => load());
  }

  Future<void> load() async {
    if (!mounted) return;
    final generation = ++loadGeneration;
    final state = AppScope.of(context),
        epoch = AppScope.of(context).accountEpoch;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final inbox = context.read<NotificationService>();
      await inbox.loadInbox(force: true);
      if (mounted &&
          generation == loadGeneration &&
          (!state.persisted || state.isCurrent(epoch))) {
        setState(() => error = inbox.inboxError);
      }
    } catch (_) {
      if (mounted && generation == loadGeneration) {
        setState(() => error = 'Chưa tải được thông báo. Hãy thử lại.');
      }
    } finally {
      if (mounted && generation == loadGeneration) {
        setState(() => loading = false);
      }
    }
  }

  Future<void> open(Map<String, dynamic> item) async {
    final state = AppScope.of(context),
        epoch = AppScope.of(context).accountEpoch;
    try {
      if (!await context.read<NotificationService>().markRead(item)) {
        throw StateError('Notification read failed');
      }
      if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
      setState(() => item['read'] = true);
      final route = item['route'];
      if (route == '/learn' || route == '/learn?tab=1' || route == '/rewards') {
        await pushAppRoute(context, route as String);
      }
    } catch (_) {
      if (mounted) toast(context, 'Chưa mở được thông báo. Hãy thử lại.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final device = context.watch<NotificationService>();
    if (inboxRevision != null && inboxRevision != device.inboxRevision) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) load();
      });
    }
    inboxRevision = device.inboxRevision;
    return AppPage(
      title: 'Thông báo',
      actions: [
        IconButton(
          tooltip: 'Tải lại',
          onPressed: loading ? null : load,
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const NotificationUpdatesSwitch(),
          const SizedBox(height: 12),
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Heading('Lịch học của bạn', size: 18),
                const SizedBox(height: 8),
                BodyText(
                  state.studyReminder.enabled && state.notificationsEnabled
                      ? 'Nhắc học lúc ${state.studyReminder.hour.toString().padLeft(2, '0')}:${state.studyReminder.minute.toString().padLeft(2, '0')}'
                      : 'Chọn giờ học để duy trì thói quen mỗi ngày.',
                ),
                if (device.supported &&
                    state.studyReminder.enabled &&
                    state.notificationsEnabled)
                  ReminderDeviceStatus(device: device),
                TextButton.icon(
                  onPressed: () => pushAppRoute(context, '/study-reminder'),
                  icon: const Icon(Icons.schedule),
                  label: const Text('Đặt lịch học'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (!device.supported)
            const Notice(
              'Thông báo trên màn hình điện thoại dùng trong ứng dụng Android. Bạn vẫn có thể xem thông báo tại đây.',
            ),
          if (device.supported && !device.permissionGranted)
            AppButton(
              'Cho phép thông báo',
              icon: Icons.notifications_active_outlined,
              onPressed: () async {
                try {
                  final allowed = await device.requestPermission();
                  await device.retry();
                  if (context.mounted && !allowed) {
                    toast(
                      context,
                      'Hãy bật quyền thông báo trong Cài đặt ứng dụng.',
                    );
                  }
                } catch (_) {
                  if (context.mounted) {
                    toast(context, 'Chưa bật được thông báo. Hãy thử lại.');
                  }
                }
              },
            ),
          if (device.error != null) Notice(device.error!),
          if (device.pushError != null) Notice(device.pushError!),
          if (device.supported && device.permissionGranted)
            TextButton.icon(
              icon: const Icon(Icons.send_outlined),
              label: Text(testingPush ? 'Đang gửi...' : 'Thử thông báo đẩy'),
              onPressed: testingPush
                  ? null
                  : () async {
                      setState(() => testingPush = true);
                      try {
                        await device.retry(waitForPush: true);
                        final result = await state.service?.testPush();
                        if (context.mounted) {
                          toast(
                            context,
                            result?['sent'] == true
                                ? 'Firebase đã nhận yêu cầu gửi. Kiểm tra thông báo trên máy.'
                                : 'Đã lưu thông báo; máy chủ đang chờ gửi lại.',
                          );
                        }
                        await load();
                      } catch (_) {
                        if (context.mounted) {
                          toast(
                            context,
                            'Chưa gửi được push. Hãy kiểm tra mạng và đăng ký thiết bị.',
                          );
                        }
                      } finally {
                        if (mounted) setState(() => testingPush = false);
                      }
                    },
            ),
          const SizedBox(height: 12),
          if (loading)
            const LinearProgressIndicator(semanticsLabel: 'Đang tải thông báo'),
          if (error != null) ...[
            Notice(error!),
            AppButton('Thử lại', outlined: true, onPressed: load),
          ] else if (!loading && items.isEmpty)
            EmptyView(
              title: 'Chưa có thông báo',
              description: 'Từ mới và lời nhắc ôn tập sẽ xuất hiện tại đây.',
              action: AppButton(
                'Khám phá bài học',
                onPressed: () => pushAppRoute(context, '/learn'),
              ),
            ),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: loading || device.deleting || items.isEmpty
                  ? null
                  : () => clearInboxNotifications(context),
              child: const Text('Xóa tất cả'),
            ),
          ),
          for (final item in items)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                onTap: () => open(item),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      item['kind'] == 'REVIEW'
                          ? Icons.school_outlined
                          : Icons.menu_book_outlined,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${item['title']}',
                            style: TextStyle(
                              fontWeight: item['read'] == true
                                  ? FontWeight.w500
                                  : FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 6),
                          BodyText('${item['body']}'),
                          const SizedBox(height: 6),
                          Text(
                            item['read'] == true ? 'Đã đọc' : 'Chưa đọc',
                            style: Theme.of(context).textTheme.labelSmall,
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
                      onPressed: device.deleting
                          ? null
                          : () => deleteInboxNotification(context, item),
                      icon: const Icon(Icons.delete_outline),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class StudyReminderScreen extends StatefulWidget {
  const StudyReminderScreen({super.key});
  @override
  State<StudyReminderScreen> createState() => _StudyReminderScreenState();
}

class _StudyReminderScreenState extends State<StudyReminderScreen> {
  bool initialized = false;
  bool enabled = false, saving = false;
  late TimeOfDay time;
  final days = <int>{};
  String? error;
  bool get hasChanges {
    final saved = AppScope.of(context).studyReminder;
    return enabled != saved.enabled ||
        time.hour != saved.hour ||
        time.minute != saved.minute ||
        days.length != saved.weekdays.length ||
        !days.containsAll(saved.weekdays);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (initialized) return;
    final reminder = AppScope.of(context).studyReminder;
    initialized = true;
    enabled = reminder.enabled;
    time = TimeOfDay(hour: reminder.hour, minute: reminder.minute);
    days.addAll(reminder.weekdays);
  }

  Future<void> save() async {
    if (saving) return;
    if (enabled && (time.hour < 8 || time.hour >= 22)) {
      setState(() => error = 'Chọn giờ học trong khoảng 08:00–21:59.');
      return;
    }
    if (enabled && days.isEmpty) {
      setState(() => error = 'Chọn ít nhất một ngày học.');
      return;
    }
    final state = AppScope.of(context),
        epoch = AppScope.of(context).accountEpoch;
    final device = context.read<NotificationService>();
    setState(() {
      saving = true;
      error = null;
    });
    try {
      if (enabled &&
          state.notificationsEnabled &&
          device.supported &&
          !await device.requestPermission(exactAlarm: enabled)) {
        throw StateError(
          'Chưa có quyền thông báo. Hãy bật trong Cài đặt ứng dụng rồi thử lại.',
        );
      }
      if (state.persisted && !state.isCurrent(epoch)) return;
      final success = await state.saveSettings({
        'studyReminder': StudyReminder(
          enabled: enabled,
          hour: time.hour,
          minute: time.minute,
          weekdays: (days.isEmpty ? [1, 2, 3, 4, 5, 6, 7] : days.toList()
            ..sort()),
          timezone: device.timezone,
        ).toJson(),
      });
      if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
      if (!success) throw StateError(state.error ?? 'Chưa lưu được lịch học.');
      await device.retry();
      if (mounted) {
        toast(
          context,
          device.error ??
              (device.supported &&
                      state.notificationsEnabled &&
                      enabled &&
                      !device.exact
                  ? 'Đã lưu. Hệ thống có thể nhắc trễ vì chưa cho phép báo thức chính xác.'
                  : 'Đã lưu lịch học.'),
        );
      }
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is StateError
              ? failure.message
              : 'Chưa lưu được. Hãy thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final device = context.watch<NotificationService>();
    final desktop = isDesktopLayout(context);
    final scheme = Theme.of(context).colorScheme;
    final saveAction = AppButton(
      'Lưu cài đặt',
      icon: Icons.check,
      fill: true,
      busy: saving,
      onPressed: saving ? null : save,
    );
    final formattedTime =
        '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';
    return PopScope(
      canPop: !saving,
      child: AppPage(
        title: 'Lịch nhắc học',
        contentMaxWidth: 780,
        padding: const EdgeInsets.all(16),
        footer: desktop ? null : saveAction,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Chọn giờ và ngày học phù hợp với bạn.'),
                  const ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    leading: Icon(Icons.info_outline),
                    title: Text('Chi tiết'),
                    children: [Text(quietHoursCopy)],
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text(
                      'Nhắc học theo lịch',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    subtitle: const Text('Lặp lại vào các ngày đã chọn.'),
                    value: enabled,
                    onChanged: saving
                        ? null
                        : (value) => setState(() => enabled = value),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Giờ học',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Opacity(
                    opacity: !saving && enabled ? 1 : 0.55,
                    child: Material(
                      color: scheme.surface,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: scheme.outlineVariant),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: !saving && enabled
                            ? () async {
                                final result = await showTimePicker(
                                  context: context,
                                  initialTime: time,
                                );
                                if (mounted && result != null) {
                                  setState(() => time = result);
                                }
                              }
                            : null,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 12,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  formattedTime,
                                  style: TextStyle(
                                    fontSize: 22,
                                    fontWeight: FontWeight.w700,
                                    color: scheme.onSurface,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                ),
                              ),
                              Icon(
                                Icons.access_time,
                                size: 20,
                                color: scheme.onSurfaceVariant,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Lặp lại vào',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    key: const ValueKey('reminder-days-row'),
                    children: [
                      for (var day = 1; day <= 7; day++) ...[
                        if (day > 1) const SizedBox(width: 4),
                        Expanded(
                          child: _WeekdayButton(
                            label: day == 7 ? 'CN' : 'T${day + 1}',
                            selected: days.contains(day),
                            enabled: !saving && enabled,
                            onTap: () => setState(() {
                              days.contains(day)
                                  ? days.remove(day)
                                  : days.add(day);
                            }),
                          ),
                        ),
                      ],
                    ],
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 12),
                    Notice(error!),
                  ],
                  if (hasChanges) ...[
                    const SizedBox(height: 12),
                    const Notice(
                      'Bạn có thay đổi chưa lưu. Bấm “Lưu cài đặt” để áp dụng lịch mới.',
                    ),
                  ],
                  if (device.supported &&
                      enabled &&
                      AppScope.of(context).notificationsEnabled) ...[
                    const SizedBox(height: 8),
                    ReminderDeviceStatus(
                      device: device,
                      controls: true,
                      showSchedule: !hasChanges,
                      enabled: !saving,
                    ),
                  ],
                ],
              ),
            ),
            if (desktop)
              Padding(
                padding: const EdgeInsets.only(top: 16),
                child: saveAction,
              ),
            const SizedBox(height: 16),

            const RetentionSettings(),
          ],
        ),
      ),
    );
  }
}

class _WeekdayButton extends StatelessWidget {
  const _WeekdayButton({
    required this.label,
    required this.selected,
    required this.enabled,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Opacity(
      opacity: enabled ? 1 : 0.5,
      child: Semantics(
        button: true,
        selected: selected,
        label: label,
        child: Material(
          color: selected ? scheme.primary : scheme.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: BorderSide(
              color: selected ? scheme.primary : scheme.outlineVariant,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: enabled ? onTap : null,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 8),
                child: Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      label,
                      maxLines: 1,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: selected ? scheme.onPrimary : scheme.onSurface,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class ReminderDeviceStatus extends StatefulWidget {
  const ReminderDeviceStatus({
    super.key,
    required this.device,
    this.controls = false,
    this.showSchedule = true,
    this.enabled = true,
  });
  final NotificationService device;
  final bool controls;
  final bool showSchedule, enabled;
  @override
  State<ReminderDeviceStatus> createState() => _ReminderDeviceStatusState();
}

class _ReminderDeviceStatusState extends State<ReminderDeviceStatus> {
  bool busy = false;
  Future<void> run(Future<void> Function() action, String success) async {
    if (busy || !widget.enabled) return;
    setState(() => busy = true);
    try {
      await action();
      if (mounted) toast(context, widget.device.error ?? success);
    } catch (_) {
      if (mounted) {
        toast(
          context,
          'Chưa thực hiện được. Hãy kiểm tra quyền thông báo và thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final device = widget.device, controls = widget.controls;
    final next = device.nextReminder;
    final now = DateTime.now(), reminder = device.state.studyReminder;
    final passedToday =
        reminder.weekdays.contains(now.weekday) &&
        (now.hour * 60 + now.minute >= reminder.hour * 60 + reminder.minute) &&
        next != null &&
        !DateUtils.isSameDay(next, now);
    const weekdays = [
      'Thứ Hai',
      'Thứ Ba',
      'Thứ Tư',
      'Thứ Năm',
      'Thứ Sáu',
      'Thứ Bảy',
      'Chủ nhật',
    ];
    final allowed = widget.enabled && !busy;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 8),
        if (!device.permissionGranted)
          const Notice('Chưa cho phép thông báo trên điện thoại.'),
        if (device.reminderChannelBlocked)
          const Notice(
            'Mục “Nhắc học” đang bị tắt trong cài đặt thông báo của điện thoại.',
          ),
        if (device.permissionGranted && !device.exact)
          const Notice(
            'Chưa cho phép nhắc đúng giờ. Android có thể trì hoãn lịch đã đặt.',
          ),
        if (device.error != null) Notice(device.error!),
        if (widget.showSchedule &&
            device.scheduledReminderCount > 0 &&
            next != null)
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.event_available_outlined, size: 20),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Lần nhắc tiếp theo',
                        style: TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  '${next.hour.toString().padLeft(2, '0')}:${next.minute.toString().padLeft(2, '0')}',
                  style: const TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  '${weekdays[next.weekday - 1]}, ${next.day.toString().padLeft(2, '0')}/${next.month.toString().padLeft(2, '0')}',
                ),
                if (passedToday)
                  const Padding(
                    padding: EdgeInsets.only(top: 8),
                    child: Text(
                      'Giờ nhắc hôm nay đã qua. Ứng dụng sẽ nhắc vào ngày kế tiếp trong lịch.',
                      style: TextStyle(fontSize: 13),
                    ),
                  ),
              ],
            ),
          ),
        if (controls) ...[
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: allowed
                ? () => run(
                    device.testScheduledReminder,
                    device.exact
                        ? 'Đã hẹn nhắc thử sau 1 phút. Bạn có thể tắt màn hình để kiểm tra.'
                        : 'Đã hẹn thử. Android có thể nhắc trễ vì chưa cho phép nhắc đúng giờ.',
                  )
                : null,
            icon: const Icon(Icons.timer_outlined),
            label: Text(busy ? 'Đang kiểm tra…' : 'Thử nhắc sau 1 phút'),
          ),
          const SizedBox(height: 12),
          ExpansionTile(
            key: const ValueKey('reminder-support'),
            tilePadding: EdgeInsets.zero,
            leading: const Icon(Icons.settings_outlined),
            title: const Text('Quyền & hỗ trợ'),
            subtitle: const Text('Mở khi chưa nhận được lời nhắc'),
            children: [
              ListTile(
                leading: const Icon(Icons.notifications_outlined),
                title: const Text('Thông báo trên điện thoại'),
                subtitle: Text(
                  device.permissionGranted && !device.reminderChannelBlocked
                      ? 'Đã cho phép'
                      : 'Cần bật quyền thông báo',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: allowed
                    ? () => run(
                        () => device.openDeviceSettings(),
                        'Quay lại ứng dụng sau khi kiểm tra cài đặt.',
                      )
                    : null,
              ),
              ListTile(
                leading: const Icon(Icons.alarm_outlined),
                title: const Text('Nhắc đúng giờ'),
                subtitle: Text(
                  device.exact
                      ? 'Đã cho phép'
                      : 'Chưa cho phép · có thể nhắc trễ',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: allowed
                    ? () => run(() async {
                        await device.requestPermission(exactAlarm: true);
                        await device.retry();
                      }, 'Đã kiểm tra quyền nhắc đúng giờ.')
                    : null,
              ),
              ListTile(
                leading: const Icon(Icons.battery_saver_outlined),
                title: const Text('Pin và hoạt động nền'),
                subtitle: const Text('Kiểm tra nếu mất nhắc khi tắt màn hình'),
                trailing: const Icon(Icons.chevron_right),
                onTap: allowed
                    ? () => run(
                        () => device.openDeviceSettings(battery: true),
                        'Cho phép SignVoice hoạt động nền trong cài đặt pin.',
                      )
                    : null,
              ),
              ListTile(
                leading: const Icon(Icons.sync),
                title: const Text('Kiểm tra lại lịch trên máy'),
                onTap: allowed
                    ? () => run(
                        device.retry,
                        'Đã kiểm tra lại lịch trên điện thoại.',
                      )
                    : null,
              ),
              ListTile(
                leading: const Icon(Icons.send_outlined),
                title: const Text('Thử thông báo ngay'),
                subtitle: const Text(
                  'Kiểm tra điện thoại có hiển thị thông báo',
                ),
                onTap: allowed
                    ? () => run(
                        device.testReminder,
                        'Đã gửi thông báo thử trên điện thoại.',
                      )
                    : null,
              ),
            ],
          ),
        ],
      ],
    );
  }
}
