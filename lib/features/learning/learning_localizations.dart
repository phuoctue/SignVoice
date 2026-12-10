import 'package:flutter/widgets.dart';

import '../../l10n/l10n.dart';
import '../../l10n/localized_error.dart';
import '../../services/api/api_exception.dart';
import '../../services/api/user_error.dart';
import '../../services/learning/sentence_service.dart';
import 'learning_notebook_models.dart';

String reviewQueueMessage(BuildContext context, ReviewQueue queue) {
  final copy = context.l10n;
  if (copy.localeName != 'en') return queue.message;
  if (queue.items.isNotEmpty) return copy.learnQueueChooseDuration;
  if (queue.degraded) return copy.learnTodaySReviewQueueIsTemporarilyIncomplete;
  return queue.remaining == 0
      ? copy.learnYouReachedTodaySReviewGoal
      : copy.learnQueueNoDueItems;
}

String learningError(BuildContext context, Object error, {String? fallback}) {
  if (context.l10n.localeName != 'en') {
    return userError(error, fallback: fallback ?? context.l10n.genericError);
  }
  return error is ApiException
      ? localizedError(context, error)
      : fallback ?? context.l10n.genericError;
}

/// Cursor/controller messages remain internal values; locale changes only copy.
String learningMessage(BuildContext context, String message) {
  if (context.l10n.localeName != 'en') return message;
  final copy = context.l10n;
  return switch (message) {
    '' => '',
    'Đã lưu vị trí' => copy.learnPositionSaved,
    'Đã dùng vị trí đã lưu' => copy.learnSavedPositionUsed,
    'Ngoại tuyến · vị trí đang chờ đồng bộ.' =>
      copy.learnOfflinePositionPending,
    'Chưa đồng bộ · vị trí đang chờ đồng bộ.' => copy.learnPositionPending,
    'Chưa tải được chủ đề. Hãy thử lại.' =>
      copy.learnUnableToLoadTopicPleaseTryAgain,
    _ => copy.learnUnableToLoadContentPleaseTryAgain,
  };
}

String sentenceErrorMessage(BuildContext context, SentenceErrorInfo error) {
  final copy = context.l10n;
  if (copy.localeName != 'en') return error.message;
  return switch (error.kind) {
    SentenceErrorKind.lockedWords => copy.learnSentenceWordsLocked,
    SentenceErrorKind.contentUnavailable ||
    SentenceErrorKind.notFound => copy.learnSentenceUnavailable,
    SentenceErrorKind.insufficientDistractors =>
      copy.learnSentenceChoicesUnavailable,
    SentenceErrorKind.orderNotApproved => copy.learnSentenceOrderUnavailable,
    SentenceErrorKind.contentChanged => copy.learnSentenceChanged,
    SentenceErrorKind.expired => copy.learnSentenceExpired,
    SentenceErrorKind.alreadySubmitted => copy.learnSentenceSubmitted,
    SentenceErrorKind.invalidInput => copy.validationError,
    SentenceErrorKind.rateLimited => copy.rateLimited,
    SentenceErrorKind.guestExpired => copy.learnYourTrialSessionExpiredSignInTo,
    SentenceErrorKind.authExpired => copy.sessionExpired,
    SentenceErrorKind.network => copy.networkError,
  };
}
