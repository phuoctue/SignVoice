import '../../core/navigation.dart';
import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../widgets/ui.dart';
import '../../services/api/user_error.dart';
import '../../widgets/load_error_notice.dart';
import 'scoring_reports_section.dart';
import 'content_reports_section.dart';

class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({super.key});
  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  AdminRecord? _stats;
  String? _error;
  bool _loading = true;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final auth = context.read<AuthProvider>(),
          epoch = context.read<AuthProvider>().accountEpoch;
      final service = context.read<AdminWorkspaceService>();
      await auth.refreshUser();
      if (!mounted || auth.accountEpoch != epoch || !auth.isStaff) return;
      final stats = await service.stats(staff: !auth.isAdmin);
      if (mounted && auth.accountEpoch == epoch && auth.isStaff) {
        setState(() => _stats = stats);
      }
    } catch (failure) {
      if (mounted) {
        setState(() => _error = userError(failure));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    return AppPage(
      title: 'Quản trị',
      showBack: false,
      tabIndex: 5,
      scroll: false,
      actions: [
        IconButton(
          tooltip: 'Làm mới',
          onPressed: _loading ? null : _load,
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Text(
              auth.isAdmin
                  ? 'Quản lý hệ thống và nội dung'
                  : 'Quản lý từ điển, danh mục và duyệt nội dung',
            ),
            const SizedBox(height: 14),
            if (_loading) const LinearProgressIndicator(),
            if (_error != null)
              LoadErrorNotice(
                locale: const Locale('vi'),
                error: _error!,
                onRetry: _loading ? null : _load,
              ),
            if (_stats != null) ...[
              if (auth.isAdmin &&
                  (auth.can('users:read') || auth.can('sessions:read')))
                _statGroup('Hệ thống', [
                  if (auth.can('users:read'))
                    (
                      'Tài khoản',
                      _stats!['users']['total'],
                      Icons.people_outline,
                    ),
                  if (auth.can('sessions:read'))
                    (
                      'Phiên hoạt động',
                      _stats!['sessions']['active'],
                      Icons.devices,
                    ),
                ]),
              if (auth.can('dictionary:read'))
                _statGroup('Nội dung', [
                  ('Mục từ điển', _stats!['content']['total'], Icons.menu_book),
                  (
                    'Đã xuất bản',
                    _stats!['content']['published'],
                    Icons.check_circle_outline,
                  ),
                  (
                    'Chờ duyệt',
                    _stats!['content']['pendingReview'] ??
                        _stats!['content']['pending'] ??
                        0,
                    Icons.edit_note,
                  ),
                ]),
              if (auth.isAdmin && _stats?['learning'] is Map)
                _statGroup('Học tập', [
                  (
                    'Người học · 7 ngày',
                    _stats!['learning']['activeLearners7Days'] ?? 0,
                    Icons.school_outlined,
                  ),
                  (
                    'Từ đã nhớ',
                    _stats!['learning']['rememberedWords'] ?? 0,
                    Icons.check_circle_outline,
                  ),
                  (
                    'Lượt camera · 7 ngày',
                    _stats!['learning']['cameraAttempts7Days'] ?? 0,
                    Icons.camera_alt_outlined,
                  ),
                ]),
            ],
            const SizedBox(height: 18),
            if (auth.can('content:publish'))
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: ContentReportsSection(
                  service: context.read<AdminWorkspaceService>(),
                  counts: _stats?['reports'] as AdminRecord?,
                  onUpdated: _load,
                ),
              ),
            if (auth.isAdmin)
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: ScoringReportsSection(
                  service: context.read<AdminWorkspaceService>(),
                ),
              ),

            Text('Quản lý', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            for (final module in adminModules.entries)
              if (auth.can('${module.key}:read') &&
                  (auth.isAdmin ||
                      !const [
                        'users',
                        'roles',
                        'sessions',
                      ].contains(module.key)))
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 4,
                    ),
                    child: ListTile(
                      minVerticalPadding: 8,
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        module.value.icon,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      title: Text(
                        module.key == 'themes'
                            ? context.l10n.adminThemesNavTitle
                            : module.value.title,
                      ),
                      subtitle: Text(
                        module.key == 'themes'
                            ? context.l10n.adminThemesNavDescription
                            : module.value.description,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () =>
                          pushAppRoute(context, '/admin/${module.key}'),
                    ),
                  ),
                ),
            if (auth.can('dictionary:read'))
              AppCard(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 4,
                ),
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.fact_check_outlined),
                  title: const Text('Duyệt nội dung'),
                  subtitle: const Text(
                    'Kiểm tra và xuất bản bản nháp',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => pushAppRoute(context, '/admin/content'),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _statGroup(String title, List<(String, dynamic, IconData)> stats) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(title, style: Theme.of(context).textTheme.titleSmall),
            ),
            const SizedBox(height: 8),
            LayoutBuilder(
              builder: (context, box) {
                final single =
                    box.maxWidth < 240 ||
                    MediaQuery.textScalerOf(context).scale(1) > 1.8;
                final columns = single ? 1 : 2;
                return Column(
                  children: [
                    for (var i = 0; i < stats.length; i += columns)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(child: _stat(stats[i])),
                              if (!single && i + 1 < stats.length) ...[
                                const SizedBox(width: 8),
                                Expanded(child: _stat(stats[i + 1])),
                              ],
                            ],
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      );

  Widget _stat((String, dynamic, IconData) stat) => AppCard(
    padding: const EdgeInsets.all(12),
    child: ConstrainedBox(
      constraints: BoxConstraints(
        minHeight: 68 * MediaQuery.textScalerOf(context).scale(1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                stat.$3,
                size: 20,
                color: Theme.of(context).colorScheme.primary,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '${stat.$2}',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(stat.$1, style: Theme.of(context).textTheme.bodySmall),
        ],
      ),
    ),
  );
}

class AdminModule {
  const AdminModule(this.title, this.description, this.icon);
  final String title, description;
  final IconData icon;
}

const adminModules = {
  'learning': AdminModule(
    'Học tập',
    'Theo dõi chủ đề và tiến độ học viên',
    Icons.school_outlined,
  ),
  'rewards': AdminModule(
    'Phần thưởng',
    'Mốc học tập, mục tiêu và cấp thưởng',
    Icons.workspace_premium_outlined,
  ),
  'themes': AdminModule(
    'Giao diện',
    'Chủ đề, bảng màu và lịch theo mùa',
    Icons.palette_outlined,
  ),
  'users': AdminModule(
    'Tài khoản',
    'Tạo, phân quyền và khóa tài khoản',
    Icons.people_outline,
  ),
  'roles': AdminModule(
    'Vai trò & phân quyền',
    'Thiết lập vai trò và bộ quyền',
    Icons.admin_panel_settings_outlined,
  ),
  'dictionary': AdminModule(
    'Từ điển',
    'Thêm, sửa, xóa và xuất bản mục từ',
    Icons.menu_book_outlined,
  ),
  'categories': AdminModule(
    'Danh mục',
    'Sắp xếp và quản lý chủ đề từ điển',
    Icons.category_outlined,
  ),
  'collections': AdminModule(
    'Bộ sưu tập công khai',
    'Nội dung và báo cáo chia sẻ',
    Icons.collections_bookmark_outlined,
  ),
  'sessions': AdminModule(
    'Phiên đăng nhập',
    'Xem thiết bị và thu hồi phiên',
    Icons.devices_outlined,
  ),
};
