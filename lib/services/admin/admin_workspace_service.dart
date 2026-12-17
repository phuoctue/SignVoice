import '../api/api_client.dart';
import '../api/api_exception.dart';

typedef AdminRecord = Map<String, dynamic>;

class AdminPageData {
  const AdminPageData(this.items, this.page, this.pages, this.total);
  final List<AdminRecord> items;
  final int page, pages, total;
}

class AdminWorkspaceService {
  AdminWorkspaceService({ApiClient? apiClient})
    : _api = apiClient ?? ApiClient.instance;
  final ApiClient _api;

  Future<AdminRecord> rewards() async =>
      AdminRecord.from((await _api.get('/admin/rewards'))['data'] as Map);

  Future<List<AdminRecord>> adminThemes() async {
    final data = (await _api.get('/admin/themes'))['data'];
    final list = data is List
        ? data
        : (data is Map ? (data['items'] ?? data['themes']) as List? : null) ??
              const [];
    return list.whereType<Map>().map(AdminRecord.from).toList();
  }

  Future<AdminRecord> createTheme(AdminRecord body) async =>
      AdminRecord.from((await _api.post('/admin/themes', body: body))['data'] as Map);

  Future<AdminRecord> updateTheme(String key, AdminRecord body) async =>
      AdminRecord.from(
        (await _api.patch(
              '/admin/themes/${Uri.encodeComponent(key)}',
              body: body,
            ))['data']
            as Map,
      );

  Future<void> deleteTheme(String key) async {
    await _api.delete('/admin/themes/${Uri.encodeComponent(key)}');
  }

  Future<void> reorderThemes(List<String> keys) async {
    await _api.post('/admin/themes/reorder', body: {'keys': keys});
  }

  Future<AdminRecord> adminAppearance() async =>
      AdminRecord.from((await _api.get('/admin/appearance'))['data'] as Map);

  Future<AdminRecord> updateAdminAppearance(AdminRecord body) async =>
      AdminRecord.from(
        (await _api.patch('/admin/appearance', body: body))['data'] as Map,
      );

  Future<AdminRecord> rewardData(
    String resource, {
    Map<String, String>? query,
  }) async => AdminRecord.from(
    (await _api.get('/admin/rewards/$resource', queryParameters: query))['data']
        as Map,
  );

  Future<AdminRecord> deleteReward(String id) async => AdminRecord.from(
    (await _api.delete('/admin/rewards/$id'))['data'] as Map,
  );

  Future<List<AdminRecord>> rewardStudents(String query) async {
    final data =
        (await _api.get(
              '/admin/rewards/students',
              queryParameters: {'q': query.trim()},
            ))['data']
            as Map;
    return (data['items'] as List)
        .map((item) => AdminRecord.from(item as Map))
        .toList();
  }

  Future<AdminRecord> rewardAction(
    String id,
    String action,
    AdminRecord body,
  ) async => AdminRecord.from(
    (await _api.post('/admin/rewards/$id/$action', body: body))['data'] as Map,
  );

  /// Bulk-grants [rewardIds] to [userIds] via `POST /admin/rewards/grant-bulk`,
  /// falling back to looping the single-grant endpoint if the bulk route is
  /// absent (HTTP 404).
  Future<AdminRecord> grantRewardsBulk({
    required List<String> rewardIds,
    required List<String> userIds,
    required String reason,
  }) async {
    try {
      final response = await _api.post(
        '/admin/rewards/grant-bulk',
        body: {'rewardIds': rewardIds, 'userIds': userIds, 'reason': reason},
      );
      final data = AdminRecord.from(response['data'] as Map);
      return {
        'granted': (data['granted'] as num?)?.toInt() ?? 0,
        'skipped': ((data['skipped'] as List?) ?? const [])
            .whereType<Map>()
            .map(AdminRecord.from)
            .toList(),
        'failed': ((data['failed'] as List?) ?? const [])
            .whereType<Map>()
            .map(AdminRecord.from)
            .toList(),
      };
    } on NotFoundException {
      var granted = 0;
      final skipped = <AdminRecord>[];
      final failed = <AdminRecord>[];
      for (final rewardId in rewardIds) {
        for (final userId in userIds) {
          try {
            await rewardAction(rewardId, 'grant', {
              'userId': userId,
              'reason': reason,
            });
            granted++;
          } on ApiException catch (error) {
            if (error.code == 'REWARD_ALREADY_OWNED') {
              skipped.add({
                'userId': userId,
                'rewardId': rewardId,
                'reason': error.message,
              });
            } else {
              failed.add({
                'userId': userId,
                'rewardId': rewardId,
                'error': error.message,
              });
            }
          } catch (error) {
            failed.add({
              'userId': userId,
              'rewardId': rewardId,
              'error': '$error',
            });
          }
        }
      }
      return {'granted': granted, 'skipped': skipped, 'failed': failed};
    }
  }

  Future<AdminRecord> scoringReports({
    int page = 1,
    String status = 'OPEN',
  }) async => AdminRecord.from(
    (await _api.get(
          '/scoring-reports/admin',
          queryParameters: {'page': '$page', 'status': status},
        ))['data']
        as Map,
  );

  Future<void> resolveScoringReports(String entryId, String through) async {
    await _api.patch(
      '/scoring-reports/admin/$entryId/resolve',
      body: {'through': through},
    );
  }

  Future<AdminRecord> collectionModerationRead(
    String suffix, {
    int page = 1,
    String search = '',
    String? status,
  }) async => Map<String, dynamic>.from(
    (await _api.get(
          '/admin/collections$suffix',
          queryParameters: {
            'page': '$page',
            if (search.isNotEmpty) 'search': search,
            'status': ?status,
          },
        ))['data']
        as Map,
  );
  Future<void> moderateCollection(
    String id,
    String state,
    String reason,
    int version,
  ) async {
    await _api.post(
      '/admin/collections/$id/moderation',
      body: {'state': state, 'reason': reason, 'version': version},
    );
  }

  Future<void> resolveCollectionReport(
    String id,
    String reportId,
    String status,
    String reason,
  ) async {
    await _api.post(
      '/admin/collections/$id/reports/$reportId/resolve',
      body: {'status': status, 'reason': reason},
    );
  }

  Future<List<AdminRecord>> featuredEntries() async =>
      ((await _api.get(
                '/dictionary/popular',
                queryParameters: {'limit': '6'},
                requiresAuth: false,
              ))['data']
              as List)
          .map((item) => Map<String, dynamic>.from(item))
          .toList();

  Future<AdminRecord> stats({bool staff = false}) async =>
      Map<String, dynamic>.from(
        (await _api.get(staff ? '/staff/stats' : '/admin/stats'))['data'],
      );

  Future<AdminRecord> contentReports({
    int page = 1,
    String status = 'OPEN',
    String search = '',
  }) async => AdminRecord.from(
    (await _api.get(
          '/staff/reports',
          queryParameters: {
            'page': '$page',
            if (status.isNotEmpty) 'status': status,
            if (search.isNotEmpty) 'search': search,
          },
        ))['data']
        as Map,
  );

  Future<void> updateContentReport(
    String id,
    String status,
    String expectedStatus,
    String note,
  ) async {
    await _api.patch(
      '/staff/reports/$id',
      body: {
        'status': status,
        'expectedStatus': expectedStatus,
        'resolutionNote': note,
      },
    );
  }

  Future<AdminPageData> list(
    String resource, {
    int page = 1,
    String search = '',
    String? status,
    String? role,
  }) async {
    final response = await _api.get(
      '/admin/$resource',
      queryParameters: {
        'page': '$page',
        'limit': '20',
        if (search.isNotEmpty) 'search': search,
        'status': ?status,
        if (role != null)
          (role.startsWith('custom:') ? 'customRoleId' : 'role'): role
              .replaceFirst(RegExp(r'^custom:'), ''),
      },
    );
    final data = response['data'];
    if (data is List) {
      return AdminPageData(
        data.map((item) => Map<String, dynamic>.from(item)).toList(),
        1,
        1,
        data.length,
      );
    }
    final items =
        data[resource == 'users'
                ? 'users'
                : resource == 'sessions'
                ? 'sessions'
                : 'items']
            as List;
    final pagination = data['pagination'];
    return AdminPageData(
      items.map((item) => Map<String, dynamic>.from(item)).toList(),
      (pagination['page'] as num).toInt(),
      (pagination['pages'] as num).toInt(),
      (pagination['total'] as num).toInt(),
    );
  }

  Future<List<AdminRecord>> roles() async => (await list('roles')).items;
  Future<List<AdminRecord>> categories() async =>
      (await list('categories')).items;
  Future<List<AdminRecord>> roleOptions() async =>
      ((await _api.get('/admin/users/role-options'))['data'] as List)
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
  Future<List<AdminRecord>> activeCategories() async =>
      ((await _api.get('/categories', requiresAuth: false))['data'] as List)
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
  Future<AdminPageData> published({
    int page = 1,
    String search = '',
    String? categoryId,
    String sort = 'word_asc',
  }) async {
    final response = await _api.get(
      '/dictionary',
      requiresAuth: false,
      queryParameters: {
        'limit': '20',
        'skip': '${(page - 1) * 20}',
        if (search.isNotEmpty) 'search': search,
        'categoryId': ?categoryId,
        if (sort.isNotEmpty) 'sort': sort,
      },
    );
    final total = (response['pagination']['total'] as num).toInt();
    return AdminPageData(
      (response['data'] as List)
          .map((item) => Map<String, dynamic>.from(item))
          .toList(),
      page,
      (total / 20).ceil(),
      total,
    );
  }

  Future<AdminPageData> favoriteEntries(Set<String> ids) async {
    final items = await Future.wait(
      ids.where((id) => RegExp(r'^[a-f0-9]{24}$').hasMatch(id)).map((id) async {
        try {
          return Map<String, dynamic>.from(
            (await _api.get('/dictionary/$id', requiresAuth: false))['data'],
          );
        } on NotFoundException {
          return null;
        }
      }),
    );
    final entries = items.whereType<AdminRecord>().toList();
    return AdminPageData(entries, 1, 1, entries.length);
  }

  Future<AdminRecord> publishedEntry(String id) async =>
      Map<String, dynamic>.from(
        (await _api.get('/dictionary/$id', requiresAuth: false))['data'],
      );

  Future<void> save(String resource, AdminRecord body, {String? id}) async {
    if (id == null) {
      await _api.post('/admin/$resource', body: body);
    } else {
      await _api.patch('/admin/$resource/$id', body: body);
    }
  }

  Future<void> delete(String resource, String id) async {
    await _api.delete('/admin/$resource/$id');
  }

  Future<void> resetUserPassword(String id, String newPassword) async {
    await _api.post(
      '/admin/users/$id/password',
      body: {'newPassword': newPassword},
    );
  }
}

const adminPermissionLabels = {
  'learning:read': 'Xem quản trị học tập',
  'learning:write': 'Chỉnh sửa chủ đề học tập',
  'admin:access': 'Quản trị tài khoản, role và phiên đăng nhập (ADMIN)',
  'staff:access': 'Truy cập tab Quản trị nội dung (STAFF)',
  'users:read': 'Xem tài khoản',
  'users:write': 'Thêm, sửa, xóa tài khoản và gán role',
  'roles:read': 'Xem role',
  'roles:write': 'Thêm, sửa, xóa role',
  'dictionary:read': 'Xem toàn bộ từ điển',
  'dictionary:write': 'Thêm, sửa, xóa mục từ điển',
  'content:publish': 'Xuất bản và quản lý nội dung công khai',
  'categories:read': 'Xem danh mục',
  'categories:write': 'Thêm, sửa, xóa danh mục',
  'sessions:read': 'Xem phiên đăng nhập',
  'sessions:write': 'Thu hồi phiên đăng nhập',
  'collections:read': 'Xem bộ công khai, báo cáo và lịch sử kiểm duyệt',
  'collections:moderate': 'Ẩn, chặn, khôi phục bộ và xử lý báo cáo',
  'rewards:read': 'Xem phần thưởng, lượt cấp và thống kê',
  'rewards:write': 'Quản lý phần thưởng, kho mã và cấp/thu hồi',
};
