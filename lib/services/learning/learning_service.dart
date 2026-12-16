import 'study_cursor.dart';

import 'dart:convert';
import 'dart:async';

import 'package:shared_preferences/shared_preferences.dart';

import 'offline_topic_store.dart';

import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:flutter/foundation.dart' show Listenable;

import '../../features/learning/camera_practice/camera_api_model.dart';
import '../../features/learning/camera_practice/template.dart';
import '../api/api_config.dart';

import '../../features/learning/practice_model.dart';
import '../../features/learning/learning_notebook_models.dart';
import '../api/api_client.dart';
import '../api/api_exception.dart';
import '../media/managed_media.dart';

typedef LearningRecord = Map<String, dynamic>;

class LearningPage {
  LearningPage({
    required this.items,
    this.page = 1,
    this.pages = 1,
    this.total = 0,
    this.pageSize = 10,
    this.summary = const {},
    this.topic = const {},
    this.enrolled = false,
    this.resumePage,
    this.degraded = false,
  });
  factory LearningPage.fromJson(LearningRecord data) {
    final pagination = data['pagination'] as Map? ?? {};
    final items = (data['items'] as List? ?? []).map((v) {
      final word = LearningRecord.from(v as Map);
      if (word.containsKey('cameraStatus') &&
          !['PASSED', 'BYPASSED', 'NOT_APPLICABLE', 'NONE'].contains(word['cameraStatus'])) {
        word['cameraStatus'] = 'NONE';
      }
      if (word.containsKey('unlocked')) {
        word['unlocked'] = word['unlocked'] == true;
      }
      if (word.containsKey('signTemplate')) {
        final ref = SignTemplateRef.decode(word['signTemplate']);
        word['signTemplate'] = ref == null
            ? null
            : {
                'status': ref.status,
                'url': ref.url,
                'version': ref.version,
                if (ref.hash != null) 'hash': ref.hash,
              };
      }
      return word;
    }).toList();
    primeImagePreviews(items);
    return LearningPage(
      items: items,
      degraded: data['degraded'] == true,
      page: (pagination['page'] as num? ?? 1).toInt(),
      pages: (pagination['pages'] as num? ?? 1).toInt(),
      total: (pagination['total'] as num? ?? 0).toInt(),
      pageSize: (pagination['pageSize'] as num? ?? 10).toInt(),
      summary: LearningRecord.from(data['summary'] as Map? ?? {}),
      topic: LearningRecord.from(data['topic'] as Map? ?? {}),
      enrolled: data['enrolled'] == true,
      resumePage: (data['resumePage'] as num?)?.toInt(),
    );
  }
  final List<LearningRecord> items;
  final int page, pages, total, pageSize;
  final LearningRecord summary, topic;
  final bool enrolled, degraded;
  final int? resumePage;
}

class LearningService {
  LearningService({ApiClient? client, OfflineTopicStore? offlineStore})
    : _client = client ?? ApiClient.instance,
      _offlineStore = offlineStore ?? OfflineTopicStore.instance {
    _client.registerOfflineStore(_offlineStore, _retainedOfflineOwner);
  }
  final ApiClient _client;
  final OfflineTopicStore _offlineStore;
  final _pages = <String, ({LearningPage page, DateTime saved})>{};
  final _pending = <String, Future<LearningPage>>{};
  final _pendingAi = <String, Future<LearningRecord>>{};
  final _quizHandoff = <String, ({LearningRecord quiz, DateTime saved})>{};
  final _collectionCache = <String, ({LearningRecord value, DateTime saved})>{};
  final _collectionPending = <String, Future<LearningRecord>>{};
  int _cacheEpoch = -1, _revision = 0;
  int _catalogEpoch = -1;

  String _pageKey(String path, Map<String, String> query) =>
      Uri(path: path, queryParameters: query).toString();
  void _checkCacheOwner() {
    if (_cacheEpoch != _client.sessionEpoch ||
        _catalogEpoch != _client.libraryChanged.value) {
      _cacheEpoch = _client.sessionEpoch;
      _catalogEpoch = _client.libraryChanged.value;
      invalidatePages();
    }
  }

  /// Private learning state lives only in memory and is discarded on account
  /// changes and acknowledged writes. Refresh buttons explicitly invalidate it.
  void invalidatePages() {
    _revision++;
    _pages.clear();
    _pending.clear();
    _pendingAi.clear();
    _quizHandoff.clear();
    _collectionCache.clear();
    _collectionPending.clear();
  }

  LearningPage? cachedPage(String path, Map<String, String> query) {
    _checkCacheOwner();
    final key = _pageKey(path, query), entry = _pages[key];
    if (entry == null) return null;
    if (DateTime.now().difference(entry.saved) > const Duration(minutes: 2)) {
      _pages.remove(key);
      return null;
    }
    return entry.page;
  }

  Future<LearningPage> _page(String path, Map<String, String> query) async {
    _checkCacheOwner();
    final epoch = _cacheEpoch, revision = _revision;
    final key = _pageKey(path, query);
    final cacheable =
        path == 'topics' || path.startsWith('topics/') || path == 'progress';
    final cached = cacheable ? _pages[key] : null;
    if (cached != null &&
        DateTime.now().difference(cached.saved) < const Duration(seconds: 10)) {
      return cached.page;
    }
    final pending = _pending[key];
    if (pending != null) return pending;
    final request = _fetchPage(path, query, epoch, revision, key, cacheable);
    _pending[key] = request;
    try {
      return await request;
    } finally {
      if (identical(_pending[key], request)) _pending.remove(key);
    }
  }

  Future<LearningPage> _fetchPage(
    String path,
    Map<String, String> query,
    int epoch,
    int revision,
    String key,
    bool cacheable,
  ) async {
    dynamic response;
    try {
      response = await _client.get('/learning/$path', queryParameters: query);
      _offlineStore.setOffline(false);
      unawaited(syncOfflineProgress());
    } on NetworkException {
      _client.checkSession(epoch);
      final offline = await offlinePage(path, query);
      _client.checkSession(epoch);
      if (offline != null) return offline;
      rethrow;
    }
    if (epoch != _client.sessionEpoch) {
      throw ApiException(
        message: 'Tài khoản đã thay đổi. Vui lòng mở lại danh sách.',
        code: 'SESSION_CHANGED',
      );
    }
    if (revision != _revision) return _page(path, query);
    final page = LearningPage.fromJson(
      LearningRecord.from(response['data'] as Map),
    );
    if (cacheable &&
        !(path == 'progress' &&
            (page.degraded || page.summary['sentenceReview'] == null))) {
      _pages.remove(key);
      while (_pages.length >= 8) {
        _pages.remove(_pages.keys.first);
      }
      _pages[key] = (page: page, saved: DateTime.now());
    }
    return page;
  }

  Future<String?> _retainedOfflineOwner() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final id = prefs.getString(ApiConfig.userIdKey);
      return id == null ? null : '${ApiConfig.baseUrl}:$id';
    } catch (_) {
      return null;
    }
  }

  Future<String?> _offlineOwner() => _client.authenticatedOfflineOwner();

  Future<void> syncOfflineProgress() async {
    final epoch = _client.sessionEpoch;
    final owner = await _offlineOwner();
    if (owner == null) return;
    final store = _offlineStore;
    try {
      await store.sync(owner, (path, body) async {
        _client.checkSession(epoch);
        await _client.post(path, body: body);
        _client.checkSession(epoch);
      });
      store.syncError = null;
    } catch (_) {
      store.syncError = 'Kết quả vẫn được giữ trên máy. Kết nối lại để đồng bộ; nếu chính sách đã đổi, hãy tải lại chủ đề.';
    }
  }

  Future<LearningPage?> offlinePage(
    String path,
    Map<String, String> query,
  ) async {
    if (query.containsKey('assignmentId')) return null;
    final owner = await _offlineOwner();
    if (owner == null) return null;
    final store = _offlineStore;
    await store.initialize();
    if (path == 'topics') {
      final downloaded = store.topics(owner);
      if (downloaded.isEmpty) return null;
      store.setOffline(true);
      final search = (query['search'] ?? '').toLowerCase();
      return LearningPage(
        items: downloaded
            .map(
              (t) => <String, dynamic>{
                ...Map<String, dynamic>.from(t['metadata'] as Map),
                '_id': t['id'],
              },
            )
            .where((t) => '${t['name']}'.toLowerCase().contains(search))
            .toList(),
      );
    }
    if (!path.startsWith('topics/')) return null;
    final topic = await store.topic(owner, path.substring(7));
    if (topic == null) return null;
    final stage = query['stage'] ?? 'ALL';
    final words = (topic['words'] as List)
        .map((w) => Map<String, dynamic>.from(w as Map))
        .where((w) => stage == 'ALL' || w['stage'] == stage)
        .toList();
    final page = int.tryParse(query['page'] ?? '1') ?? 1;
    final start = (page - 1) * 20;
    store.setOffline(true);
    return LearningPage(
      items: words.skip(start < 0 ? 0 : start).take(20).toList(),
      topic: Map<String, dynamic>.from(topic['metadata'] as Map),
      page: page,
      pages: max(1, (words.length / 20).ceil()),
      total: words.length,
      pageSize: 20,
      enrolled: true,
    );
  }

  Future<LearningPage> topics({int page = 1, String search = ''}) =>
      _page('topics', {'page': '$page', 'search': search});
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) =>
      _page('progress', {'page': '$page', 'stage': stage});

  /// Uses bounded summaries; old servers fall back to every enrolled page.
  Future<List<LearningRecord>> progressSummary({String? parentId}) async {
    final rows = <LearningRecord>[];
    final epoch = _client.sessionEpoch;
    var legacy = false;
    for (var page = 1; page <= 10000; page++) {
      _client.checkSession(epoch);
      LearningPage result;
      try {
        result = legacy
            ? await progress(page: page)
            : await _page('progress/summary', {
                'parentId': ?parentId,
                'page': '$page',
              });
      } on ApiException catch (error) {
        if (!legacy &&
            page == 1 &&
            error.statusCode == 404 &&
            error.code != 'TOPIC_NOT_FOUND') {
          legacy = true;
          page = 0;
          continue;
        }
        rethrow;
      }
      _client.checkSession(epoch);
      rows.addAll(result.items);
      if (page >= result.pages) return rows;
    }
    throw ApiException(message: 'Danh sách tiến độ vượt giới hạn phân trang.');
  }

  Map<String, String> _topicQuery(
    int page,
    String stage, {
    String? assignmentId,
  }) => {
    'page': '$page',
    'stage': stage,
    'inlineThumbs': '0',
    'assignmentId': ?assignmentId,
  };

  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) => _page(
    'topics/$id',
    _topicQuery(page, stage, assignmentId: assignmentId),
  );

  Future<StudyCursor?> studyCursor(
    String topicId, {
    String? entryId,
    String? assignmentId,
  }) async {
    final response = await _client.get(
      '/learning/topics/$topicId/cursor',
      queryParameters: {
        'entryId': ?entryId,
        'assignmentId': ?assignmentId,
      },
    );
    // The target page must use the same current order as the server cursor.
    invalidatePages();
    return StudyCursor.fromJson(
      Map<String, dynamic>.from(response['data'] as Map),
    );
  }

  Future<StudyCursor> saveStudyCursor(
    String topicId,
    String entryId,
    int expectedVersion, {
    String? assignmentId,
  }) async {
    final response = await _client.patch(
      '/learning/topics/$topicId/cursor',
      body: {
        'entryId': entryId,
        'expectedVersion': expectedVersion,
        'assignmentId': ?assignmentId,
      },
    );
    return StudyCursor.fromJson(
      Map<String, dynamic>.from(response['data'] as Map),
    );
  }

  LearningPage? cachedTopic(
    String id, {
    required int page,
    required String stage,
    String? assignmentId,
  }) => cachedPage(
    'topics/$id',
    _topicQuery(page, stage, assignmentId: assignmentId),
  );
  Future<LearningPage> myWords({int page = 1, String search = ''}) =>
      _page('my-words', {'page': '$page', 'search': search});
  Future<LearningRecord> insights({int days = 7, int page = 1}) async {
    final response = await _client.get(
      '/learning/insights',
      queryParameters: {'days': '$days', 'page': '$page'},
    );
    final data = LearningRecord.from(response['data'] as Map);
    final weak = data['weakWords'];
    if (weak is Map && weak['items'] is List) {
      data['weakWords'] = {
        ...weak,
        'items': (weak['items'] as List)
            .map(
              (raw) =>
                  decodeLearningWordMeaning(LearningRecord.from(raw as Map)),
            )
            .toList(),
      };
    }
    return data;
  }

  Future<LearningRecord> todayProgress() async {
    final response = await _client.get('/learning/today');
    return LearningRecord.from(response['data'] as Map);
  }

  Future<LearningPage> activity({
    required String date,
    String kind = 'learned',
    int page = 1,
  }) => _page('activity', {'date': date, 'kind': kind, 'page': '$page'});

  Future<void> saveGoals({
    required int newWords,
    required int reviewWords,
  }) async {
    await _client.patch(
      '/learning/goals',
      body: {'newWords': newWords, 'reviewWords': reviewWords},
    );
  }

  Future<LearningPage> history({
    int page = 1,
    int pageSize = 10,
    String search = '',
    String? entryId,
  }) => _page('history', {
    'page': '$page',
    if (pageSize != 10) 'pageSize': '$pageSize',
    'search': search,
    'entryId': ?entryId,
  });
  Future<void> start(String id, {String? assignmentId}) async {
    await _client.post(
      '/learning/topics/$id/start',
      body: assignmentId == null ? null : {'assignmentId': assignmentId},
    );
    invalidatePages();
  }

  Future<LearningRecord> updateWordProgress(
    String entryId, {
    required String stage,
    String? assignmentId,
  }) async {
    final response = await _client.patch(
      '/learning/words/$entryId/progress',
      body: {'stage': stage, 'assignmentId': ?assignmentId},
    );
    invalidatePages();
    return LearningRecord.from(response['data'] as Map);
  }

  int get cameraSessionEpoch => _client.sessionEpoch;
  void checkCameraSession(int epoch) => _client.checkSession(epoch);
  Listenable get cameraSessionSignals => _client.sessionInvalidated;

  Future<CameraPolicy> getCameraPolicy() async {
    try {
      return CameraPolicy.fromJson(
        await _practiceRequest('/learning/camera-policy'),
      );
    } on NetworkException {
      final owner = await _offlineOwner();
      if (owner != null) {
        final store = _offlineStore;
        await store.initialize();
        final downloaded = store.topics(owner);
        if (downloaded.isNotEmpty && downloaded.first['policy'] is Map) {
          store.setOffline(true);
          return CameraPolicy.fromJson(
            Map<String, dynamic>.from(downloaded.first['policy'] as Map),
          );
        }
      }
      rethrow;
    }
  }

  Future<void> reportScoringAttempt(LearningRecord body) async {
    final result = await _practiceRequest('/scoring-reports', body: body);
    if (result['received'] != true) {
      throw const FormatException('Invalid report receipt');
    }
  }

  Future<CameraAttemptVerdict> postCameraAttempt(
    String topicId,
    LearningRecord body,
  ) async {
    final result = CameraAttemptVerdict.fromJson(
      await _practiceRequest(
        '/learning/topics/$topicId/camera-attempts',
        body: body,
      ),
    );
    invalidatePages();
    return result;
  }

  /// Public, same-origin template asset; learner frames never enter this request.
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) async {
    if (SignTemplateRef.decode({
          'status': ref.status,
          'url': ref.url,
          'version': ref.version,
        }) ==
        null) {
      throw const FormatException('Invalid template reference');
    }
    final client = http.Client();
    try {
      final uri = Uri.base.resolve(ApiConfig.baseUrl).resolve(ref.url);
      List<int>? cached;
      try {
        if (_offlineStore.containsAsset(offlineAssetUrl(ref.url))) {
          cached = await _offlineStore.readAsset(
            offlineAssetUrl(ref.url),
            revision: jsonEncode([ref.version, ref.hash]),
            expectedHash: ref.hash,
          );
        }
      } catch (_) {
        /* Preserve the network path if local storage is unavailable. */
      }
      if (cached != null) {
        return adaptD1Template(
          LearningRecord.from(jsonDecode(utf8.decode(cached)) as Map),
          const TemplateReview(
            dominantHand: 'right',
            motion: 'dynamic',
            reviewed: true,
            policyAllowed: true,
          ),
        );
      }
      final request = http.Request('GET', uri)..followRedirects = false;
      final response = await client
          .send(request)
          .timeout(const Duration(seconds: 30));
      if (response.statusCode != 200) {
        throw const FormatException('Template unavailable');
      }
      final bytes = <int>[];
      await for (final chunk in response.stream.timeout(
        const Duration(seconds: 30),
      )) {
        if (bytes.length + chunk.length > 256 * 1024) {
          throw const FormatException('Template too large');
        }
        bytes.addAll(chunk);
      }
      if (!OfflineTopicStore.matchesHash(bytes, ref.hash)) {
        throw const FormatException('Template checksum mismatch');
      }
      final packed = LearningRecord.from(jsonDecode(utf8.decode(bytes)) as Map);
      // D1 has no linguistic metadata: same pilot review convention as web. The
      // practice session only offers templates the backend published (web's policyAllowed).
      return adaptD1Template(
        packed,
        const TemplateReview(
          dominantHand: 'right',
          motion: 'dynamic',
          reviewed: true,
          policyAllowed: true,
        ),
      );
    } finally {
      client.close();
    }
  }

  Future<PracticeSession> createPracticeSession(
    String topicId, {
    required int page,
    bool review = true,
    String? assignmentId,
  }) async => PracticeSession.fromJson(
    await _practiceRequest(
      '/learning/topics/$topicId/practice-sessions',
      body: {
        'page': page,
        'review': review,
        'assignmentId': ?assignmentId,
      },
    ),
  );

  Future<PracticeSession> getPracticeSession(String sessionId) async =>
      PracticeSession.fromJson(
        await _practiceRequest('/learning/practice-sessions/$sessionId'),
      );

  Future<PracticeAnswerResult> answerPractice(
    String sessionId, {
    required String questionId,
    required String optionId,
    required int attempt,
    String? assignmentId,
  }) async => PracticeAnswerResult.fromJson(
    await _practiceRequest(
      '/learning/practice-sessions/$sessionId/answers',
      body: {
        'questionId': questionId,
        'optionId': optionId,
        'attempt': attempt,
        'assignmentId': ?assignmentId,
      },
    ),
  );

  Future<PracticeAnswerResult> answerCameraPractice(
    String sessionId, {
    required String questionId,
    required String attemptId,
    String? assignmentId,
  }) async => PracticeAnswerResult.fromJson(
    await _practiceRequest(
      '/learning/practice-sessions/$sessionId/camera-results',
      body: {
        'questionId': questionId,
        'attemptId': attemptId,
        'assignmentId': ?assignmentId,
      },
    ),
  );

  Future<PracticeCompleteSummary> completePractice(
    String sessionId, {
    bool skipRemaining = false,
    String? assignmentId,
  }) async {
    final result = PracticeCompleteSummary.fromJson(
      await _practiceRequest(
        '/learning/practice-sessions/$sessionId/complete',
        body: {
          if (skipRemaining) 'skipRemaining': true,
          'assignmentId': ?assignmentId,
        },
      ),
    );
    invalidatePages();
    return result;
  }

  // Preserve status/code (409/410/429/403) for the screen's recovery actions.
  Future<LearningRecord> _practiceRequest(
    String path, {
    LearningRecord? body,
  }) async {
    final epoch = _client.sessionEpoch;
    final response = body == null
        ? await _client.get(path)
        : await _client.post(path, body: body);
    _client.checkSession(epoch);
    return LearningRecord.from(response['data'] as Map);
  }

  Future<LearningRecord> startCameraQuiz(
    String topicId, {
    String? assignmentId,
  }) async {
    _checkCacheOwner();
    final epoch = _client.sessionEpoch;
    final response = await _client.post(
      '/learning/topics/$topicId/quiz',
      body: {'format': 'CAMERA', 'assignmentId': ?assignmentId},
    );
    _client.checkSession(epoch);
    final quiz = decodeQuizMeanings(
      LearningRecord.from(response['data'] as Map),
    );
    _quizHandoff.clear();
    _quizHandoff['${quiz['_id']}'] = (quiz: quiz, saved: DateTime.now());
    return LearningRecord.from(quiz);
  }

  Future<LearningRecord> startQuiz(
    String topicId, {
    bool choice = false,
    String? assignmentId,
  }) async {
    _checkCacheOwner();
    final epoch = _client.sessionEpoch;
    final response = await _client.post(
      '/learning/topics/$topicId/quiz',
      body: {
        'format': choice ? 'VIDEO_CHOICE' : 'VIDEO_RECALL',
        'assignmentId': ?assignmentId,
      },
    );
    _client.checkSession(epoch);
    final quiz = decodeQuizMeanings(
      LearningRecord.from(response['data'] as Map),
    );
    _quizHandoff.clear();
    _quizHandoff['${quiz['_id']}'] = (quiz: quiz, saved: DateTime.now());
    return LearningRecord.from(quiz);
  }

  Future<ReviewQueue> reviewQueue() async =>
      ReviewQueue.decode(await _practiceRequest('/learning/review/queue'));

  Future<LearningRecord> startReview({
    required String format,
    required int minutes,
    bool? includeSentences,
  }) async {
    if (!['VIDEO_CHOICE', 'RECALL', 'CAMERA'].contains(format) ||
        ![5, 10, 15].contains(minutes)) {
      throw ArgumentError('Hình thức hoặc thời lượng ôn không hợp lệ.');
    }
    _checkCacheOwner();
    final quiz = decodeTodayQuiz(
      await _practiceRequest(
        '/learning/review/start',
        body: {
          'format': format,
          'minutes': minutes,
          if (format == 'CAMERA' && includeSentences != null)
            'includeSentences': includeSentences,
        },
      ),
      format,
    );
    _quizHandoff.clear();
    _quizHandoff[quiz['_id'] as String] = (quiz: quiz, saved: DateTime.now());
    return quiz;
  }

  Future<MistakesPage> mistakes({int page = 1}) async {
    if (page < 1 || page > 10000) throw ArgumentError('Trang không hợp lệ.');
    final epoch = _client.sessionEpoch;
    final response = await _client.get(
      '/learning/mistakes',
      queryParameters: {'page': '$page', 'pageSize': '20'},
    );
    _client.checkSession(epoch);
    return MistakesPage.decode(response['data']);
  }

  Future<SentenceMistakesPage> sentenceMistakes({int page = 1}) async {
    if (page < 1 || page > 10000) throw ArgumentError('Trang không hợp lệ.');
    final epoch = _client.sessionEpoch;
    final response = await _client.get(
      '/learning/mistakes/sentences',
      queryParameters: {'page': '$page', 'pageSize': '20'},
    );
    _client.checkSession(epoch);
    return SentenceMistakesPage.decode(response['data']);
  }

  Future<PracticeSession> startMistakesPractice({
    List<String>? entryIds,
    int limit = 10,
  }) async {
    if (limit < 1 ||
        limit > 20 ||
        (entryIds != null &&
            (entryIds.isEmpty ||
                entryIds.length > 20 ||
                entryIds.toSet().length > limit ||
                entryIds.any(
                  (id) => !RegExp(r'^[a-fA-F0-9]{24}$').hasMatch(id),
                )))) {
      throw ArgumentError('Danh sách luyện tập không hợp lệ.');
    }
    return decodeMistakesPractice(
      await _practiceRequest(
        '/learning/mistakes/practice',
        body: {'entryIds': ?entryIds, 'limit': limit},
      ),
    );
  }

  String collectionKey(String path, {int page = 1, String search = ''}) => Uri(
    path: path,
    queryParameters: {'page': '$page', 'search': search},
  ).toString();
  LearningRecord? cachedCollection(
    String path, {
    int page = 1,
    String search = '',
  }) {
    _checkCacheOwner();
    final entry =
        _collectionCache[collectionKey(path, page: page, search: search)];
    if (entry == null ||
        DateTime.now().difference(entry.saved) > const Duration(minutes: 2)) {
      return null;
    }
    return LearningRecord.from(jsonDecode(jsonEncode(entry.value)) as Map);
  }

  Future<LearningRecord> collectionDiscovery({
    String search = '',
    String sort = 'newest',
    String topic = '',
    String cursor = '',
  }) async {
    if (sort == 'newest' && topic.isEmpty && cursor.isEmpty) {
      return collectionRead('/shared-collections', search: search);
    }
    final response = await _client.get(
      '/shared-collections',
      queryParameters: {
        'search': search,
        'sort': sort,
        'limit': '10',
        if (topic.isNotEmpty) 'topic': topic,
        if (cursor.isNotEmpty) 'cursor': cursor,
      },
      requiresAuth: false,
    );
    return LearningRecord.from(response['data'] as Map);
  }

  Future<LearningRecord> collectionRead(
    String path, {
    int page = 1,
    String search = '',
  }) async {
    _checkCacheOwner();
    final key = collectionKey(path, page: page, search: search),
        epoch = _client.sessionEpoch,
        revision = _revision;
    final cached = _collectionCache[key];
    if (cached != null &&
        DateTime.now().difference(cached.saved) < const Duration(seconds: 10)) {
      return LearningRecord.from(jsonDecode(jsonEncode(cached.value)) as Map);
    }
    var request = _collectionPending[key];
    if (request == null) {
      late final Future<LearningRecord> fetch;
      fetch =
          () async {
            final response = await _client.get(
              path,
              queryParameters: {'page': '$page', 'search': search},
              requiresAuth:
                  path != '/shared-collections' &&
                  !path.startsWith('/shared-collections/'),
            );
            if (epoch != _client.sessionEpoch &&
                (path == '/shared-collections' ||
                    path.startsWith('/shared-collections/'))) {
              // Public data survives session restoration, but must not populate
              // a cache belonging to a different account.
              return LearningRecord.from(response['data'] as Map);
            }
            _client.checkSession(epoch);
            _checkCacheOwner();
            if (revision != _revision) {
              throw ApiException(
                message: 'Danh sách đã thay đổi. Hãy tải lại.',
                code: 'COLLECTION_CHANGED',
              );
            }
            final value = LearningRecord.from(response['data'] as Map);
            primeImagePreviews(
              (value['items'] as List? ?? []).map(
                (item) => LearningRecord.from(item as Map),
              ),
            );
            if (_collectionCache.length >= 24) {
              _collectionCache.remove(_collectionCache.keys.first);
            }
            _collectionCache[key] = (value: value, saved: DateTime.now());
            return value;
          }().whenComplete(() {
            if (identical(_collectionPending[key], fetch)) {
              _collectionPending.remove(key);
            }
          });
      _collectionPending[key] = request = fetch;
    }
    final value = await request;
    return LearningRecord.from(jsonDecode(jsonEncode(value)) as Map);
  }

  Future<LearningRecord> _collectionWrite(
    String method,
    String path,
    LearningRecord body,
  ) async {
    final response = await switch (method) {
      'PATCH' => _client.patch(path, body: body),
      'PUT' => _client.put(path, body: body),
      'DELETE' => _client.delete(path, body: body),
      _ => _client.post(path, body: body),
    };
    invalidatePages();
    return LearningRecord.from(response['data'] as Map);
  }

  Future<LearningRecord> createCollection(
    String name,
    String description, {
    String avatarImage = '',
  }) => _collectionWrite('POST', '/sign-collections', {
    'name': name,
    'description': description,
    'avatarImage': avatarImage,
  });
  Future<LearningRecord> updateCollection(
    String id,
    String name,
    String description, {
    String? avatarImage,
  }) => _collectionWrite('PATCH', '/sign-collections/$id', {
    'name': name,
    'description': description,
    'avatarImage': ?avatarImage,
  });
  Future<LearningRecord> deleteCollection(String id) =>
      _collectionWrite('DELETE', '/sign-collections/$id', {});
  Future<LearningRecord> saveCollectionWord(
    String collectionId,
    LearningRecord word, {
    String? id,
  }) => _collectionWrite(
    id == null ? 'POST' : 'PATCH',
    '/sign-collections/$collectionId/personal-words${id == null ? '' : '/$id'}',
    word,
  );
  Future<LearningRecord> attachCollectionWords(
    String collectionId,
    List<String> wordIds,
  ) => _collectionWrite(
    'POST',
    '/sign-collections/$collectionId/personal-words/attach',
    {'wordIds': wordIds},
  );
  Future<LearningRecord> deleteCollectionWord(
    String collectionId,
    String wordId,
  ) => _collectionWrite(
    'DELETE',
    '/sign-collections/$collectionId/personal-words/$wordId',
    {},
  );
  Future<LearningRecord> collectionWord(
    String collectionId,
    String wordId,
  ) async => LearningRecord.from(
    (await _client.get(
          '/sign-collections/$collectionId/personal-words/$wordId',
        ))['data']
        as Map,
  );
  Future<LearningRecord> addCollectionEntries(
    String id,
    List<String> entries,
  ) => _collectionWrite('POST', '/sign-collections/$id/entries', {
    'entryIds': entries,
  });
  Future<LearningRecord> removeCollectionEntry(String id, String entryId) =>
      _collectionWrite('DELETE', '/sign-collections/$id/entries/$entryId', {});
  Future<LearningRecord> shareCollection(String id, bool enabled) =>
      _collectionWrite('POST', '/sign-collections/$id/share', {
        'enabled': enabled,
      });
  Future<LearningRecord> importCollection(String code) =>
      _collectionWrite('POST', '/sign-collections/import', {'code': code});
  Future<LearningRecord> updateCollectionPermissions(
    String id, {
    bool? allowSaveForLearning,
    bool? allowTeaching,
  }) async {
    final changes = <String, dynamic>{
      'allowSaveForLearning': ?allowSaveForLearning,
      'allowTeaching': ?allowTeaching,
    };
    if (changes.isEmpty) return {};
    return _collectionWrite(
      'PATCH',
      '/collection-teaching/$id/permissions',
      changes,
    );
  }

  Future<LearningRecord> collectionPermissionStatus(String code) async =>
      LearningRecord.from(
        (await _client.get(
              '/collection-teaching/shared/$code',
              queryParameters: {'kind': 'LEARN'},
            ))['data']
            as Map,
      );

  Future<LearningRecord> requestCollectionPermission(
    String code,
    String message,
  ) => _collectionWrite('POST', '/collection-teaching/shared/$code/request', {
    'kind': 'LEARN',
    'message': message.trim(),
  });

  Future<LearningRecord> collectionPermissionRequests(
    String id, {
    int page = 1,
  }) async => LearningRecord.from(
    (await _client.get(
          '/collection-teaching/$id/requests',
          queryParameters: {'page': '$page'},
        ))['data']
        as Map,
  );

  Future<LearningRecord> reviewCollectionPermission(
    String requestId,
    int version, {
    required bool approve,
  }) => _collectionWrite(
    'POST',
    '/collection-teaching/requests/$requestId/${approve ? 'approve' : 'reject'}',
    {'version': version},
  );

  Future<LearningRecord> publishCollection(String id, bool enabled) =>
      _collectionWrite('POST', '/sign-collections/$id/discovery', {
        'enabled': enabled,
      });
  Future<LearningRecord> reportSharedCollection(
    String code,
    String category,
    String details,
  ) => _collectionWrite('POST', '/shared-collections/$code/reports', {
    'category': category,
    'details': details,
  });
  Future<LearningRecord> requestCollectionReview(String id) =>
      _collectionWrite('POST', '/sign-collections/$id/moderation-review', {});
  Future<LearningRecord> saveSignNote(String id, String text) =>
      _collectionWrite('PUT', '/sign-notes/$id', {'text': text});
  Future<LearningRecord> signNote(String id) async => LearningRecord.from(
    (await _client.get('/sign-notes/$id'))['data'] as Map,
  );
  Future<LearningRecord> startCollectionQuiz(String id) async {
    _checkCacheOwner();
    final epoch = _client.sessionEpoch;
    final response = await _client.post('/sign-collections/$id/quiz', body: {});
    _client.checkSession(epoch);
    final quiz = decodeQuizMeanings(
      LearningRecord.from(response['data'] as Map),
    );
    _quizHandoff.clear();
    _quizHandoff['${quiz['_id']}'] = (quiz: quiz, saved: DateTime.now());
    return quiz;
  }

  Future<LearningRecord> quiz(String id) async {
    _checkCacheOwner();
    // Consume the start response once, only for this authenticated session.
    // Reopening or refreshing later still fetches authoritative server state.
    final initial = _quizHandoff.remove(id);
    if (initial != null &&
        DateTime.now().difference(initial.saved) <
            const Duration(seconds: 15)) {
      return LearningRecord.from(initial.quiz);
    }
    final response = await _client.get('/learning/quizzes/$id');
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> saveQuizAnswers(
    String id,
    List<String> answers, {
    String? assignmentId,
  }) async {
    final response = await _client.patch(
      '/learning/quizzes/$id/answers',
      body: {'answers': answers, 'assignmentId': ?assignmentId},
    );
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> saveQuizCapture(
    String id, {
    required String entryId,
    String recognizedLabel = '',
    String? cameraAttemptId,
    bool? selfCheck,
    bool? correct,
    String? bypassReason,
    String? assignmentId,
  }) async {
    final Map<String, dynamic> body;
    if (selfCheck == true) {
      body = {
        'entryId': entryId,
        'recognizedLabel': '',
        'selfCheck': true,
        'correct': correct == true,
        'bypassReason': bypassReason,
        'assignmentId': ?assignmentId,
      };
    } else if (cameraAttemptId != null && cameraAttemptId.isNotEmpty) {
      body = {
        'entryId': entryId,
        'recognizedLabel': '',
        'cameraAttemptId': cameraAttemptId,
        'assignmentId': ?assignmentId,
      };
    } else {
      body = {
        'entryId': entryId,
        'recognizedLabel': recognizedLabel,
        'assignmentId': ?assignmentId,
      };
    }
    final response = await _client.patch(
      '/learning/quizzes/$id/captures',
      body: body,
    );
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> quizHint(
    String id,
    String entryId, {
    String? assignmentId,
  }) async {
    final response = await _client.post(
      '/learning/quizzes/$id/hint',
      body: {'entryId': entryId, 'assignmentId': ?assignmentId},
    );
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> checkQuizAnswer(
    String id,
    String entryId,
    String answer, {
    bool skip = false,
    String? assignmentId,
  }) async {
    final response = await _client.post(
      '/learning/quizzes/$id/check',
      body: {
        'entryId': entryId,
        'answer': answer,
        'skip': skip,
        'assignmentId': ?assignmentId,
      },
    );
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> assessQuizAnswer(
    String id,
    String entryId,
    String assessment, {
    String? assignmentId,
  }) async {
    final response = await _client.post(
      '/learning/quizzes/$id/assessment',
      body: {
        'entryId': entryId,
        'assessment': assessment,
        'assignmentId': ?assignmentId,
      },
    );
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> submitQuiz(String id, {String? assignmentId}) async {
    final response = await _client.post(
      '/learning/quizzes/$id/submit',
      body: {'assignmentId': ?assignmentId},
    );
    invalidatePages();
    return decodeQuizMeanings(LearningRecord.from(response['data'] as Map));
  }

  Future<LearningRecord> coach() => _advice('coach');

  Future<LearningRecord> assistant() async {
    _checkCacheOwner();
    final epoch = _client.sessionEpoch;
    final response = await _client.get('/learning/assistant');
    _client.checkSession(epoch);
    return LearningRecord.from(response['data'] as Map);
  }

  Future<LearningRecord> quizAdvice(String id) =>
      _advice('quizzes/${Uri.encodeComponent(id)}/advice');

  Future<LearningRecord> analyzeProgress() => _advice('analysis');

  Future<LearningRecord> _advice(String feature) async {
    _checkCacheOwner();
    final epoch = _cacheEpoch, revision = _revision;
    var pending = _pendingAi[feature];
    if (pending == null) {
      late final Future<LearningRecord> request;
      request = _fetchAdvice(feature, epoch, revision).whenComplete(() {
        if (identical(_pendingAi[feature], request)) _pendingAi.remove(feature);
      });
      _pendingAi[feature] = pending = request;
    }
    final result = await pending;
    // Share an in-flight generation only; each caller owns its JSON result.
    return LearningRecord.from(jsonDecode(jsonEncode(result)) as Map);
  }

  Future<LearningRecord> _fetchAdvice(
    String feature,
    int epoch,
    int revision,
  ) async {
    final random = Random.secure();
    final key = List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
    final elapsed = Stopwatch()..start();
    dynamic response;
    for (var attempt = 0; attempt < 2; attempt++) {
      _checkAdviceOwner(epoch, revision);
      try {
        response = await _client.post(
          '/learning/$feature',
          body: {'async': true, 'requestKey': key},
        );
        break;
      } on NetworkException {
        if (attempt == 1) rethrow;
        await Future<void>.delayed(const Duration(seconds: 1));
      } on ServerException {
        if (attempt == 1) rethrow;
        await Future<void>.delayed(const Duration(seconds: 1));
      }
    }
    while (true) {
      _checkAdviceOwner(epoch, revision);
      final job = LearningRecord.from(response['data'] as Map);
      // Retain compatibility with servers that return the completed DTO directly.
      if (job['state'] == null) return job;
      if (job['state'] == 'completed' && job['result'] is Map) {
        return LearningRecord.from(job['result'] as Map);
      }
      if (job['state'] == 'failed') {
        throw ApiException(
          message: 'Chưa hoàn tất phân tích AI. Vui lòng thử lại.',
        );
      }
      if (job['state'] != 'pending' || job['id'] is! String) {
        throw ApiException(
          message: 'Trạng thái phân tích không hợp lệ. Vui lòng thử lại.',
        );
      }
      if (elapsed.elapsed > const Duration(minutes: 2)) {
        throw ApiException(
          message:
              'AI đang xử lý lâu hơn dự kiến. Vui lòng thử lại sau ít phút.',
          code: 'LEARNING_AI_TIMEOUT',
        );
      }
      await Future<void>.delayed(const Duration(seconds: 3));
      _checkAdviceOwner(epoch, revision);
      try {
        response = await _client.get(
          '/learning/ai-jobs/${Uri.encodeComponent(job['id'] as String)}',
        );
      } on NetworkException {
        // Keep the job ID so a brief mobile disconnect never restarts inference.
      } on ServerException {
        // A transient gateway error can be retried with the same private job ID.
      }
    }
  }

  void _checkAdviceOwner(int epoch, int revision) {
    _client.checkSession(epoch);
    if (revision != _revision) {
      throw ApiException(
        message: 'Tiến độ đã thay đổi. Vui lòng phân tích lại.',
        code: 'LEARNING_CHANGED',
      );
    }
  }

  Future<void> saveWord(LearningRecord word, {String? id}) async {
    if (id == null) {
      await _client.post('/learning/my-words', body: word);
    } else {
      await _client.patch('/learning/my-words/$id', body: word);
    }
  }

  Future<void> deleteWord(String id) async {
    await _client.delete('/learning/my-words/$id');
  }
}
