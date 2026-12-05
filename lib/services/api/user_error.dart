import 'dart:async';

import 'api_exception.dart';

/// Maps failures at the presentation boundary; never exposes transport details.
String userError(
  Object? error, {
  String fallback = 'Chưa thực hiện được yêu cầu. Vui lòng thử lại.',
}) {
  final raw = error is ApiException ? error.message : '$error';
  final code = error is ApiException ? error.code ?? '' : '';
  if (RegExp(r'(?:^|_)AI(?:_|$)').hasMatch(code) ||
      RegExp(
        r'Chay_AI|service AI|AI_UNAVAILABLE',
        caseSensitive: false,
      ).hasMatch(raw)) {
    return 'Tính năng AI tạm thời không khả dụng. Vui lòng thử lại sau.';
  }
  if (error is TimeoutException ||
      RegExp(r'timeout|timed out', caseSensitive: false).hasMatch(raw)) {
    return 'Máy chủ đang bận, thử lại sau ít phút.';
  }
  if (code == 'NETWORK_ERROR' ||
      RegExp(
        r'NETWORK_ERROR|SocketException|Failed to fetch|network error|connection refused',
        caseSensitive: false,
      ).hasMatch(raw)) {
    return 'Không có kết nối mạng. Kiểm tra mạng rồi bấm Thử lại.';
  }
  if (error is ApiException && (error.statusCode ?? 0) >= 500) {
    return 'Máy chủ đang bận, thử lại sau ít phút.';
  }
  if (RegExp(
    r'https?://|\.bat\b|ApiException|Exception|status:\s*null|\b(?:8001|8080)\b|STACK_TRACE',
    caseSensitive: false,
  ).hasMatch(raw)) {
    return fallback;
  }
  // Only readable localized business errors may pass through to users.
  if ((error is ApiException || error is String) &&
      RegExp(r'[À-ỹĐđ]').hasMatch(raw)) {
    return raw;
  }
  return fallback;
}
