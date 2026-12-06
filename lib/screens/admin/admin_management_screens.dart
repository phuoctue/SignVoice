import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/api_exception.dart';
import '../../services/api/user_error.dart';
import '../../widgets/ui.dart';
import 'admin_dashboard_screen.dart';
import 'admin_media_preview.dart';
import 'admin_password_dialog.dart';
import 'admin_ui.dart';
import 'dictionary_import_screen.dart';

String adminError(Object error) => error is ApiException
    ? error.code == 'CONTENT_DECISION_CONFLICT'
          ? 'Nội dung đã được xử lý bởi người khác, tải lại'
          : userError(error)
    : userError(error);
String recordId(dynamic value) =>
    value is Map ? '${value['_id']}' : '${value ?? ''}';
const statusLabels = {
  'ACTIVE': 'Hoạt động',
  'SUSPENDED': 'Đã khóa',
  'DELETED': 'Đã xóa',
  'DRAFT': 'Bản nháp',
  'PUBLISHED': 'Đã xuất bản',
  'ARCHIVED': 'Lưu trữ',
  'BEGINNER': 'Cơ bản',
  'INTERMEDIATE': 'Trung bình',
  'ADVANCED': 'Nâng cao',
};

class AdminResourceScreen extends StatefulWidget {
  const AdminResourceScreen({
    super.key,
    required this.resource,
    this.review = false,
  });
  final String resource;
  final bool review;
  @override
  State<AdminResourceScreen> createState() => _AdminResourceScreenState();
}

class _AdminResourceScreenState extends State<AdminResourceScreen> {
  final _search = TextEditingController();
  AdminPageData? _data;
  List<AdminRecord> _roles = [];
  String? _error, _status, _roleFilter;
  Timer? _searchTimer;
  bool _loading = true, _mutating = false;
  int _page = 1;
  int _loadEpoch = 0;
  String get resource => widget.resource;
  AdminWorkspaceService get service => context.read<AdminWorkspaceService>();
  @override
  void initState() {
    super.initState();
    _status = widget.review ? 'DRAFT' : null;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  @override
  void dispose() {
    _searchTimer?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final epoch = ++_loadEpoch;
    final auth = context.read<AuthProvider>(),
        account = context.read<AuthProvider>().accountEpoch;
    if (resource == 'users' && auth.can('roles:read')) {
      unawaited(_loadRoleLabels(epoch, account, auth));
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await service.list(
        resource,
        page: _page,
        search: _search.text.trim(),
        status: _status,
        role: _roleFilter,
      );
      if (mounted && epoch == _loadEpoch && auth.accountEpoch == account) {
        setState(() => _data = result);
      }
    } catch (error) {
      if (mounted && epoch == _loadEpoch) {
        setState(() => _error = adminError(error));
      }
    } finally {
      if (mounted && epoch == _loadEpoch) setState(() => _loading = false);
    }
  }

  Future<void> _loadRoleLabels(
    int epoch,
    int account,
    AuthProvider auth,
  ) async {
    try {
      final roles = await service.roles();
      if (mounted &&
          epoch == _loadEpoch &&
          auth.accountEpoch == account &&
          auth.can('roles:read')) {
        setState(() => _roles = roles);
      }
    } catch (_) {
      // Account rows render immediately; auxiliary role labels can arrive later.
    }
  }

  Future<void> _edit([AdminRecord? record]) =>
      _open(AdminEditorScreen(resource: resource, record: record));

  Future<void> _open(Widget screen) async {
    final account = context.read<AuthProvider>().accountEpoch;
    final changed = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => screen),
    );
    if (changed == true &&
        mounted &&
        context.read<AuthProvider>().accountEpoch == account) {
      _page = 1;
      await _load();
    }
  }

  Future<void> _resetPassword(AdminRecord record) async {
    final epoch = context.read<AuthProvider>().accountEpoch;
    final activeService = service;
    final changed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AdminPasswordDialog(
        userId: recordId(record['_id']),
        name: '${record['email'] ?? record['displayName']}',
        service: activeService,
      ),
    );
    if (changed == true &&
        mounted &&
        context.read<AuthProvider>().accountEpoch == epoch) {
      toast(context, 'Đã đặt lại mật khẩu. Người dùng cần đăng nhập lại.');
    }
  }

  Future<void> _delete(AdminRecord record) async {
    final account = context.read<AuthProvider>().accountEpoch;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(
          resource == 'sessions' ? 'Thu hồi phiên?' : 'Xóa ${_title(record)}?',
        ),
        content: Text(
          resource == 'users'
              ? 'Tài khoản sẽ bị vô hiệu hóa và các phiên đăng nhập bị thu hồi.'
              : resource == 'sessions'
              ? 'Thiết bị sẽ phải đăng nhập lại.'
              : 'Thao tác này sẽ xóa dữ liệu đã chọn.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(resource == 'sessions' ? 'Thu hồi' : 'Xóa'),
          ),
        ],
      ),
    );
    if (confirmed != true ||
        !mounted ||
        context.read<AuthProvider>().accountEpoch != account) {
      return;
    }
    setState(() => _mutating = true);
    try {
      await service.delete(resource, recordId(record['_id']));
      if (mounted) {
        _page = 1;
        await _load();
      }
    } catch (error) {
      if (mounted) {
        toast(context, adminError(error));
      }
    } finally {
      if (mounted) setState(() => _mutating = false);
    }
  }

  String _title(AdminRecord record) => switch (resource) {
    'users' => '${record['displayName']}',
    'dictionary' => '${record['word']}',
    'sessions' =>
      record['userId'] is Map
          ? '${record['userId']['displayName']}'
          : 'Phiên đăng nhập',
    _ => '${record['name']}',
  };
  Widget _recordBadge(String label) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      borderRadius: BorderRadius.circular(8),
    ),
    child: Text(
      label,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: Theme.of(context).textTheme.labelSmall,
    ),
  );

  String _roleLabel(AdminRecord record) {
    final id = recordId(record['customRoleId']);
    for (final role in _roles) {
      if (recordId(role['_id']) == id) return '${role['name']}';
    }
    return id.isNotEmpty
        ? 'Vai trò tùy chỉnh'
        : const {
                'USER': 'Người dùng',
                'STAFF': 'Nhân viên',
                'ADMIN': 'Quản trị viên',
              }[record['role']] ??
              '${record['role']}';
  }

  String _subtitle(AdminRecord record) => switch (resource) {
    'users' =>
      '${record['email'] ?? 'Tài khoản dùng thử'}\n${_roleLabel(record)} · ${statusLabels[record['status']] ?? record['status']}',
    'roles' =>
      '${record['key']} · ${(record['permissions'] as List? ?? []).length} quyền${record['system'] == true ? ' · Hệ thống' : ''}\n${record['description'] ?? ''}',
    'dictionary' =>
      '${record['categoryId'] is Map ? record['categoryId']['name'] : 'Danh mục'}${record['status'] == 'PUBLISHED' ? '' : ' · ${statusLabels[record['status']] ?? record['status']}'}\n${record['definition']}',
    'categories' =>
      '${record['slug']} · ${statusLabels[record['status']] ?? record['status']}\n${record['wordCount'] ?? 0} mục đã xuất bản${recordId(record['parentId']).isEmpty ? '' : ' · Có danh mục cha'}',
    'sessions' =>
      '${record['userId'] is Map ? record['userId']['email'] ?? '' : ''}\n${record['sessionType']} · ${record['deviceInfo'] ?? 'Thiết bị'}',
    _ => '',
  };
  bool _canAct(AdminRecord record, AuthProvider auth) =>
      auth.can('$resource:write') &&
      record['system'] != true &&
      !(resource == 'dictionary' &&
          record['status'] == 'PUBLISHED' &&
          !auth.can('content:publish'));
  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>(),
        canWrite = context.watch<AuthProvider>().can('$resource:write');
    final module = adminModules[resource]!;
    final filters = resource == 'dictionary'
        ? ['DRAFT', 'PUBLISHED', 'ARCHIVED']
        : resource == 'users'
        ? ['ACTIVE', 'SUSPENDED', 'DELETED']
        : <String>[];
    return AppPage(
      title: widget.review ? 'Duyệt nội dung' : module.title,
      tabIndex: 4,
      scroll: false,
      actions: [
        IconButton(
          key: const ValueKey('admin-refresh'),
          tooltip: 'Làm mới',
          onPressed: _loading || _mutating ? null : _load,
          icon: const Icon(Icons.refresh),
        ),
        if (canWrite && resource == 'dictionary' && !widget.review)
          IconButton(
            tooltip: 'Nhập từ file',
            onPressed: _loading || _mutating
                ? null
                : () => _open(
                    DictionaryImportScreen(
                      loadedItems: _data?.items ?? const [],
                    ),
                  ),
            icon: const Icon(Icons.upload_file_outlined),
          ),
        if (canWrite && resource != 'sessions')
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              padding: const EdgeInsets.symmetric(horizontal: 8),
            ),
            onPressed: _mutating ? null : () => _edit(),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 112),
              child: Text(
                resource == 'dictionary' ? 'Thêm mục từ' : 'Thêm mới',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
      ],
      padding: EdgeInsets.zero,
      child: RefreshIndicator(
        onRefresh: () async {
          if (!_mutating) await _load();
        },
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Text(
              _data == null && _loading
                  ? 'Đang tải…'
                  : '${_data?.total ?? 0} ${resource == 'sessions' ? 'phiên' : 'mục'}',
              style: Theme.of(context).textTheme.titleSmall,
            ),
            const SizedBox(height: 8),
            if (resource == 'users' || resource == 'dictionary') ...[
              TextField(
                controller: _search,
                maxLength: 100,
                textInputAction: TextInputAction.search,
                onChanged: (_) {
                  _searchTimer?.cancel();
                  _searchTimer = Timer(const Duration(milliseconds: 300), () {
                    if (mounted && !_mutating) {
                      _page = 1;
                      _load();
                    }
                  });
                },
                decoration: InputDecoration(
                  labelText: resource == 'users'
                      ? 'Tìm tên hoặc email'
                      : 'Tìm mục từ',
                  isDense: true,
                  counterText: '',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: IconButton(
                    tooltip: 'Tìm kiếm',
                    onPressed: _mutating
                        ? null
                        : () {
                            _page = 1;
                            _load();
                          },
                    icon: const Icon(Icons.arrow_forward),
                  ),
                ),
                onSubmitted: (_) {
                  if (!_mutating) {
                    _page = 1;
                    _load();
                  }
                },
              ),
              const SizedBox(height: 12),
              LayoutBuilder(
                builder: (context, box) {
                  final wideText =
                      MediaQuery.textScalerOf(context).scale(1) > 1.4;
                  final statusFilter = AdminSelectField(
                    label: 'Trạng thái',
                    compact: true,
                    value: _status ?? '',
                    options: {
                      '': 'Tất cả',
                      for (final value in filters) value: statusLabels[value]!,
                    },
                    onChanged: _mutating
                        ? null
                        : (value) {
                            setState(
                              () => _status = value.isEmpty ? null : value,
                            );
                            _page = 1;
                            _load();
                          },
                  );
                  final roleFilter = resource == 'users'
                      ? AdminSelectField(
                          label: 'Vai trò',
                          compact: true,
                          value: _roleFilter ?? '',
                          options: {
                            '': 'Tất cả vai trò',
                            'USER': 'Người dùng',
                            'STAFF': 'Nhân viên',
                            'ADMIN': 'Quản trị viên',
                            for (final role in _roles.where(
                              (row) => row['system'] != true,
                            ))
                              'custom:${recordId(role['_id'])}':
                                  '${role['name']}',
                          },
                          onChanged: _mutating
                              ? null
                              : (value) {
                                  setState(
                                    () => _roleFilter = value.isEmpty
                                        ? null
                                        : value,
                                  );
                                  _page = 1;
                                  _load();
                                },
                        )
                      : null;
                  if (roleFilter == null) return statusFilter;
                  return wideText
                      ? Column(
                          children: [
                            statusFilter,
                            const SizedBox(height: 12),
                            roleFilter,
                          ],
                        )
                      : Row(
                          children: [
                            Expanded(child: statusFilter),
                            const SizedBox(width: 8),
                            Expanded(child: roleFilter),
                          ],
                        );
                },
              ),
              const SizedBox(height: 12),
            ],
            if (_loading || _mutating)
              const Padding(
                padding: EdgeInsets.only(bottom: 16),
                child: LinearProgressIndicator(),
              ),
            if (_error != null) ...[
              Notice(_error!),
              TextButton(onPressed: _load, child: const Text('Thử lại')),
              const SizedBox(height: 16),
            ],
            if (!_loading &&
                _error == null &&
                (_data?.items.isEmpty ?? false)) ...[
              EmptyView(
                title:
                    _status != null ||
                        _roleFilter != null ||
                        _search.text.trim().isNotEmpty
                    ? 'Không tìm thấy kết quả'
                    : 'Chưa có dữ liệu.',
                description:
                    _status != null ||
                        _roleFilter != null ||
                        _search.text.trim().isNotEmpty
                    ? 'Thử đổi từ khóa hoặc trạng thái đã chọn.'
                    : 'Các mục sẽ xuất hiện ở đây khi được tạo.',
                icon: module.icon,
              ),
              if (_status != null ||
                  _roleFilter != null ||
                  _search.text.trim().isNotEmpty)
                OutlinedButton.icon(
                  onPressed: () {
                    _search.clear();
                    setState(() {
                      _status = null;
                      _roleFilter = null;
                    });
                    _page = 1;
                    _load();
                  },
                  icon: const Icon(Icons.filter_alt_off_outlined),
                  label: const Text('Xóa bộ lọc'),
                ),
            ],
            for (final record in _data?.items ?? <AdminRecord>[])
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.fromLTRB(14, 6, 6, 6),
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: resource == 'users'
                        ? CircleAvatar(
                            radius: 18,
                            child: Text(
                              _title(record).trim().isEmpty
                                  ? '?'
                                  : _title(record)
                                        .trim()
                                        .split(RegExp(r'\s+'))
                                        .take(2)
                                        .map(
                                          (part) => part.characters.first
                                              .toUpperCase(),
                                        )
                                        .join(),
                            ),
                          )
                        : null,
                    title: Text(
                      _title(record),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: resource == 'users' || resource == 'dictionary'
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                resource == 'users'
                                    ? '${record['email'] ?? 'Tài khoản dùng thử'}'
                                    : '${record['categoryId'] is Map ? record['categoryId']['name'] : 'Danh mục'} · ${record['definition'] ?? ''}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              const SizedBox(height: 4),
                              Wrap(
                                spacing: 4,
                                runSpacing: 4,
                                children: [
                                  if (resource == 'users')
                                    _recordBadge(_roleLabel(record)),
                                  _recordBadge(
                                    statusLabels[record['status']] ??
                                        '${record['status'] ?? ''}',
                                  ),
                                ],
                              ),
                            ],
                          )
                        : Text(
                            _subtitle(record),
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                          ),
                    onTap: resource == 'roles'
                        ? () => showDialog<void>(
                            context: context,
                            builder: (context) => AlertDialog(
                              title: Text(_title(record)),
                              content: SizedBox(
                                width: 440,
                                child: SingleChildScrollView(
                                  child: AdminPermissionPicker(
                                    selected:
                                        (record['permissions'] as List? ?? [])
                                            .cast<String>()
                                            .toSet(),
                                    allowed: const {},
                                    onChanged: null,
                                  ),
                                ),
                              ),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(context),
                                  child: const Text('Đóng'),
                                ),
                              ],
                            ),
                          )
                        : null,
                    trailing: !_canAct(record, auth)
                        ? null
                        : resource == 'dictionary' || resource == 'categories'
                        ? Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                tooltip: 'Sửa',
                                iconSize: 20,
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                onPressed: _mutating
                                    ? null
                                    : () => _edit(record),
                                icon: const Icon(Icons.edit_outlined),
                              ),
                              IconButton(
                                tooltip: 'Xóa',
                                iconSize: 20,
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                color: Theme.of(context).colorScheme.error,
                                onPressed: _mutating
                                    ? null
                                    : () => _delete(record),
                                icon: const Icon(Icons.delete_outline),
                              ),
                            ],
                          )
                        : PopupMenuButton<String>(
                            enabled: !_mutating,
                            tooltip: 'Thao tác',
                            onSelected: (value) {
                              if (value == 'edit') {
                                _edit(record);
                              } else if (value == 'password') {
                                _resetPassword(record);
                              } else {
                                _delete(record);
                              }
                            },
                            itemBuilder: (_) => [
                              if (resource == 'users' &&
                                  record['accountType'] == 'LOCAL' &&
                                  record['isGuest'] != true &&
                                  record['status'] != 'DELETED' &&
                                  recordId(record['_id']) != auth.user?.id)
                                const PopupMenuItem(
                                  value: 'password',
                                  child: Text('Đặt lại mật khẩu'),
                                ),
                              if (resource != 'sessions')
                                const PopupMenuItem(
                                  value: 'edit',
                                  child: Text('Chỉnh sửa'),
                                ),
                              if (!(resource == 'users' &&
                                  recordId(record['_id']) == auth.user?.id))
                                PopupMenuItem(
                                  value: 'delete',
                                  child: Text(
                                    resource == 'sessions'
                                        ? 'Thu hồi phiên'
                                        : 'Xóa',
                                  ),
                                ),
                            ],
                          ),
                  ),
                ),
              ),
            if ((_data?.pages ?? 0) > 1)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    IconButton(
                      tooltip: 'Trang trước',
                      onPressed: _page > 1 && !_loading && !_mutating
                          ? () {
                              _page--;
                              _load();
                            }
                          : null,
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Flexible(
                      child: Text(
                        '$_page / ${_data!.pages}',
                        textAlign: TextAlign.center,
                      ),
                    ),
                    IconButton(
                      tooltip: 'Trang sau',
                      onPressed: _page < _data!.pages && !_loading && !_mutating
                          ? () {
                              _page++;
                              _load();
                            }
                          : null,
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class AdminEditorScreen extends StatefulWidget {
  const AdminEditorScreen({super.key, required this.resource, this.record});
  final String resource;
  final AdminRecord? record;
  @override
  State<AdminEditorScreen> createState() => _AdminEditorScreenState();
}

class _AdminEditorScreenState extends State<AdminEditorScreen> {
  var _form = GlobalKey<FormState>();
  final _wordFocus = FocusNode();
  final Map<String, TextEditingController> _fields = {};
  List<AdminRecord> _options = [];
  late Set<String> _permissions;
  late String _status, _difficulty, _role, _category, _parent;
  bool _loading = false, _saving = false, _optionsReady = false;
  String? _failedVideoUrl, _validatedVideoUrl;
  String _currentVideoUrl = '';
  int _videoGeneration = 0;
  bool get _videoFailed => resource == 'dictionary' &&
      (_validatedVideoUrl == null || _validatedVideoUrl != _fields['videoUrl']?.text.trim() || _failedVideoUrl != null);

  void _videoChanged() {
    final url = _fields['videoUrl']!.text.trim();
    if (url == _currentVideoUrl) return;
    setState(() {
      _currentVideoUrl = url;
      _videoGeneration++;
      _validatedVideoUrl = _failedVideoUrl = null;
    });
  }
  bool _continuing = false, _savedAny = false;
  bool _showPassword = false;
  late int _accountEpoch;
  late String? _accountId;
  bool get _sameAccount =>
      mounted &&
      context.read<AuthProvider>().accountEpoch == _accountEpoch &&
      context.read<AuthProvider>().user?.id == _accountId;
  String? _error;
  AdminRecord get record => widget.record ?? {};
  bool get editing => widget.record != null;
  String get resource => widget.resource;
  bool get ownAccount =>
      resource == 'users' &&
      recordId(record['_id']) == context.read<AuthProvider>().user?.id;
  @override
  void initState() {
    super.initState();
    _accountEpoch = context.read<AuthProvider>().accountEpoch;
    _accountId = context.read<AuthProvider>().user?.id;
    _optionsReady = !['users', 'dictionary', 'categories'].contains(resource);
    for (final key in [
      'name',
      'key',
      'description',
      'email',
      'displayName',
      'password',
      'word',
      'definition',
      'videoUrl',
      'thumbnailUrl',
      'usageExample',
      'instructionText',
      'learningGoal',
      'socialUse',
      'slug',
      'sortOrder',
    ]) {
      _fields[key] = TextEditingController(
        text: '${record[key] ?? (key == 'sortOrder' ? 0 : '')}',
      );
    }
    _fields['tags'] = TextEditingController(
      text: (record['tags'] as List? ?? []).join(', '),
    );
    _currentVideoUrl = _fields['videoUrl']!.text.trim();
    _fields['videoUrl']!.addListener(_videoChanged);
    _permissions = Set<String>.from(record['permissions'] as List? ?? []);
    _status =
        '${record['status'] ?? (resource == 'dictionary' ? (context.read<AuthProvider>().can('content:publish') ? 'PUBLISHED' : 'DRAFT') : 'ACTIVE')}';
    _difficulty = '${record['difficulty'] ?? 'BEGINNER'}';
    _role = recordId(record['customRoleId']).isNotEmpty
        ? recordId(record['customRoleId'])
        : '${record['role'] ?? 'USER'}';
    _category = recordId(record['categoryId']);
    _parent = recordId(record['parentId']);
    if (['users', 'dictionary', 'categories'].contains(resource)) {
      _loading = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _loadOptions();
      });
    }
  }

  @override
  void dispose() {
    _wordFocus.dispose();
    for (final controller in _fields.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _loadOptions() async {
    setState(() {
      _loading = true;
      _optionsReady = false;
      _error = null;
    });
    try {
      final service = context.read<AdminWorkspaceService>();
      final options = resource == 'users'
          ? await service.roleOptions()
          : resource == 'categories'
          ? await service.categories()
          : await service.activeCategories();
      if (_sameAccount) {
        setState(() {
          _optionsReady = true;
          _options = options;
          final id = resource == 'users' ? _role : _category;
          if (id.isNotEmpty &&
              !options.any((option) => recordId(option['_id']) == id)) {
            _options.add({
              '_id': id,
              'name': resource == 'users'
                  ? 'Role hiện tại'
                  : (record['categoryId'] is Map
                        ? record['categoryId']['name']
                        : 'Danh mục hiện tại'),
            });
          }
          if (_category.isEmpty &&
              resource == 'dictionary' &&
              options.isNotEmpty) {
            _category = recordId(options.first['_id']);
          }
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = adminError(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String text(String key) => _fields[key]!.text.trim();
  Widget field(
    String key,
    String label, {
    int min = 0,
    int max = 500,
    int lines = 1,
    bool email = false,
    bool url = false,
    bool password = false,
    String? hint,
    FocusNode? focus,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: TextFormField(
      key: ValueKey('admin-field-$key'),
      controller: _fields[key],
      focusNode: focus,
      autovalidateMode: AutovalidateMode.onUserInteraction,
      enabled: !_saving,
      obscureText: password && !_showPassword,
      minLines: lines > 1 ? 2 : 1,
      maxLines: lines,
      maxLength: max,
      keyboardType: email
          ? TextInputType.emailAddress
          : url
          ? TextInputType.url
          : key == 'sortOrder'
          ? TextInputType.number
          : lines > 1
          ? TextInputType.multiline
          : TextInputType.text,
      textInputAction: lines > 1
          ? TextInputAction.newline
          : TextInputAction.next,
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        counterText: '',
        alignLabelWithHint: lines > 1,
        floatingLabelBehavior: FloatingLabelBehavior.always,
        suffixIcon: password
            ? IconButton(
                tooltip: _showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu',
                onPressed: _saving
                    ? null
                    : () => setState(() => _showPassword = !_showPassword),
                icon: Icon(
                  _showPassword
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                ),
              )
            : null,
      ),
      validator: (value) {
        final input = (value ?? '').trim();
        if (input.length < min) return 'Cần ít nhất $min ký tự.';
        if (input.length > max) return 'Tối đa $max ký tự.';
        if (email && !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(input)) {
          return 'Email không hợp lệ.';
        }
        if (url &&
            input.isNotEmpty &&
            adminPreviewUrl(input) == null) {
          return 'Nhập URL http hoặc https hợp lệ.';
        }
        if (password &&
            (!RegExp('[a-zA-Z]').hasMatch(input) ||
                !RegExp('[0-9]').hasMatch(input))) {
          return 'Mật khẩu cần có chữ và số.';
        }
        if (key == 'key' &&
            (!RegExp(r'^[A-Z][A-Z0-9_]{1,39}$').hasMatch(input.toUpperCase()) ||
                ['USER', 'STAFF', 'ADMIN'].contains(input.toUpperCase()))) {
          return 'Mã role gồm chữ, số, dấu _; không dùng USER/STAFF/ADMIN.';
        }
        if (key == 'slug' && !RegExp(r'^[a-z0-9-]+$').hasMatch(input)) {
          return 'Dùng chữ thường, số và dấu -.';
        }
        if (key == 'sortOrder' &&
            ((int.tryParse(input) ?? -1) < 0 ||
                (int.tryParse(input) ?? 10001) > 10000)) {
          return 'Nhập số nguyên từ 0 đến 10000.';
        }
        return null;
      },
    ),
  );
  Widget dropdown(
    String label,
    String value,
    List<String> options,
    ValueChanged<String> change, {
    bool enabled = true,
    bool spaced = true,
  }) => Padding(
    padding: EdgeInsets.only(bottom: spaced ? 12 : 0),
    child: AdminSelectField(
      value: value,
      label: label,
      options: {
        for (final option in options) option: statusLabels[option] ?? option,
      },
      onChanged: _saving || !enabled
          ? null
          : (value) => setState(() => change(value)),
    ),
  );
  Widget optionDropdown(
    String label,
    String value,
    ValueChanged<String> change, {
    bool enabled = true,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: AdminSelectField(
      value: _options.any((item) => recordId(item['_id']) == value)
          ? value
          : null,
      label: label,
      searchable: resource == 'dictionary',
      options: {
        for (final option in _options)
          recordId(option['_id']): '${option['name']}',
      },
      onChanged: _saving || !enabled
          ? null
          : (value) => setState(() => change(value)),
      validator: (value) =>
          value == null || value.isEmpty ? 'Vui lòng chọn $label.' : null,
    ),
  );
  Future<void> _save({bool addMore = false}) async {
    if (_saving || !_sameAccount || !_optionsReady || _videoFailed) {
      return;
    }
    final invalid = _form.currentState!.validateGranularly();
    if (invalid.isNotEmpty) {
      await WidgetsBinding.instance.endOfFrame;
      if (mounted && invalid.first.mounted) {
        await Scrollable.ensureVisible(
          invalid.first.context,
          alignment: .2,
          duration: MediaQuery.disableAnimationsOf(context)
              ? Duration.zero
              : const Duration(milliseconds: 180),
        );
      }
      return;
    }
    final AdminRecord body;
    switch (resource) {
      case 'roles':
        body = {
          'name': text('name'),
          'key': text('key').toUpperCase(),
          'description': text('description'),
          'permissions': _permissions.toList(),
        };
      case 'users':
        body = {
          if (record['isGuest'] != true) 'email': text('email').toLowerCase(),
          'displayName': text('displayName'),
          if (!editing) 'password': _fields['password']!.text,
          if (editing && !ownAccount) 'status': _status,
        };
        final oldRole = recordId(record['customRoleId']).isNotEmpty
            ? recordId(record['customRoleId'])
            : '${record['role']}';
        if (!ownAccount && (!editing || _role != oldRole)) {
          if (['USER', 'STAFF', 'ADMIN'].contains(_role)) {
            body['role'] = _role;
          } else {
            body['customRoleId'] = _role;
          }
        }
      case 'dictionary':
        body = {
          'word': text('word'),
          'definition': text('definition'),
          'videoUrl': text('videoUrl'),
          'thumbnailUrl': text('thumbnailUrl'),
          'categoryId': _category,
          'difficulty': _difficulty,
          'status': _status,
          'tags': text('tags')
              .split(',')
              .map((tag) => tag.trim())
              .where((tag) => tag.isNotEmpty)
              .toList(),
          'usageExample': text('usageExample'),
          'instructionText': text('instructionText'),
          'learningGoal': text('learningGoal'),
          'socialUse': text('socialUse'),
        };
      case 'categories':
        body = {
          'parentId': _parent.isEmpty ? null : _parent,
          'name': text('name'),
          'slug': text('slug'),
          'description': text('description'),
          'sortOrder': int.parse(text('sortOrder')),
          'status': _status,
        };
      default:
        return;
    }
    setState(() {
      _saving = true;
      _continuing = addMore;
      _error = null;
    });
    try {
      await context.read<AdminWorkspaceService>().save(
        resource,
        body,
        id: editing ? recordId(record['_id']) : null,
      );
      if (!_sameAccount) return;
      if (resource == 'roles' &&
          mounted &&
          context.read<AuthProvider>().user?.customRoleId ==
              recordId(record['_id'])) {
        await context.read<AuthProvider>().refreshUser();
      }
      if (!mounted) return;
      if (addMore && resource == 'dictionary' && !editing) {
        // Keep category, difficulty and status; clear the rest for the next word.
        for (final key in const [
          'word',
          'definition',
          'videoUrl',
          'thumbnailUrl',
          'usageExample',
          'instructionText',
          'learningGoal',
          'socialUse',
          'tags',
        ]) {
          _fields[key]!.clear();
        }
        setState(() {
          _savedAny = true;
          _form = GlobalKey<FormState>();
        });
        toast(context, 'Đã lưu mục từ mới. Tiếp tục nhập từ tiếp theo.');
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _wordFocus.requestFocus();
        });
      } else {
        Navigator.pop(context, true);
      }
    } catch (error) {
      if (mounted) setState(() => _error = adminError(error));
    } finally {
      if (mounted) {
        setState(() {
          _saving = false;
          _continuing = false;
        });
      }
    }
  }

  /// Sticky bottom bar of the dictionary editor: one wide primary action and
  /// two quieter ones. The quiet row hides while the keyboard is open.
  Widget _dictionaryFooter(bool canSave) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    final narrow = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final cancel = AppButton(
      'Hủy',
      compact: true,
      outlined: true,
      onPressed: _saving ? null : () => Navigator.pop(context, _savedAny),
    );
    final more = editing
        ? null
        : AppButton(
            'Lưu và thêm từ khác',
            compact: true,
            secondary: true,
            busy: _continuing,
            onPressed: canSave ? () => _save(addMore: true) : null,
          );
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppButton(
          editing ? 'Lưu thay đổi' : 'Tạo mới',
          icon: Icons.save_outlined,
          busy: _saving && !_continuing,
          onPressed: canSave ? _save : null,
        ),
        if (!keyboard) ...[
          const SizedBox(height: 8),
          if (narrow) ...[
            ?more,
            if (more != null) const SizedBox(height: 8),
            cancel,
          ] else
            Row(
              children: [
                Expanded(child: cancel),
                if (more != null) ...[
                  const SizedBox(width: 8),
                  Expanded(flex: 2, child: more),
                ],
              ],
            ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final videoGeneration = _videoGeneration;
    final canSave = !_videoFailed &&
        !_saving &&
        _optionsReady &&
        _sameAccount &&
        auth.can('$resource:write');
    final inlineAction =
        isDesktopLayout(context) &&
        const {'users', 'categories'}.contains(resource);
    final submit = AppButton(
      editing ? 'Lưu thay đổi' : 'Tạo mới',
      icon: Icons.save_outlined,
      busy: _saving,
      onPressed: canSave ? _save : null,
    );
    return PopScope(
      canPop: !_saving && !_savedAny,
      onPopInvokedWithResult: (didPop, _) {
        // After "save and add another" the list still needs a reload.
        if (!didPop && !_saving && _savedAny) Navigator.pop(context, true);
      },
      child: AppPage(
        title:
            '${editing ? 'Chỉnh sửa' : 'Thêm'} ${adminModules[resource]!.title.toLowerCase()}',
        showBack: !_saving,
        contentMaxWidth: 1040,
        footerInBody: true,
        footer: inlineAction
            ? null
            : resource == 'dictionary'
            ? _dictionaryFooter(canSave)
            : AppButton(
                'Lưu thay đổi',
                icon: Icons.save_outlined,
                busy: _saving,
                onPressed: canSave ? _save : null,
              ),
        child: Form(
          key: _form,
          child: AdminEditorLayout(
            resource: resource,
            action: inlineAction
                ? Wrap(
                    spacing: 12,
                    alignment: WrapAlignment.end,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      TextButton(
                        onPressed: _saving
                            ? null
                            : () => Navigator.pop(context),
                        child: const Text('Hủy'),
                      ),
                      SizedBox(width: 260, child: submit),
                    ],
                  )
                : null,
            children: [
              if (_loading) ...[
                const LinearProgressIndicator(),
                const SizedBox(height: 16),
              ],
              if (_error != null) ...[
                Notice(_error!),
                const SizedBox(height: 12),
                if (!_optionsReady)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: OutlinedButton.icon(
                      onPressed: _loading ? null : _loadOptions,
                      icon: const Icon(Icons.refresh),
                      label: const Text('Tải lại lựa chọn'),
                    ),
                  ),
              ],
              if (resource == 'roles') ...[
                AdminSection(
                  title: 'Thông tin vai trò',
                  icon: Icons.admin_panel_settings_outlined,
                  children: [
                    field('name', 'Tên role', min: 2, max: 50),
                    field(
                      'key',
                      'Mã role',
                      min: 2,
                      max: 40,
                      hint: 'VD: CONTENT_EDITOR',
                    ),
                    field('description', 'Mô tả', lines: 3),
                  ],
                ),
                AdminPermissionPicker(
                  selected: _permissions,
                  allowed: adminPermissionLabels.keys.where(auth.can).toSet(),
                  onChanged: _saving
                      ? null
                      : (next) => setState(() => _permissions = next),
                ),
              ],
              if (resource == 'users') ...[
                AdminSection(
                  title: 'Thông tin tài khoản',
                  icon: Icons.person_outline,
                  children: [
                    field('displayName', 'Tên hiển thị', min: 2, max: 50),
                    if (record['isGuest'] != true)
                      field('email', 'Email', min: 1, max: 254, email: true),
                  ],
                ),
                if (!editing)
                  AdminSection(
                    title: 'Mật khẩu',
                    icon: Icons.lock_outline,
                    description: 'Dùng 8–128 ký tự, gồm chữ cái và số.',
                    children: [
                      field(
                        'password',
                        'Mật khẩu ban đầu',
                        min: 8,
                        max: 128,
                        password: true,
                      ),
                    ],
                  ),
                AdminSection(
                  title: 'Vai trò và trạng thái',
                  icon: Icons.manage_accounts_outlined,
                  children: [
                    optionDropdown(
                      'Role',
                      _role,
                      (value) => _role = value,
                      enabled:
                          _optionsReady &&
                          !ownAccount &&
                          record['isGuest'] != true,
                    ),
                    if (editing)
                      dropdown(
                        'Trạng thái',
                        _status,
                        ['ACTIVE', 'SUSPENDED', 'DELETED'],
                        (value) => _status = value,
                        enabled: !ownAccount,
                      ),
                    if (ownAccount)
                      const Text(
                        'Tài khoản đang dùng giữ nguyên role và trạng thái.',
                      ),
                  ],
                ),
              ],
              if (resource == 'dictionary') ...[
                AdminSection(
                  compact: true,
                  title: 'Nội dung ký hiệu',
                  icon: Icons.menu_book_outlined,
                  children: [
                    field(
                      'word',
                      'Từ / cụm từ',
                      min: 1,
                      max: 200,
                      hint: 'VD: xin chào',
                      focus: _wordFocus,
                    ),
                    field(
                      'definition',
                      'Định nghĩa',
                      min: 5,
                      max: 2000,
                      lines: 3,
                      hint: 'Tối thiểu 5 ký tự',
                    ),
                  ],
                ),
                AdminSection(
                  compact: true,
                  title: 'Video & ảnh minh họa',
                  icon: Icons.perm_media_outlined,
                  children: [
                    AdminMediaPreview(
                      key: ValueKey('video-$_videoGeneration'),
                      video: _fields['videoUrl']!,
                      thumbnail: _fields['thumbnailUrl']!,
                      onVideoError: (url, failed) {
                        if (!mounted || videoGeneration != _videoGeneration || url != _currentVideoUrl) {
                          return;
                        }
                        setState(() {
                          _failedVideoUrl = failed ? url : null;
                          _validatedVideoUrl = failed ? null : url;
                        });
                      },
                    ),
                    field(
                      'videoUrl',
                      'URL video ký hiệu',
                      min: 1,
                      max: 2000,
                      url: true,
                      hint: 'https://...',
                    ),
                    field(
                      'thumbnailUrl',
                      'URL ảnh minh họa',
                      max: 2000,
                      url: true,
                      hint: 'Không bắt buộc',
                    ),
                  ],
                ),
                AdminSection(
                  compact: true,
                  title: 'Phân loại & trạng thái',
                  icon: Icons.category_outlined,
                  children: [
                    if (_optionsReady && _options.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 12),
                        child: Text(
                          'Hãy tạo danh mục đang hoạt động trước khi thêm mục từ.',
                        ),
                      ),
                    optionDropdown(
                      'Danh mục',
                      _category,
                      (value) => _category = value,
                      enabled: _optionsReady,
                    ),
                    LayoutBuilder(
                      builder: (context, box) {
                        final difficulty = dropdown(
                          'Độ khó',
                          _difficulty,
                          ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'],
                          (value) => _difficulty = value,
                          spaced: false,
                        );
                        final status = dropdown(
                          'Trạng thái',
                          _status,
                          [
                            'DRAFT',
                            if (auth.can('content:publish')) 'PUBLISHED',
                            if (editing || auth.can('content:publish')) 'ARCHIVED',
                          ],
                          (value) => _status = value,
                          spaced: false,
                        );
                        return box.maxWidth >= 340 &&
                                MediaQuery.textScalerOf(context).scale(1) <= 1.3
                            ? Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(child: difficulty),
                                  const SizedBox(width: 10),
                                  Expanded(child: status),
                                ],
                              )
                            : Column(
                                children: [
                                  difficulty,
                                  const SizedBox(height: 12),
                                  status,
                                ],
                              );
                      },
                    ),
                    const SizedBox(height: 8),
                    Text(
                      auth.can('content:publish')
                          ? 'Mục Đã xuất bản hiển thị ngay trong từ điển công khai.'
                          : 'Bạn chỉ có quyền lưu bản nháp. Nội dung cần người có quyền kiểm duyệt duyệt trước khi xuất bản.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
                AdminSection(
                  compact: true,
                  title: 'Ví dụ & từ khóa',
                  icon: Icons.notes_outlined,
                  children: [
                    field(
                      'instructionText',
                      'Hướng dẫn thực hiện',
                      max: 2000,
                      lines: 3,
                    ),
                    field(
                      'learningGoal',
                      'Mục tiêu học tập',
                      max: 2000,
                      lines: 3,
                    ),
                    field(
                      'socialUse',
                      'Tình huống sử dụng xã hội',
                      max: 2000,
                      lines: 3,
                    ),
                    field('usageExample', 'Ví dụ sử dụng', max: 1000, lines: 2),
                    field(
                      'tags',
                      'Từ khóa',
                      max: 1000,
                      hint: 'Cách nhau bằng dấu phẩy',
                    ),
                  ],
                ),
              ],
              if (resource == 'categories') ...[
                AdminSection(
                  title: 'Thông tin danh mục',
                  icon: Icons.folder_outlined,
                  children: [
                    field('name', 'Tên danh mục', min: 2, max: 50),
                    field(
                      'slug',
                      'Slug',
                      min: 1,
                      max: 80,
                      hint: 'VD: giao-tiep',
                    ),
                    field('description', 'Mô tả', lines: 3),
                    AdminSelectField(
                      label: 'Danh mục cha',
                      value: _parent,
                      options: {
                        '': 'Không có danh mục cha',
                        for (final option in _options)
                          if (recordId(option['_id']) !=
                              recordId(record['_id']))
                            recordId(option['_id']): '${option['name']}',
                      },
                      onChanged: _saving || !_optionsReady
                          ? null
                          : (value) => setState(() => _parent = value),
                    ),
                  ],
                ),
                AdminSection(
                  title: 'Sắp xếp và hiển thị',
                  icon: Icons.sort,
                  children: [
                    field('sortOrder', 'Thứ tự hiển thị', min: 1, max: 5),
                    dropdown('Trạng thái', _status, [
                      'ACTIVE',
                      'ARCHIVED',
                    ], (value) => _status = value),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
