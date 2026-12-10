// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get noticeReminderTitle => 'Time to learn signs';

  @override
  String get noticeReminderBody =>
      'Take a few minutes to learn and review signs with SignVoice.';

  @override
  String get noticeStudyChannel => 'Study reminders';

  @override
  String get noticeStudyChannelDescription => 'Your chosen study schedule';

  @override
  String get noticeUpdatesChannel => 'SignVoice notifications';

  @override
  String get noticeUpdatesDescription => 'New signs and sign review';

  @override
  String get noticeTestTitle => 'SignVoice study reminder';

  @override
  String get noticeTestBody =>
      'Device notifications are working. Let\'s learn signs!';

  @override
  String get noticeScheduleTestTitle => 'SignVoice study schedule test';

  @override
  String get noticeScheduleTestBody =>
      'Your phone\'s reminder schedule is working.';

  @override
  String get noticePermissionRequired =>
      'Allow notifications in the app settings.';

  @override
  String get noticeInboxError => 'Could not load notifications. Try again.';

  @override
  String get noticePushRegisterError =>
      'Could not register push notifications. On-device study reminders still work independently.';

  @override
  String get noticePushRetryError =>
      'Could not register push notifications. Try again when online.';

  @override
  String get noticeDisplayError =>
      'Could not show the notification. Check app permissions.';

  @override
  String get noticePushInitializeError =>
      'Could not initialize Firebase push notifications. On-device study reminders still work.';

  @override
  String get noticeUpdateError =>
      'Could not update notifications on this device.';

  @override
  String get noticeScheduleMissing =>
      'The schedule has not been installed on this device.';

  @override
  String get noticeScheduleError =>
      'Could not schedule reminders on your phone. Check permissions and try again.';

  @override
  String get noticeInitializeError =>
      'Could not initialize notifications on this device.';

  @override
  String get noticeTestScheduleMissing =>
      'Could not install the test schedule.';

  @override
  String get back => 'Back';

  @override
  String get cancel => 'Cancel';

  @override
  String get save => 'Save';

  @override
  String get confirm => 'Confirm';

  @override
  String get retry => 'Retry';

  @override
  String get refresh => 'Refresh';

  @override
  String get home => 'Home';

  @override
  String get learning => 'Learning';

  @override
  String get history => 'History';

  @override
  String get profile => 'Profile';

  @override
  String get profilePage => 'Profile';

  @override
  String get admin => 'Administration';

  @override
  String get communication => 'Communication';

  @override
  String get conversations => 'Conversations';

  @override
  String get overview => 'Overview';

  @override
  String get logout => 'Sign out';

  @override
  String get account => 'Account';

  @override
  String get guest => 'Guest';

  @override
  String get accountData => 'Account data';

  @override
  String get loadFailed => 'Unable to load data.';

  @override
  String get access => 'Access';

  @override
  String get forbidden => 'You do not have access to this page.';

  @override
  String get notFound => 'Page not found';

  @override
  String get invalidLink => 'Invalid link';

  @override
  String get missingPage => 'This page does not exist or its link has changed.';

  @override
  String get accountClosed =>
      'Your account has been closed. Your data is still retained.';

  @override
  String get tagline => 'Connecting people, bridging distances';

  @override
  String get onboardingSign => 'Turn signs into speech';

  @override
  String get onboardingSpeech => 'Follow speech as text';

  @override
  String get onboardingDictionary => 'Explore Vietnamese Sign Language';

  @override
  String get onboardingSignDescription =>
      'Use the camera to recognize hand signs and turn them into text or speech.';

  @override
  String get onboardingSpeechDescription =>
      'Turn Vietnamese speech into large, readable text to help deaf and hard-of-hearing people join conversations.';

  @override
  String get onboardingDictionaryDescription =>
      'An interactive Vietnamese Sign Language dictionary with guides to everyday signs.';

  @override
  String get skip => 'Skip';

  @override
  String get start => 'Get started';

  @override
  String get continueLabel => 'Continue';

  @override
  String get emailRequired => 'Enter your email.';

  @override
  String get emailInvalid => 'Enter a valid email address.';

  @override
  String get passwordShort => 'Use at least 8 characters for your password.';

  @override
  String get oauthUnavailable =>
      'Unable to check Google sign-in. Email sign-in is still available.';

  @override
  String get termsRequired => 'Accept the terms to continue.';

  @override
  String get googleFailed => 'Unable to sign in with Google.';

  @override
  String get authMethods => 'Choose Google or email to sign in.';

  @override
  String get registered => 'Account created. Sign in to continue.';

  @override
  String get loginFailed => 'Unable to sign in. Please try again.';

  @override
  String get loginHeading => 'Sign in to SignVoice';

  @override
  String get loginDescription => 'Stay connected with SignVoice.';

  @override
  String get fullName => 'Full name';

  @override
  String get nameExample => 'Your full name';

  @override
  String get nameRequired => 'Enter your full name.';

  @override
  String get password => 'Password';

  @override
  String get passwordHint => 'At least 8 characters';

  @override
  String get showPassword => 'Show password';

  @override
  String get hidePassword => 'Hide password';

  @override
  String get passwordLettersDigits =>
      'Your password must contain letters and numbers.';

  @override
  String get confirmPassword => 'Confirm password';

  @override
  String get repeatPassword => 'Re-enter your password';

  @override
  String get showConfirmation => 'Show password confirmation';

  @override
  String get hideConfirmation => 'Hide password confirmation';

  @override
  String get confirmationMismatch => 'Passwords do not match.';

  @override
  String get acceptTerms =>
      'I agree to the Terms of Service and Privacy Policy.';

  @override
  String get forgotPasswordLink => 'Forgot password?';

  @override
  String get createAccount => 'Create account';

  @override
  String get signIn => 'Sign in';

  @override
  String get retryAuthMethods => 'Retry sign-in methods';

  @override
  String get or => 'or';

  @override
  String get googleContinue => 'Continue with Google';

  @override
  String get registerLink => 'No account? Sign up';

  @override
  String get requestFailed => 'Unable to send your request. Please try again.';

  @override
  String get forgotPassword => 'Forgot password';

  @override
  String get checkEmail => 'Check your email';

  @override
  String get recoverAccount => 'Recover your account';

  @override
  String get resetEmailSent =>
      'If an account exists for this email, you will receive a password reset link. Check your spam folder too. The link expires in 15 minutes.';

  @override
  String get resetEmailPrompt =>
      'Enter your email to request a password reset link.';

  @override
  String get sending => 'Sending...';

  @override
  String get sendRequest => 'Send request';

  @override
  String get backToSignIn => 'Back to sign in';

  @override
  String get passwordChangeFailed =>
      'Unable to change your password. Please try again.';

  @override
  String get resetPassword => 'Reset password';

  @override
  String get passwordChanged => 'Password changed';

  @override
  String get createNewPassword => 'Create a new password';

  @override
  String get sessionsRevoked =>
      'Previous sessions have been revoked. Sign in with your new password.';

  @override
  String get resetInvalid => 'This link is invalid. Please request a new link.';

  @override
  String get newLink => 'Request a new link';

  @override
  String get passwordRules =>
      'Use 8–128 characters, including at least one letter and one number.';

  @override
  String get newPassword => 'New password';

  @override
  String get passwordLong => 'Use no more than 128 characters.';

  @override
  String get passwordLetterNumber =>
      'Your password must contain a letter and a number.';

  @override
  String get repeatNewPassword => 'Re-enter new password';

  @override
  String get repeatMismatch => 'Passwords do not match.';

  @override
  String get saving => 'Saving...';

  @override
  String get saveNewPassword => 'Save new password';

  @override
  String get createSignInPassword => 'Create a sign-in password';

  @override
  String get changePassword => 'Change password';

  @override
  String get passwordCreatedNotice =>
      'Password created. You can sign in with Google or your email and new password.';

  @override
  String get passwordChangedNotice =>
      'Password changed. Sign in again with your new password.';

  @override
  String get passwordSaveFailed =>
      'Unable to change your password. Please try again.';

  @override
  String get externalPasswordNotice =>
      'Google accounts manage passwords with Google. If you previously used only Facebook, contact support through the Privacy page to verify ownership. Trial users need to create an email account first.';

  @override
  String get googlePasswordNotice =>
      'Create a password for your current Google email. Google and email/password sign-in will share your account and learning progress. You must have signed in with Google in the last 10 minutes. Sign in again after creating your password.';

  @override
  String get changePasswordNotice =>
      'Enter your current password and enter your new password twice. Sign in again on your devices after changing it.';

  @override
  String get currentPassword => 'Current password';

  @override
  String get currentPasswordHint => 'Enter your current password';

  @override
  String get currentPasswordRequired => 'Enter your current password.';

  @override
  String get newPasswordHint => 'Enter your new password';

  @override
  String get newPasswordRules =>
      'Use 8–128 characters with letters and numbers, different from your current password.';

  @override
  String get passwordDifferent =>
      'Your new password must differ from your current password.';

  @override
  String get repeatNewPasswordHint => 'Re-enter your new password exactly';

  @override
  String get repeatNewPasswordRequired => 'Re-enter your new password.';

  @override
  String get repeatNotMatching => 'Passwords do not match.';

  @override
  String get newPasswordValidation =>
      'Use 8–128 characters with letters and numbers.';

  @override
  String get voiceSettings => 'Voice settings';

  @override
  String get appearance => 'Appearance & Accessibility';

  @override
  String get settingsFailed => 'Unable to save settings.';

  @override
  String get guestChoices =>
      'You are using a trial. These choices stay on this device and transfer to your account when you sign in.';

  @override
  String get speechSpeed => 'Speech speed';

  @override
  String get speechPitch => 'Pitch';

  @override
  String get autoPlay => 'Auto-play';

  @override
  String get autoSpeakDescription => 'Read aloud when a sentence is confirmed';

  @override
  String get previewVoice => 'Preview voice';

  @override
  String get vietnameseVoice =>
      'Vietnamese voice availability depends on your browser or device.';

  @override
  String get theme => 'Theme';

  @override
  String get systemTheme => 'System';

  @override
  String get lightTheme => 'Light';

  @override
  String get darkTheme => 'Dark';

  @override
  String get fontSize => 'Text size';

  @override
  String get highContrast => 'High contrast';

  @override
  String get settingsSync => 'Applies immediately and syncs with your account.';

  @override
  String get language => 'Language / Ngôn ngữ';

  @override
  String get languageScope =>
      'Interface language. Sign content and speech remain Vietnamese.';

  @override
  String get localeOffline =>
      'Saved on this device. It will sync when you reconnect.';

  @override
  String get collapseNavigation => 'Collapse navigation';

  @override
  String get expandNavigation => 'Expand navigation';

  @override
  String get collapse => 'Collapse';

  @override
  String get sidebarAccount => 'Navigation account';

  @override
  String get accountMenu => 'Account menu';

  @override
  String get guestData => 'Guest data and expiry';

  @override
  String get studySchedule => 'Study schedule';

  @override
  String get administrator => 'Administrator';

  @override
  String get staff => 'Staff';

  @override
  String get user => 'User';

  @override
  String get pleaseSignIn => 'Please sign in to continue.';

  @override
  String get rewards => 'Rewards';

  @override
  String get rewardDescription => 'Badges and learning streak milestones';

  @override
  String get onboardingAgain => 'View the getting started guide';

  @override
  String get onboardingAgainDescription => 'Goals, camera and learning path';

  @override
  String get adminArea => 'Administration';

  @override
  String get adminPermissions => 'Access based on account permissions';

  @override
  String get editProfile => 'Edit profile';

  @override
  String get accountDetails => 'Account details and role';

  @override
  String get privacy => 'Privacy';

  @override
  String get privacyDescription => 'Policies, sessions and personal data';

  @override
  String get application => 'Application';

  @override
  String get voiceDescription => 'Speed, pitch and automatic speech';

  @override
  String get appearanceDescription => 'Dark mode, text size and high contrast';

  @override
  String get reminder => 'Study reminders';

  @override
  String get reminderDescription => 'Reminder times and days';

  @override
  String get dataSync => 'Data sync';

  @override
  String get dataSyncDescription => 'Dictionary and conversation backup status';

  @override
  String get other => 'Other';

  @override
  String get about => 'About';

  @override
  String get aboutDescription => 'SignVoice version and terms';

  @override
  String get endTrial => 'End trial';

  @override
  String get synced => 'Synced';

  @override
  String get unknownDevice => 'Unknown device';

  @override
  String get unknownTime => 'Time unavailable';

  @override
  String get genericError =>
      'Unable to complete your request. Please try again.';

  @override
  String get networkError =>
      'No network connection. Check your connection and try again.';

  @override
  String get serverBusy => 'The server is busy. Try again in a few minutes.';

  @override
  String get sessionExpired =>
      'Your session has expired. Please sign in again.';

  @override
  String get invalidCredentials => 'Incorrect email or password.';

  @override
  String get emailInUse => 'This email is already in use.';

  @override
  String get rateLimited => 'Too many attempts. Please try again later.';

  @override
  String get invalidResetToken =>
      'The password reset link is invalid or has expired.';

  @override
  String get validationError => 'Please check the information you entered.';

  @override
  String fontSizeValue(int pixels, int percent) {
    final intl.NumberFormat pixelsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String pixelsString = pixelsNumberFormat.format(pixels);
    final intl.NumberFormat percentNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String percentString = percentNumberFormat.format(percent);

    return '${pixelsString}px ($percentString%)';
  }

  @override
  String get authFailed => 'Unable to authenticate. Please try again.';

  @override
  String get accountUnavailable =>
      'This account is unavailable. Please contact support.';

  @override
  String get accountLocked => 'This account is locked. Please try again later.';

  @override
  String get oauthCancelled => 'Google sign-in was cancelled.';

  @override
  String get oauthCollision =>
      'An account already uses this email. Sign in with your existing method.';

  @override
  String get oauthExpired =>
      'Your Google sign-in session is invalid or has expired. Please try again.';

  @override
  String get oauthDisabled =>
      'Google sign-in is unavailable. Please use email.';

  @override
  String get reauthenticationRequired =>
      'Sign in again with Google before creating a password.';

  @override
  String get offlineLearning => 'Offline learning';

  @override
  String get offlineDescription =>
      'Download topics · View status · Sync when online';

  @override
  String get notifications => 'Notifications';

  @override
  String get closeNotifications => 'Close notifications';

  @override
  String historySummary(int total, int pageSize) {
    final intl.NumberFormat totalNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String totalString = totalNumberFormat.format(total);
    final intl.NumberFormat pageSizeNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String pageSizeString = pageSizeNumberFormat.format(pageSize);

    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: '$totalString records',
      one: '1 record',
      zero: 'No records',
    );
    return '$_temp0 · $pageSizeString items/page';
  }

  @override
  String unreadNotifications(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Notifications, $countString unread',
      one: 'Notifications, 1 unread',
      zero: 'Notifications',
    );
    return '$_temp0';
  }

  @override
  String get offlineEmpty => 'Downloads, storage and results waiting to sync';

  @override
  String offlinePending(int topics, int pending) {
    final intl.NumberFormat topicsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String topicsString = topicsNumberFormat.format(topics);
    final intl.NumberFormat pendingNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String pendingString = pendingNumberFormat.format(pending);

    return '$topicsString downloaded topics · $pendingString waiting to sync';
  }

  @override
  String offlineConflicts(int topics, int conflicts) {
    final intl.NumberFormat topicsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String topicsString = topicsNumberFormat.format(topics);
    final intl.NumberFormat conflictsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String conflictsString = conflictsNumberFormat.format(conflicts);

    return '$topicsString downloaded topics · $conflictsString conflicts to resolve';
  }

  @override
  String get syncLoading => 'Loading data from the server...';

  @override
  String get syncNever => 'Data has not been loaded yet.';

  @override
  String get favoriteSigns => 'Favorite signs';

  @override
  String get syncNow => 'Sync now';

  @override
  String get syncDone => 'Your saved data has been reloaded from the server.';

  @override
  String get syncFailed => 'Unable to sync.';

  @override
  String get syncDescription =>
      'Sync your profile, settings, favorites and conversations from the server.';

  @override
  String lastSynced(String time) {
    return 'Last loaded: $time';
  }
}
