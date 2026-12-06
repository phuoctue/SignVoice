import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/ui.dart';
import '../../widgets/user_avatar.dart';
import 'reward_management_panel.dart';

class RewardsScreen extends StatefulWidget {
  const RewardsScreen({super.key});
  @override
  State<RewardsScreen> createState() => _RewardsScreenState();
}

class _RewardsScreenState extends State<RewardsScreen> {
  Map? data;
  final codes = <String, String>{};
  String? message;
  int? epoch;
  bool busy = false;
  bool managing = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.of(context);
    if (epoch != state.accountEpoch) {
      epoch = state.accountEpoch;
      data = null;
      codes.clear();
      message = null;
      busy = false;
      managing = false;
      load();
    }
  }

  Future<void> load() async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    if (state.guest || state.service == null) return;
    try {
      final result = await state.service!.api.get('/rewards');
      if (!mounted || !state.isCurrent(owner)) return;
      setState(() {
        data = result['data'] as Map?;
        message = null;
      });
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = 'Chưa tải được phần thưởng. Hãy thử lại.');
      }
    }
  }

  Future<void> reveal(String id) async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      final result = await state.service!.api.post(
        '/rewards/$id/reveal',
        body: {},
      );
      if (!mounted || !state.isCurrent(owner)) return;
      final code = (result['data'] as Map?)?['code'];
      if (code is String) setState(() => codes[id] = code);
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = 'Chưa mở được mã. Hãy thử lại.');
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  Future<void> equip(String id, bool equipped) async {
    final state = AppScope.of(context),
        owner = AppScope.of(context).accountEpoch;
    setState(() => busy = true);
    try {
      await state.service!.api.post(
        '/rewards/$id/equip',
        body: {'equipped': equipped},
      );
      if (!mounted || !state.isCurrent(owner)) return;
      await load();
      await state.loadRewardEquipment();
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = 'Chưa trang bị được. Hãy thử lại.');
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  Future<void> copy(String code) async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    try {
      await Clipboard.setData(ClipboardData(text: code));
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = 'Đã sao chép.');
      }
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = 'Chọn mã để sao chép thủ công.');
      }
    }
  }

  Future<void> seen() async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    final fresh = ((data?['grants'] as List?) ?? [])
        .whereType<Map>()
        .where((row) => row['seenAt'] == null)
        .toList();
    setState(() => busy = true);
    try {
      for (final grant in fresh) {
        if (!state.isCurrent(owner)) return;
        await state.service!.api.post(
          '/rewards/${grant['_id']}/seen',
          body: {},
        );
      }
      if (!mounted || !state.isCurrent(owner)) return;
      setState(() {
        for (final grant in fresh) {
          grant['seenAt'] = 'seen';
        }
      });
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = 'Chưa lưu được. Hãy thử lại.');
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final canManage =
        context.watch<AuthProvider>().can('rewards:write') && !state.guest;
    return AppPage(
      title: 'Phần thưởng',
      actions: [
        if (canManage)
          TextButton(
            onPressed: () {
              setState(() => managing = !managing);
              if (!managing) load();
            },
            child: Text(managing ? 'Cá nhân' : 'Quản lý'),
          ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (canManage && managing)
            const RewardManagementPanel()
          else ...[
            if (state.guest)
              const Text('Đăng nhập để nhận phần thưởng học tập.')
            else if (data != null)
              RewardsView(
                data: data!,
                codes: codes,
                busy: busy,
                onReveal: (id) => reveal(id),
                onCopy: (code) => copy(code),
                onSeen: () => seen(),
                onEquip: equip,
              )
            else if (message == null)
              const Center(child: CircularProgressIndicator()),
            if (message != null) ...[
              Semantics(liveRegion: true, child: Text(message!)),
              TextButton(
                onPressed: busy ? null : load,
                child: const Text('Tải lại'),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class RewardsView extends StatelessWidget {
  const RewardsView({
    super.key,
    required this.data,
    required this.codes,
    required this.busy,
    required this.onReveal,
    required this.onCopy,
    required this.onSeen,
    this.onEquip,
  });
  final Map data;
  final Map<String, String> codes;
  final bool busy;
  final ValueChanged<String> onReveal, onCopy;
  final VoidCallback onSeen;
  final void Function(String, bool)? onEquip;

  @override
  Widget build(BuildContext context) {
    if (data['enabled'] != true) return const Text('Phần thưởng đang tạm tắt.');
    final days = (data['streakDays'] as num? ?? 0).toInt();
    final next = data['next'] as Map?;
    final threshold = (next?['threshold'] as num? ?? 0).toInt();
    final grants = ((data['grants'] as List?) ?? [])
        .whereType<Map>()
        .where((row) => row['status'] != 'REVOKED')
        .toList();
    final catalog = ((data['catalog'] as List?) ?? [])
        .whereType<Map>()
        .where(
          (row) =>
              ((row['criteria'] as Map?)?['type'] ?? 'STREAK_DAYS') ==
              'STREAK_DAYS',
        )
        .toList();
    final milestones =
        catalog
            .map(
              (item) => ((item['criteria'] as Map?)?['threshold'] as num? ?? 0)
                  .toInt(),
            )
            .where((days) => days > 0)
            .toSet()
            .toList()
          ..sort();
    final fresh = grants.where((row) => row['seenAt'] == null).length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Chuỗi hiện tại: $days ngày',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 16),
        if (fresh > 0) ...[
          // A static celebratory card also works with reduced motion and screen readers.
          AppCard(
            child: Semantics(
              liveRegion: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.celebration_outlined),
                  const SizedBox(height: 8),
                  Text(
                    'Bạn đã nhận $fresh phần thưởng!',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  TextButton(
                    onPressed: busy ? null : onSeen,
                    child: const Text('Nhận / Xem phần thưởng'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
        ],
        if (next != null && threshold > 0) ...[
          Row(
            children: [
              SizedBox(
                width: 52,
                height: 52,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox.expand(
                      child: CircularProgressIndicator(
                        value: (days / threshold).clamp(0.0, 1.0),
                        semanticsLabel: 'Tiến độ ${next['name']}',
                        semanticsValue:
                            '${((days / threshold).clamp(0.0, 1.0) * 100).round()}%',
                      ),
                    ),
                    Text('$days'),
                  ],
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Text(
                  'Còn ${(threshold - days).clamp(0, threshold)} ngày để nhận ${next['name']}',
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
        ],
        if (milestones.isNotEmpty) ...[
          Text(
            'Hành trình một năm',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          for (final milestone in milestones)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: AppCard(
                borderColor: milestone == threshold
                    ? Theme.of(context).colorScheme.primary
                    : null,
                color: milestone == threshold
                    ? Theme.of(context).colorScheme.primaryContainer
                    : null,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      milestone == 365 ? '1 năm · 365 ngày' : '$milestone ngày',
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                    Text(
                      milestone == threshold
                          ? 'Còn ${(milestone - days).clamp(0, milestone)} ngày'
                          : catalog
                                .where(
                                  (item) =>
                                      (item['criteria']
                                          as Map?)?['threshold'] ==
                                      milestone,
                                )
                                .every(
                                  (item) => grants.any(
                                    (grant) =>
                                        grant['definitionId'] == item['_id'],
                                  ),
                                )
                          ? 'Đã đạt'
                          : 'Chưa mở khóa',
                    ),
                    for (final item in catalog.where(
                      (item) =>
                          (item['criteria'] as Map?)?['threshold'] == milestone,
                    ))
                      Text('${item['icon'] ?? '🏅'} ${item['name']}'),
                  ],
                ),
              ),
            ),
          const SizedBox(height: 16),
        ],
        if (grants.isEmpty)
          const Text('Học đều mỗi ngày để nhận phần thưởng đầu tiên.'),
        LayoutBuilder(
          builder: (context, constraints) => Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              for (final grant in grants)
                SizedBox(
                  width: constraints.maxWidth < 440
                      ? constraints.maxWidth
                      : (constraints.maxWidth - 12) / 2,
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${grant['icon'] ?? '🏅'}',
                          style: const TextStyle(fontSize: 32),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          '${grant['name']}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        if (grant['description'] != null)
                          Text('${grant['description']}'),
                        if (grant['message'] is String)
                          Text('${grant['message']}'),
                        if (grant['avatarKey'] is String)
                          RewardAvatarPicture(
                            avatarKey: grant['avatarKey'] as String,
                          ),
                        if (grant['kind'] == 'TITLE') const Text('Danh hiệu'),
                        if ([
                          'TITLE',
                          'AVATAR_FRAME',
                          'AVATAR_PICTURE',
                        ].contains(grant['kind']))
                          TextButton(
                            onPressed: busy || onEquip == null
                                ? null
                                : () => onEquip!(
                                    '${grant['_id']}',
                                    grant['equipped'] != true,
                                  ),
                            child: Text(
                              grant['equipped'] == true
                                  ? 'Đang dùng · Tháo'
                                  : 'Trang bị',
                            ),
                          ),
                        if (grant['kind'] == 'VOUCHER_CODE') ...[
                          const SizedBox(height: 8),
                          if (codes['${grant['_id']}'] case final code?) ...[
                            SelectableText(code),
                            TextButton.icon(
                              onPressed: () => onCopy(code),
                              icon: const Icon(Icons.copy_outlined),
                              label: const Text('Sao chép'),
                            ),
                          ] else
                            TextButton(
                              onPressed: busy
                                  ? null
                                  : () => onReveal('${grant['_id']}'),
                              child: const Text('Xem mã ưu đãi'),
                            ),
                        ],
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
