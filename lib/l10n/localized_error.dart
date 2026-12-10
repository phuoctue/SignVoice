import 'package:flutter/widgets.dart';

import '../services/api/api_exception.dart';
import '../services/api/user_error.dart';
import '../services/user/avatar_picker.dart';
import 'l10n.dart';

String localizedAvatarError(AppLocalizations copy, Object error) =>
    error is AvatarPickerException
    ? switch (error.failure) {
        AvatarPickerFailure.tooLarge => copy.restChooseImageSmallerThanKb(
          error.maxBytes! ~/ 1024,
        ),
        AvatarPickerFailure.unsupportedFormat =>
          copy.restChooseAJpgPngOrWebpImage,
      }
    : copy.restUnableToChooseAnImagePleaseRetry;

/// Legacy AppState failures retain only text, so English uses a safe fallback.
String? localizedStoredError(AppLocalizations copy, String? error) =>
    error == null || copy.localeName != 'en' ? error : copy.genericError;

String localizedUserError(BuildContext context, Object error) =>
    context.l10n.localeName == 'en'
    ? error is ApiException
          ? localizedError(context, error)
          : context.l10n.genericError
    : userError(error);

/// Translate stable API codes; unknown provider messages stay out of the UI.
String localizedError(BuildContext context, Object? error) {
  final copy = context.l10n;
  if (error is! ApiException) return copy.authFailed;
  if (error.statusCode == 429) return copy.rateLimited;
  if (error.statusCode == 423) return copy.accountLocked;
  if ((error.statusCode ?? 0) >= 500) return copy.serverBusy;
  return switch (error.code) {
    'AUTH_INVALID_CREDENTIALS' => copy.invalidCredentials,
    'AUTH_EMAIL_ALREADY_EXISTS' => copy.emailInUse,
    'USER_DISABLED' => copy.accountUnavailable,
    'AUTH_ACCOUNT_LOCKED' || 'ACCOUNT_LOCKED' => copy.accountLocked,
    'OAUTH_CANCELLED' => copy.oauthCancelled,
    'OAUTH_ACCOUNT_COLLISION' => copy.oauthCollision,
    'OAUTH_STATE_INVALID' ||
    'OAUTH_CODE_INVALID' ||
    'OAUTH_SESSION_MISSING' ||
    'OAUTH_IDENTITY_INVALID' => copy.oauthExpired,
    'OAUTH_DISABLED' => copy.oauthDisabled,
    'AUTH_REAUTHENTICATION_REQUIRED' => copy.reauthenticationRequired,
    'AUTH_PASSWORD_NOT_SUPPORTED' => copy.externalPasswordNotice,
    'NETWORK_ERROR' => copy.networkError,
    'UNAUTHORIZED' ||
    'AUTH_TOKEN_EXPIRED' ||
    'TOKEN_EXPIRED' ||
    'AUTH_SESSION_INVALID' ||
    'AUTH_REFRESH_TOKEN_INVALID' => copy.sessionExpired,
    'TOO_MANY_REQUESTS' => copy.rateLimited,
    'AUTH_TOKEN_INVALID' ||
    'RESET_TOKEN_INVALID' ||
    'AUTH_RESET_TOKEN_INVALID' => copy.invalidResetToken,
    'VALIDATION_ERROR' => copy.validationError,
    _ => copy.genericError,
  };
}
