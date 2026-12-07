import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/user_error.dart';
import '../../widgets/ui.dart';
import '../../widgets/user_avatar.dart';
import 'admin_ui.dart';

import '../../features/rewards/reward_editor.dart';
import '../../features/rewards/reward_visual.dart';

class AdminRewardsScreen extends StatefulWidget {
  const AdminRewardsScreen({super.key});
  @override
  State<AdminRewardsScreen> createState() => _AdminRewardsScreenState();
}

class _AdminRewardsScreenState extends State<AdminRewardsScreen> {
  List<AdminRecord> _items = [], _students = [];
  AdminRecord? _student;
  int? _epoch;
  int _searchVersion = 0;
  String? _notice;
  List<AdminRecord> _history = [];
  AdminRecord _stats = {};
  String _catalogSearch = '', _kind = '', _tier = '', _status = '';
  int _historyPage = 1, _historyTotal = 0, _historyVersion = 0;
  String _historyReward = '';
  bool _historyLoaded = false, _historyLoading = false;
  String? _historyError;
  String _rewardId = '', _reason = '', _search = '';
  bool _loading = true,
      _busy = false,
      _manual = false,
      _enabled = true,
      _searching = false;
  final _studentText = TextEditingController();
  final _reasonText = TextEditingController();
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
      _students = [];
      _student = null;
      _history = [];
      _stats = {};
      _historyLoaded = false;
      _historyLoading = false;
      _historyError = null;
      _historyPage = 1;
      _manual = false;
      _rewardId = '';
      _reason = '';
      _reasonText.clear();
      _historyReward = '';
      _historyVersion++;
      _notice = null;
      _studentText.clear();
      _search = '';
      _searchVersion++;
      _busy = false;
      _loading = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load();
      });
    }
  }

  @override
  void dispose() {
    _studentText.dispose();
    _reasonText.dispose();
    super.dispose();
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
      if (_current(epoch)) {
        setState(() {
          _items = (data['items'] as List)
              .map((e) => AdminRecord.from(e as Map))
              .where((e) => e['kind'] != 'GOAL')
              .toList();
          _enabled = data['enabled'] == true;
        });
      }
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
        await _load(preserveNotice: true);
        if (_current(epoch) && _historyLoaded) await _loadHistory();
      }
    } catch (error) {
      if (_current(epoch)) setState(() => _notice = userError(error));
    } finally {
      if (_current(epoch)) setState(() => _busy = false);
    }
  }

  Future<void> _findStudents() async {
    final epoch = _epoch, version = ++_searchVersion, query = _search.trim();
    if (query.length < 2 || query.length > 80 || !_current(epoch)) return;
    setState(() {
      _searching = true;
      _students = [];
      _notice = null;
    });
    try {
      final rows = await _service.rewardStudents(query);
      if (_current(epoch) && version == _searchVersion) {
        setState(() {
          _students = rows;
          if (rows.isEmpty) _notice = 'Không tìm thấy học viên.';
        });
      }
    } catch (error) {
      if (_current(epoch) && version == _searchVersion) {
        setState(() => _notice = userError(error));
      }
    } finally {
      if (_current(epoch) && version == _searchVersion) {
        setState(() => _searching = false);
      }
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

  Future<void> _loadHistory({int? page, String? reward}) async {
    final owner = _epoch;
    if (!_current(owner) || _historyLoading) return;
    final version = ++_historyVersion;
    if (reward != null) _historyReward = reward;
    setState(() {
      _historyLoading = true;
      _historyError = null;
    });
    try {
      final data = await _service.rewardData(
        'grants',
        query: {
          'page': '${page ?? _historyPage}',
          if (_student != null) 'user': '${_student!['_id']}',
          if (_historyReward.isNotEmpty) 'reward': _historyReward,
        },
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
              (_kind.isEmpty || r['kind'] == _kind) &&
              (_tier.isEmpty || (r['tier'] ?? 'COMMON') == _tier) &&
              (_status.isEmpty ||
                  (r['active'] == true) == (_status == 'active')) &&
              '${r['name']}'.toLowerCase().contains(
                _catalogSearch.toLowerCase(),
              ),
        )
        .toList();
    final longest = _items.fold<int>(0, (v, r) {
      final d = (r['criteria']?['threshold'] as num?)?.toInt() ?? 0;
      return r['criteria']?['type'] == 'STREAK_DAYS' && d > v ? d : v;
    });
    return AppPage(
      title: 'Phần thưởng',
      tabIndex: 4,
      scroll: false,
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
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  Chip(label: Text('${_items.length} phần thưởng')),
                  Chip(
                    label: Text(
                      '${_items.where((r) => r['active'] == true).length} đang bật',
                    ),
                  ),
                  Chip(
                    label: Text(
                      '${_stats['grantedThisWeek'] ?? '—'} lượt cấp / 7 ngày',
                    ),
                  ),
                  Chip(label: Text('Mốc dài nhất: $longest ngày')),
                ],
              ),
              if (!_enabled)
                const Text(
                  'Hệ thống đang tắt cấp thưởng. Cấu hình vẫn được lưu.',
                ),
              if (_loading || _busy) const LinearProgressIndicator(),
              if (_notice != null && !_manual)
                Semantics(
                  liveRegion: true,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text(_notice!),
                  ),
                ),
              const SizedBox(height: 12),
              TextField(
                decoration: const InputDecoration(
                  labelText: 'Tìm phần thưởng',
                  prefixIcon: Icon(Icons.search),
                ),
                onChanged: (v) => setState(() => _catalogSearch = v),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 4,
                runSpacing: 4,
                children: [
                  ChoiceChip(
                    label: const Text('Tất cả'),
                    selected: _kind.isEmpty,
                    onSelected: (_) => setState(() => _kind = ''),
                  ),
                  for (final entry in rewardKinds.entries)
                    ChoiceChip(
                      label: Text(entry.value),
                      selected: _kind == entry.key,
                      onSelected: (_) => setState(() => _kind = entry.key),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              ExpansionTile(
                title: const Text('Lọc danh mục'),
                tilePadding: EdgeInsets.zero,
                children: [
                  AdminSelectField(
                    label: 'Độ hiếm',
                    value: _tier,
                    options: const {'': 'Tất cả độ hiếm', ...rewardTiers},
                    onChanged: (v) => setState(() => _tier = v),
                  ),
                  const SizedBox(height: 8),
                  AdminSelectField(
                    label: 'Trạng thái',
                    value: _status,
                    options: const {
                      '': 'Tất cả trạng thái',
                      'active': 'Đang bật',
                      'inactive': 'Đang tắt',
                    },
                    onChanged: (v) => setState(() => _status = v),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (!_loading && items.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('Chưa có phần thưởng.'),
                ),
              for (final item in items)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        InkWell(
                          onTap: _busy ? null : () => _showEditor(item),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                RewardDefinitionPreview(item: item),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${item['name']}',
                                        style: Theme.of(context)
                                            .textTheme
                                            .titleMedium,
                                      ),
                                      RewardTierChip(tier: item['tier']),
                                      Text(
                                        item['criteria']?['type'] ==
                                                'STREAK_DAYS'
                                            ? '${item['criteria']['threshold']} ngày liên tục'
                                            : '${rewardConditions[item['criteria']?['type']] ?? 'Điều kiện'} · ${item['criteria']?['threshold'] ?? ''}',
                                      ),
                                      Text(
                                        'Đã cấp ${item['grantedCount'] ?? 0}',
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
                            Text(item['active'] == true ? 'Bật' : 'Tắt'),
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
                ),
              if (write)
                OutlinedButton.icon(
                  onPressed: _busy
                      ? null
                      : () => setState(() => _manual = !_manual),
                  icon: const Icon(Icons.card_giftcard),
                  label: const Text('Cấp thủ công'),
                ),
              if (_manual && write) _manualGrant(),
              const SizedBox(height: 16),
              Text(
                'Lịch sử cấp thưởng',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              TextButton.icon(
                onPressed: _historyLoading || _busy
                    ? null
                    : () => _loadHistory(page: 1, reward: ''),
                icon: const Icon(Icons.history),
                label: Text(
                  _student == null
                      ? 'Xem lịch sử'
                      : 'Xem lịch sử của ${_student!['displayName']}',
                ),
              ),
              if (_historyLoading) const LinearProgressIndicator(),
              if (_historyError != null)
                Semantics(liveRegion: true, child: Text(_historyError!)),
              if (_historyLoaded && _history.isEmpty)
                const Text('Chưa có lượt cấp.'),
              for (final grant in _history) _historyCard(grant, write),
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

  Widget _historyCard(AdminRecord grant, bool write) {
    final learner = grant['learner'] is Map
        ? grant['learner'] as Map
        : grant['user'] is Map
        ? grant['user'] as Map
        : const {};
    final reward = grant['reward'] is Map ? grant['reward'] as Map : grant;
    final name = '${reward['name'] ?? grant['name'] ?? 'Phần thưởng'}';
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            '${learner['displayName'] ?? grant['displayName'] ?? 'Học viên'}',
            style: Theme.of(context).textTheme.titleSmall,
          ),
          if ((learner['email'] ?? grant['email']) != null)
            Text('${learner['email'] ?? grant['email']}'),
          Row(
            children: [
              RewardVisual(item: reward, size: 48),
              const SizedBox(width: 10),
              Expanded(child: Text(name)),
            ],
          ),
          Text(
            '${grant['grantedAt'] ?? ''}'
                .replaceFirst('T', ' ')
                .split('.')
                .first,
          ),
          Text(grant['status'] == 'REVOKED' ? 'Đã thu hồi' : 'Đã cấp'),
          if (grant['reason'] != null) Text('${grant['reason']}'),
          if (grant['grantedBy'] is Map)
            Text(
              'Người cấp: ${(grant['grantedBy'] as Map)['displayName'] ?? 'Hệ thống'}',
            ),
          if (write && grant['status'] != 'REVOKED')
            TextButton(
              onPressed: _busy
                  ? null
                  : () async {
                      final owner = _epoch;
                      if (_reason.trim().length < 3) {
                        setState(() {
                          _manual = true;
                          _notice = 'Nhập lý do thu hồi (ít nhất 3 ký tự) trong thẻ cấp thủ công.';
                        });
                        return;
                      }
                      if (!await _confirm(
                            'Thu hồi $name?',
                            'Lý do: ${_reason.trim()}',
                          ) ||
                          !_current(owner)) {
                        return;
                      }
                      await _act(() async {
                        await _service.rewardAction(
                          'grants/${grant['_id']}',
                          'revoke',
                          {'reason': _reason.trim()},
                        );
                        return 'Đã thu hồi phần thưởng.';
                      });
                    },
              child: const Text('Thu hồi'),
            ),
        ],
      ),
    );
  }

  Widget _manualGrant() => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Cấp / thu hồi thủ công',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 12),
        AdminSelectField(
          key: const Key('reward-grant-reward'),
          label: 'Phần thưởng',
          value: _rewardId,
          options: {
            for (final item in _items.where((e) => e['active'] == true))
              item['_id'] as String: item['name'] as String,
          },
          onChanged: _busy
              ? null
              : (value) => setState(() => _rewardId = value),
        ),
        const SizedBox(height: 10),
        TextField(
          key: const Key('reward-student-search'),
          controller: _studentText,
          maxLength: 80,
          enabled: !_busy,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            labelText: 'Tìm học viên theo tên / email',
            helperText: 'Nhập ít nhất 2 ký tự, rồi bấm tìm.',
            suffixIcon: IconButton(
              tooltip: 'Tìm học viên',
              onPressed: _busy || _searching ? null : _findStudents,
              icon: const Icon(Icons.search),
            ),
          ),
          onSubmitted: (_) => _findStudents(),
          onChanged: (value) => setState(() {
            _search = value;
            _student = null;
            _students = [];
            _historyVersion++;
            _historyLoading = false;
            _historyLoaded = false;
            _history = [];
            _searchVersion++;
            _searching = false;
          }),
        ),
        if (_searching) const LinearProgressIndicator(),
        for (final student in _students)
          ListTile(
            leading: UserAvatar(
              name: '${student['displayName']}',
              url: '${student['avatarUrl'] ?? ''}',
              color: Theme.of(context).colorScheme.primary,
              radius: 20,
              accountId: '${student['_id']}',
            ),
            title: Text(student['displayName']),
            subtitle: Text(student['email']),
            onTap: () => setState(() {
              _student = student;
              _students = [];
              _historyVersion++;
              _historyLoading = false;
              _historyLoaded = false;
              _history = [];
              _studentText.text =
                  '${student['displayName']} · ${student['email']}';
              _searchVersion++;
            }),
          ),
        if (_student != null) Text('Người nhận: ${_student!['displayName']}'),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            for (final reason in [
              'Thưởng thêm',
              'Bù lỗi hệ thống',
              'Sự kiện',
              'Khác',
            ])
              ChoiceChip(
                label: Text(reason),
                selected: _reason == reason,
                onSelected: _busy
                    ? null
                    : (_) => setState(() {
                        _reason = reason;
                        _reasonText.text = reason;
                      }),
              ),
          ],
        ),
        TextField(
          key: const Key('reward-grant-reason'),
          controller: _reasonText,
          maxLength: 500,
          enabled: !_busy,
          decoration: const InputDecoration(
            labelText: 'Lý do cấp',
            helperText: 'Bắt buộc từ 3 ký tự để lưu lịch sử.',
          ),
          onChanged: (value) => setState(() => _reason = value),
        ),
        const Text(
          'Lời nhắn gửi cho học viên lấy từ cấu hình phần thưởng. Có thể sửa trong dòng phần thưởng trước khi cấp.',
        ),
        const SizedBox(height: 8),
        if (_notice != null) Semantics(liveRegion: true, child: Text(_notice!)),
        FilledButton(
          onPressed:
              _busy ||
                  !_enabled ||
                  _student == null ||
                  _rewardId.isEmpty ||
                  _reason.trim().length < 3
              ? null
              : () {
                  final student = AdminRecord.from(_student!),
                      id = _rewardId,
                      reason = _reason.trim();
                  _act(() async {
                    await _service.rewardAction(id, 'grant', {
                      'userId': student['_id'],
                      'reason': reason,
                    });
                    return 'Đã cấp phần thưởng cho ${student['displayName']}.';
                  });
                },
          child: const Text('Cấp phần thưởng'),
        ),
        OutlinedButton.icon(
          onPressed: _busy || _student == null || _rewardId.isEmpty
              ? null
              : () async {
                  await _loadHistory(page: 1, reward: _rewardId);
                  if (mounted) {
                    setState(
                      () => _notice = 'Chọn lượt cấp trong lịch sử bên dưới để xác nhận thu hồi.',
                    );
                  }
                },
          icon: const Icon(Icons.undo),
          label: const Text('Chọn lượt để thu hồi'),
        ),
      ],
    ),
  );
}
