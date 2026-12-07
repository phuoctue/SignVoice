import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/ui.dart';
import 'reward_visual.dart';
import 'reward_celebration.dart';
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
      child: RewardCelebrationHost(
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
        .where((r) => r['status'] != 'REVOKED' && r['kind'] != 'GOAL')
        .toList();
    final catalog = ((data['catalog'] as List?) ?? [])
        .whereType<Map>()
        .where(
          (r) =>
              r['kind'] != 'GOAL' &&
              ((r['criteria'] as Map?)?['type'] ?? 'STREAK_DAYS') ==
                  'STREAK_DAYS',
        )
        .toList();
    final milestones =
        catalog
            .map(
              (r) =>
                  ((r['criteria'] as Map?)?['threshold'] as num? ?? 0).toInt(),
            )
            .where((d) => d > 0)
            .toSet()
            .toList()
          ..sort();
    final fresh = grants.where((r) => r['seenAt'] == null).length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Thành tựu của bạn',
          style: Theme.of(context).textTheme.titleLarge,
        ),
        const SizedBox(height: 12),
        _AchievementTabs(
          grants: grants,
          builder: (selected) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final grant in selected)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: AppCard(
                    borderColor: rewardTierColor(grant['tier'])
                        .withValues(alpha: .5),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            RewardVisual(item: grant, size: 64),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${grant['name']}',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleSmall,
                                  ),
                                  const SizedBox(height: 4),
                                  RewardTierChip(tier: grant['tier']),
                                ],
                              ),
                            ),
                          ],
                        ),
                        if (grant['description'] != null)
                          Text('${grant['description']}'),
                        if (grant['message'] is String)
                          Text('${grant['message']}'),
                        if (grant['grantedAt'] != null)
                          Text(
                            'đã nhận ${'${grant['grantedAt']}'.split('T').first}',
                          ),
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
        if (grants.isEmpty)
          const Text('Học đều mỗi ngày để nhận phần thưởng đầu tiên.'),
        if (fresh > 0)
          Semantics(
            liveRegion: true,
            child: AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Bạn đã nhận $fresh phần thưởng!'),
                  TextButton(
                    onPressed: busy ? null : onSeen,
                    child: const Text('Nhận / Xem phần thưởng'),
                  ),
                ],
              ),
            ),
          ),
        const SizedBox(height: 16),
        Text(
          'Chuỗi hiện tại: $days ngày',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        if (next != null && threshold > 0)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Row(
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
          ),
        if (milestones.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            initiallyExpanded: true,
            title: const Text('Hành trình một năm'),
            children: [
              for (final milestone in milestones)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    milestone <= days
                        ? Icons.check_circle_outline
                        : Icons.lock_outline,
                  ),
                  title: Text(
                    milestone == 365 ? '1 năm · 365 ngày' : '$milestone ngày',
                  ),
                  subtitle: Text(
                    milestone == threshold
                        ? 'Còn ${(milestone - days).clamp(0, milestone)} ngày'
                        : catalog
                              .where(
                                (r) =>
                                    (r['criteria'] as Map?)?['threshold'] ==
                                    milestone,
                              )
                              .map((r) => '${r['name']}')
                              .join(' · '),
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class _AchievementTabs extends StatefulWidget {
  const _AchievementTabs({required this.grants, required this.builder});
  final List<Map> grants;
  final Widget Function(List<Map>) builder;
  @override
  State<_AchievementTabs> createState() => _AchievementTabsState();
}

class _AchievementTabsState extends State<_AchievementTabs> {
  String? selected;
  static const kinds = {
    'BADGE': 'Huy hiệu',
    'TITLE': 'Danh hiệu',
    'AVATAR_FRAME': 'Khung',
    'AVATAR_PICTURE': 'Ảnh',
  };
  @override
  Widget build(BuildContext context) {
    final kind =
        selected ??
        widget.grants
            .where((g) => kinds.containsKey(g['kind']))
            .firstOrNull?['kind'] ??
        'BADGE';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 4,
          runSpacing: 4,
          children: [
            for (final entry in kinds.entries)
              ChoiceChip(
                label: Text(entry.value),
                selected: kind == entry.key,
                materialTapTargetSize: MaterialTapTargetSize.padded,
                onSelected: (_) => setState(() => selected = entry.key),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (!widget.grants.any((g) => g['kind'] == kind))
          const Text('Chưa có thành tựu loại này. Tiếp tục học để mở khóa.'),
        widget.builder(
          widget.grants
              .where((g) => g['kind'] == kind || g['kind'] == 'VOUCHER_CODE')
              .toList(),
        ),
      ],
    );
  }
}
