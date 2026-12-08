import 'package:flutter/material.dart';

import '../../features/rewards/reward_editor.dart';
import '../../features/rewards/reward_visual.dart';

class AdminRewardsFilter {
  const AdminRewardsFilter({
    this.kind = '',
    this.tier = '',
    this.status = '',
  });

  final String kind;
  final String tier;
  final String status;

  int get activeCount =>
      (kind.isEmpty ? 0 : 1) +
      (tier.isEmpty ? 0 : 1) +
      (status.isEmpty ? 0 : 1);

  bool get isEmpty => activeCount == 0;

  AdminRewardsFilter copyWith({String? kind, String? tier, String? status}) =>
      AdminRewardsFilter(
        kind: kind ?? this.kind,
        tier: tier ?? this.tier,
        status: status ?? this.status,
      );
}

const adminRewardStatuses = {
  'active': 'Đang bật',
  'inactive': 'Đang tắt',
};

Future<AdminRewardsFilter?> showAdminRewardsFilterSheet(
  BuildContext context, {
  required AdminRewardsFilter initial,
}) => showModalBottomSheet<AdminRewardsFilter>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (_) => _AdminRewardsFilterSheet(initial: initial),
);

class _AdminRewardsFilterSheet extends StatefulWidget {
  const _AdminRewardsFilterSheet({required this.initial});
  final AdminRewardsFilter initial;

  @override
  State<_AdminRewardsFilterSheet> createState() =>
      _AdminRewardsFilterSheetState();
}

class _AdminRewardsFilterSheetState extends State<_AdminRewardsFilterSheet> {
  late String _kind = widget.initial.kind;
  late String _tier = widget.initial.tier;
  late String _status = widget.initial.status;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Lọc phần thưởng',
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Đóng bộ lọc',
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Loại phần thưởng',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                ChoiceChip(
                  label: const Text('Tất cả'),
                  selected: _kind.isEmpty,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) => setState(() => _kind = ''),
                ),
                for (final entry in rewardKinds.entries)
                  ChoiceChip(
                    label: Text(entry.value),
                    selected: _kind == entry.key,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    onSelected: (_) => setState(() => _kind = entry.key),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              'Độ hiếm',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                ChoiceChip(
                  label: const Text('Tất cả độ hiếm'),
                  selected: _tier.isEmpty,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) => setState(() => _tier = ''),
                ),
                for (final entry in rewardTiers.entries)
                  ChoiceChip(
                    label: Text(entry.value),
                    selected: _tier == entry.key,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    onSelected: (_) => setState(() => _tier = entry.key),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              'Trạng thái',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                ChoiceChip(
                  label: const Text('Tất cả trạng thái'),
                  selected: _status.isEmpty,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) => setState(() => _status = ''),
                ),
                for (final entry in adminRewardStatuses.entries)
                  ChoiceChip(
                    label: Text(entry.value),
                    selected: _status == entry.key,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    onSelected: (_) => setState(() => _status = entry.key),
                  ),
              ],
            ),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () =>
                        Navigator.pop(context, const AdminRewardsFilter()),
                    child: const Text('Đặt lại'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () => Navigator.pop(
                      context,
                      AdminRewardsFilter(
                        kind: _kind,
                        tier: _tier,
                        status: _status,
                      ),
                    ),
                    child: const Text('Áp dụng'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
