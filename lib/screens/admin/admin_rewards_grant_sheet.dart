import 'package:flutter/material.dart';

import '../../features/rewards/reward_editor.dart';
import '../../features/rewards/reward_visual.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/user_error.dart';
import '../../widgets/user_avatar.dart';

class AdminBulkGrantOutcome {
  const AdminBulkGrantOutcome({
    required this.granted,
    required this.skippedCount,
    required this.failedCount,
  });

  final int granted;
  final int skippedCount;
  final int failedCount;

  String summaryMessage() {
    if (granted > 0 && skippedCount == 0) {
      return 'Đã cấp thành công $granted lượt phần thưởng.';
    }
    if (granted > 0 && skippedCount > 0) {
      return 'Đã cấp $granted lượt phần thưởng, bỏ qua $skippedCount lượt đã có.';
    }
    if (granted == 0 && skippedCount > 0) {
      return 'Đã bỏ qua $skippedCount lượt vì học viên đã có phần thưởng.';
    }
    return 'Hoàn tất xử lý lượt cấp phần thưởng.';
  }
}

Future<AdminBulkGrantOutcome?> showAdminBulkGrantFlow(
  BuildContext context, {
  required List<AdminRecord> rewards,
  required bool enabled,
  required Future<List<AdminRecord>> Function(String query) onSearchLearners,
  required Future<AdminRecord> Function({
    required List<String> rewardIds,
    required List<String> userIds,
    required String reason,
  })
  onGrantBulk,
}) => Navigator.of(context, rootNavigator: true).push<AdminBulkGrantOutcome>(
  MaterialPageRoute(
    fullscreenDialog: true,
    builder: (_) => _AdminBulkGrantScreen(
      rewards: rewards,
      enabled: enabled,
      onSearchLearners: onSearchLearners,
      onGrantBulk: onGrantBulk,
    ),
  ),
);

Future<String?> showAdminRevokeGrantDialog(
  BuildContext context, {
  required String rewardName,
  required String learnerName,
}) => showDialog<String>(
  context: context,
  builder: (_) => _AdminRevokeGrantDialog(
    rewardName: rewardName,
    learnerName: learnerName,
  ),
);

class _AdminBulkGrantScreen extends StatefulWidget {
  const _AdminBulkGrantScreen({
    required this.rewards,
    required this.enabled,
    required this.onSearchLearners,
    required this.onGrantBulk,
  });

  final List<AdminRecord> rewards;
  final bool enabled;
  final Future<List<AdminRecord>> Function(String query) onSearchLearners;
  final Future<AdminRecord> Function({
    required List<String> rewardIds,
    required List<String> userIds,
    required String reason,
  })
  onGrantBulk;

  @override
  State<_AdminBulkGrantScreen> createState() => _AdminBulkGrantScreenState();
}

class _AdminBulkGrantScreenState extends State<_AdminBulkGrantScreen> {
  static const int maxRewards = 20;
  static const int maxLearners = 50;
  static const List<String> _presetReasons = [
    'Thưởng thêm',
    'Bù lỗi hệ thống',
    'Sự kiện',
    'Khác',
  ];

  int _step = 0;

  // Step 1: Rewards
  final TextEditingController _rewardSearchCtrl = TextEditingController();
  String _rewardQuery = '';
  final Set<String> _selectedRewardIds = {};
  String? _rewardLimitHint;

  // Step 2: Learners
  final TextEditingController _learnerSearchCtrl = TextEditingController();
  String _learnerQuery = '';
  bool _searching = false;
  bool _hasSearched = false;
  int _searchVersion = 0;
  String? _searchError;
  List<AdminRecord> _searchResults = [];
  final Map<String, AdminRecord> _selectedLearners = {};
  String? _learnerLimitHint;

  // Step 3: Reason & Confirm
  final TextEditingController _reasonCtrl = TextEditingController();
  String _reason = '';
  bool _submitting = false;
  String? _submitError;
  List<String> _failedDetails = const [];
  int _lastGranted = 0;
  int _lastSkipped = 0;
  int _lastFailed = 0;

  List<AdminRecord> get _activeRewards => widget.rewards
      .where((e) => e['active'] == true && e['kind'] != 'GOAL')
      .toList();

  Map<String, AdminRecord> get _rewardById => {
    for (final r in _activeRewards) '${r['_id']}': r,
  };

  @override
  void dispose() {
    _rewardSearchCtrl.dispose();
    _learnerSearchCtrl.dispose();
    _reasonCtrl.dispose();
    super.dispose();
  }

  void _toggleReward(String id) {
    setState(() {
      _rewardLimitHint = null;
      if (_selectedRewardIds.contains(id)) {
        _selectedRewardIds.remove(id);
      } else if (_selectedRewardIds.length >= maxRewards) {
        _rewardLimitHint = 'Đã đạt giới hạn tối đa $maxRewards phần thưởng mỗi lần cấp.';
      } else {
        _selectedRewardIds.add(id);
      }
    });
  }

  Future<void> _searchLearners() async {
    final query = _learnerQuery.trim();
    if (query.length < 2 || query.length > 80) {
      setState(() => _searchError = 'Nhập ít nhất 2 ký tự để tìm học viên.');
      return;
    }
    final version = ++_searchVersion;
    setState(() {
      _searching = true;
      _searchError = null;
      _searchResults = [];
    });
    try {
      final rows = await widget.onSearchLearners(query);
      if (!mounted || version != _searchVersion) return;
      setState(() {
        _searchResults = rows;
        _hasSearched = true;
      });
    } catch (error) {
      if (!mounted || version != _searchVersion) return;
      setState(() {
        _searchError = userError(error);
        _hasSearched = true;
      });
    } finally {
      if (mounted && version == _searchVersion) {
        setState(() => _searching = false);
      }
    }
  }

  void _toggleLearner(AdminRecord student) {
    final id = '${student['_id']}';
    setState(() {
      _learnerLimitHint = null;
      if (_selectedLearners.containsKey(id)) {
        _selectedLearners.remove(id);
      } else if (_selectedLearners.length >= maxLearners) {
        _learnerLimitHint = 'Đã đạt giới hạn tối đa $maxLearners học viên mỗi lần cấp.';
      } else {
        _selectedLearners[id] = student;
      }
    });
  }

  Future<void> _submit() async {
    if (_submitting ||
        !widget.enabled ||
        _selectedRewardIds.isEmpty ||
        _selectedLearners.isEmpty ||
        _reason.trim().length < 3) {
      return;
    }
    setState(() {
      _submitting = true;
      _submitError = null;
      _failedDetails = const [];
      _lastGranted = 0;
      _lastSkipped = 0;
      _lastFailed = 0;
    });
    final rewardIds = _selectedRewardIds.toList();
    final userIds = _selectedLearners.keys.toList();
    final reason = _reason.trim();
    try {
      final data = await widget.onGrantBulk(
        rewardIds: rewardIds,
        userIds: userIds,
        reason: reason,
      );
      if (!mounted) return;
      final granted = (data['granted'] as num?)?.toInt() ?? 0;
      final skipped = ((data['skipped'] as List?) ?? const [])
          .whereType<Map>()
          .toList();
      final failed = ((data['failed'] as List?) ?? const [])
          .whereType<Map>()
          .toList();
      if (failed.isEmpty) {
        Navigator.pop(
          context,
          AdminBulkGrantOutcome(
            granted: granted,
            skippedCount: skipped.length,
            failedCount: 0,
          ),
        );
        return;
      }
      final details = <String>[
        for (final row in failed.take(5)) _formatFailureLine(row),
        if (failed.length > 5) 'Và ${failed.length - 5} lượt lỗi khác.',
      ];
      final summary = granted > 0
          ? 'Đã cấp $granted lượt, bỏ qua ${skipped.length} lượt, thất bại ${failed.length} lượt.'
          : 'Không thể cấp ${failed.length} lượt phần thưởng.';
      setState(() {
        _submitting = false;
        _lastGranted = granted;
        _lastSkipped = skipped.length;
        _lastFailed = failed.length;
        _submitError = summary;
        _failedDetails = details;
      });
      await _showFailureDialog(
        title: granted > 0
            ? 'Cấp hoàn tất một phần'
            : 'Chưa cấp được phần thưởng',
        summary: summary,
        details: details,
      );
    } catch (error) {
      if (!mounted) return;
      final mapped = userError(error);
      setState(() {
        _submitting = false;
        _submitError = mapped;
        _failedDetails = const [];
      });
      await _showFailureDialog(
        title: 'Chưa cấp được phần thưởng',
        summary: mapped,
        details: const [],
      );
    }
  }

  String _formatFailureLine(Map row) {
    final rewardName =
        _rewardById['${row['rewardId']}']?['name'] as String? ?? 'Phần thưởng';
    final learnerName =
        _selectedLearners['${row['userId']}']?['displayName'] as String? ??
        'Học viên';
    final reason = userError(row['error'] ?? '');
    return '$learnerName · $rewardName: $reason';
  }

  Future<void> _showFailureDialog({
    required String title,
    required String summary,
    required List<String> details,
  }) async {
    final retry = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        key: const Key('grant-result-dialog'),
        scrollable: true,
        title: Text(title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(summary),
            if (details.isNotEmpty) ...[
              const SizedBox(height: 10),
              for (final line in details)
                Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Text(
                    '• $line',
                    style: Theme.of(dialogContext).textTheme.bodySmall,
                  ),
                ),
            ],
          ],
        ),
        actions: [
          OutlinedButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Đóng'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Thử lại'),
          ),
        ],
      ),
    );
    if (retry == true && mounted) {
      await _submit();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final total = _selectedRewardIds.length * _selectedLearners.length;

    return PopScope(
      canPop: !_submitting,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Cấp phần thưởng'),
          leading: IconButton(
            tooltip: 'Đóng',
            onPressed: _submitting ? null : () => Navigator.pop(context),
            icon: const Icon(Icons.close),
          ),
        ),
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _StepperHeader(
                currentStep: _step,
                rewardCount: _selectedRewardIds.length,
                learnerCount: _selectedLearners.length,
                onSelectStep: _submitting
                    ? null
                    : (target) {
                        if (target == 0 ||
                            (target == 1 && _selectedRewardIds.isNotEmpty) ||
                            (target == 2 &&
                                _selectedRewardIds.isNotEmpty &&
                                _selectedLearners.isNotEmpty)) {
                          setState(() => _step = target);
                        }
                      },
              ),
              Divider(height: 1, color: scheme.outlineVariant),
              if (_submitting) const LinearProgressIndicator(),
              Expanded(
                child: switch (_step) {
                  0 => _buildRewardStep(context),
                  1 => _buildLearnerStep(context),
                  _ => _buildConfirmStep(context, total),
                },
              ),
              Container(
                decoration: BoxDecoration(
                  color: scheme.surface,
                  border: Border(
                    top: BorderSide(color: scheme.outlineVariant),
                  ),
                ),
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                child: _buildFooterBar(context, total),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildRewardStep(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final query = _rewardQuery.trim().toLowerCase();
    final filtered = _activeRewards.where((item) {
      if (query.isEmpty) return true;
      final name = '${item['name'] ?? ''}'.toLowerCase();
      final kind = (rewardKinds[item['kind']] ?? '').toLowerCase();
      return name.contains(query) || kind.contains(query);
    }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                key: const Key('grant-reward-search'),
                controller: _rewardSearchCtrl,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  isDense: true,
                  labelText: 'Tìm phần thưởng đang bật',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: _rewardQuery.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'Xóa từ khóa',
                          onPressed: () {
                            _rewardSearchCtrl.clear();
                            setState(() => _rewardQuery = '');
                          },
                          icon: const Icon(Icons.close),
                        ),
                ),
                onChanged: (value) => setState(() => _rewardQuery = value),
              ),
              const SizedBox(height: 8),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                children: [
                  Text(
                    'Đã chọn ${_selectedRewardIds.length}/$maxRewards phần thưởng',
                    key: const Key('grant-reward-count'),
                    style: theme.textTheme.labelLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  if (_selectedRewardIds.isNotEmpty)
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: () => setState(() {
                        _selectedRewardIds.clear();
                        _rewardLimitHint = null;
                      }),
                      child: const Text('Bỏ chọn'),
                    ),
                ],
              ),
              if (_rewardLimitHint != null)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      _rewardLimitHint!,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.error,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(
                      _activeRewards.isEmpty
                          ? 'Chưa có phần thưởng nào đang bật để cấp.'
                          : 'Không tìm thấy phần thưởng phù hợp.',
                      textAlign: TextAlign.center,
                    ),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                  itemCount: filtered.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (context, index) {
                    final item = filtered[index];
                    final id = '${item['_id']}';
                    final selected = _selectedRewardIds.contains(id);
                    final capped =
                        !selected && _selectedRewardIds.length >= maxRewards;
                    return Material(
                      key: ValueKey('grant-reward-item-$id'),
                      color: selected
                          ? scheme.primaryContainer.withValues(alpha: .42)
                          : scheme.surface,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(
                          color: selected
                              ? scheme.primary
                              : scheme.outlineVariant,
                          width: selected ? 1.5 : 1,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Semantics(
                        selected: selected,
                        child: InkWell(
                          onTap: () => _toggleReward(id),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 64),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              child: Row(
                                children: [
                                  Icon(
                                    selected
                                        ? Icons.check_box_rounded
                                        : Icons.check_box_outline_blank_rounded,
                                    color: selected
                                        ? scheme.primary
                                        : capped
                                        ? theme.disabledColor
                                        : scheme.onSurfaceVariant,
                                  ),
                                  const SizedBox(width: 10),
                                  RewardVisual(item: item, size: 42),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          '${item['name'] ?? 'Phần thưởng'}',
                                          style: theme.textTheme.titleSmall
                                              ?.copyWith(
                                                fontWeight: FontWeight.w700,
                                              ),
                                        ),
                                        const SizedBox(height: 4),
                                        Wrap(
                                          spacing: 6,
                                          runSpacing: 4,
                                          crossAxisAlignment:
                                              WrapCrossAlignment.center,
                                          children: [
                                            RewardTierChip(
                                              tier: item['tier'],
                                              compact: true,
                                            ),
                                            if (rewardKinds[item['kind']]
                                                case final label?)
                                              Text(
                                                label,
                                                style: theme.textTheme.bodySmall
                                                    ?.copyWith(
                                                      color: scheme
                                                          .onSurfaceVariant,
                                                    ),
                                              ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildLearnerStep(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            key: const Key('grant-student-search'),
            controller: _learnerSearchCtrl,
            maxLength: 80,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              labelText: 'Tìm học viên theo tên hoặc email',
              helperText: 'Nhập từ 2 ký tự rồi bấm tìm.',
              helperMaxLines: 2,
              suffixIcon: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_learnerQuery.isNotEmpty)
                    IconButton(
                      tooltip: 'Xóa từ khóa',
                      onPressed: () {
                        _learnerSearchCtrl.clear();
                        setState(() {
                          _learnerQuery = '';
                          _searchResults = [];
                          _searchError = null;
                          _hasSearched = false;
                        });
                      },
                      icon: const Icon(Icons.close),
                    ),
                  IconButton(
                    tooltip: 'Tìm học viên',
                    onPressed: _searching ? null : _searchLearners,
                    icon: const Icon(Icons.search),
                  ),
                ],
              ),
            ),
            onSubmitted: (_) => _searchLearners(),
            onChanged: (value) => setState(() {
              _learnerQuery = value;
              _searchError = null;
            }),
          ),
          if (_searching) ...[
            const SizedBox(height: 8),
            const LinearProgressIndicator(),
          ],
          const SizedBox(height: 8),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            children: [
              Text(
                'Đã chọn ${_selectedLearners.length}/$maxLearners học viên',
                key: const Key('grant-learner-count'),
                style: theme.textTheme.labelLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (_selectedLearners.isNotEmpty)
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => setState(() {
                    _selectedLearners.clear();
                    _learnerLimitHint = null;
                  }),
                  child: const Text('Xóa tất cả'),
                ),
            ],
          ),
          if (_learnerLimitHint != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  _learnerLimitHint!,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.error,
                  ),
                ),
              ),
            ),
          if (_selectedLearners.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final entry in _selectedLearners.entries)
                  InputChip(
                    key: ValueKey('grant-learner-chip-${entry.key}'),
                    label: Text(
                      '${entry.value['displayName'] ?? 'Học viên'}',
                      overflow: TextOverflow.ellipsis,
                    ),
                    deleteButtonTooltipMessage: 'Bỏ chọn',
                    onDeleted: () => setState(() {
                      _selectedLearners.remove(entry.key);
                      _learnerLimitHint = null;
                    }),
                  ),
              ],
            ),
            const SizedBox(height: 12),
          ],
          if (_searchError != null) ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.errorContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      _searchError!,
                      style: TextStyle(color: scheme.onErrorContainer),
                    ),
                  ),
                  TextButton(
                    onPressed: _searching ? null : _searchLearners,
                    child: const Text('Thử lại'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
          ],
          if (_hasSearched && !_searching && _searchError == null && _searchResults.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 16),
              child: Text('Không tìm thấy học viên phù hợp.'),
            ),
          for (final student in _searchResults) ...[
            Builder(
              builder: (context) {
                final id = '${student['_id']}';
                final selected = _selectedLearners.containsKey(id);
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Material(
                    key: ValueKey('grant-student-item-$id'),
                    color: selected
                        ? scheme.primaryContainer.withValues(alpha: .42)
                        : scheme.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: BorderSide(
                        color: selected
                            ? scheme.primary
                            : scheme.outlineVariant,
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => _toggleLearner(student),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 60),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          child: Row(
                            children: [
                              UserAvatar(
                                name: '${student['displayName'] ?? 'H'}',
                                url: '${student['avatarUrl'] ?? ''}',
                                color: scheme.primary,
                                radius: 20,
                                accountId: id,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${student['displayName'] ?? 'Học viên'}',
                                      style: theme.textTheme.titleSmall
                                          ?.copyWith(
                                            fontWeight: FontWeight.w700,
                                          ),
                                    ),
                                    if (student['email'] != null)
                                      Text(
                                        '${student['email']}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: theme.textTheme.bodySmall
                                            ?.copyWith(
                                              color: scheme.onSurfaceVariant,
                                            ),
                                      ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 8),
                              Icon(
                                selected
                                    ? Icons.check_circle_rounded
                                    : Icons.add_circle_outline_rounded,
                                color: selected
                                    ? scheme.primary
                                    : scheme.onSurfaceVariant,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildConfirmStep(BuildContext context, int total) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final selectedRewards = _selectedRewardIds
        .map((id) => _rewardById[id])
        .whereType<AdminRecord>()
        .toList();
    final selectedLearners = _selectedLearners.values.toList();

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            key: const Key('grant-summary-card'),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: scheme.primaryContainer.withValues(alpha: .35),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: scheme.primary.withValues(alpha: .4)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Tóm tắt lượt cấp',
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: scheme.primary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${_selectedRewardIds.length} phần thưởng x ${_selectedLearners.length} học viên',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Tổng cộng $total lượt cấp',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  'Phần thưởng: ${selectedRewards.take(3).map((e) => e['name']).join(', ')}${selectedRewards.length > 3 ? ' và +${selectedRewards.length - 3} mục khác' : ''}',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 4),
                Text(
                  'Học viên: ${selectedLearners.take(3).map((e) => e['displayName']).join(', ')}${selectedLearners.length > 3 ? ' và +${selectedLearners.length - 3} người khác' : ''}',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          if (!widget.enabled) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.errorContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                'Hệ thống đang tắt cấp thưởng. Không thể cấp mới lúc này.',
                style: TextStyle(color: scheme.onErrorContainer),
              ),
            ),
          ],
          const SizedBox(height: 14),
          Text(
            'Chọn nhanh lý do',
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final preset in _presetReasons)
                ChoiceChip(
                  label: Text(preset),
                  selected: _reason == preset,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: _submitting
                      ? null
                      : (_) => setState(() {
                          _reason = preset;
                          _reasonCtrl.text = preset;
                        }),
                ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            key: const Key('grant-reason-field'),
            controller: _reasonCtrl,
            enabled: !_submitting,
            maxLength: 500,
            minLines: 2,
            maxLines: 4,
            decoration: const InputDecoration(
              labelText: 'Lý do cấp thưởng',
              helperText: 'Bắt buộc từ 3 đến 500 ký tự để lưu lịch sử.',
              helperMaxLines: 2,
            ),
            onChanged: (value) => setState(() => _reason = value),
          ),
          const SizedBox(height: 8),
          Text(
            'Lời nhắn chúc mừng cho học viên được lấy từ cấu hình từng phần thưởng.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurfaceVariant,
            ),
          ),
          if (_submitError != null) ...[
            const SizedBox(height: 12),
            Container(
              key: const Key('grant-inline-error'),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.errorContainer,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      _submitError!,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: scheme.onErrorContainer,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (_lastGranted > 0 || _lastSkipped > 0 || _lastFailed > 0)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        'Đã cấp: $_lastGranted · Bỏ qua: $_lastSkipped · Thất bại: $_lastFailed',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onErrorContainer,
                        ),
                      ),
                    ),
                  for (final line in _failedDetails)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        '• $line',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onErrorContainer,
                        ),
                      ),
                    ),
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton.tonal(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: _submitting ? null : _submit,
                      child: const Text('Thử lại'),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildFooterBar(BuildContext context, int total) {
    final compactPad = const EdgeInsets.symmetric(horizontal: 10);
    if (_step == 0) {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: compactPad,
              ),
              onPressed: () => Navigator.pop(context),
              child: const Text(
                'Hủy',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: FilledButton(
              key: const Key('grant-step1-next'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: compactPad,
              ),
              onPressed: _selectedRewardIds.isEmpty
                  ? null
                  : () => setState(() => _step = 1),
              child: Text(
                'Tiếp tục (${_selectedRewardIds.length})',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
        ],
      );
    }
    if (_step == 1) {
      return Row(
        children: [
          Expanded(
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: compactPad,
              ),
              onPressed: () => setState(() => _step = 0),
              child: const Text(
                'Quay lại',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: FilledButton(
              key: const Key('grant-step2-next'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: compactPad,
              ),
              onPressed: _selectedLearners.isEmpty
                  ? null
                  : () => setState(() => _step = 2),
              child: Text(
                'Tiếp tục (${_selectedLearners.length})',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
        ],
      );
    }
    final canConfirm =
        !_submitting &&
        widget.enabled &&
        _selectedRewardIds.isNotEmpty &&
        _selectedLearners.isNotEmpty &&
        _reason.trim().length >= 3;
    return Row(
      children: [
        Expanded(
          child: OutlinedButton(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(48, 52),
              padding: compactPad,
            ),
            onPressed: _submitting ? null : () => setState(() => _step = 1),
            child: const Text(
              'Quay lại',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          flex: 2,
          child: FilledButton(
            key: const Key('grant-confirm-btn'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, 52),
              padding: compactPad,
            ),
            onPressed: canConfirm ? _submit : null,
            child: _submitting
                ? const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                      SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          'Đang cấp...',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  )
                : Text(
                    'Xác nhận cấp ($total lượt)',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
          ),
        ),
      ],
    );
  }
}

class _StepperHeader extends StatelessWidget {
  const _StepperHeader({
    required this.currentStep,
    required this.rewardCount,
    required this.learnerCount,
    required this.onSelectStep,
  });

  final int currentStep;
  final int rewardCount;
  final int learnerCount;
  final ValueChanged<int>? onSelectStep;

  @override
  Widget build(BuildContext context) {
    final labels = [
      rewardCount > 0 ? 'Thưởng ($rewardCount)' : 'Phần thưởng',
      learnerCount > 0 ? 'Học viên ($learnerCount)' : 'Học viên',
      'Xác nhận',
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      child: Row(
        children: [
          for (var i = 0; i < 3; i++) ...[
            if (i > 0)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Icon(
                  Icons.chevron_right,
                  size: 16,
                  color: Theme.of(context).colorScheme.outline,
                ),
              ),
            Expanded(
              child: _StepTab(
                index: i,
                label: labels[i],
                active: i == currentStep,
                completed: i < currentStep,
                onTap: onSelectStep == null ? null : () => onSelectStep!(i),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _StepTab extends StatelessWidget {
  const _StepTab({
    required this.index,
    required this.label,
    required this.active,
    required this.completed,
    required this.onTap,
  });

  final int index;
  final String label;
  final bool active;
  final bool completed;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      selected: active,
      button: true,
      label: 'Bước ${index + 1}: $label',
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  width: 22,
                  height: 22,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: active || completed
                        ? scheme.primary
                        : scheme.surfaceContainerHighest,
                  ),
                  child: completed
                      ? Icon(Icons.check, size: 14, color: scheme.onPrimary)
                      : Text(
                          '${index + 1}',
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: active
                                ? scheme.onPrimary
                                : scheme.onSurfaceVariant,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                ),
                const SizedBox(width: 5),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.labelMedium?.copyWith(
                      fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                      color: active
                          ? scheme.primary
                          : scheme.onSurfaceVariant,
                    ),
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

class _AdminRevokeGrantDialog extends StatefulWidget {
  const _AdminRevokeGrantDialog({
    required this.rewardName,
    required this.learnerName,
  });

  final String rewardName;
  final String learnerName;

  @override
  State<_AdminRevokeGrantDialog> createState() =>
      _AdminRevokeGrantDialogState();
}

class _AdminRevokeGrantDialogState extends State<_AdminRevokeGrantDialog> {
  static const _presets = [
    'Cấp nhầm',
    'Bù lỗi hệ thống',
    'Vi phạm quy định',
    'Khác',
  ];
  final TextEditingController _ctrl = TextEditingController();
  String _reason = '';

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final valid = _reason.trim().length >= 3;
    return AlertDialog(
      key: const Key('reward-revoke-dialog'),
      scrollable: true,
      title: Text('Thu hồi ${widget.rewardName}?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Học viên: ${widget.learnerName}'),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final preset in _presets)
                ChoiceChip(
                  label: Text(preset),
                  selected: _reason == preset,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) => setState(() {
                    _reason = preset;
                    _ctrl.text = preset;
                  }),
                ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            key: const Key('reward-revoke-reason'),
            controller: _ctrl,
            maxLength: 500,
            minLines: 2,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Lý do thu hồi',
              helperText: 'Bắt buộc từ 3 ký tự để lưu lịch sử.',
              helperMaxLines: 2,
            ),
            onChanged: (v) => setState(() => _reason = v),
          ),
        ],
      ),
      actions: [
        OutlinedButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Hủy'),
        ),
        FilledButton(
          key: const Key('reward-revoke-confirm'),
          onPressed: valid ? () => Navigator.pop(context, _reason.trim()) : null,
          child: const Text('Xác nhận'),
        ),
      ],
    );
  }
}
