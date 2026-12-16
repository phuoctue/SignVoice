import 'dart:convert';
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'api_config.dart';
import 'api_exception.dart';
import '../storage/secure_token_storage.dart';
import '../storage/token_store.dart';
import 'http_client_factory.dart';
import '../learning/offline_topic_store.dart';
import '../learning/learning_metrics.dart';

/// HTTP client with authentication and error handling
class ApiClient {
  final _learningMetrics = LearningMetrics(log: kDebugMode ? debugPrint : null);
  static ApiClient? _instance;
  final http.Client _client;
  final TokenStore _tokenStorage;
  final _offlineStores = <OfflineTopicStore>{};
  Future<String?> Function()? _offlineOwner;
  void registerOfflineStore(
    OfflineTopicStore store,
    Future<String?> Function() owner,
  ) {
    _offlineStores.add(store);
    store.bindSession(authenticatedOfflineOwner, _offlineSessionCurrent);
    _offlineOwner = owner;
  }

  bool _offlineSessionEnded = false;
  Future<String?> authenticatedOfflineOwner() async {
    final epoch = _sessionEpoch;
    final generation = SecureTokenStorage.offlineSessionGeneration;
    if (!_offlineSessionCurrent() ||
        (await _tokenStorage.getAccessToken())?.isNotEmpty != true ||
        (await _tokenStorage.getRefreshToken())?.isNotEmpty != true) {
      return null;
    }
    final prefs = await SharedPreferences.getInstance();
    final id = prefs.getString(ApiConfig.userIdKey);
    if (!_offlineSessionCurrent() ||
        epoch != _sessionEpoch ||
        generation != SecureTokenStorage.offlineSessionGeneration) {
      return null;
    }
    return id == null || id.isEmpty ? null : '${ApiConfig.baseUrl}:$id';
  }

  bool _offlineSessionCurrent() => !_offlineSessionEnded && !_loggingOut;

  void _revokeOfflineSession() {
    _offlineSessionEnded = true;
    for (final store in _offlineStores) {
      store.revokeSession();
    }
  }

  Future<void> _purgeOfflineOwner({String? nextUserId}) async {
    final tokens = _tokenStorage;
    final userId = tokens is SecureTokenStorage
        ? await tokens.getUserId()
        : null;
    final previous = userId == null
        ? await _offlineOwner?.call()
        : '${ApiConfig.baseUrl}:$userId';
    final nextOwner = nextUserId == null
        ? null
        : '${ApiConfig.baseUrl}:$nextUserId';
    if (previous != null &&
        (previous != nextOwner || !await tokens.isAuthenticated())) {
      await Future.wait(
        _offlineStores.map((store) => store.purgeOwner(previous)),
      );
    }
    for (final store in _offlineStores) {
      await store.initialize(
        purgeWithoutSession:
            previous == null || !await tokens.isAuthenticated(),
      );
      await store.recoverPurges();
    }
    if (nextUserId != null) {
      for (final store in _offlineStores) {
        await store.activateOwner('${ApiConfig.baseUrl}:$nextUserId');
      }
    }
  }

  Future<void> prepareOfflineAccount(String? userId) =>
      _purgeOfflineOwner(nextUserId: userId);
  final ValueNotifier<int> sessionInvalidated = ValueNotifier(0);
  final ValueNotifier<int> libraryChanged = ValueNotifier(0);
  final ValueNotifier<int> learningChanged = ValueNotifier(0);
  String? _libraryRevision;
  Future<void> refreshLibraryRevision() async {
    final response = await get('/library/version', requiresAuth: false);
    final revision = response['data']?['revision'];
    if (revision is! String || revision.isEmpty) return;
    if (_libraryRevision != null && _libraryRevision != revision) {
      _invalidateReads();
      libraryChanged.value++;
    }
    _libraryRevision = revision;
  }

  Future<void>? _refreshing;
  bool _loggingOut = false;
  int _sessionEpoch = 0;
  final _sessionRequests = <Completer<void>>{};
  void _abortSessionRequests() {
    for (final request in _sessionRequests) {
      if (!request.isCompleted) request.complete();
    }
    _sessionRequests.clear();
  }

  Future<void> _sessionWrites = Future<void>.value();
  final _reads = <String, Future<dynamic>>{};
  int _readGeneration = 0;
  void _invalidateReads() {
    _readGeneration++;
    _reads.clear();
  }

  int get sessionEpoch => _sessionEpoch;
  void checkSession(int epoch) {
    if (epoch != _sessionEpoch) {
      throw ApiException(
        message: 'Tài khoản đã thay đổi. Vui lòng thực hiện lại.',
        code: 'SESSION_CHANGED',
        statusCode: 409,
      );
    }
  }

  int beginAuthentication() {
    _abortSessionRequests();
    _learningMetrics.clear();
    _revokeOfflineSession();
    _invalidateReads();
    _refreshing = null;
    _loggingOut = false;
    return ++_sessionEpoch;
  }

  Future<void> writeSession(int epoch, Future<void> Function() operation) {
    final result = Completer<void>();
    _sessionWrites = _sessionWrites.then((_) async {
      try {
        checkSession(epoch);
        await operation();
        checkSession(epoch);
        result.complete();
      } catch (error, stack) {
        result.completeError(error, stack);
      }
    });
    return result.future;
  }

  ApiClient({http.Client? client, TokenStore? tokenStorage})
    : _client = client ?? createHttpClient(),
      _tokenStorage = tokenStorage ?? SecureTokenStorage.instance {
    if (_tokenStorage is SecureTokenStorage) {
      _offlineStores.add(OfflineTopicStore.instance);
      OfflineTopicStore.instance.bindSession(
        authenticatedOfflineOwner,
        _offlineSessionCurrent,
      );
    }
  }

  static ApiClient get instance {
    _instance ??= ApiClient();
    return _instance!;
  }

  /// Build full URL
  String _buildUrl(String endpoint) {
    final url = '${ApiConfig.baseUrl}$endpoint';
    return url;
  }

  /// Get headers with optional authentication
  Future<Map<String, String>> _getHeaders({bool includeAuth = true}) async {
    final headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (includeAuth) {
      final token = await _tokenStorage.getAccessToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }

    return headers;
  }

  /// Handle HTTP response
  Future<dynamic> _handleResponse(http.Response response, {int? epoch}) async {
    final statusCode = response.statusCode;

    // Try to parse response body
    dynamic body;
    try {
      final payload = response.body;
      body = payload.isEmpty
          ? null
          : payload.length >= 64 * 1024
          ? await compute(jsonDecode, payload)
          : jsonDecode(payload);
    } catch (e) {
      body = {'message': response.body};
    }
    if (epoch != null) checkSession(epoch);

    // Handle success
    if (statusCode >= 200 && statusCode < 300) {
      return body;
    }

    // Extract error message
    String message = 'Request failed';
    String? code;
    Map<String, dynamic>? details;

    if (body is Map<String, dynamic>) {
      if (body['error'] != null && body['error'] is Map) {
        final error = body['error'] as Map<String, dynamic>;
        message = error['message'] ?? message;
        code = error['code'];
        details = error['details'];
        if (statusCode == 409 && body['data'] is Map) {
          details = Map<String, dynamic>.from(body['data']);
        }
      } else {
        message = body['message'] ?? message;
        code = body['code'];
      }
    }

    // Throw appropriate exception
    switch (statusCode) {
      case 401:
        if (code == 'REAUTH_REQUIRED') {
          throw ApiException(message: message, code: code, statusCode: 401);
        }
        if (code == 'TOKEN_EXPIRED' || code == 'AUTH_TOKEN_EXPIRED') {
          throw TokenExpiredException(message: message);
        }
        throw UnauthorizedException(
          message: message,
          code: code ?? 'UNAUTHORIZED',
        );
      case 403:
        throw ForbiddenException(
          message: message,
          code: code ?? 'FORBIDDEN',
          details: details,
        );
      case 404:
        throw NotFoundException(message: message);
      case 400:
        throw ValidationException(
          message: message,
          details: details,
          code: code ?? 'VALIDATION_ERROR',
        );
      case 500:
      case 502:
      case 503:
        throw ServerException(message: message);
      default:
        throw ApiException(
          message: message,
          code: code,
          statusCode: statusCode,
          details: details,
        );
    }
  }

  Never _handleError(Object error) {
    if (error is ApiException) throw error;
    if (error is http.ClientException || error is TimeoutException) {
      throw NetworkException(
        message: 'Không thể kết nối máy chủ. Vui lòng thử lại.',
      );
    }
    throw ApiException(message: 'Phản hồi máy chủ không hợp lệ.');
  }

  Future<void> _invalidateSession({int? expectedEpoch}) async {
    if (expectedEpoch != null && expectedEpoch != _sessionEpoch) return;
    _abortSessionRequests();
    _learningMetrics.clear();
    _revokeOfflineSession();
    final epoch = ++_sessionEpoch;
    _invalidateReads();
    _refreshing = null;
    try {
      await writeSession(epoch, () async {
        var purged = false;
        try {
          await _purgeOfflineOwner();
          purged = true;
        } finally {
          final tokens = _tokenStorage;
          if (!purged && tokens is SecureTokenStorage) {
            // Keep the previous identity as a fallback if journaling itself failed.
            await tokens.clearTokens();
          } else {
            await tokens.clearAll();
          }
        }
      });
    } on ApiException {
      return;
    } finally {
      if (epoch == _sessionEpoch) sessionInvalidated.value++;
    }
  }

  Future<void> clearSession({int? expectedEpoch}) =>
      _invalidateSession(expectedEpoch: expectedEpoch);

  /// Concurrent requests share one refresh operation; both tokens are rotated.
  Future<void> refreshToken({bool duringLogout = false}) async {
    if (_loggingOut && !duringLogout) {
      throw UnauthorizedException(message: 'Vui lòng đăng nhập lại.');
    }
    final pending = _refreshing;
    if (pending != null) return pending;
    final operation = _performRefresh(_sessionEpoch);
    _refreshing = operation;
    try {
      await operation;
    } finally {
      if (identical(_refreshing, operation)) _refreshing = null;
    }
  }

  void sessionStarted({int? expectedEpoch}) {
    if (expectedEpoch != null) {
      checkSession(expectedEpoch);
    } else {
      _abortSessionRequests();
      _sessionEpoch++;
    }
    _offlineSessionEnded = false;
    _loggingOut = false;
    _invalidateReads();
  }

  /// Finish any token rotation before revoking the current device session.
  Future<void> logout({bool allDevices = false}) async {
    final epoch = _sessionEpoch;
    try {
      for (final store in _offlineStores) {
        store.recordLogout();
      }
      _loggingOut = true;
      _abortSessionRequests();
      _revokeOfflineSession();
      final pending = _refreshing;
      if (pending != null) {
        try {
          await pending;
        } on ApiException {
          // The server may already have revoked the session.
        }
      }
      checkSession(epoch);
      await post(
        '${ApiConfig.authEndpoint}/${allDevices ? 'logout-all' : 'logout'}',
      );
    } finally {
      await _invalidateSession(expectedEpoch: epoch);
    }
  }

  Future<void> _performRefresh(int epoch) async {
    final generation = SecureTokenStorage.offlineSessionGeneration;
    try {
      final previousOwner = _offlineStores.isEmpty
          ? null
          : await authenticatedOfflineOwner();
      // Retained identity may reject an account change, but cannot grant access.
      final expectedOwner = previousOwner ?? await _offlineOwner?.call();
      checkSession(epoch);
      final refresh = await _tokenStorage.getRefreshToken();
      if (refresh == null || refresh.isEmpty) {
        throw UnauthorizedException(message: 'Vui lòng đăng nhập lại.');
      }
      final response = await _client
          .post(
            Uri.parse(_buildUrl('${ApiConfig.authEndpoint}/refresh')),
            headers: await _getHeaders(includeAuth: false),
            body: jsonEncode({'refreshToken': refresh}),
          )
          .timeout(ApiConfig.receiveTimeout);
      final data = await _handleResponse(response, epoch: epoch);
      final tokens = data?['data'];
      if (data?['success'] != true ||
          tokens?['accessToken'] is! String ||
          tokens?['refreshToken'] is! String ||
          (tokens['accessToken'] as String).isEmpty ||
          (tokens['refreshToken'] as String).isEmpty) {
        throw UnauthorizedException(message: 'Vui lòng đăng nhập lại.');
      }
      final access = tokens['accessToken'] as String;
      final parts = access.split('.');
      final claims = parts.length == 3
          ? jsonDecode(
              utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
            ) as Map
          : null;
      final returnedUser =
          claims?['userId'] ?? claims?['sub'] ?? tokens['user']?['id'];
      if (expectedOwner != null &&
          expectedOwner != '${ApiConfig.baseUrl}:$returnedUser') {
        throw UnauthorizedException(message: 'Refresh changed account.');
      }
      checkSession(epoch);
      if (generation != SecureTokenStorage.offlineSessionGeneration ||
          (previousOwner != null && _offlineSessionEnded && !_loggingOut)) {
        throw UnauthorizedException(message: 'Refresh session ended.');
      }
      final preserveOfflineSession =
          previousOwner != null && !_offlineSessionEnded && !_loggingOut;
      await writeSession(epoch, () async {
        checkSession(epoch);
        if (generation != SecureTokenStorage.offlineSessionGeneration) {
          throw UnauthorizedException(message: 'Refresh session ended.');
        }
        final storage = _tokenStorage;
        if (storage is SecureTokenStorage) {
          await storage.saveTokens(
            accessToken: access,
            refreshToken: tokens['refreshToken'],
            rotatingSession: preserveOfflineSession,
          );
        } else {
          await storage.saveTokens(
            accessToken: access,
            refreshToken: tokens['refreshToken'],
          );
        }
      });
      if (preserveOfflineSession &&
          generation != SecureTokenStorage.offlineSessionGeneration) {
        throw UnauthorizedException(message: 'Refresh session ended.');
      }
      // One owner check for the whole refresh, shared by every registered store.
      final owner = _offlineStores.isEmpty
          ? null
          : await authenticatedOfflineOwner();
      checkSession(epoch);
      if (previousOwner != null && owner != previousOwner && !_loggingOut) {
        throw UnauthorizedException(message: 'Refresh session ended.');
      }
      for (final store in _offlineStores) {
        store.confirmSession(owner);
      }
      checkSession(epoch);
    } on ApiException {
      await _invalidateSession(expectedEpoch: epoch);
      rethrow;
    } catch (error) {
      await _invalidateSession(expectedEpoch: epoch);
      _handleError(error);
    }
  }

  Future<dynamic> _request(
    String method,
    String endpoint, {
    Map<String, String>? queryParameters,
    dynamic body,
    bool requiresAuth = true,
    Duration? timeout,
    Future<void>? abortTrigger,
  }) => _learningMetrics.request(
    endpoint,
    method,
    body,
    () => _transport(
      method,
      endpoint,
      queryParameters: queryParameters,
      body: body,
      requiresAuth: requiresAuth,
      timeout: timeout,
      abortTrigger: abortTrigger,
    ),
  );

  Future<dynamic> _transport(
    String method,
    String endpoint, {
    Map<String, String>? queryParameters,
    dynamic body,
    bool requiresAuth = true,
    Duration? timeout,
    Future<void>? abortTrigger,
  }) async {
    final epoch = _sessionEpoch;
    final aborted = Completer<void>();
    if (abortTrigger != null) {
      _sessionRequests.add(aborted);
      unawaited(
        abortTrigger.then((_) {
          if (!aborted.isCompleted) aborted.complete();
        }),
      );
    }
    try {
      for (var attempt = 0; attempt < 2; attempt++) {
        if (requiresAuth) checkSession(epoch);
        final headers = await _getHeaders(includeAuth: requiresAuth);
        if (requiresAuth) checkSession(epoch);
        try {
          final uri = Uri.parse(_buildUrl(endpoint))
              .replace(queryParameters: queryParameters);
          final request =
              (abortTrigger == null
                    ? http.Request(method, uri)
                    : http.AbortableRequest(
                        method,
                        uri,
                        abortTrigger: aborted.future,
                      ))
                ..headers.addAll(headers);
          if (body != null) request.body = jsonEncode(body);
          final response = await _client
              .send(request)
              .then(http.Response.fromStream)
              .timeout(
                timeout ?? ApiConfig.receiveTimeout,
                onTimeout: () {
                  if (!aborted.isCompleted) aborted.complete();
                  throw TimeoutException('Request deadline');
                },
              );
          if (requiresAuth) checkSession(epoch);
          final result = await _handleResponse(
            response,
            epoch: requiresAuth ? epoch : null,
          );
          if (requiresAuth) checkSession(epoch);
          if (abortTrigger != null && aborted.isCompleted) {
            throw http.RequestAbortedException(uri);
          }
          return result;
        } on TokenExpiredException {
          checkSession(epoch);
          if (!requiresAuth || attempt > 0) {
            if (requiresAuth) await _invalidateSession(expectedEpoch: epoch);
            throw UnauthorizedException(message: 'Phiên đăng nhập đã hết hạn.');
          }
          // Another request may already have rotated the access token.
          final current = await _tokenStorage.getAccessToken();
          if (headers['Authorization'] ==
              (current == null ? null : 'Bearer $current')) {
            await refreshToken(
              duringLogout:
                  _loggingOut &&
                  (endpoint == '${ApiConfig.authEndpoint}/logout' ||
                      endpoint == '${ApiConfig.authEndpoint}/logout-all'),
            );
          }
        } on UnauthorizedException {
          if (requiresAuth) await _invalidateSession(expectedEpoch: epoch);
          rethrow;
        } catch (error) {
          _handleError(error);
        }
      }
      throw UnauthorizedException(message: 'Vui lòng đăng nhập lại.');
    } finally {
      _sessionRequests.remove(aborted);
    }
  }

  Future<dynamic> get(
    String endpoint, {
    Map<String, String>? queryParameters,
    bool requiresAuth = true,
    Duration? timeout,
    Future<void>? abortTrigger,
  }) {
    // Independently cancellable reads must not share a transport.
    if (abortTrigger != null) {
      return _request(
        'GET',
        endpoint,
        queryParameters: queryParameters,
        requiresAuth: requiresAuth,
        timeout: timeout,
        abortTrigger: abortTrigger,
      ).then(_copyJson);
    }
    final query = queryParameters?.entries.toList()
      ?..sort((a, b) => a.key.compareTo(b.key));
    final key = jsonEncode([
      _sessionEpoch,
      _readGeneration,
      requiresAuth,
      timeout?.inMicroseconds,
      _buildUrl(endpoint),
      if (query != null) {for (final entry in query) entry.key: entry.value},
    ]);
    var request = _reads[key];
    if (request == null) {
      late final Future<dynamic> operation;
      operation =
          _request(
            'GET',
            endpoint,
            queryParameters: queryParameters,
            requiresAuth: requiresAuth,
            timeout: timeout,
          ).whenComplete(() {
            if (identical(_reads[key], operation)) _reads.remove(key);
          });
      request = operation;
      if (_reads.length < 64) _reads[key] = operation;
    }
    // Share transport only; callers must never share mutable JSON objects.
    // Completed responses are not cached, so each later read checks server ACLs.
    return request.then(_copyJson);
  }

  static dynamic _copyJson(dynamic value) => switch (value) {
    Map value => <String, dynamic>{
      for (final entry in value.entries)
        entry.key as String: _copyJson(entry.value),
    },
    List value => [for (final item in value) _copyJson(item)],
    _ => value,
  };

  Future<dynamic> _mutation(
    String method,
    String endpoint, {
    dynamic body,
    bool requiresAuth = true,
    Duration? timeout,
  }) async {
    _invalidateReads();
    try {
      final result = await _request(
        method,
        endpoint,
        body: body,
        requiresAuth: requiresAuth,
        timeout: timeout,
      );
      if (endpoint.startsWith('/learning/')) learningChanged.value++;
      return result;
    } finally {
      // Reads started during a write must not be joined by its refresh.
      _invalidateReads();
    }
  }

  Future<dynamic> post(
    String endpoint, {
    dynamic body,
    bool requiresAuth = true,
    Duration? timeout,
  }) => _mutation(
    'POST',
    endpoint,
    body: body,
    requiresAuth: requiresAuth,
    timeout: timeout,
  );
  Future<dynamic> put(
    String endpoint, {
    dynamic body,
    bool requiresAuth = true,
  }) => _mutation('PUT', endpoint, body: body, requiresAuth: requiresAuth);
  Future<dynamic> patch(
    String endpoint, {
    dynamic body,
    bool requiresAuth = true,
  }) => _mutation('PATCH', endpoint, body: body, requiresAuth: requiresAuth);
  Future<dynamic> delete(
    String endpoint, {
    dynamic body,
    bool requiresAuth = true,
  }) => _mutation('DELETE', endpoint, body: body, requiresAuth: requiresAuth);

  void dispose() {
    _abortSessionRequests();
    _invalidateReads();
    _client.close();
    sessionInvalidated.dispose();
    libraryChanged.dispose();
    learningChanged.dispose();
  }
}
