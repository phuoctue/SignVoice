import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/user_error.dart';
import '../../widgets/ui.dart';
import 'admin_ui.dart';

const rewardKinds = {
  'AVATAR_FRAME': 'Khung avatar',
  'AVATAR_PICTURE': 'Ảnh đại diện',
  'BADGE': 'Huy hiệu',
  'TITLE': 'Danh hiệu',
  'GOAL': 'Mục tiêu',
  'VOUCHER_CODE': 'Mã ưu đãi',
};
const rewardConditions = {
  'STREAK_DAYS': 'Chuỗi ngày',
  'DAILY_GOAL': 'Mục tiêu ngày',
  'WEEKLY_GOAL': 'Mục tiêu tuần',
  'FIRST_LESSON': 'Bài học đầu tiên',
  'TOPIC_COMPLETED': 'Hoàn thành chủ đề',
  'WORDS_REMEMBERED': 'Từ đã nhớ',
};
const rewardFrames = {
  'bronze': 'Đồng',
  'silver': 'Bạc',
  'gold': 'Vàng',
  'emerald': 'Ngọc lục bảo',
  'sapphire': 'Lam ngọc',
  'ruby': 'Hồng ngọc',
  'rainbow': 'Cầu vồng',
  'legend': 'Huyền thoại',
};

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
  String? _open, _notice;
  String _rewardId = '', _reason = '', _search = '';
  bool _loading = true,
      _busy = false,
      _manual = false,
      _enabled = true,
      _searching = false;
  final _studentText = TextEditingController();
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
      _open = null;
      _manual = false;
      _rewardId = '';
      _reason = '';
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
      if (_current(epoch)) {
        setState(() {
          _items = (data['items'] as List)
              .map((e) => AdminRecord.from(e as Map))
              .toList();
          _enabled = data['enabled'] == true;
        });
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

  Widget _editor(AdminRecord? item) => RewardInlineEditor(
    key: ValueKey('reward-editor-${item?['_id'] ?? 'new'}'),
    item: item,
    canWrite: _auth.can('rewards:write') && !_busy,
    onCancel: () => setState(() => _open = null),
    onSave: (values) => _act(() async {
      final epoch = _epoch;
      await _service.save('rewards', values, id: item?['_id'] as String?);
      if (_current(epoch)) setState(() => _open = null);
      return 'Đã lưu phần thưởng.';
    }),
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

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    // The route guard also protects direct navigation before this widget loads.
    if (!auth.isStaff || !auth.can('rewards:read')) {
      return const AppPage(title: 'Quyền truy cập', child: Text('403'));
    }
    final write = auth.can('rewards:write');
    return AppPage(
      title: 'Phần thưởng',
      tabIndex: 4,
      scroll: false,
      actions: [
        if (write)
          IconButton(
            tooltip: 'Thêm phần thưởng',
            onPressed: _busy
                ? null
                : () => setState(() {
                    _open = _open == 'new' ? null : 'new';
                    _manual = false;
                  }),
            icon: const Icon(Icons.add),
          ),
        IconButton(
          tooltip: 'Làm mới',
          onPressed: _loading || _busy ? null : _load,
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
              Text(
                '${_items.length} phần thưởng · ${_items.where((e) => e['active'] == true).length} đang bật',
                style: Theme.of(context).textTheme.titleSmall,
              ),
              const SizedBox(height: 8),
              if (!_enabled)
                const Text(
                  'Hệ thống đang tắt cấp thưởng. Cấu hình vẫn được lưu.',
                ),
              if (_loading || _busy) const LinearProgressIndicator(),
              if (_notice != null)
                Semantics(
                  liveRegion: true,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text(_notice!),
                  ),
                ),
              if (write)
                OutlinedButton.icon(
                  onPressed: _busy
                      ? null
                      : () => setState(() {
                          _manual = !_manual;
                          _open = null;
                        }),
                  icon: const Icon(Icons.card_giftcard),
                  label: const Text('Cấp thủ công'),
                ),
              if (_manual && write) _manualGrant(),
              if (_open == 'new') _editor(null),
              if (!_loading && _items.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('Chưa có phần thưởng.'),
                ),
              for (final kind in rewardKinds.entries)
                if (_items.any((e) => e['kind'] == kind.key)) ...[
                  Padding(
                    padding: const EdgeInsets.only(top: 14, bottom: 6),
                    child: Text(
                      kind.value,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  for (final item in _items.where((e) => e['kind'] == kind.key))
                    AppCard(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 2,
                      ),
                      child: Column(
                        children: [
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text(item['name'] as String),
                            subtitle: Text(
                              '${item['criteria']['type'] == 'STREAK_DAYS' ? '${item['criteria']['threshold']} ngày' : '${rewardConditions[item['criteria']['type']]} · ${item['criteria']['threshold']}'} · ${item['active'] == true ? 'Bật' : 'Tắt'}',
                            ),
                            trailing: Icon(
                              _open == item['_id']
                                  ? Icons.expand_less
                                  : Icons.expand_more,
                            ),
                            onTap: _busy
                                ? null
                                : () => setState(
                                    () => _open = _open == item['_id']
                                        ? null
                                        : item['_id'] as String,
                                  ),
                          ),
                          if (_open == item['_id']) _editor(item),
                        ],
                      ),
                    ),
                ],
              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _manualGrant() => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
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
            _searchVersion++;
            _searching = false;
          }),
        ),
        if (_searching) const LinearProgressIndicator(),
        for (final student in _students)
          ListTile(
            title: Text(student['displayName']),
            subtitle: Text(student['email']),
            onTap: () => setState(() {
              _student = student;
              _students = [];
              _studentText.text =
                  '${student['displayName']} · ${student['email']}';
              _searchVersion++;
            }),
          ),
        if (_student != null) Text('Người nhận: ${_student!['displayName']}'),
        const SizedBox(height: 10),
        TextField(
          key: const Key('reward-grant-reason'),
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
      ],
    ),
  );
}

class RewardInlineEditor extends StatefulWidget {
  const RewardInlineEditor({
    super.key,
    required this.item,
    required this.canWrite,
    required this.onCancel,
    required this.onSave,
    this.onPreview,
  });
  final AdminRecord? item;
  final bool canWrite;
  final VoidCallback onCancel;
  final Future<void> Function(AdminRecord) onSave;
  final VoidCallback? onPreview;
  @override
  State<RewardInlineEditor> createState() => _RewardInlineEditorState();
}

class _RewardInlineEditorState extends State<RewardInlineEditor> {
  final _form = GlobalKey<FormState>();
  final _fields = <String, TextEditingController>{};
  late String _kind, _condition, _frame, _avatar;
  late bool _active, _once;
  bool get _locked => (widget.item?['grantedCount'] as num? ?? 0) > 0;
  @override
  void initState() {
    super.initState();
    final item = widget.item ?? {};
    _kind = item['kind'] as String? ?? 'BADGE';
    _condition = item['criteria']?['type'] as String? ?? 'STREAK_DAYS';
    _frame = item['frameStyle'] as String? ?? 'bronze';
    _avatar = item['avatarKey'] as String? ?? 'avatar-01';
    _active = item['active'] == true;
    _once = item['oncePerUser'] != false;
    for (final key in ['name', 'description', 'message', 'icon', 'maxGrants']) {
      _fields[key] = TextEditingController(text: '${item[key] ?? ''}');
    }
    _fields['threshold'] = TextEditingController(
      text: '${item['criteria']?['threshold'] ?? 7}',
    );
    for (final key in ['validFrom', 'validTo']) {
      final date = DateTime.tryParse('${item[key]}')?.toLocal();
      _fields[key] = TextEditingController(
        text: date == null
            ? ''
            : date.toIso8601String().substring(0, 16).replaceFirst('T', ' '),
      );
    }
  }

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    super.dispose();
  }

  String _text(String key) => _fields[key]!.text.trim();
  String? _number(String? value, {bool optional = false}) {
    if (optional && (value ?? '').trim().isEmpty) return null;
    final number = int.tryParse((value ?? '').trim());
    return number == null ||
            number < (optional ? 0 : 1) ||
            number > 9007199254740991
        ? 'Nhập số nguyên ${optional ? 'từ 0' : 'dương'} hợp lệ.'
        : null;
  }

  DateTime? _date(String key) {
    final text = _text(key);
    if (!RegExp(r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$').hasMatch(text)) return null;
    final date = DateTime.tryParse(text);
    return date != null &&
            date.toIso8601String().substring(0, 16).replaceFirst('T', ' ') ==
                text
        ? date
        : null;
  }

  Widget _field(
    String key,
    String label, {
    int? max,
    String? helper,
    TextInputType? keyboard,
    String? Function(String?)? validator,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: TextFormField(
      key: Key('reward-$key'),
      controller: _fields[key],
      enabled: widget.canWrite,
      maxLength: max,
      keyboardType: keyboard,
      decoration: InputDecoration(
        labelText: label,
        helperText: helper,
        helperMaxLines: 3,
        errorMaxLines: 3,
      ),
      validator: validator,
    ),
  );
  Widget _select(
    String label,
    String value,
    Map<String, String> options,
    ValueChanged<String> change, {
    bool locked = false,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: AdminSelectField(
      label: label,
      value: value,
      options: options,
      onChanged: widget.canWrite && !locked
          ? (value) => setState(() => change(value))
          : null,
    ),
  );

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    await widget.onSave({
      'name': _text('name'),
      'description': _text('description'),
      'icon': _text('icon'),
      'message': _text('message'),
      'kind': _kind,
      if (_kind == 'AVATAR_FRAME') 'frameStyle': _frame,
      if (_kind == 'AVATAR_PICTURE') 'avatarKey': _avatar,
      'criteria': {
        'type': _condition,
        'threshold': int.parse(_text('threshold')),
      },
      'active': _active,
      'oncePerUser': _once,
      'maxGrants': _text('maxGrants').isEmpty
          ? null
          : int.parse(_text('maxGrants')),
      'validFrom': _text('validFrom').isEmpty
          ? null
          : _date('validFrom')!.toUtc().toIso8601String(),
      'validTo': _text('validTo').isEmpty
          ? null
          : _date('validTo')!.toUtc().toIso8601String(),
    });
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Divider(),
        Text(
          widget.item == null ? 'Thêm phần thưởng' : 'Cấu hình phần thưởng',
          style: Theme.of(context).textTheme.titleSmall,
        ),
        const SizedBox(height: 12),
        _field(
          'name',
          'Tên',
          max: 100,
          validator: (value) =>
              (value ?? '').trim().isEmpty ? 'Nhập tên phần thưởng.' : null,
        ),
        _select(
          'Loại',
          _kind,
          rewardKinds,
          (value) => _kind = value,
          locked: _locked,
        ),
        _field('description', 'Mô tả', max: 500),
        _field(
          'message',
          'Lời nhắn (không bắt buộc)',
          max: 160,
          helper: 'Dùng {ten}, {ngay}, {phan_thuong}.',
        ),
        _field('icon', 'Biểu tượng', max: 100),
        if (_kind == 'AVATAR_FRAME')
          _select(
            'Kiểu khung',
            _frame,
            rewardFrames,
            (value) => _frame = value,
          ),
        if (_kind == 'AVATAR_PICTURE')
          _select('Ảnh đại diện', _avatar, {
            for (var i = 1; i <= 24; i++)
              'avatar-${i.toString().padLeft(2, '0')}': 'Ảnh $i',
          }, (value) => _avatar = value),
        _select('Điều kiện tự động cấp', _condition, rewardConditions, (value) {
          _condition = value;
          if (value != 'STREAK_DAYS') _once = true;
        }),
        _field(
          'threshold',
          'Ngưỡng đạt',
          keyboard: TextInputType.number,
          validator: _number,
        ),
        _field(
          'maxGrants',
          'Tổng lượt cấp tối đa',
          helper: 'Để trống: không giới hạn; 0: hết kho.',
          keyboard: TextInputType.number,
          validator: (value) => _number(value, optional: true),
        ),
        for (final key in ['validFrom', 'validTo'])
          _field(
            key,
            key == 'validFrom' ? 'Bắt đầu' : 'Kết thúc',
            helper: 'Giờ địa phương: yyyy-MM-dd HH:mm. Trống: không giới hạn.',
            validator: (_) {
              if (_text(key).isNotEmpty && _date(key) == null) {
                return 'Nhập ngày giờ hợp lệ.';
              }
              if (key == 'validTo' &&
                  _date('validFrom') != null &&
                  _date('validTo') != null &&
                  _date('validTo')!.isBefore(_date('validFrom')!)) {
                return 'Ngày kết thúc phải sau ngày bắt đầu.';
              }
              return null;
            },
          ),
        if (_locked) const Text('Đã có lượt cấp: loại và cách lặp được khóa.'),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Một lần mỗi người'),
          subtitle: const Text('Bỏ chọn: mỗi chuỗi liên tục'),
          value: _once,
          onChanged: widget.canWrite && !_locked && _condition == 'STREAK_DAYS'
              ? (value) => setState(() => _once = value!)
              : null,
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Bật phần thưởng'),
          value: _active,
          onChanged: widget.canWrite
              ? (value) => setState(() => _active = value)
              : null,
        ),
        if (widget.canWrite)
          FilledButton(onPressed: _save, child: const Text('Lưu phần thưởng')),
        OutlinedButton(onPressed: widget.onCancel, child: const Text('Hủy')),
        if (widget.onPreview != null)
          TextButton(
            onPressed: widget.onPreview,
            child: const Text('Xem trước khi bật'),
          ),
        const Padding(
          padding: EdgeInsets.only(bottom: 12),
          child: Text(
            'Lưu cấu hình để áp dụng mốc và điều kiện tự động cấp. Xem trước dùng cấu hình đã lưu.',
          ),
        ),
      ],
    ),
  );
}
