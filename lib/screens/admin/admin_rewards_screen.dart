import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../features/rewards/reward_editor.dart';
import '../../features/rewards/reward_visual.dart';
import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/user_error.dart';
import '../../widgets/ui.dart';
import 'admin_rewards_filter_sheet.dart';
import 'admin_rewards_grant_sheet.dart';

class AdminRewardsScreen extends StatefulWidget {
  const AdminRewardsScreen({super.key});
  @override
  State<AdminRewardsScreen> createState() => _AdminRewardsScreenState();
}

class _AdminRewardsScreenState extends State<AdminRewardsScreen> {
  List<AdminRecord> _items = [];
  List<AdminRecord> _history = [];
  AdminRecord _stats = {};
  AdminRewardsFilter _filter = const AdminRewardsFilter();
  String _catalogSearch = '';
  final TextEditingController _searchCtrl = TextEditingController();
  int? _epoch;
  String? _notice;
  int _historyPage = 1, _historyTotal = 0, _historyVersion = 0;
  bool _historyLoaded = false, _historyLoading = false;
  String? _historyError;
  bool _loading = true, _busy = false, _enabled = true;

  AuthProvider get _auth => context.read<AuthProvider>();
  AdminWorkspaceService get _service => context.read<AdminWorkspaceService>();

  bool _current(int? epoch) =>
      mounted &&
      _auth.accountEpoch == epoch &&
      _auth.isStaff &&
      _auth.can('rewards:read');

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final auth = context.watch<AuthProvider>();
    if (_epoch != auth.accountEpoch) {
      _epoch = auth.accountEpoch;
      _items = [];
      _history = [];
      _stats = {};
      _filter = const AdminRewardsFilter();
      _catalogSearch = '';
      _searchCtrl.clear();
      _historyLoaded = false;
      _historyLoading = false;
      _historyError = null;
      _historyPage = 1;
      _historyVersion++;
      _notice = null;
      _busy = false;
      _loading = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load();
      });
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  void _showSnack(String message, {bool isError = false}) {
    if (!mounted) return;
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    final scheme = Theme.of(context).colorScheme;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: isError ? scheme.errorContainer : null,
          content: Text(
            message,
            style: isError ? TextStyle(color: scheme.onErrorContainer) : null,
          ),
          action: SnackBarAction(
            label: 'Đóng',
            textColor: isError ? scheme.onErrorContainer : null,
            onPressed: messenger.hideCurrentSnackBar,
          ),
        ),
      );
  }

  Future<void> _load({bool preserveNotice = false}) async {
    final epoch = _epoch;
    if (!_current(epoch)) return;
    setState(() {
      _loading = true;
      if (!preserveNotice) _notice = null;
    });
    try {
      final data = await _service.rewards();
      if (!_current(epoch)) return;
      setState(() {
        _items = (data['items'] as List)
            .map((e) => AdminRecord.from(e as Map))
            .where((e) => e['kind'] != 'GOAL')
            .toList();
        _enabled = data['enabled'] == true;
      });
      try {
        final stats = await _service.rewardData('stats');
        if (_current(epoch)) setState(() => _stats = stats);
      } catch (_) {
        /* Catalogue remains usable if statistics are unavailable. */
      }
    } catch (error) {
      if (_current(epoch)) setState(() => _notice = userError(error));
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  Future<void> _act(
    Future<String> Function() action, {
    bool write = true,
    bool toast = false,
  }) async {
    final epoch = _epoch;
    if (!_current(epoch) || _busy || (write && !_auth.can('rewards:write'))) {
      return;
    }
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final message = await action();
      if (_current(epoch)) {
        setState(() => _notice = message);
        if (toast) _showSnack(message);
        await _load(preserveNotice: true);
        if (_current(epoch) && _historyLoaded) await _loadHistory();
      }
    } catch (error) {
      if (_current(epoch)) {
        final mapped = userError(error);
        setState(() => _notice = mapped);
        if (toast) _showSnack(mapped, isError: true);
      }
    } finally {
      if (_current(epoch)) setState(() => _busy = false);
    }
  }

  Future<void> _openFilterSheet() async {
    ScaffoldMessenger.maybeOf(context)?.hideCurrentSnackBar();
    final next = await showAdminRewardsFilterSheet(context, initial: _filter);
    if (next != null && mounted) {
      setState(() => _filter = next);
    }
  }

  Future<void> _openBulkGrant() async {
    final owner = _epoch;
    if (!_current(owner) || !_auth.can('rewards:write') || _busy) return;
    ScaffoldMessenger.maybeOf(context)?.hideCurrentSnackBar();
    final outcome = await showAdminBulkGrantFlow(
      context,
      rewards: _items,
      enabled: _enabled,
      onSearchLearners: (query) => _service.rewardStudents(query),
      onGrantBulk: ({required rewardIds, required userIds, required reason}) {
        if (!_current(owner) || !_auth.can('rewards:write')) {
          throw StateError('Session changed');
        }
        return _service.grantRewardsBulk(
          rewardIds: rewardIds,
          userIds: userIds,
          reason: reason,
        );
      },
    );
    if (outcome != null && _current(owner)) {
      final summary = outcome.summaryMessage();
      setState(() => _notice = summary);
      _showSnack(summary);
      await _load(preserveNotice: true);
      if (_current(owner) && _historyLoaded) await _loadHistory();
    }
  }

  Future<void> _showEditor(AdminRecord? item) async {
    final owner = _epoch;
    final saved = await showRewardEditorSheet(
      context,
      item: item,
      editorKey: 'reward-editor-${item?['_id'] ?? 'new'}',
      canWrite: _auth.can('rewards:write') && !_busy,
      onSave: (values) async {
        if (!_current(owner) || !_auth.can('rewards:write')) {
          throw StateError('Session changed');
        }
        await _service.save('rewards', values, id: item?['_id'] as String?);
        if (!_current(owner)) throw StateError('Session changed');
      },
      onPreview: item == null
          ? null
          : () => _act(() async {
              final data = await _service.rewardAction(
                item['_id'],
                'preview',
                {},
              );
              final exact =
                  data['totalIsExact'] == true &&
                  data['partial'] != true &&
                  data['nextCursor'] == null;
              return '${exact ? '' : 'Kết quả một phần: ít nhất '}${data['wouldReceive']} người sẽ nhận khi được kiểm tra. Đã kiểm tra ${data['sampled']} tài khoản. Không tạo lượt cấp.';
            }, write: false),
    );
    if (saved == true && _current(owner)) {
      setState(() => _notice = 'Đã lưu phần thưởng.');
      await _load(preserveNotice: true);
    }
  }

  Future<bool> _confirm(String title, String detail) async =>
      await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(title),
          content: Text(detail),
          scrollable: true,
          actions: [
            OutlinedButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Hủy'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Xác nhận'),
            ),
          ],
        ),
      ) ==
      true;

  Future<void> _delete(AdminRecord item) async {
    final owner = _epoch;
    if (!await _confirm(
          'Xóa ${item['name']}?',
          'Chưa từng cấp: xóa vĩnh viễn. Đã có lượt cấp hoặc là phần thưởng mặc định: lưu trữ, giữ nguyên lượt đã cấp.',
        ) ||
        !_current(owner)) {
      return;
    }
    await _act(() async {
      final result = await _service.deleteReward(item['_id']);
      if (result['archived'] != true && result['deleted'] != true) {
        throw StateError('Unexpected delete result');
      }
      return result['archived'] == true
          ? 'Đã lưu trữ phần thưởng. Lượt đã cấp vẫn được giữ.'
          : 'Đã xóa vĩnh viễn phần thưởng chưa từng cấp.';
    });
  }

  Future<void> _revokeGrant(
    AdminRecord grant,
    String rewardName,
    String learnerName,
  ) async {
    final owner = _epoch;
    if (!_current(owner) || _busy || !_auth.can('rewards:write')) return;
    final reason = await showAdminRevokeGrantDialog(
      context,
      rewardName: rewardName,
      learnerName: learnerName,
    );
    if (reason == null || !_current(owner)) return;
    await _act(
      () async {
        await _service.rewardAction('grants/${grant['_id']}', 'revoke', {
          'reason': reason,
        });
        return 'Đã thu hồi phần thưởng.';
      },
      toast: true,
    );
  }

  Future<void> _loadHistory({int? page}) async {
    final owner = _epoch;
    if (!_current(owner) || _historyLoading) return;
    final version = ++_historyVersion;
    setState(() {
      _historyLoading = true;
      _historyError = null;
    });
    try {
      final data = await _service.rewardData(
        'grants',
        query: {'page': '${page ?? _historyPage}'},
      );
      if (!_current(owner) || version != _historyVersion) return;
      setState(() {
        _history = ((data['items'] as List?) ?? [])
            .whereType<Map>()
            .map(AdminRecord.from)
            .where((r) => r['kind'] != 'GOAL')
            .toList();
        _historyPage = page ?? _historyPage;
        _historyTotal = (data['total'] as num?)?.toInt() ?? _history.length;
        _historyLoaded = true;
      });
    } catch (e) {
      if (_current(owner) && version == _historyVersion) {
        setState(() => _historyError = userError(e));
      }
    } finally {
      if (_current(owner) && version == _historyVersion) {
        setState(() => _historyLoading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    if (!auth.isStaff || !auth.can('rewards:read')) {
      return const AppPage(title: 'Quyền truy cập', child: Text('403'));
    }
    final write = auth.can('rewards:write');
    final items = _items
        .where(
          (r) =>
              (_filter.kind.isEmpty || r['kind'] == _filter.kind) &&
              (_filter.tier.isEmpty || (r['tier'] ?? 'COMMON') == _filter.tier) &&
              (_filter.status.isEmpty ||
                  (r['active'] == true) == (_filter.status == 'active')) &&
              '${r['name']}'.toLowerCase().contains(
                _catalogSearch.toLowerCase(),
              ),
        )
        .toList();
    final activeCount = _items.where((r) => r['active'] == true).length;
    final longest = _items.fold<int>(0, (v, r) {
      final d = (r['criteria']?['threshold'] as num?)?.toInt() ?? 0;
      return r['criteria']?['type'] == 'STREAK_DAYS' && d > v ? d : v;
    });
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return AppPage(
      title: 'Phần thưởng',
      tabIndex: 5,
      scroll: false,
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      actions: [
        if (write)
          IconButton(
            tooltip: 'Thêm phần thưởng',
            onPressed: _busy || _loading ? null : () => _showEditor(null),
            icon: const Icon(Icons.add),
          ),
        IconButton(
          tooltip: 'Làm mới',
          onPressed: _busy || _loading ? null : _load,
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: RefreshIndicator(
        onRefresh: _load,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // 1. Single compact row of stat tiles (horizontal scroll)
              SingleChildScrollView(
                key: const Key('admin-rewards-stats-row'),
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    _StatTile(
                      value: '${_items.length}',
                      label: 'Phần thưởng',
                      accent: scheme.primary,
                    ),
                    const SizedBox(width: 8),
                    _StatTile(
                      value: '$activeCount',
                      label: 'Đang bật',
                      accent: const Color(0xff16a34a),
                    ),
                    const SizedBox(width: 8),
                    _StatTile(
                      value: '${_stats['grantedThisWeek'] ?? '—'}',
                      label: 'Cấp 7 ngày',
                      accent: const Color(0xffd97706),
                    ),
                    const SizedBox(width: 8),
                    _StatTile(
                      value: '$longest ngày',
                      label: 'Mốc dài nhất',
                      accent: const Color(0xff7c3aed),
                    ),
                  ],
                ),
              ),
              if (!_enabled) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.errorContainer.withValues(alpha: .55),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    'Hệ thống đang tắt cấp thưởng. Cấu hình vẫn được lưu.',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onErrorContainer,
                    ),
                  ),
                ),
              ],
              if (_loading || _busy) ...[
                const SizedBox(height: 8),
                const LinearProgressIndicator(),
              ],
              if (_notice != null) ...[
                const SizedBox(height: 8),
                Semantics(
                  liveRegion: true,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainerHighest.withValues(alpha: .6),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(_notice!, style: theme.textTheme.bodySmall),
                  ),
                ),
              ],
              const SizedBox(height: 10),
              // 2. Search + Filter button
              LayoutBuilder(
                builder: (context, constraints) {
                  final stacked =
                      MediaQuery.textScalerOf(context).scale(1) >= 1.6 &&
                      constraints.maxWidth < 360;
                  final searchField = TextField(
                    key: const Key('admin-rewards-search'),
                    controller: _searchCtrl,
                    textInputAction: TextInputAction.search,
                    decoration: InputDecoration(
                      isDense: true,
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 12,
                      ),
                      labelText: 'Tìm phần thưởng',
                      prefixIcon: const Icon(Icons.search, size: 20),
                      suffixIcon: _catalogSearch.isEmpty
                          ? null
                          : IconButton(
                              tooltip: 'Xóa từ khóa',
                              onPressed: () {
                                _searchCtrl.clear();
                                setState(() => _catalogSearch = '');
                              },
                              icon: const Icon(Icons.close, size: 18),
                            ),
                    ),
                    onChanged: (v) => setState(() => _catalogSearch = v),
                  );
                  final filterBtn = Semantics(
                    button: true,
                    label: _filter.isEmpty
                        ? 'Mở bộ lọc phần thưởng'
                        : 'Mở bộ lọc phần thưởng, đang bật ${_filter.activeCount} bộ lọc',
                    child: FilledButton.tonalIcon(
                      key: const Key('admin-rewards-filter-btn'),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      onPressed: _openFilterSheet,
                      icon: const Icon(Icons.tune_rounded, size: 18),
                      label: Text(
                        _filter.isEmpty
                            ? 'Lọc'
                            : 'Lọc (${_filter.activeCount})',
                      ),
                    ),
                  );
                  if (stacked) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        searchField,
                        const SizedBox(height: 8),
                        Align(alignment: Alignment.centerRight, child: filterBtn),
                      ],
                    );
                  }
                  return Row(
                    children: [
                      Expanded(child: searchField),
                      const SizedBox(width: 8),
                      filterBtn,
                    ],
                  );
                },
              ),
              if (!_filter.isEmpty) ...[
                const SizedBox(height: 8),
                SingleChildScrollView(
                  key: const Key('admin-rewards-active-filters'),
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      if (_filter.kind.isNotEmpty) ...[
                        InputChip(
                          label: Text(
                            'Loại: ${rewardKinds[_filter.kind] ?? _filter.kind}',
                          ),
                          onDeleted: () => setState(
                            () => _filter = _filter.copyWith(kind: ''),
                          ),
                        ),
                        const SizedBox(width: 6),
                      ],
                      if (_filter.tier.isNotEmpty) ...[
                        InputChip(
                          label: Text(
                            'Độ hiếm: ${rewardTiers[_filter.tier] ?? _filter.tier}',
                          ),
                          onDeleted: () => setState(
                            () => _filter = _filter.copyWith(tier: ''),
                          ),
                        ),
                        const SizedBox(width: 6),
                      ],
                      if (_filter.status.isNotEmpty) ...[
                        InputChip(
                          label: Text(
                            'Trạng thái: ${adminRewardStatuses[_filter.status] ?? _filter.status}',
                          ),
                          onDeleted: () => setState(
                            () => _filter = _filter.copyWith(status: ''),
                          ),
                        ),
                        const SizedBox(width: 6),
                      ],
                      ActionChip(
                        label: const Text('Xóa lọc'),
                        onPressed: () => setState(
                          () => _filter = const AdminRewardsFilter(),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              if (write) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      'Danh sách (${items.length})',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    FilledButton.icon(
                      key: const Key('admin-rewards-grant-btn'),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                      ),
                      onPressed: _busy || _loading ? null : _openBulkGrant,
                      icon: const Icon(Icons.card_giftcard_rounded, size: 18),
                      label: const Text('Cấp thưởng'),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 8),
              if (!_loading && items.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('Chưa có phần thưởng.'),
                ),
              for (final item in items) _rewardCard(context, item, write),
              const SizedBox(height: 16),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 4,
                children: [
                  Text(
                    'Lịch sử cấp thưởng',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  TextButton.icon(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _historyLoading || _busy
                        ? null
                        : () => _loadHistory(page: 1),
                    icon: const Icon(Icons.history, size: 18),
                    label: const Text('Xem lịch sử'),
                  ),
                ],
              ),
              if (_historyLoading) const LinearProgressIndicator(),
              if (_historyError != null)
                Semantics(liveRegion: true, child: Text(_historyError!)),
              if (_historyLoaded && _history.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text('Chưa có lượt cấp.'),
                ),
              for (final grant in _history)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _historyCard(grant, write),
                ),
              if (_historyLoaded)
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    IconButton(
                      tooltip: 'Trang trước',
                      onPressed: _historyLoading || _historyPage <= 1
                          ? null
                          : () => _loadHistory(page: _historyPage - 1),
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Text('Trang $_historyPage · $_historyTotal lượt'),
                    IconButton(
                      tooltip: 'Trang sau',
                      onPressed:
                          _historyLoading || _historyPage * 50 >= _historyTotal
                          ? null
                          : () => _loadHistory(page: _historyPage + 1),
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _rewardCard(BuildContext context, AdminRecord item, bool write) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final kindLabel = rewardKinds[item['kind']];
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: AppCard(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: _busy ? null : () => _showEditor(item),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    RewardVisual(item: item, size: 48),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${item['name']}',
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              RewardTierChip(
                                tier: item['tier'],
                                compact: true,
                              ),
                              if (kindLabel != null)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 7,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: scheme.surfaceContainerHighest
                                        .withValues(alpha: .7),
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Text(
                                    kindLabel,
                                    style: theme.textTheme.labelSmall?.copyWith(
                                      color: scheme.onSurfaceVariant,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 10,
                            runSpacing: 2,
                            children: [
                              Text(
                                item['criteria']?['type'] == 'STREAK_DAYS'
                                    ? '${item['criteria']['threshold']} ngày liên tục'
                                    : '${rewardConditions[item['criteria']?['type']] ?? 'Điều kiện'} · ${item['criteria']?['threshold'] ?? ''}',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: scheme.onSurfaceVariant,
                                ),
                              ),
                              Text(
                                'Đã cấp ${item['grantedCount'] ?? 0}',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: scheme.onSurfaceVariant,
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
            Wrap(
              alignment: WrapAlignment.end,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  item['active'] == true ? 'Bật' : 'Tắt',
                  style: theme.textTheme.labelMedium,
                ),
                SizedBox(
                  width: 64,
                  height: 48,
                  child: Semantics(
                    label: 'Bật phần thưởng ${item['name']}',
                    toggled: item['active'] == true,
                    child: Switch(
                      value: item['active'] == true,
                      onChanged: !write || _busy
                          ? null
                          : (value) => _act(() async {
                              await _service.save('rewards', {
                                'active': value,
                              }, id: item['_id']);
                              return value
                                  ? 'Đã bật phần thưởng.'
                                  : 'Đã tắt phần thưởng.';
                            }),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Sửa ${item['name']}',
                  onPressed: _busy ? null : () => _showEditor(item),
                  icon: const Icon(Icons.edit_outlined),
                ),
                if (write)
                  IconButton(
                    tooltip: 'Xóa ${item['name']}',
                    onPressed: _busy ? null : () => _delete(item),
                    icon: const Icon(Icons.delete_outline),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _historyCard(AdminRecord grant, bool write) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final learner = grant['learner'] is Map
        ? grant['learner'] as Map
        : grant['user'] is Map
        ? grant['user'] as Map
        : const {};
    final reward = grant['reward'] is Map ? grant['reward'] as Map : grant;
    final name = '${reward['name'] ?? grant['name'] ?? 'Phần thưởng'}';
    final learnerName =
        '${learner['displayName'] ?? grant['displayName'] ?? 'Học viên'}';
    final email = learner['email'] ?? grant['email'];
    final revoked = grant['status'] == 'REVOKED';

    return AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              RewardVisual(item: reward, size: 42),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      learnerName,
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (email != null)
                      Text(
                        '$email',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: revoked
                      ? scheme.errorContainer
                      : const Color(0xff16a34a).withValues(alpha: .16),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  revoked ? 'Đã thu hồi' : 'Đã cấp',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: revoked
                        ? scheme.onErrorContainer
                        : const Color(0xff16a34a),
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          if (grant['reason'] != null)
            Text('Lý do: ${grant['reason']}', style: theme.textTheme.bodySmall),
          Wrap(
            spacing: 10,
            runSpacing: 4,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${grant['grantedAt'] ?? ''}'
                        .replaceFirst('T', ' ')
                        .split('.')
                        .first,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  if (grant['grantedBy'] is Map)
                    Text(
                      'Người cấp: ${(grant['grantedBy'] as Map)['displayName'] ?? 'Hệ thống'}',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                ],
              ),
              if (write && !revoked)
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    foregroundColor: scheme.error,
                    side: BorderSide(color: scheme.error.withValues(alpha: .5)),
                  ),
                  onPressed: _busy
                      ? null
                      : () => _revokeGrant(grant, name, learnerName),
                  icon: const Icon(Icons.undo_rounded, size: 18),
                  label: const Text('Thu hồi'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({
    required this.value,
    required this.label,
    required this.accent,
  });

  final String value;
  final String label;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      label: '$value $label',
      child: Container(
        constraints: const BoxConstraints(minWidth: 96),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        decoration: BoxDecoration(
          color: scheme.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: scheme.outlineVariant),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 7,
                  height: 7,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: accent,
                  ),
                ),
                const SizedBox(width: 6),
                Text(
                  value,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                    height: 1.15,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
