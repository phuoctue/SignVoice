import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/user_error.dart';
import 'reward_editor.dart';

const profileRewardKinds = {
  'BADGE': 'Huy hiệu',
  'TITLE': 'Danh hiệu',
  'AVATAR_FRAME': 'Khung avatar',
  'AVATAR_PICTURE': 'Ảnh avatar',
};

class RewardManagementPanel extends StatefulWidget {
  const RewardManagementPanel({super.key});
  @override
  State<RewardManagementPanel> createState() => _RewardManagementPanelState();
}

class _RewardManagementPanelState extends State<RewardManagementPanel> {
  List<AdminRecord> _items = [];
  String _kind = 'BADGE';
  String? _open, _notice;
  int? _epoch;
  bool _loading = true, _busy = false, _failed = false, _enabled = true;
  AuthProvider get _auth => context.read<AuthProvider>();
  AdminWorkspaceService get _service => context.read<AdminWorkspaceService>();
  bool _current(int? epoch) =>
      mounted &&
      _auth.accountEpoch == epoch &&
      _auth.can('rewards:write') &&
      _auth.user?.isGuest != true;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final auth = context.watch<AuthProvider>();
    if (_epoch != auth.accountEpoch) {
      _epoch = auth.accountEpoch;
      _items = [];
      _open = _notice = null;
      _busy = false;
      _loading = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_current(_epoch)) _load();
      });
    }
  }

  Future<void> _load() async {
    final epoch = _epoch;
    if (!_current(epoch)) return;
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final data = await _service.rewards();
      if (!_current(epoch)) return;
      setState(() {
        _items = (data['items'] as List)
            .map((e) => AdminRecord.from(e as Map))
            .toList();
        _enabled = data['enabled'] == true;
      });
    } catch (error) {
      if (_current(epoch)) {
        setState(() {
          _failed = true;
          _notice = userError(error);
        });
      }
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  Future<void> _act(Future<String> Function(int epoch) action) async {
    final epoch = _epoch;
    if (!_current(epoch) || _busy || _loading) return;
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final notice = await action(epoch!);
      if (_current(epoch)) setState(() => _notice = notice);
    } catch (error) {
      if (_current(epoch)) setState(() => _notice = userError(error));
    } finally {
      if (_current(epoch)) setState(() => _busy = false);
    }
  }

  Future<void> _delete(AdminRecord item) async {
    final epoch = _epoch;
    if (!_current(epoch) || _busy || _loading) return;
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) => SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Xóa ${item['name']}?',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 12),
              const Text(
                'Phần thưởng tự tạo chưa từng cấp sẽ bị xóa vĩnh viễn. Nếu đã cấp hoặc là phần thưởng mặc định, hệ thống sẽ lưu trữ và giữ nguyên lượt đã cấp. Mục này sẽ ẩn khỏi danh sách và không cấp mới.',
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Xác nhận xóa'),
              ),
              OutlinedButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Hủy'),
              ),
            ],
          ),
        ),
      ),
    );
    if (confirmed != true || !_current(epoch)) return;
    await _act((owner) async {
      final result = await _service.deleteReward(item['_id'] as String);
      if (!_current(owner)) return '';
      if (result['archived'] != true && result['deleted'] != true) {
        throw StateError('Unexpected delete result');
      }
      setState(() {
        _items.removeWhere((row) => row['_id'] == item['_id']);
        if (_open == item['_id']) _open = null;
      });
      return result['archived'] == true
          ? 'Đã lưu trữ phần thưởng. Lượt đã cấp vẫn được giữ.'
          : 'Đã xóa vĩnh viễn phần thưởng chưa từng cấp.';
    });
  }

  Widget _editor(AdminRecord? item) => RewardInlineEditor(
    key: ValueKey('profile-reward-editor-${item?['_id'] ?? _kind}'),
    item: item,
    initialKind: _kind,
    kinds: profileRewardKinds,
    compact: true,
    canWrite: !_busy && !_loading && _auth.can('rewards:write'),
    onCancel: () {
      if (!_busy) setState(() => _open = null);
    },
    onSave: (values) => _act((owner) async {
      await _service.save('rewards', values, id: item?['_id'] as String?);
      if (!_current(owner)) return '';
      setState(() {
        _open = null;
        _kind = values['kind'] as String;
      });
      await _load();
      return _failed ? _notice! : 'Đã lưu phần thưởng.';
    }),
  );

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    if (!auth.can('rewards:write') || auth.user?.isGuest == true) {
      return const SizedBox.shrink();
    }
    final items = _items.where((item) => item['kind'] == _kind).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LayoutBuilder(
          builder: (context, constraints) => Wrap(
            spacing: 4,
            runSpacing: 4,
            children: [
              for (final entry in profileRewardKinds.entries)
                SizedBox(
                  width: (constraints.maxWidth - 4) / 2,
                  child: Semantics(
                    selected: _kind == entry.key,
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 8,
                        ),
                        backgroundColor: _kind == entry.key
                            ? Theme.of(context).colorScheme.secondaryContainer
                            : null,
                      ),
                      onPressed: _busy
                          ? null
                          : () => setState(() {
                              _kind = entry.key;
                              _open = null;
                            }),
                      child: Text(entry.value, textAlign: TextAlign.center),
                    ),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('${items.length} phần thưởng'),
            TextButton.icon(
              onPressed: _busy || _loading || _failed
                  ? null
                  : () => setState(() => _open = _open == 'new' ? null : 'new'),
              icon: const Icon(Icons.add),
              label: const Text('Thêm'),
            ),
            IconButton(
              tooltip: 'Tải lại danh sách',
              onPressed: _busy || _loading
                  ? null
                  : () {
                      _notice = null;
                      _load();
                    },
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        if (!_enabled)
          const Text('Hệ thống đang tắt cấp thưởng. Cấu hình vẫn được lưu.'),
        if (_loading || _busy)
          const LinearProgressIndicator(semanticsLabel: 'Đang tải phần thưởng'),
        if (_notice != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Semantics(liveRegion: true, child: Text(_notice!)),
          ),
        if (_failed)
          TextButton(
            onPressed: _loading
                ? null
                : () {
                    _notice = null;
                    _load();
                  },
            child: const Text('Thử lại'),
          ),
        if (_open == 'new') _editor(null),
        if (!_loading && !_failed && items.isEmpty)
          const Text('Chưa có phần thưởng loại này. Chọn Thêm để tạo.'),
        for (final item in items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        RewardDefinitionPreview(item: item),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${item['name']}',
                                style: Theme.of(context).textTheme.titleSmall,
                              ),
                              Text(
                                item['criteria']?['type'] == 'STREAK_DAYS'
                                    ? '${item['criteria']['threshold']} ngày liên tục'
                                    : '${rewardConditions[item['criteria']?['type']] ?? 'Điều kiện'} · ${item['criteria']?['threshold']}',
                              ),
                            ],
                          ),
                        ),
                      ],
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
                            child: Switch(
                              value: item['active'] == true,
                              onChanged: _busy || _loading
                                  ? null
                                  : (value) => _act((owner) async {
                                      await _service.save('rewards', {
                                        'active': value,
                                      }, id: item['_id'] as String);
                                      if (_current(owner)) {
                                        setState(() {
                                          item['active'] = value;
                                          if (_open == item['_id']) {
                                            _open = null;
                                          }
                                        });
                                      }
                                      return value
                                          ? 'Đã bật phần thưởng.'
                                          : 'Đã tắt phần thưởng.';
                                    }),
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Sửa ${item['name']}',
                          onPressed: _busy || _loading
                              ? null
                              : () => setState(
                                  () => _open = _open == item['_id']
                                      ? null
                                      : item['_id'] as String,
                                ),
                          icon: const Icon(Icons.edit_outlined),
                        ),
                        IconButton(
                          tooltip: 'Xóa ${item['name']}',
                          onPressed: _busy || _loading
                              ? null
                              : () => _delete(item),
                          icon: const Icon(Icons.delete_outline),
                        ),
                      ],
                    ),
                    if (_open == item['_id']) _editor(item),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}
