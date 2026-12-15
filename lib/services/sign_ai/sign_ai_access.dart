import 'dart:async';

import 'package:http/http.dart' as http;

import '../../l10n/app_localizations.dart';
import '../api/api_client.dart';
import '../api/api_exception.dart';
import '../api/user_error.dart';
import 'sign_ai_config.dart';

/// One camera attempt owns its health request and timeout, including cancellation.
class AiAccessRequest {
  final _cancelled = Completer<void>();

  void cancel() {
    if (!_cancelled.isCompleted) _cancelled.complete();
  }

  void checkActive() {
    if (_cancelled.isCompleted) throw const AiAccessCancelled();
  }

  Future<T> wait<T>(Future<T> future, {Duration? timeout}) async {
    final result = Completer<T>();
    Timer? timer;
    if (_cancelled.isCompleted) result.completeError(const AiAccessCancelled());
    future.then(
      (value) {
        if (!result.isCompleted) result.complete(value);
      },
      onError: (Object error, StackTrace stack) {
        if (!result.isCompleted) result.completeError(error, stack);
      },
    );
    _cancelled.future.then((_) {
      if (!result.isCompleted) result.completeError(const AiAccessCancelled());
    });
    if (timeout != null) {
      timer = Timer(timeout, () {
        if (!result.isCompleted) {
          result.completeError(TimeoutException('AI health'));
        }
      });
    }
    try {
      return await result.future;
    } finally {
      timer?.cancel();
    }
  }
}

class AiAccessCancelled implements Exception {
  const AiAccessCancelled();
}

Future<String> loadAiStreamTicket({AiAccessRequest? request}) async {
  final access = request ?? AiAccessRequest();
  await ensureAiAvailable(SignAiConfig.gatewayUrl, request: access);
  access.checkActive();
  final result = await access.wait(
    ApiClient.instance.post('/ai/stream-ticket', body: {}),
  );
  return result['data']['ticket'] as String;
}

Future<void> ensureAiAvailable(
  String serviceUrl, {
  http.Client? client,
  AiAccessRequest? request,
}) async {
  final transport = client ?? http.Client();
  final access = request ?? AiAccessRequest();
  try {
    access.checkActive();
    final uri = Uri.parse(
      '${serviceUrl.replaceFirst(RegExp(r"/$"), "")}/health',
    );
    // A cold TEST host may need longer than the WebSocket handshake to wake up.
    final response = await access.wait(
      transport.get(uri),
      timeout: const Duration(seconds: 65),
    );
    if (response.statusCode != 200) {
      throw ApiException(
        message: 'AI service unavailable',
        code: response.statusCode == 504 ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE',
        statusCode: response.statusCode,
      );
    }
  } on TimeoutException {
    throw ApiException(message: 'AI service timeout', code: 'AI_TIMEOUT');
  } on http.ClientException {
    throw ApiException(
      message: 'AI service connection failed',
      code: 'AI_CONNECTION',
    );
  } finally {
    transport.close();
  }
}

String signAiError(Object error, AppLocalizations l10n) {
  if (error is TimeoutException ||
      error is ApiException && error.code == 'AI_TIMEOUT') {
    return l10n.aiServiceSlow;
  }
  if (error is ApiException &&
      (error.code == 'AI_CONNECTION' || error.code == 'NETWORK_ERROR')) {
    return l10n.aiServiceConnectionFailed;
  }
  if (error is ApiException &&
      (error.code == 'AI_UNAVAILABLE' || (error.statusCode ?? 0) >= 500)) {
    return l10n.aiServiceUnavailable;
  }
  // A failed WebSocket upgrade cannot establish whether the phone is offline.
  if (error is ApiException &&
      (error.statusCode == 401 || error.statusCode == 403)) {
    return userError(error, fallback: l10n.aiServiceConnectionFailed);
  }
  return l10n.aiServiceConnectionFailed;
}
