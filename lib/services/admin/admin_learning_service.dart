import '../../models/admin_learning.dart';
import '../api/api_client.dart';
import '../../features/learning/learning_notebook_models.dart';

export '../../models/admin_learning.dart';

// Q2-report.md confirms these DTOs; fixtures remain injectable for widget tests.
AdminLearningService createAdminLearningService() => ApiAdminLearningService();

abstract class AdminLearningService {
  static const pageSize = 10;
  Future<AdminLearningOverview> overview();
  Future<AdminLearningPage<AdminLearningTopic>> topics({
    int page = 1,
    String search = '',
    String? status,
  });
  Future<AdminLearningTopic> updateTopic(
    String id, {
    String? title,
    String? description,
    String? status,
    int? order,
  });
  Future<AdminLearningPage<AdminLearningLearner>> learners({
    int page = 1,
    String search = '',
  });
  Future<AdminLearningDetail> learner(String userId);
  Future<String?> revealLearnerEmail(String userId);
  Future<HardWordsPage> hardWords({int page = 1});
}

class ApiAdminLearningService implements AdminLearningService {
  ApiAdminLearningService({ApiClient? apiClient})
    : _api = apiClient ?? ApiClient.instance;
  final ApiClient _api;
  static const _root = '/admin/learning';
  @override
  Future<String?> revealLearnerEmail(String userId) async {
    final epoch = _api.sessionEpoch;
    final response = await _api.post(
      '$_root/learners/${Uri.encodeComponent(userId)}/reveal-email',
    );
    _api.checkSession(epoch);
    return (response['data'] as Map<String, dynamic>)['email'] as String?;
  }

  @override
  Future<HardWordsPage> hardWords({int page = 1}) async {
    final epoch = _api.sessionEpoch;
    final response = await _api.get(
      '$_root/hard-words',
      queryParameters: {'page': '$page', 'pageSize': '20'},
    );
    _api.checkSession(epoch);
    return HardWordsPage.decode(response['data']);
  }

  Future<LearningJson> _get(String path, [Map<String, String>? query]) async =>
      Map<String, dynamic>.from(
        (await _api.get('$_root$path', queryParameters: query))['data'],
      );
  Map<String, String> _query(int page, String search) => {
    'page': '$page',
    'limit': '${AdminLearningService.pageSize}',
    if (search.isNotEmpty) 'search': search,
  };
  @override
  Future<AdminLearningOverview> overview() async =>
      AdminLearningOverview.fromJson(await _get('/overview'));
  @override
  Future<AdminLearningPage<AdminLearningTopic>> topics({
    int page = 1,
    String search = '',
    String? status,
  }) async {
    final json = await _get('/topics', {
      ..._query(page, search),
      'status': ?status,
    });
    return AdminLearningPage(
      (json['items'] as List)
          .map(
            (row) =>
                AdminLearningTopic.fromJson(Map<String, dynamic>.from(row)),
          )
          .toList(),
      (json['total'] as num).toInt(),
    );
  }

  @override
  Future<AdminLearningTopic> updateTopic(
    String id, {
    String? title,
    String? description,
    String? status,
    int? order,
  }) async => AdminLearningTopic.fromJson(
    Map<String, dynamic>.from(
      (await _api.patch(
        '$_root/topics/${Uri.encodeComponent(id)}',
        body: {
          'title': ?title,
          'description': ?description,
          'status': ?status,
          'order': ?order,
        },
      ))['data'],
    ),
  );
  @override
  Future<AdminLearningPage<AdminLearningLearner>> learners({
    int page = 1,
    String search = '',
  }) async {
    final json = await _get('/learners', _query(page, search));
    return AdminLearningPage(
      (json['items'] as List)
          .map(
            (row) =>
                AdminLearningLearner.fromJson(Map<String, dynamic>.from(row)),
          )
          .toList(),
      (json['total'] as num).toInt(),
    );
  }

  @override
  Future<AdminLearningDetail> learner(String userId) async =>
      AdminLearningDetail.fromJson(
        await _get('/learners/${Uri.encodeComponent(userId)}'),
      );
}

class FixtureAdminLearningService implements AdminLearningService {
  @override
  Future<String?> revealLearnerEmail(String userId) async =>
      _learners.firstWhere((row) => row.userId == userId).email;
  @override
  Future<HardWordsPage> hardWords({int page = 1}) async => HardWordsPage.decode(
    {
      'items': <dynamic>[],
      'pagination': {'page': page, 'pageSize': 20, 'total': 0, 'totalPages': 0},
    },
  );
  final _topics = List.generate(
    12,
    (i) => AdminLearningTopic(
      id: '$i',
      title: i == 0
          ? 'Chào hỏi'
          : i == 1
          ? 'Gia đình'
          : 'Chủ đề ${i + 1}',
      description: 'Ký hiệu trong cuộc sống hằng ngày',
      wordCount: 20,
      learners: 24 - i,
      completionRate: .65,
      status: 'PUBLISHED',
      order: i * 10,
    ),
  );
  final _learners = List.generate(
    12,
    (i) => AdminLearningLearner(
      userId: '$i',
      displayName: i == 0 ? 'Nguyễn An' : 'Học viên ${i + 1}',
      email: 'hocvien${i + 1}@example.com',
      wordsRemembered: 13,
      streak: 3,
      topicsCompleted: 0,
    ),
  );
  @override
  Future<AdminLearningOverview> overview() async => AdminLearningOverview(
    learners: 12,
    activeLast7Days: 8,
    wordsRemembered: 156,
    cameraPassRate: .8,
    topTopics: _topics
        .take(3)
        .map(
          (t) => AdminLearningTopTopic(
            t.id,
            t.title,
            t.learners,
            t.completionRate,
          ),
        )
        .toList(),
  );
  AdminLearningPage<T> _page<T>(List<T> rows, int page) => AdminLearningPage(
    rows
        .skip((page - 1) * AdminLearningService.pageSize)
        .take(AdminLearningService.pageSize)
        .toList(),
    rows.length,
  );
  @override
  Future<AdminLearningPage<AdminLearningTopic>> topics({
    int page = 1,
    String search = '',
    String? status,
  }) async {
    final rows =
        _topics
            .where(
              (t) =>
                  t.title.toLowerCase().contains(search.toLowerCase()) &&
                  (status == null || t.status == status),
            )
            .toList()
          ..sort((a, b) => a.order.compareTo(b.order));
    return _page(rows, page);
  }

  @override
  Future<AdminLearningTopic> updateTopic(
    String id, {
    String? title,
    String? description,
    String? status,
    int? order,
  }) async {
    final index = _topics.indexWhere((t) => t.id == id);
    return _topics[index] = _topics[index].changed(
      title: title,
      description: description,
      status: status,
      order: order,
    );
  }

  @override
  Future<AdminLearningPage<AdminLearningLearner>> learners({
    int page = 1,
    String search = '',
  }) async => _page(
    _learners
        .where(
          (l) => '${l.displayName} ${l.email}'.toLowerCase().contains(
            search.toLowerCase(),
          ),
        )
        .toList(),
    page,
  );
  @override
  Future<AdminLearningDetail> learner(String userId) async =>
      AdminLearningDetail(
        _learners.firstWhere((l) => l.userId == userId),
        _topics
            .take(3)
            .map(
              (t) => AdminLearningProgress(
                topicId: t.id,
                title: t.title,
                wordCount: 20,
                remembered: 13,
                progress: .65,
                status: t.status,
              ),
            )
            .toList(),
      );
}
