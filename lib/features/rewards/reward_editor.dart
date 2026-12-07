import 'package:flutter/material.dart';

import '../../services/admin/admin_workspace_service.dart';
import '../../screens/admin/admin_ui.dart';
import 'reward_visual.dart';
import '../../services/api/user_error.dart';

const rewardKinds = {
  'AVATAR_FRAME': 'Khung avatar',
  'AVATAR_PICTURE': 'Ảnh đại diện',
  'BADGE': 'Huy hiệu',
  'TITLE': 'Danh hiệu',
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
  'aurora': 'Cực quang',
  'laurel': 'Nguyệt quế',
  'wings': 'Đôi cánh',
  'flame': 'Ngọn lửa',
  'galaxy': 'Ngân hà',
  'crystal': 'Pha lê',
  'dragon': 'Rồng',
  'phoenix': 'Phượng hoàng',
};

class RewardInlineEditor extends StatefulWidget {
  const RewardInlineEditor({
    super.key,
    required this.item,
    required this.canWrite,
    required this.onCancel,
    required this.onSave,
    this.onPreview,
    this.compact = false,
    this.initialActive = false,
    this.initialKind = 'BADGE',
    this.kinds = rewardKinds,
  });
  final AdminRecord? item;
  final bool canWrite;
  final VoidCallback onCancel;
  final Future<void> Function(AdminRecord) onSave;
  final VoidCallback? onPreview;
  final bool compact, initialActive;
  final String initialKind;
  final Map<String, String> kinds;
  @override
  State<RewardInlineEditor> createState() => _RewardInlineEditorState();
}

class _RewardInlineEditorState extends State<RewardInlineEditor> {
  final _form = GlobalKey<FormState>();
  final _fields = <String, TextEditingController>{};
  late String _kind, _condition, _frame, _avatar, _tier;
  late bool _active, _once;
  bool _advanced = false;
  bool get _locked => (widget.item?['grantedCount'] as num? ?? 0) > 0;
  @override
  void initState() {
    super.initState();
    final item = widget.item ?? {};
    _kind = item['kind'] as String? ?? widget.initialKind;
    _tier = item['tier'] as String? ?? 'COMMON';
    _condition = item['criteria']?['type'] as String? ?? 'STREAK_DAYS';
    _frame = item['frameStyle'] as String? ?? 'bronze';
    _avatar = item['avatarKey'] as String? ?? 'avatar-01';
    _active =
        item['active'] == true || (widget.initialActive && widget.item == null);
    _once = item['oncePerUser'] != false;
    for (final key in ['name', 'description', 'message', 'icon', 'maxGrants']) {
      _fields[key] = TextEditingController(text: '${item[key] ?? ''}');
      if (key == 'name' || key == 'icon' || key == 'message') {
        _fields[key]!.addListener(() => setState(() {}));
      }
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
    if (!_form.currentState!.validate()) {
      if (widget.compact) setState(() => _advanced = true);
      return;
    }
    await widget.onSave({
      'name': _text('name'),
      'description': _text('description'),
      'icon': _text('icon'),
      'message': _text('message'),
      'kind': _kind,
      'tier': _tier,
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
          widget.kinds,
          (value) => _kind = value,
          locked: _locked,
        ),
        _field('description', 'Mô tả', max: 500),
        _field(
          'message',
          'Lời nhắn chúc mừng',
          max: 160,
          helper: 'Ví dụ: Chúc mừng {ten} đã nhận {phan_thuong}! Dùng thêm {ngay} cho số ngày.',
        ),
        _select('Độ hiếm', _tier, rewardTiers, (value) => _tier = value),
        _field('icon', 'Biểu tượng', max: 100),
        if (_kind == 'BADGE' || _kind == 'TITLE')
          ExpansionTile(
            title: const Text('Chọn huy hiệu'),
            tilePadding: EdgeInsets.zero,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (var i = 1; i <= 24; i++)
                    IconButton(
                      tooltip: 'Huy hiệu $i',
                      style: IconButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: widget.canWrite
                          ? () => _fields['icon']!.text =
                                'badge-${i.toString().padLeft(2, '0')}'
                          : null,
                      icon: RewardVisual(
                        item: {'icon': 'badge-${i.toString().padLeft(2, '0')}'},
                        size: 40,
                      ),
                    ),
                ],
              ),
            ],
          ),
        if (_kind == 'AVATAR_FRAME')
          _select(
            'Kiểu khung',
            _frame,
            rewardFrames,
            (value) => _frame = value,
          ),
        if (_kind == 'AVATAR_FRAME')
          ExpansionTile(
            title: const Text('Bộ sưu tập khung'),
            tilePadding: EdgeInsets.zero,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final frame in rewardFrames.entries)
                    Semantics(
                      selected: _frame == frame.key,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.all(4),
                          minimumSize: const Size(72, 72),
                          side: BorderSide(
                            color: _frame == frame.key
                                ? Theme.of(context).colorScheme.primary
                                : Theme.of(context).colorScheme.outlineVariant,
                          ),
                        ),
                        onPressed: widget.canWrite
                            ? () => setState(() => _frame = frame.key)
                            : null,
                        child: Tooltip(
                          message: frame.value,
                          child: RewardVisual(
                            item: {
                              'kind': 'AVATAR_FRAME',
                              'frameStyle': frame.key,
                            },
                            size: 64,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ),
        if (_kind == 'AVATAR_PICTURE')
          _select('Ảnh đại diện', _avatar, {
            for (var i = 1; i <= 24; i++)
              'avatar-${i.toString().padLeft(2, '0')}': 'Ảnh $i',
          }, (value) => _avatar = value),
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Semantics(
            label: 'Xem trước phần thưởng',
            child: Wrap(
              spacing: 12,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                RewardDefinitionPreview(
                  item: {
                    'kind': _kind,
                    'name': _text('name'),
                    'icon': _text('icon'),
                    'frameStyle': _frame,
                    'avatarKey': _avatar,
                    'tier': _tier,
                  },
                ),
                Text(_text('name').isEmpty ? 'Xem trước' : _text('name')),
                RewardTierChip(tier: _tier),
              ],
            ),
          ),
        ),
        if (_text('message').isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              _text('message')
                  .replaceAll('{ten}', 'Minh')
                  .replaceAll('{phan_thuong}', _text('name'))
                  .replaceAll('{ngay}', _text('threshold')),
            ),
          ),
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
        if (widget.compact)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(
                expanded: _advanced,
                child: TextButton.icon(
                  onPressed: () => setState(() => _advanced = !_advanced),
                  icon: Icon(_advanced ? Icons.expand_less : Icons.expand_more),
                  label: const Text('Nâng cao'),
                ),
              ),
              Offstage(
                offstage: !_advanced,
                child: Column(children: _advancedFields()),
              ),
            ],
          )
        else
          ..._advancedFields(),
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
        if (!widget.compact)
          const Padding(
            padding: EdgeInsets.only(bottom: 12),
            child: Text(
              'Lưu cấu hình để áp dụng mốc và điều kiện tự động cấp. Xem trước dùng cấu hình đã lưu.',
            ),
          ),
      ],
    ),
  );

  List<Widget> _advancedFields() => [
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
  ];
}

class RewardDefinitionPreview extends StatelessWidget {
  const RewardDefinitionPreview({super.key, required this.item});
  final AdminRecord item;
  @override
  Widget build(BuildContext context) => RewardVisual(item: item, size: 56);
}

Future<bool?> showRewardEditorSheet(
  BuildContext context, {
  required AdminRecord? item,
  required bool canWrite,
  required Future<void> Function(AdminRecord) onSave,
  required String editorKey,
  String initialKind = 'BADGE',
  bool initialActive = false,
  Map<String, String> kinds = rewardKinds,
  VoidCallback? onPreview,
}) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (_) => _RewardEditorSheet(
    item: item,
    canWrite: canWrite,
    onSave: onSave,
    editorKey: editorKey,
    initialKind: initialKind,
    initialActive: initialActive,
    kinds: kinds,
    onPreview: onPreview,
  ),
);

class _RewardEditorSheet extends StatefulWidget {
  const _RewardEditorSheet({
    required this.item,
    required this.canWrite,
    required this.onSave,
    required this.editorKey,
    required this.initialKind,
    required this.initialActive,
    required this.kinds,
    this.onPreview,
  });
  final AdminRecord? item;
  final bool canWrite;
  final Future<void> Function(AdminRecord) onSave;
  final String editorKey, initialKind;
  final bool initialActive;
  final Map<String, String> kinds;
  final VoidCallback? onPreview;
  @override
  State<_RewardEditorSheet> createState() => _RewardEditorSheetState();
}

class _RewardEditorSheetState extends State<_RewardEditorSheet> {
  bool saving = false;
  String? error;
  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !saving,
    child: Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (saving) const LinearProgressIndicator(),
              if (error != null)
                Semantics(liveRegion: true, child: Text(error!)),
              RewardInlineEditor(
                key: ValueKey(widget.editorKey),
                item: widget.item,
                compact: true,
                canWrite: widget.canWrite && !saving,
                initialKind: widget.initialKind,
                initialActive: widget.initialActive,
                kinds: widget.kinds,
                onCancel: () {
                  if (!saving) Navigator.pop(context, false);
                },
                onPreview: widget.onPreview,
                onSave: (values) async {
                  if (saving) return;
                  setState(() {
                    saving = true;
                    error = null;
                  });
                  try {
                    await widget.onSave(values);
                    if (context.mounted) Navigator.pop(context, true);
                  } catch (e) {
                    if (mounted) setState(() => error = userError(e));
                  } finally {
                    if (mounted) setState(() => saving = false);
                  }
                },
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
