// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get classScanQr => 'Scan QR code';

  @override
  String get classQrInvalid => 'Invalid QR code. Scan a SignVoice class code.';

  @override
  String get classQrPermission => 'Allow camera access to scan a class code.';

  @override
  String get classQrUnavailable =>
      'Could not open the camera. Please try again.';

  @override
  String get classQrOpenSettings => 'Open settings';

  @override
  String get classQrSettingsFailed =>
      'Could not open settings. Allow camera access in the app settings.';

  @override
  String get classCodeShortHint => 'Preview only — you won\'t join yet.';

  @override
  String get classAliasShort => 'Name in class';

  @override
  String get classQrHint => 'Point the camera at the class QR code';

  @override
  String get classQrTorchOn => 'Turn on flashlight';

  @override
  String get classQrTorchOff => 'Turn off flashlight';

  @override
  String get learnCameraDiagnosticCode => 'Error code';

  @override
  String get aiServiceUnavailable =>
      'AI recognition is currently unavailable. Please try again later.';

  @override
  String get aiServiceSlow =>
      'AI recognition is taking too long to respond. Please try again later.';

  @override
  String get aiServiceConnectionFailed =>
      'Could not connect to AI recognition. Please try again.';

  @override
  String get collectionPublishTitle => 'Publish collection to Explore?';

  @override
  String get collectionAllowLearn => 'Allow saving for learning';

  @override
  String get collectionAllowLearnHelp =>
      'When off, learners must ask you before saving a copy.';

  @override
  String get collectionAllowTeach => 'Allow use for teaching';

  @override
  String get collectionAllowTeachHelp =>
      'When off, teachers must ask you before using this collection to teach.';

  @override
  String get collectionPermissionsChanged =>
      'Permissions changed elsewhere. The latest values are shown; review them and publish again.';

  @override
  String get collectionPermissionConflict =>
      'The request changed or cannot be sent again yet. Refresh and check its status.';

  @override
  String get collectionRequestLearn => 'Ask to save for learning';

  @override
  String get collectionRequestLearnHelp =>
      'Send a request to the owner. Once approved, you can save a copy to learn.';

  @override
  String get collectionRequestMessage => 'Message (optional)';

  @override
  String get collectionRequestSend => 'Send request';

  @override
  String get collectionRequestPending => 'Waiting for the owner\'s approval';

  @override
  String get collectionRequestApproved => 'Request approved';

  @override
  String get collectionRequestRejected => 'Request declined';

  @override
  String get collectionRequestRevoked => 'Permission revoked';

  @override
  String get collectionRequestCooldown =>
      'You can reapply 24 hours after a request was declined or permission was revoked.';

  @override
  String get collectionRequestsTitle => 'Collection permission requests';

  @override
  String get collectionRequestsEmpty => 'No requests yet.';

  @override
  String get collectionRequestKindLearn => 'Save for learning';

  @override
  String get collectionRequestKindTeach => 'Use for teaching';

  @override
  String get collectionRequestApprove => 'Approve';

  @override
  String get collectionRequestDecline => 'Decline';

  @override
  String get collectionRequestConfirm => 'Confirm';

  @override
  String get classMyTitle => 'My classes';

  @override
  String get classMyIntro =>
      'Join classes, review invitations and manage your consent.';

  @override
  String get classRefresh => 'Refresh classes';

  @override
  String get classJoinTitle => 'Join a class';

  @override
  String get classCode => 'Class code or link';

  @override
  String get classCodeHelp =>
      'Paste a class code or a link from a QR code. Opening a link only previews the class.';

  @override
  String get classPreview => 'Preview class';

  @override
  String get classInvitations => 'Your invitations';

  @override
  String get classTeacher => 'Teacher';

  @override
  String get classReview => 'Review and consent';

  @override
  String get classDecline => 'Decline invitation';

  @override
  String get classMyEmpty =>
      'You have not joined a class yet. Enter a code or open an invitation from your teacher.';

  @override
  String get classArchived => 'Archived';

  @override
  String get classPending => 'Pending approval';

  @override
  String get classActive => 'Active member';

  @override
  String get classSuspended => 'This class is suspended.';

  @override
  String get classWaiting =>
      'Waiting for teacher approval. You can cancel your request at any time.';

  @override
  String get classRenewHelp =>
      'The consent terms have changed. Your teacher cannot see your information until you consent again.';

  @override
  String get classRenew => 'Review and renew consent';

  @override
  String get classLeave => 'Leave class';

  @override
  String get classLeaveConfirm =>
      'Leave this class and withdraw consent? Your information stops being shown immediately. Your personal learning data is kept.';

  @override
  String get classPrevious => 'Previous page';

  @override
  String get classNext => 'Next page';

  @override
  String get classLoading => 'Loading classes…';

  @override
  String get classConsentTitle => 'Before joining this class';

  @override
  String get classUnverified => 'Draft class · teacher awaiting approval';

  @override
  String get classConsentSummary =>
      'You agree to share your name and assigned learning progress, including prior learning, with your teacher. Your email, videos and private activity are not shared. Leave the class to stop sharing; CSV files already downloaded by the teacher cannot be recalled.';

  @override
  String get classConsentPhase =>
      'Classes currently support membership only. Assignments and progress dashboards will be added later.';

  @override
  String get classConsentLeave =>
      'You can withdraw consent by leaving at any time. Your information stops being shown immediately; your personal learning data is kept.';

  @override
  String get classAlias => 'Your name in this class';

  @override
  String get classAliasHelp =>
      'Your account name is filled in when available. You can edit it, up to 40 characters; do not use an email or link.';

  @override
  String get classAliasInvalid =>
      'Use 1–40 characters without email addresses, links or control characters.';

  @override
  String get classEligibility =>
      'I confirm that I am at least 16 years old or a learning centre student.';

  @override
  String get classAccept => 'Consent and join';

  @override
  String get classOpen => 'Join immediately after consenting';

  @override
  String get classApprove => 'Teacher approval required';

  @override
  String get classAliasEdit => 'Change class name';

  @override
  String get classAliasClear => 'Use a safe random name';

  @override
  String get classCodeInvalid => 'This class code is invalid or expired.';

  @override
  String get classFull =>
      'The class or waiting list is full. Please contact your teacher.';

  @override
  String get classConsentChanged =>
      'The consent terms have changed. Preview the class again before joining.';

  @override
  String get classRemovedError =>
      'You were removed from this class. Contact your teacher to request permission to rejoin.';

  @override
  String get classActionFailed =>
      'The action could not be completed. Refresh and try again.';

  @override
  String get learnCameraNoCameraCount => 'Not applicable: no camera';

  @override
  String get learnCameraPermissionDeniedCount =>
      'Not applicable: camera permission not granted';

  @override
  String get learnContinueWithoutCamera => 'Continue without camera';

  @override
  String get learnCameraNotApplicable => 'Camera: not applicable';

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
  String get noticePermissionExplanation =>
      'Allow SignVoice notifications to receive study reminders and updates in your notification shade, even when the app is closed. Your app icon shows an unread count or dot depending on your launcher. You can turn this permission off in your phone settings.';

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
  String get classesTab => 'Classes';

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
  String get voiceHint =>
      'The voice follows the app language by default. If a voice is missing, install its speech data on your device.';

  @override
  String voiceName(String code) {
    String _temp0 = intl.Intl.selectLogic(code, {
      'en': 'English',
      'other': 'Vietnamese',
    });
    return '$_temp0';
  }

  @override
  String voiceMissing(Object language) {
    return 'The $language voice is unavailable. Check your speech engine and install voice data on your device.';
  }

  @override
  String voiceReady(Object language) {
    return 'The $language voice is ready. Tap Play to listen.';
  }

  @override
  String voiceInstall(Object language) {
    return 'Install $language voice';
  }

  @override
  String voiceReading(Object language) {
    return 'Reading in $language…';
  }

  @override
  String voiceDevice(Object language) {
    return 'Using the $language voice installed on your device.';
  }

  @override
  String get voiceSettingsPath => 'Open device settings → Text-to-speech.';

  @override
  String get translationInvalid =>
      'Shorten the sentence or remove special characters. Use up to 40 words or phrases of up to 40 characters each.';

  @override
  String get translationUnavailable =>
      'Translation is temporarily unavailable. Your original sentence is still here. Try again later.';

  @override
  String get translationNetwork =>
      'Couldn’t connect to the translation service. Check your connection and try again.';

  @override
  String get translationAuth => 'Sign in again to translate a sentence.';

  @override
  String get translationLimited =>
      'Too many translation requests. Wait a minute and try again.';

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
  String get settingsSync => 'Applies immediately and syncs with your account.';

  @override
  String get language => 'Language / Ngôn ngữ';

  @override
  String get languageScope =>
      'Interface language. You can choose a different voice in Voice settings.';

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
  String get onboardingAgainDescription =>
      'Goals, camera, sign recognition and learning path';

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
  String get voiceDescription => 'Language, speed, pitch and automatic speech';

  @override
  String get appearanceDescription => 'Dark mode, text size and language';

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

  @override
  String get learnNoResultsPendingSync => 'No results pending sync.';

  @override
  String get learnNext => 'Next';

  @override
  String get learnFeedbackReviewSuggestions => 'Feedback & review suggestions';

  @override
  String get learnSomeResultsConflictWithServerDataChoose =>
      'Some results conflict with server data. Choose Open topic, Reload topic or Discard conflicting result below.';

  @override
  String get learnUnableToLoadTopicPleaseTryAgain =>
      'Unable to load topic. Please try again.';

  @override
  String get learnTapADayToSeeWordsStudied =>
      'Tap a day to see words studied and reviewed.';

  @override
  String get learnWaitingForTheFirstCameraFrame =>
      'Waiting for the first camera frame...';

  @override
  String get learnYouRecalledItYourself => 'You recalled it yourself';

  @override
  String get learnWatchSignVideo => 'Watch sign video';

  @override
  String get learnNoSyncAttemptsYet => 'No sync attempts yet';

  @override
  String get learnWordsYouHaveNeverOpenedOrPractised =>
      'Words you have never opened or practised.';

  @override
  String get learnWithSupport => 'With support';

  @override
  String get learnMeaningYouRecallVietnamese =>
      'Meaning you recall (Vietnamese)';

  @override
  String get learnStudyRecorded => 'Study recorded';

  @override
  String learnSpeedP0(Object? p0) {
    return 'Speed $p0';
  }

  @override
  String get learnWatchSampleAt05Speed => 'Watch sample at 0.5× speed';

  @override
  String get learnUnableToGetAIFeedbackYourScore =>
      'Unable to get AI feedback. Your score and results are saved.';

  @override
  String get learnYouReachedTheReportingLimitPleaseTry =>
      'You reached the reporting limit. Please try again tomorrow.';

  @override
  String get learnWatchAgain => 'Watch again';

  @override
  String get learnReview => 'Review';

  @override
  String get learnUnlockedSentencesComplete => 'Unlocked sentences complete!';

  @override
  String get learnNoWordsLeftInThisSection => 'No words left in this section';

  @override
  String get learnStudyAndReviewAttemptsWillAppearHere =>
      'Study and review attempts will appear here when recorded.';

  @override
  String get learnPlayVideo => 'Play video';

  @override
  String get learnClearTheSearchOrSelectAll =>
      'Clear the search or select All.';

  @override
  String get learnGetReviewSuggestions => 'Get review suggestions';

  @override
  String get learnPractiseAgainFromTheStart => 'Practise again from the start';

  @override
  String learnP0P1Complete(Object? p0, Object? p1) {
    return '$p0/$p1 complete';
  }

  @override
  String learnTopicP0P1(Object? p0, Object? p1) {
    return 'Topic $p0/$p1';
  }

  @override
  String get learnUnableToSubmitYourChoicesAreKept =>
      'Unable to submit. Your choices are kept; please retry.';

  @override
  String learnChooseAnAnswerForQuestionP0Before(Object? p0) {
    return 'Choose an answer for question $p0 before submitting.';
  }

  @override
  String get learnConfirmDiscard => 'Confirm discard';

  @override
  String learnLessonP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Lesson $p0 / $p1 · $p2';
  }

  @override
  String get learnUpdatingTodaySReviewQueue => 'Updating Today’s review queue…';

  @override
  String get learnYouConfirmedTheSameMeaningReviewAgain =>
      'You confirmed the same meaning · review again';

  @override
  String get learnSearchSubtopics => 'Search subtopics';

  @override
  String learnTopicP0OfP1P2P3P4(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
    Object? p5,
  ) {
    return 'Topic $p0 of $p1, $p2, $p3, $p4 words$p5';
  }

  @override
  String get learnPause => 'Pause';

  @override
  String get learnDailyProgress => 'Daily progress';

  @override
  String get learnCompletedFilesAreKeptForResumingInterrupted =>
      'Completed files are kept for resuming. Interrupted files download again. Updating fetches new topic content.';

  @override
  String get learnChoicesAreSavedWhenChangingQuestionsOr =>
      'Choices are saved when changing questions or submitting. You can return to change an answer.';

  @override
  String get learnAHandLeftTheFrameOrWas =>
      'A hand left the frame or was hidden. Keep it visible throughout the sign.';

  @override
  String get learnSummaryOfYourLearningData => 'Summary of your learning data';

  @override
  String learnP0P1SentencesUnderstood(Object? p0, Object? p1) {
    return '$p0/$p1 sentences understood';
  }

  @override
  String learnP0ResultsPendingSyncP1ConflictsTo(Object? p0, Object? p1) {
    return '$p0 results pending sync · $p1 conflicts to resolve';
  }

  @override
  String get learnPreparingSuggestionsYouCanViewYourResults =>
      'Preparing suggestions. You can view your results while waiting.';

  @override
  String get learnLearningAssistant => 'Learning assistant';

  @override
  String get learnCameraPermissionHasNotBeenGranted =>
      'Camera permission has not been granted';

  @override
  String get learnSelfPractice => 'Self-practice';

  @override
  String get learnUnderstood => 'Understood';

  @override
  String get learnVIETNAMESEMEANING => 'VIETNAMESE MEANING';

  @override
  String get learnUnableToSendTheReportYouCan =>
      'Unable to send the report. You can try again.';

  @override
  String get learnYourAnswerIsCloseCheckAccentsSpelling =>
      'Your answer is close. Check accents, spelling and meaning before assessing it yourself.';

  @override
  String get learnPreviousWord => 'Previous word';

  @override
  String get learnLessonsInThisGroup => 'Lessons in this group';

  @override
  String get learnPracticeReview => 'Practice / Review';

  @override
  String get learnUnableToPlaySignVideo => 'Unable to play sign video';

  @override
  String get learnWaitingForHandAndPoseLandmarks =>
      'Waiting for hand and pose landmarks…';

  @override
  String get learnTryReloadingInAFewMinutes =>
      'Try reloading in a few minutes.';

  @override
  String get learnLearningWordsBecomeRememberedWhenAnsweredCorrectly =>
      'Learning words become Remembered when answered correctly on the first attempt.';

  @override
  String learnQuestionP0P1(Object? p0, Object? p1) {
    return 'Question $p0 / $p1';
  }

  @override
  String get learnCreateNewWord => 'Create new word';

  @override
  String get learnTemporaryResultsRemainOnThisDeviceOpen =>
      'Temporary results remain on this device. Open the matching topic, download the latest version or discard the conflicting result so other attempts can sync.';

  @override
  String get learnTopicsInProgress => 'Topics in progress';

  @override
  String get learnWatchTheSampleTryToRecallThen =>
      'Watch the sample, try to recall, then enter the meaning below.';

  @override
  String get learnMoveToEnd => 'Move to end';

  @override
  String get learnUnableToSaveYourCurrentInputIs =>
      'Unable to save. Your current input is kept.';

  @override
  String get learnSaveWeeklyGoal => 'Save weekly goal';

  @override
  String get learnLetSRelearnThisWord => 'Let’s relearn this word';

  @override
  String get learnConnectingToAI => 'Connecting to AI';

  @override
  String get learnNoLessonsYet => 'No lessons yet';

  @override
  String get learnChooseAFamiliarTopicViewImagesAnd =>
      'Choose a familiar topic. View images and videos and study groups of 10 words.';

  @override
  String get learnYouHaveAnUnfinishedPracticeSession =>
      'You have an unfinished practice session.';

  @override
  String get learnAWordQualifiesWhenAllQuizzesAre =>
      'A word qualifies when all quizzes are correct on the first attempt and required camera practice is passed or exempt.';

  @override
  String learnP0Lessons(Object? p0) {
    return '$p0 lessons';
  }

  @override
  String get learnWatchTheVideoOrImageSequenceThen =>
      'Watch the video or image sequence, then choose a Vietnamese answer.';

  @override
  String learnLessonP0(Object? p0) {
    return 'Lesson $p0';
  }

  @override
  String get learnReferenceMeaningAIDraftAwaitingEditorialReview =>
      'Reference meaning (AI draft, awaiting editorial review)';

  @override
  String get learnWatchTheSampleThenPractiseWithThe =>
      'Watch the sample, then practise with the camera.';

  @override
  String get learnReportReceivedThankYou => 'Report received. Thank you!';

  @override
  String get learnTryTheSignAgain => 'Try the sign again';

  @override
  String learnCameraRecognizedP0(Object? p0) {
    return 'Camera recognized: $p0';
  }

  @override
  String learnLessonP0P1P2P3TapFor(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Lesson $p0, $p1$p2$p3. Tap for sign details';
  }

  @override
  String get learnWordsSentences => 'words/sentences';

  @override
  String get learnReviewResults => 'Review results';

  @override
  String learnLessonProgressP0OfP1(Object? p0, Object? p1) {
    return 'Lesson progress $p0 of $p1';
  }

  @override
  String learnManageP0PendingSync(Object? p0) {
    return 'Manage ($p0 pending sync)';
  }

  @override
  String learnBestP0(Object? p0) {
    return 'Best $p0%';
  }

  @override
  String get learnSending => 'Sending…';

  @override
  String get learnCheck => 'Check';

  @override
  String learnP0GroupsP1(Object? p0, Object? p1) {
    return '$p0 groups $p1';
  }

  @override
  String get learnUnableToLoadMistakesPleaseTryAgain =>
      'Unable to load mistakes. Please try again.';

  @override
  String learnDiscardOnlyThePendingResultForP0(Object? p0) {
    return 'Discard only the pending result for \"$p0\" on this device. Existing server progress is kept.';
  }

  @override
  String get learnTheMobileDefaultIsRecallMeaningFor =>
      'The mobile default is Recall meaning for active recall. You can switch to Choose correct meaning; your choice will be saved.';

  @override
  String get learnMeaning => 'Meaning';

  @override
  String learnP0QuestionsStillNotAnsweredCorrectly(Object? p0) {
    return '$p0 questions still not answered correctly';
  }

  @override
  String learnPreviousTopicP0(Object? p0) {
    return 'Previous topic: $p0';
  }

  @override
  String get learnPassed => 'Passed';

  @override
  String get learnSentenceReview => 'Sentence review';

  @override
  String learnP0OfflineSyncConflicts(Object? p0) {
    return '$p0 offline sync conflicts';
  }

  @override
  String get learnLoadingQuestionVideo => 'Loading question video…';

  @override
  String get learnTopicsWithPublishedWordsWillAppearHere =>
      'Topics with published words will appear here.';

  @override
  String get learnYouFoundTheMeaning => 'You found the meaning';

  @override
  String get learnPractiseWithTheSample => 'Practise with the sample';

  @override
  String get learnYourCurrentInputHasNotBeenSaved =>
      'Your current input has not been saved. Save to continue later.';

  @override
  String learnStep2ReviewDueSentencesP0(Object? p0) {
    return 'Step 2 · Review due sentences ($p0)';
  }

  @override
  String get learnNextQuestion => 'Next question';

  @override
  String get learnComponentWords => ' component words';

  @override
  String get learnCorrectAnswer => 'correct answer';

  @override
  String get learnDownloadedLearnOffline => 'Downloaded · Learn offline';

  @override
  String get learnViewStepsAsImages => 'View steps as images';

  @override
  String get learnUnableToLoadTheWordListPlease =>
      'Unable to load the word list. Please try again.';

  @override
  String get learnThisWordDoesNotRequireCameraPractice =>
      'This word does not require camera practice.';

  @override
  String learnReviewP0DueSentences(Object? p0) {
    return 'Review $p0 due sentences';
  }

  @override
  String get learnLoadWeeklyGoal => 'Load weekly goal';

  @override
  String learnTodaySReviewP0P1P2Attempts(Object? p0, Object? p1, Object? p2) {
    return 'Today’s review: $p0/$p1 · $p2 attempts left';
  }

  @override
  String get learnSaveExit => 'Save & exit';

  @override
  String learnThereAreP0SentencesDueEachBatch(Object? p0, Object? p1) {
    return 'There are $p0 sentences due. Each batch has up to $p1; the daily goal is flexible, so you can continue in another batch.';
  }

  @override
  String get learnNextLesson => 'Next lesson';

  @override
  String get learnOpenATopicInExploreAndTap =>
      'Open a topic in Explore and tap Download for offline learning or the download icon at the top.';

  @override
  String get learnNotCorrectYetObserveTheSignAnd =>
      'Not correct yet. Observe the sign and retry.';

  @override
  String get learnTheContentVersionChanged => 'The content version changed.';

  @override
  String get learnExploreDictionary => 'Explore dictionary';

  @override
  String learnP0FrequentlyMissedWordsArePrioritisedFor(Object? p0) {
    return '$p0 frequently missed words are prioritised for review';
  }

  @override
  String get learnAfterSubmittingACameraQuizWordsThat =>
      'After submitting a camera quiz, words that did not match will appear here.';

  @override
  String get learnNoRecordsFound => 'No records found';

  @override
  String get learnCameraPractice => 'Camera practice';

  @override
  String get learnNotStarted => 'Not started';

  @override
  String get learnChooseATopicInExploreAndTap =>
      'Choose a topic in Explore and tap Start learning.';

  @override
  String learnPositionP0P1(Object? p0, Object? p1) {
    return 'Position $p0: $p1';
  }

  @override
  String get learnResendCameraResult => 'Resend camera result';

  @override
  String get learnUnableToOpenReviewPleaseTryAgain =>
      'Unable to open review. Please try again.';

  @override
  String get learnBackToDictionary => 'Back to Dictionary';

  @override
  String learnP0P1Words(Object? p0, Object? p1) {
    return '$p0/$p1 words';
  }

  @override
  String get learnReorder => 'Reorder';

  @override
  String learnQuestionStepP0(Object? p0) {
    return 'question, step $p0';
  }

  @override
  String get learnYouViewedAllLessonsInThisTopic =>
      'You viewed all lessons in this topic.';

  @override
  String get learnPleaseWait => 'Please wait…';

  @override
  String get learnLoadingVideo => 'Loading video...';

  @override
  String learnP0(Object? p0) {
    return '$p0';
  }

  @override
  String learnDateP0StudiedP1WordsReviewedP2(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Date $p0: studied $p1 words · reviewed $p2 words/sentences';
  }

  @override
  String get learnLoadNextSentenceBatch => 'Load next sentence batch';

  @override
  String get learnPreviousPage => 'Previous page';

  @override
  String get learnWatchTheDirectionOfMovementAgainAt =>
      'Watch the direction of movement again at 0.5× speed.';

  @override
  String get learnWordSelfCheckResult => 'Word self-check result';

  @override
  String get learnWordsAppearHereAutomaticallyAFewDays =>
      'Words appear here automatically a few days after becoming Remembered. Study signs and answer correctly on the first practice attempt to start spaced review.';

  @override
  String learnFilteringPageP0P1ChangePageTo(Object? p0, Object? p1) {
    return 'Filtering page $p0/$p1. Change page to find more.';
  }

  @override
  String learnEnterAWholeNumberFrom1To(Object? p0) {
    return 'Enter a whole number from 1 to $p0.';
  }

  @override
  String get learnRemembered => 'Remembered';

  @override
  String get learnGoalVietnamese => 'Goal (Vietnamese)';

  @override
  String learnSelectedP0P1(Object? p0, Object? p1) {
    return 'Selected $p0/$p1';
  }

  @override
  String get learnPublicDictionary => 'Public dictionary';

  @override
  String get learnWatchVideoAndChooseAnAnswer =>
      'Watch video and choose an answer';

  @override
  String get learn075 => '0.75×';

  @override
  String learnStepP0P1(Object? p0, Object? p1) {
    return 'Step $p0/$p1';
  }

  @override
  String get learnProgressWasNotUpdated => 'Progress was not updated.';

  @override
  String get learnAIDidNotReturnACameraResult =>
      'AI did not return a camera result within 15 seconds. Try reconnecting.';

  @override
  String get learnTheHandsRequiredByTheSampleWere =>
      'The hands required by the sample were not tracked enough. Keep them visible throughout the sign.';

  @override
  String get learnNewWordsDay => 'New words/day';

  @override
  String learnRecognizedP0YouCanSaveTheResult(Object? p0) {
    return 'Recognized: $p0. You can save the result.';
  }

  @override
  String get learn05 => '0.5×';

  @override
  String get learnViewEachStep => 'View each step';

  @override
  String get learnUnableToLoadTheLearningAssistantPlease =>
      'Unable to load the learning assistant. Please try again.';

  @override
  String get learnFirstAttemptDidNotPass => 'First attempt did not pass';

  @override
  String get learnArrangeTheSignsInTheCorrectOrder =>
      'Arrange the signs in the correct order';

  @override
  String get learn28Seconds => '2–8 seconds';

  @override
  String get learnEachCorrectlyRecognizedSignEarns10Points =>
      'Each correctly recognized sign earns 10 points and moves to Remembered. Unmatched words stay in Needs review.';

  @override
  String get learnSubmitReview => 'Submit review?';

  @override
  String get learnAIIsWritingFeedbackScoresAndAnswers =>
      'AI is writing feedback. Scores and answers are saved; you can review them while waiting.';

  @override
  String get learnReviewGoalComplete => 'Review goal complete';

  @override
  String get learnAIAssistantSuggestions => 'AI assistant suggestions';

  @override
  String learnUnderstoodP0P1SentencesUnlockedP2P3(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Understood $p0/$p1 sentences · Unlocked $p2/$p3';
  }

  @override
  String learnRemovedP0FromTheSequence(Object? p0) {
    return 'Removed “$p0” from the sequence.';
  }

  @override
  String learnSyncP0(Object? p0) {
    return 'Sync: $p0';
  }

  @override
  String get learnReviewSign => 'Review sign';

  @override
  String get learnVideoIsProcessedOnlyOnYourDevice =>
      'Video is processed only on your device';

  @override
  String get learnEdit => 'Edit';

  @override
  String get learnNeedsReview => 'Needs review';

  @override
  String get learnUnableToLoadStatisticsPleaseTryAgain =>
      'Unable to load statistics. Please try again.';

  @override
  String get learnStay => 'Stay';

  @override
  String get learnSearchWordsInTopic => 'Search words in topic';

  @override
  String get learnViewSampleAndMeaning => 'View sample and meaning';

  @override
  String get learnRecalledCorrectly => 'Recalled correctly';

  @override
  String get learnTheOfflineSessionClosedBecauseTheAccount =>
      'The offline session closed because the account or download changed.';

  @override
  String learnP0StudiedP1ReviewedP2(Object? p0, Object? p1, Object? p2) {
    return '$p0: studied $p1, reviewed $p2';
  }

  @override
  String learnSyncConflictP0(Object? p0) {
    return 'Sync conflict · $p0';
  }

  @override
  String get learnSentencesDue => 'Sentences due';

  @override
  String get learnExitWithoutSaving => 'Exit without saving';

  @override
  String get learnTheSentenceOrTopicWasArchivedOr =>
      'The sentence or topic was archived or unpublished.';

  @override
  String get learnCorrectInThisSession => 'Correct in this session';

  @override
  String learnReviewNextSentenceBatchP0SentencesLeft(Object? p0) {
    return 'Review next sentence batch ($p0 sentences left)';
  }

  @override
  String learnExampleVietnameseP0(Object? p0) {
    return 'Example (Vietnamese): $p0';
  }

  @override
  String get learnPractiseCameraAgain => 'Practise camera again';

  @override
  String get learnDeleteDownload => 'Delete download?';

  @override
  String get learnAutomaticReviewReminders => 'Automatic review reminders';

  @override
  String get learnPreviousLessonGroup => 'Previous lesson group';

  @override
  String learnMatchedSignP0(Object? p0) {
    return 'Matched sign “$p0”';
  }

  @override
  String learnP0WordsP1Unresolved(Object? p0, Object? p1) {
    return '$p0 words · $p1 unresolved';
  }

  @override
  String get learnGoToNextSentence => 'Go to next sentence';

  @override
  String learnP0SentencesToReview(Object? p0) {
    return '$p0 sentences to review';
  }

  @override
  String get learnUnderstandMeaning => 'Understand meaning';

  @override
  String get learnPractice => 'Practice';

  @override
  String get learnOfflineDownloadedCopy => 'Offline · downloaded copy';

  @override
  String get learnThisIsASelfAssessmentTheWord =>
      'This is a self-assessment. The word stays in Needs review until you recall it independently.';

  @override
  String learnGetReadyP0(Object? p0) {
    return 'Get ready: $p0';
  }

  @override
  String get learnMistakesNotebook => 'Mistakes notebook';

  @override
  String get learnInvalidSentenceLessonLink => 'Invalid sentence lesson link.';

  @override
  String get learnReloadingSignerSVideo => 'Reloading signer’s video...';

  @override
  String get learnStartCountdown321 => 'Start · countdown 3–2–1';

  @override
  String learnBestScoreP0OutOf100(Object? p0) {
    return 'Best score: $p0 out of 100.';
  }

  @override
  String get learnSuggestedFirstLesson => 'Suggested first lesson';

  @override
  String get learnReadyToStudyDownloadedWordCardsOffline =>
      'Ready to study downloaded word cards offline';

  @override
  String learnTodaySPlanReviewP0DueWords(Object? p0) {
    return 'Today’s plan: Review $p0 due words';
  }

  @override
  String get learnUnableToGetAHintYouCan =>
      'Unable to get a hint. You can try again.';

  @override
  String get learnOpenSettings => 'Open Settings';

  @override
  String get learnUnableToSaveYourChoiceTheAnswer =>
      'Unable to save your choice. The answer stays on screen; please retry.';

  @override
  String get learnReadyForEndOfGroupPracticeTo =>
      'Ready for end-of-group practice to remember words.';

  @override
  String get learnCreateNewSession => 'Create new session';

  @override
  String get learnSourceNotesVietnamese => 'Source & notes (Vietnamese)';

  @override
  String get learnSavingResult => 'Saving result…';

  @override
  String get learnYourCamera => 'Your camera';

  @override
  String get learnBackToDictionaryTopics => 'Back to Dictionary topics';

  @override
  String get learnNoSentenceLessonDataYet => 'No sentence lesson data yet';

  @override
  String get learnCheckMeaning => 'Check meaning';

  @override
  String learnArrangedP0P1Cards(Object? p0, Object? p1) {
    return 'Arranged $p0/$p1 cards';
  }

  @override
  String get learnSignTopic => 'Sign topic';

  @override
  String get learnThisTopicHasAnUnfinishedRecallReview =>
      'This topic has an unfinished recall review. Finish it before starting a multiple-choice review.';

  @override
  String learnP0StepP1(Object? p0, Object? p1) {
    return '$p0, step $p1';
  }

  @override
  String get learnRecognitionMatchedTheTargetWord =>
      'Recognition matched the target word';

  @override
  String get learnCancelAndTurnOffCamera => 'Cancel and turn off camera';

  @override
  String learnProcessingP0FramesSecondP1Mode(Object? p0, Object? p1) {
    return 'Processing ~$p0 frames/second · $p1 mode.';
  }

  @override
  String get learnRecalledWithAHintReviewAgain =>
      'Recalled with a hint · review again';

  @override
  String get learnResultsAreStillSavedLocallyReconnectIf =>
      'Results are still saved locally. Reconnect; if the policy changed, reload the topic before continuing.';

  @override
  String learnP0WordsStillNeedReview(Object? p0) {
    return '$p0 words still Need review.';
  }

  @override
  String get learnKeepBothHandsInTheFrame => 'Keep both hands in the frame.';

  @override
  String get learnKeepYourShouldersAndUpperBodyIn =>
      'Keep your shoulders and upper body in the frame.';

  @override
  String get learnUnableToOpenTheOnlineTopicCheck =>
      'Unable to open the online topic. Check your connection and retry.';

  @override
  String get learnDiscardConflictingResult => 'Discard conflicting result';

  @override
  String get learnYouAreActingALittleQuicklyWait =>
      'You are acting a little quickly. Wait a moment and retry.';

  @override
  String get learnSubmit => 'Submit';

  @override
  String learnP0Signs(Object? p0) {
    return '$p0 signs';
  }

  @override
  String learnCompleteP0(Object? p0) {
    return 'Complete ($p0)';
  }

  @override
  String learnDateP0(Object? p0) {
    return 'Date $p0';
  }

  @override
  String get learnNormalSpeed => 'Normal speed';

  @override
  String get learnUnableToDecodeTheSignVideoTap =>
      'Unable to decode the sign video. Tap Reload or view the image sequence below.';

  @override
  String get learnReload => 'Reload';

  @override
  String get learnSavedStatus => 'Saved status';

  @override
  String get learnTodaySReviewDueSentenceQueue =>
      'Today’s review · Due sentence queue';

  @override
  String get learnRetryThisQuestion => 'Retry this question';

  @override
  String learnStatusP0(Object? p0) {
    return 'Status: $p0';
  }

  @override
  String get learnResolved => 'Resolved';

  @override
  String get learnCancelDownloadKeepForLater =>
      'Cancel download · keep for later';

  @override
  String get learnWordSentenceReviewsPerDay => 'Word/sentence reviews per day';

  @override
  String get learn1 => '1×';

  @override
  String get learnRecognitionServiceConnectionLost =>
      'Recognition service connection lost.';

  @override
  String get learnClearFilters => 'Clear filters';

  @override
  String get learnAll => 'All';

  @override
  String get learnHistoryForThisWord => 'History for this word';

  @override
  String get learnSentenceLessonsAppearOnceARealSigner =>
      'Sentence lessons appear once a real signer’s video is available and fully approved. Continue studying and reviewing words in this topic first.';

  @override
  String get learnPreparingYourLearningPlan => 'Preparing your learning plan…';

  @override
  String learnP0WordsDueWithinTodaySGoal(Object? p0) {
    return '$p0 words due within today’s goal.';
  }

  @override
  String get learnNewWords => 'new words';

  @override
  String learnP0SignP1(Object? p0, Object? p1) {
    return '$p0 sign $p1';
  }

  @override
  String get learnShowMeaningToSelfCheck => 'Show meaning to self-check';

  @override
  String get learnSignUnderReview => 'Sign under review';

  @override
  String get learnWords => 'words';

  @override
  String get learnThisQuizHasNoQuestionsReturnTo =>
      'This quiz has no questions. Return to the topic to create it again.';

  @override
  String get learnViewWordList => 'View word list';

  @override
  String learnIncorrectP0P1Attempts(Object? p0, Object? p1) {
    return 'Incorrect $p0/$p1 attempts';
  }

  @override
  String get learnChooseASelfAssessmentInTheResult =>
      'Choose a self-assessment in the result card to enable Next word.';

  @override
  String get learnTheRecognitionServiceEncounteredAnError =>
      'The recognition service encountered an error.';

  @override
  String get learnFramesInSequence => 'Frames in sequence';

  @override
  String get learnNoSampleImagesOrVideoAreAvailable =>
      'No sample images or video are available for this word yet.';

  @override
  String get learnFollowTheSampleOnceOrTwiceThen =>
      '• Follow the sample once or twice, then confirm to start camera practice.';

  @override
  String get learnCreateNewQuestionAttempt => 'Create new question attempt';

  @override
  String get learnNoMatchingTopicsFound => 'No matching topics found';

  @override
  String get learnThisWordingIsNotInTheAnswer =>
      'This wording is not in the answer list. Compare the meaning below yourself.';

  @override
  String get learnViewAllWords => 'View all words';

  @override
  String get learnRecordingYourSignCompleteTheMovementThen =>
      'Recording your sign. Complete the movement, then lower your hands.';

  @override
  String learnTodaySProgressP0P1P2Attempts(Object? p0, Object? p1, Object? p2) {
    return 'Today’s progress: $p0/$p1 · $p2 attempts left';
  }

  @override
  String get learnFormat => 'Format';

  @override
  String get learnNoDownloadedTopicsYet => 'No downloaded topics yet';

  @override
  String learnFilterPageP0P1(Object? p0, Object? p1) {
    return 'Filter page $p0/$p1...';
  }

  @override
  String get learnSomeChoicesAreNotSavedSavedReviews =>
      'Some choices are not saved. Saved reviews can be resumed when reopened.';

  @override
  String get learnGettingHint => 'Getting hint…';

  @override
  String get learnUnableToCompleteCameraPractice =>
      'Unable to complete camera practice';

  @override
  String get learnSearchSignsInTopic => 'Search signs in topic...';

  @override
  String learnP0StudiedP1WordsReviewedP2Words(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return '$p0: studied $p1 words, reviewed $p2 words/sentences';
  }

  @override
  String get learnLiveHandAndPoseLandmarksPreviewImages =>
      'Live hand and pose landmarks preview. Images are not saved.';

  @override
  String get learnDiscardTheConflictingResult =>
      'Discard the conflicting result?';

  @override
  String get learnSyncConflictOpenRecovery => 'Sync conflict · Open recovery';

  @override
  String get learnCORRECTVIETNAMESEMEANING => 'CORRECT VIETNAMESE MEANING';

  @override
  String get learnYouReachedTodaySReviewGoal =>
      'You reached today’s review goal!';

  @override
  String learnTopicP0(Object? p0) {
    return 'Topic #$p0';
  }

  @override
  String get learnPractiseThisWordWithTheCameraTo =>
      'Practise this word with the camera to update progress';

  @override
  String get learnReturnToTopic => 'Return to topic';

  @override
  String learnReviewDueSentencesP0(Object? p0) {
    return 'Review due sentences ($p0)';
  }

  @override
  String get learnINeedMoreReview => 'I need more review';

  @override
  String get learnSourceAI => 'Source: AI';

  @override
  String get learnReviewSample => 'Review sample';

  @override
  String get learnTheDownloadHasMissingOrDamagedFiles =>
      'The download has missing or damaged files. Reload the topic.';

  @override
  String get learnUnableToReloadTheTopicCheckYour =>
      'Unable to reload the topic. Check your connection.';

  @override
  String get learnDownloadResumeUpdate => 'Download / Resume / Update';

  @override
  String get learnReloadingSignVideo => 'Reloading sign video...';

  @override
  String get learnSelectSignCardsBelowToBuildThe =>
      'Select sign cards below to build the full sentence. Use the up/down arrows to reorder them.';

  @override
  String learnRememberedP0P1WordsP2P3(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Remembered $p0/$p1 words ($p2%)$p3';
  }

  @override
  String get learnOnlineCopyOnThisDevice => 'Online · Copy on this device';

  @override
  String get learnFinishReview => 'Finish review';

  @override
  String learnOptionsForWordP0(Object? p0) {
    return 'Options for word $p0';
  }

  @override
  String get learnDuration => 'Duration';

  @override
  String get learnOpenTopic => 'Open topic';

  @override
  String learnP0WordsP1LearnersEnrolled(Object? p0, Object? p1) {
    return '$p0 words · $p1 learners enrolled';
  }

  @override
  String learnStorageP0P1(Object? p0, Object? p1) {
    return 'Storage: $p0 / $p1';
  }

  @override
  String learnNextP0SentencesDueP1P2(Object? p0, Object? p1, Object? p2) {
    return 'Next: $p0 sentences due$p1$p2.';
  }

  @override
  String get learnThisTopicNeeds4PublishedSentencesWith =>
      'This topic needs 4 published sentences with different meanings to create 4 valid choices. You can still watch the signer’s video above.';

  @override
  String get learnPreparing => 'Preparing…';

  @override
  String learnP0RememberedP1P2WordsP3P4(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
  ) {
    return '• $p0: remembered $p1/$p2 words ($p3%)$p4.';
  }

  @override
  String learnP0P1P2P3DayStreak(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return '$p0/$p1 $p2 · $p3-day streak';
  }

  @override
  String get learnCheckSequence => 'Check sequence';

  @override
  String get learnBackToTodaySReview => 'Back to Today’s review';

  @override
  String learnP0Images(Object? p0) {
    return '$p0 images';
  }

  @override
  String get learnYouCompletedTodaySGoals => 'You completed today’s goals!';

  @override
  String get learnSaving => 'Saving…';

  @override
  String get learnRequestingCameraAccess => 'Requesting camera access';

  @override
  String learnTodaySCombinedPlanStep1Review(Object? p0, Object? p1) {
    return 'Today’s combined plan: Step 1 review words ($p0) · Step 2 review sentences ($p1)';
  }

  @override
  String get learnQuestion => 'question';

  @override
  String get learnLoadingSignerSVideo => 'Loading signer’s video...';

  @override
  String get learnCameraResultsSavedOnThisDevicePending =>
      'Camera results saved on this device · pending sync';

  @override
  String learnP0Days(Object? p0) {
    return '$p0 days';
  }

  @override
  String get learnTurnOffCamera => 'Turn off camera';

  @override
  String get learnContinuePractice => 'Continue practice';

  @override
  String get learnRefreshSentenceMistakes => 'Refresh sentence mistakes';

  @override
  String learnP0WordsLeftToFinish(Object? p0) {
    return '$p0 words left to finish';
  }

  @override
  String get learnSIGNDESCRIPTIONVIETNAMESE => 'SIGN DESCRIPTION (VIETNAMESE)';

  @override
  String get learnPlayAtHalfSpeed => 'Play at half speed';

  @override
  String learnContinueWithDueSentencesP0(Object? p0) {
    return 'Continue with due sentences ($p0)';
  }

  @override
  String learnTodaySReviewGoalReachedP0P1(Object? p0, Object? p1) {
    return 'Today’s review: goal reached ($p0/$p1)';
  }

  @override
  String get learnStudySentences => 'Study sentences';

  @override
  String learnP0NeedReview(Object? p0) {
    return '$p0 need review';
  }

  @override
  String get learnUsageExampleVietnamese => 'Usage example (Vietnamese)';

  @override
  String get learnChooseCorrectMeaning => 'Choose correct meaning';

  @override
  String get learnEnrolInThisTopicBeforePractising =>
      'Enrol in this topic before practising.';

  @override
  String get learnSomeQuestionsAreStillNotAnsweredCorrectly =>
      'Some questions are still not answered correctly. Return to them or choose to skip and finish.';

  @override
  String get learnOpenOfflineWordLesson => 'Open offline word lesson';

  @override
  String get learnBackToWordList => 'Back to word list';

  @override
  String get learnMinutes => 'minutes';

  @override
  String get learnThisLessonIsLockedCompleteEarlierLessons =>
      'This lesson is locked. Complete earlier lessons first.';

  @override
  String get learnUnableToLoadReviewPleaseTryAgain =>
      'Unable to load review. Please try again.';

  @override
  String get learnUnavailableTheSentenceChangedOrWasArchived =>
      'Unavailable: the sentence changed or was archived. Return to Mistakes notebook.';

  @override
  String learnChoiceP0(Object? p0) {
    return 'choice $p0';
  }

  @override
  String get learnRecording => 'Recording';

  @override
  String get learnItemsPerPage => 'Items per page: ';

  @override
  String get learnNotCorrectYet => 'Not correct yet';

  @override
  String get learnUnableToFinishCheckedWordResultsAre =>
      'Unable to finish. Checked word results are kept.';

  @override
  String learnOpenedP0(Object? p0) {
    return 'Opened ($p0)';
  }

  @override
  String get learnChooseAWeeklyNumberOfWordsOr =>
      'Choose a weekly number of words or study minutes.';

  @override
  String get learnChooseTheVideoForThisVietnameseWord =>
      'Choose the video for this Vietnamese word';

  @override
  String get learnCheckingAnswer => 'Checking answer…';

  @override
  String get learnWordsDue => 'Words due';

  @override
  String get learnPendingResultsHaveSyncedWithTheServer =>
      'Pending results have synced with the server.';

  @override
  String get learnSaveChoicesBeforeLeaving => 'Save choices before leaving?';

  @override
  String get learnCreatingQuestionAttempt => 'Creating question attempt…';

  @override
  String learnAskAboutP0(Object? p0) {
    return 'Ask about “$p0”';
  }

  @override
  String learnSignVideoForP0(Object? p0) {
    return 'Sign video for $p0';
  }

  @override
  String learnP0WordsToReview(Object? p0) {
    return '$p0 words to review';
  }

  @override
  String learnDownloadedTopicsP0(Object? p0) {
    return 'Downloaded topics ($p0)';
  }

  @override
  String learnP0P1FilesP2(Object? p0, Object? p1, Object? p2) {
    return '$p0/$p1 files · $p2';
  }

  @override
  String get learnUnableToCreateAMultipleChoiceQuestion =>
      'Unable to create a multiple-choice question for this sentence yet';

  @override
  String get learnPreviousLesson => 'Previous lesson';

  @override
  String get learnLearningActivityUsesVietnamTimeUTC7 =>
      'Learning activity uses Vietnam time (UTC+7).';

  @override
  String get learnNoCameraSampleIsAvailableForThis =>
      'No camera sample is available for this word. You can continue.';

  @override
  String get learnKeepYourHandsAndShouldersInThe =>
      'Keep your hands and shoulders in the frame and review the sample slowly.';

  @override
  String get learnDetails => 'Details';

  @override
  String get learnPerformTheSignNaturallyFollowingTheSample =>
      'Perform the sign naturally, following the sample.';

  @override
  String learnTodaySProgressReachedP0P1You(Object? p0, Object? p1) {
    return 'Today’s progress reached $p0/$p1. You can continue reviewing sentences; this is a flexible goal, not a daily limit.';
  }

  @override
  String get learnDownloadOverWiFiOnly => 'Download over Wi-Fi only';

  @override
  String get learnCloseLessonList => 'Close lesson list';

  @override
  String get learnSearch => 'Search';

  @override
  String get learnNoLearningHistoryYet => 'No learning history yet';

  @override
  String get learnSentenceLessonTemporarilyUnavailable =>
      'Sentence lesson temporarily unavailable';

  @override
  String get learnCameraIsOnWaitingForRecognition =>
      'Camera is on. Waiting for recognition...';

  @override
  String get learnPractiseSentenceAgain => 'Practise sentence again';

  @override
  String get learnNotEnoughDataToScore => 'Not enough data to score.';

  @override
  String learnP0ToReview(Object? p0) {
    return '$p0 to review';
  }

  @override
  String learnYouEnteredP0(Object? p0) {
    return 'You entered: $p0';
  }

  @override
  String get learnYouUsedAHintThisWordWill =>
      'You used a hint. This word will be reviewed again to strengthen recall.';

  @override
  String get learnResultsSavedOnThisDevicePendingSync =>
      'Results saved on this device · pending sync';

  @override
  String get learnInstructionsVietnamese => 'Instructions (Vietnamese)';

  @override
  String get learnUnableToRefreshContentShowingTheLoaded =>
      'Unable to refresh content. Showing the loaded list.';

  @override
  String get learnUnableToSaveReviewPleaseTryAgain =>
      'Unable to save review. Please try again.';

  @override
  String get learnWordsAndSentencesShareTheDailyGoal =>
      'Words and sentences share the daily goal. After reviewing words, continue directly to sentences or return to the latest queue.';

  @override
  String get learnReviewBrieflyToStrengthenYourSignsAnd =>
      'Review briefly to strengthen your signs and update reminders.';

  @override
  String get learnUnableToLoadHistoryPleaseTryAgain =>
      'Unable to load history. Please try again.';

  @override
  String get learnTheDownloadIsNotReadyOrHas =>
      'The download is not ready or has damaged files. Reload the topic.';

  @override
  String get learnAssessedBySignRecognition => 'Assessed by sign recognition';

  @override
  String get learnBeginner => 'Beginner';

  @override
  String learnEstimatedP0P1WordsActualSizeDepends(Object? p0, Object? p1) {
    return 'Estimated $p0 · $p1 words. Actual size depends on the videos.';
  }

  @override
  String get learnPlaceTheCameraAtEyeLevelSo =>
      'Place the camera at eye level so your face is visible.';

  @override
  String get learnOpenSentenceList => 'Open sentence list';

  @override
  String get learnOnlyServerScoredAnswersFromTheLast =>
      'Only server-scored answers from the last 7 days are included. Older attempts expire; this is not a full history.';

  @override
  String get learnTheMotionWasTooShortCompleteThe =>
      'The motion was too short. Complete the sign or choose a longer recording time.';

  @override
  String get learnNoTopicDataYet => 'No topic data yet';

  @override
  String learnWordP0P1(Object? p0, Object? p1) {
    return 'Word $p0 / $p1';
  }

  @override
  String get learnSaveFinish => 'Save & finish';

  @override
  String get learnOpenOfflineLearning => 'Open offline learning';

  @override
  String learnReviewDueSentencesP0Sentences(Object? p0) {
    return 'Review due sentences ($p0 sentences)';
  }

  @override
  String get learnUnableToOpenSettingsOpenYourDevice =>
      'Unable to open Settings. Open your device settings manually.';

  @override
  String learnYouCompletedABatchOfP0Sentences(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'You completed a batch of $p0 sentences$p1$p2';
  }

  @override
  String learnReachP0ToUnlockTheNextLesson(Object? p0) {
    return 'Reach $p0% to unlock the next lesson';
  }

  @override
  String get learnContinueLearning => 'Continue learning';

  @override
  String get learnPracticeResultsSaved => 'Practice results saved.';

  @override
  String get learnLearningHistory => 'Learning history';

  @override
  String get learnRequestingCameraAccessTheMicrophoneIsNot =>
      'Requesting camera access. The microphone is not used.';

  @override
  String get learnThePracticeSessionExpiredOrIsUnavailable =>
      'The practice session expired or is unavailable. Create a new session.';

  @override
  String get learnClose => 'Close';

  @override
  String get learnRecallMeaning => 'Recall meaning';

  @override
  String learnReachedP0Words(Object? p0) {
    return 'Reached $p0 words';
  }

  @override
  String get learnRetryCreatingQuestion => 'Retry creating question';

  @override
  String learnP0PassAtP1(Object? p0, Object? p1) {
    return '${p0}Pass at $p1%';
  }

  @override
  String get learnReloading => 'Reloading...';

  @override
  String get learnFiveMinuteReviewSuggestions =>
      'Five-minute review suggestions';

  @override
  String get learnExploreSigns => 'Explore signs';

  @override
  String get learnHideImageSequence => 'Hide image sequence';

  @override
  String learnP0Suggestions(Object? p0) {
    return '$p0 suggestions';
  }

  @override
  String get learnUnsyncedResultsRemainOnThisDevice =>
      'Unsynced results remain on this device.';

  @override
  String get learnNoMatchingSignsFound => 'No matching signs found';

  @override
  String learnP0P1(Object? p0, Object? p1) {
    return '$p0$p1';
  }

  @override
  String get learnStudied => 'Studied';

  @override
  String get learnNotAssessed => 'Not assessed';

  @override
  String get learnCameraPassed => 'Camera passed';

  @override
  String get learnStep12WatchVideo => 'Step 1/2 · Watch video';

  @override
  String learnYouStudiedForP0DaysInA(Object? p0) {
    return 'You studied for $p0 days in a row. Every session is a step forward!';
  }

  @override
  String learnP0P1RememberedP2(Object? p0, Object? p1, Object? p2) {
    return '$p0/$p1 remembered · $p2%';
  }

  @override
  String get learnStudyAndReviewActivity => 'Study and review activity';

  @override
  String get learnNoResultsFound => 'No results found';

  @override
  String get learnUpdated => 'Updated';

  @override
  String get learnCreateWordsAddSignPhotosAndExample =>
      'Create words, add sign photos and example sentences. Your list is saved privately to your account.';

  @override
  String get learnViewAllHistory => 'View all history';

  @override
  String get learnLocalTemporaryResultsNoLongerMatchThe =>
      'Local temporary results no longer match the server data.';

  @override
  String get learnTheStartOrEndWasMissingReview =>
      'The start or end was missing. Review the sample or choose a longer recording time.';

  @override
  String get learnUnableToStartTopicPleaseTryAgain =>
      'Unable to start topic. Please try again.';

  @override
  String get learnKeep => 'Keep';

  @override
  String get learnRetryConnection => 'Retry connection';

  @override
  String learnLessonsP0P1(Object? p0, Object? p1) {
    return 'Lessons $p0 – $p1';
  }

  @override
  String get learnReturnToUnansweredQuestions =>
      'Return to unanswered questions';

  @override
  String get learnPreviousQuestion => 'Previous question';

  @override
  String get learnReportScoringIssue => 'Report scoring issue';

  @override
  String learnTopicSentencesUnderstoodP0OfP1Unlocked(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Topic sentences: understood $p0 of $p1, unlocked $p2 of $p3';
  }

  @override
  String get learnPractiseWordsToUnlock => 'Practise words to unlock';

  @override
  String get learnSampleSimilarity => 'Sample similarity';

  @override
  String get learnYourTopics => 'Your topics';

  @override
  String get learnUnableToChangePlaybackSpeedYouCan =>
      'Unable to change playback speed. You can watch at the current speed.';

  @override
  String get learnTipsToRememberThisSign => 'Tips to remember this sign';

  @override
  String get learnCorrectOnFirstAttempt => 'Correct on first attempt';

  @override
  String get learnShowLess => 'Show less';

  @override
  String get learnIntermediate => 'Intermediate';

  @override
  String get learnLoadingImage => 'Loading image';

  @override
  String get learnNotStudied => 'Not studied';

  @override
  String get learnExpandLearningTips => 'Expand learning tips';

  @override
  String get learnSentenceStudyComplete => 'Sentence study complete!';

  @override
  String learnCorrectP0P1Questions(Object? p0, Object? p1) {
    return 'Correct $p0/$p1 questions';
  }

  @override
  String learnTodaySPlanReviewP0DueSentences(Object? p0) {
    return 'Today’s plan: Review $p0 due sentences';
  }

  @override
  String learnP0LearnersEnrolled(Object? p0) {
    return '$p0 learners enrolled';
  }

  @override
  String get learnReviewTheSampleVideoSlowlyThenTry =>
      'Review the sample video slowly, then try again.';

  @override
  String get learnUnknown => 'unknown';

  @override
  String get learnNoWordsToReviewReturnToThe =>
      'No words to review. Return to the topic and retry.';

  @override
  String get learnContinueFromHere => 'Continue from here';

  @override
  String get learnTopicNotFound => 'Topic not found';

  @override
  String learnVersionP0(Object? p0) {
    return 'Version $p0';
  }

  @override
  String get learnThisSentenceLessonIsLocked =>
      'This sentence lesson is locked';

  @override
  String learnP0P1WordsQualifiedInThisSession(Object? p0, Object? p1) {
    return '$p0 / $p1 words qualified in this session';
  }

  @override
  String get learnYourPersonalWordCollection => 'Your personal word collection';

  @override
  String get learnViewSample => 'View sample';

  @override
  String learnNotMatchedAIRecognizedP0(Object? p0) {
    return 'Not matched: AI recognized “$p0”';
  }

  @override
  String get learnMatchTheFullRangeOfMotionIn =>
      'Match the full range of motion in the sample.';

  @override
  String get learnPractiseMoreSentences => 'Practise more sentences';

  @override
  String get learnQuestionSignVideo => 'Question sign video';

  @override
  String get learnDailyGoals => 'Daily goals';

  @override
  String get learnIndependentRecall => 'Independent recall';

  @override
  String get learnEnter28Seconds => 'Enter 2–8 seconds';

  @override
  String get learnSendQuestion => 'Send question';

  @override
  String get learnReloadCameraPolicy => 'Reload camera policy';

  @override
  String get learnYouCanRetryWithoutLimitTheQuiz =>
      'You can retry without limit. The quiz counts recall only when correct on the first attempt.';

  @override
  String get learnScoredReviewIsAvailableWhenOnlineWords =>
      'Scored review is available when online. Words needing review still follow server quiz rules. Sentence practice and Today’s review require a connection.';

  @override
  String get learnTopicSentences => 'Topic sentences';

  @override
  String get learnTheScoreAssessesRecallOfSignMeanings =>
      'The score assesses recall of sign meanings, not signing movements.';

  @override
  String get learnViewed => 'Viewed';

  @override
  String get learnLearningTipsNotesVietnamese =>
      'Learning tips & notes (Vietnamese)';

  @override
  String learnPassThresholdP0(Object? p0) {
    return 'Pass threshold $p0%';
  }

  @override
  String get learnOfflineUsingDownloadedCopy =>
      'Offline · Using downloaded copy';

  @override
  String get learnMatchedOnLatestAttempt => 'Matched on latest attempt';

  @override
  String get learnWritingFeedback => 'Writing feedback';

  @override
  String get learnOfflineTemporaryResultsPendingServerConfirmation =>
      'Offline · Temporary results pending server confirmation';

  @override
  String get learnLoadingSampleVideo => 'Loading sample video…';

  @override
  String get learnViewEachLessonThenPractiseWithVideos =>
      'View each lesson, then practise with videos and word meanings.';

  @override
  String get learnCameraPracticePassed => 'Camera practice passed.';

  @override
  String get learnHowDoesYourAnswerCompare => 'How does your answer compare?';

  @override
  String get learnUnableToScoreThisAttempt => 'Unable to score this attempt';

  @override
  String learnYouChoseVietnameseP0(Object? p0) {
    return 'You chose (Vietnamese): $p0';
  }

  @override
  String get learnSentencesInThisBatch => 'Sentences in this batch';

  @override
  String get learnPractiseWithCamera => 'Practise with camera';

  @override
  String get learnYourListIsEmpty => 'Your list is empty';

  @override
  String get learnOpenRecognitionCamera => 'Open recognition camera';

  @override
  String learnReloadVideoP0(Object? p0) {
    return 'Reload video $p0';
  }

  @override
  String get learnTheServerAlreadyRecordedThisResultFrom =>
      'The server already recorded this result from the previous submission (not counted twice).';

  @override
  String learnTopicNotStartedP0Signs(Object? p0) {
    return 'Topic not started, $p0 signs';
  }

  @override
  String learnCheckedP0P1(Object? p0, Object? p1) {
    return 'Checked $p0/$p1';
  }

  @override
  String get learnChooseTheCorrectVietnameseMeaningOfThe =>
      'Choose the correct Vietnamese meaning of the sentence you watched';

  @override
  String get learnYourAccountSessionChangedReopenThisFrom =>
      'Your account session changed. Reopen this from your current account.';

  @override
  String get learnThisAttemptMayNotAccuratelyReflectYour =>
      'This attempt may not accurately reflect your movement.';

  @override
  String learnScoreReachedP0ImproveFrameQuality(Object? p0) {
    return 'Score reached $p0%; improve frame quality';
  }

  @override
  String get learnThisReviewUsesAnEarlierVersionReturn =>
      'This review uses an earlier version. Return to the topic to start a new recall review.';

  @override
  String get learnCloseSelfPractice => 'Close self-practice';

  @override
  String get learnAnswerTheQuizToUnlockCameraContent =>
      'Answer the quiz to unlock camera content.';

  @override
  String get learnPrivateCards => 'Private cards';

  @override
  String get learnUnableToLoadTheReviewSchedulePlease =>
      'Unable to load the review schedule. Please try again.';

  @override
  String get learnHowDoesWordReinforcementWork =>
      'How does word reinforcement work?';

  @override
  String get learnBackToTopic => 'Back to topic';

  @override
  String get learnTheRecognitionServiceDisconnected =>
      'The recognition service disconnected.';

  @override
  String get learnTurnOnTheCameraAndWaitFor =>
      'Turn on the camera and wait for sign recognition before saving.';

  @override
  String get learnLoadingSignVideo => 'Loading sign video';

  @override
  String learnP0Attempts(Object? p0) {
    return '$p0 attempts';
  }

  @override
  String get learnNoMatchingSubtopicsFound => 'No matching subtopics found';

  @override
  String learnNextTopicP0(Object? p0) {
    return 'Next topic: $p0';
  }

  @override
  String get learnSkipRemainingQuestionsAndFinish =>
      'Skip remaining questions and finish';

  @override
  String get learnTheSampleDidNotMatchYetYou =>
      'The sample did not match yet. You can try again.';

  @override
  String get learnNoWordsInYourMistakesNotebookYet =>
      'No words in your mistakes notebook yet.';

  @override
  String learnOfflineP0DownloadedTopics(Object? p0) {
    return 'Offline · $p0 downloaded topics';
  }

  @override
  String get learnNextSentence => 'Next sentence';

  @override
  String get learnSkipThisQuestion => 'Skip this question';

  @override
  String get learnWatchTheSampleThenSignWithThe =>
      'Watch the sample, then sign with the camera. When AI shows a result, you can stop the camera and save. The sample video is not a camera result.';

  @override
  String get learnPause05Sample => 'Pause 0.5× sample';

  @override
  String get learnUpdateReviewSchedule => 'Update review schedule';

  @override
  String learnAllP0(Object? p0) {
    return 'All ($p0)';
  }

  @override
  String learnP0P1P2(Object? p0, Object? p1, Object? p2) {
    return '$p0. $p1$p2';
  }

  @override
  String get learnSourceDictionary => 'Source: dictionary';

  @override
  String get learnSyncWhenOnline => 'Sync when online';

  @override
  String learnSentenceLessonProgressUnderstoodP0OfP1(Object? p0, Object? p1) {
    return 'Sentence lesson progress: understood $p0 of $p1 sentences';
  }

  @override
  String get learnBasicReviewSuggestions => 'Basic review suggestions';

  @override
  String get learnUnableToLoadSentenceMistakesPleaseTry =>
      'Unable to load sentence mistakes. Please try again.';

  @override
  String get learnRetryWithCamera => 'Retry with camera';

  @override
  String get learnYourAccountChangedReopenTheLesson =>
      'Your account changed. Reopen the lesson.';

  @override
  String get learnRetryWithANewAttempt => 'Retry with a new attempt';

  @override
  String learnSignImageForP0(Object? p0) {
    return 'Sign image for $p0';
  }

  @override
  String get learnLoading => 'Loading...';

  @override
  String learnSentenceListP0P1Understood(Object? p0, Object? p1) {
    return 'Sentence list ($p0/$p1 understood)';
  }

  @override
  String learnStepP0(Object? p0) {
    return 'Step $p0';
  }

  @override
  String learnP0P1OutOfP2P3(Object? p0, Object? p1, Object? p2, Object? p3) {
    return '$p0 $p1 out of $p2 $p3';
  }

  @override
  String get learnHowCanIRememberItIn30 =>
      'How can I remember it in 30 seconds?';

  @override
  String learnOfflineLearningP0DownloadedTopics(Object? p0) {
    return 'Offline learning · $p0 downloaded topics';
  }

  @override
  String get learnLetSCompare => 'Let’s compare';

  @override
  String get learnRetrySync => 'Retry sync';

  @override
  String get learnRecallResultsSavedYouCanReviewEach =>
      'Recall results saved. You can review each word and practise more at any time.';

  @override
  String get learnViewProgress => 'View progress';

  @override
  String get learnChooseAnotherFilterToKeepLearningOr =>
      'Choose another filter to keep learning or reviewing.';

  @override
  String get learnNoSentenceLessonsRemainDueInThe =>
      'No sentence lessons remain due in the queue. Return to Today’s review to view daily progress.';

  @override
  String get learnLockedRememberAtLeast80OfComponent =>
      'Locked · Remember at least 80% of component words in this topic to unlock sentence lessons.';

  @override
  String get learnLatestAttemptDidNotMatch => 'Latest attempt: did not match';

  @override
  String get learnPractiseThisSentenceAgain => 'Practise this sentence again';

  @override
  String get learnStudyReviewOffline => 'Study / Review offline';

  @override
  String get learnPreparingTheSampleAndOnDeviceProcessor =>
      'Preparing the sample and on-device processor…';

  @override
  String get learnViewSampleVideoOrImages => 'View sample video or images';

  @override
  String get learnReloadMistakes => 'Reload mistakes';

  @override
  String get learnViewSign => 'View sign';

  @override
  String get learnRealSignerSVideo => 'Real signer’s video';

  @override
  String get learnStep22CameraPractice => 'Step 2/2 · Camera practice';

  @override
  String learnYouAnsweredP0P1QuestionsAfterSubmitting(Object? p0, Object? p1) {
    return 'You answered $p0/$p1 questions. After submitting, you can view answers and review suggestions.';
  }

  @override
  String get learnStartReview => 'Start review';

  @override
  String get learnReviewSentences => 'Review sentences';

  @override
  String get learnTheSampleIsNotUsableYetReload =>
      'The sample is not usable yet. Reload the lesson.';

  @override
  String get learnUnableToDeleteTheWordPleaseTry =>
      'Unable to delete the word. Please try again.';

  @override
  String get learnTheTopicOrWordIsNoLonger =>
      'The topic or word is no longer available as in the old download.';

  @override
  String get learnClearedTheEntireSequenceToStartAgain =>
      'Cleared the entire sequence to start again.';

  @override
  String get learnReviewed => 'Reviewed';

  @override
  String get learnLearnMoreWordsToUnlockRemainingSentences =>
      'Learn more words to unlock remaining sentences';

  @override
  String get learnYourDeviceIsProcessingFramesSlowlyThis =>
      'Your device is processing frames slowly. This attempt may not accurately reflect your movement.';

  @override
  String get learnANetworkErrorPreventedLoadingTheVideo =>
      'A network error prevented loading the video. Check your connection and tap Reload.';

  @override
  String get learnStep1WordReviewDuration => 'Step 1 · Word review duration';

  @override
  String get learnLocked => 'Locked';

  @override
  String get learnWatchARealSignerAndChooseThe =>
      'Watch a real signer and choose the correct Vietnamese sentence meaning.';

  @override
  String learnP0Words10WordsPage(Object? p0) {
    return '$p0 words · 10 words/page';
  }

  @override
  String get learnRecognitionDidNotMatchTheTargetWord =>
      'Recognition did not match the target word';

  @override
  String get learnDataBasedSuggestions => 'Data-based suggestions';

  @override
  String get learnNoHandsDetectedKeepYourFullHands =>
      'No hands detected. Keep your full hands and face in the frame.';

  @override
  String learnAttemptedP05Times(Object? p0) {
    return 'Attempted $p0 / 5 times';
  }

  @override
  String get learnCloseAssistant => 'Close assistant';

  @override
  String get learnStart => 'Start';

  @override
  String get learnPreviousStep => 'Previous step';

  @override
  String get learnContinueYourLessonsAndReviewOnTime =>
      'Continue your lessons and review on time.';

  @override
  String get learnWordsActuallyRecordedOnThisDayIn =>
      'Words actually recorded on this day, in Vietnam time.';

  @override
  String get learnOnlyDownloadedWordCardsAreSupportedOffline =>
      'Only downloaded word cards are supported offline. Today’s review, sentence practice and official scoring need a connection for server confirmation.';

  @override
  String get learnResolveConflicts => 'Resolve conflicts';

  @override
  String get learnClearTheSearchOrSelectAllGroups =>
      'Clear the search or select All groups.';

  @override
  String learnYouRememberedP0WordsAndNoneAre(Object? p0) {
    return 'You remembered $p0 words and none are due today. Remembered words return automatically after a few days (3 → 7 → 14 → 30 days) for spaced review.';
  }

  @override
  String get learnHint => 'Hint';

  @override
  String get learnTodaySGoals => 'Today’s goals';

  @override
  String get learnUnavailable => 'Unavailable';

  @override
  String learnDetectedP0HandsCompleteTheSignP1(Object? p0, Object? p1) {
    return 'Detected $p0 hands. Complete the sign “$p1”, then lower your hands to finish.';
  }

  @override
  String get learnTemporaryLearningResult => 'Temporary learning result';

  @override
  String get learnViewAllSubtopics => 'View all subtopics';

  @override
  String learnNotStudiedP0(Object? p0) {
    return 'Not studied ($p0)';
  }

  @override
  String learnUsingYourPreviousFormatP0YourNew(Object? p0) {
    return 'Using your previous format ($p0). Your new choice will be saved for the next review.';
  }

  @override
  String learnPlayVideoP0(Object? p0) {
    return 'Play video $p0';
  }

  @override
  String get learnNewWordsCountWhenProgressIsFirst =>
      'New words count when progress is first recorded. The review goal counts words in video-choice, recall or camera quizzes confirmed by the server, and sentences scored in review mode. Each word or sentence counts once per day, including incorrect answers. Sentence review is a flexible goal; you can continue after reaching it. Daily details list words only.';

  @override
  String get learnTapCreateNewWordToAddYour =>
      'Tap Create new word to add your first learning card.';

  @override
  String get learnPendingSyncDataNoLongerMatchesThis =>
      'Pending sync data no longer matches this learning session.';

  @override
  String get learnStartANewReview => 'Start a new review';

  @override
  String learnMovedP0ToPositionP1(Object? p0, Object? p1) {
    return 'Moved “$p0” to position $p1.';
  }

  @override
  String get learnNoTopicsYet => 'No topics yet';

  @override
  String get learnUnableToLoadCameraPolicyCheckYour =>
      'Unable to load camera policy. Check your connection and retry.';

  @override
  String get learnAdvice => 'Advice';

  @override
  String get learnUse05PlaybackToObserveHand =>
      '• Use 0.5× playback to observe hand shape, movement direction and facial expression.';

  @override
  String learnP0SubtopicsP1Groups(Object? p0, Object? p1) {
    return '$p0 subtopics · $p1 groups';
  }

  @override
  String get learnYourGoals => 'Your goals';

  @override
  String get learnWordsUsingHintsOrSelfAssessmentStay =>
      'Words using hints or self-assessment stay in Needs review. This records understanding, not signing movements.';

  @override
  String get learnLatestAttemptMatched => 'Latest attempt: matched';

  @override
  String get learnOpenCameraToCheckYourMovements =>
      'Open camera to check your movements';

  @override
  String get learnSkipOptionalCamera => 'Skip optional camera';

  @override
  String get learn1OpenAStudiedTopicSelectNeeds =>
      '1. Open a studied topic, select Needs review → Start review quiz. If none are due, mark a word you are learning as Needs review.\n2. Sign with the camera, record each word’s result and submit the quiz.\n3. Unmatched words are ranked by practice needs over 30 days.\nA word may remain after a matching attempt because of earlier unmatched attempts. Review the sample or open the topic to continue practising.';

  @override
  String get learnSearchMyWords => 'Search my words...';

  @override
  String get learnUnableToPreparePracticeCheckYourConnection =>
      'Unable to prepare practice. Check your connection and retry.';

  @override
  String get learnStatisticsGoals => 'Statistics & goals';

  @override
  String learnTopicGroupProgressP0RememberedP1Of(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Topic group progress $p0: remembered $p1 of $p2 words, $p3 percent';
  }

  @override
  String learnTopicProgressRememberedP0OfP1Words(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Topic progress: remembered $p0 of $p1 words, $p2 percent';
  }

  @override
  String learnPractiseTheP0WordsShownOnThis(Object? p0) {
    return 'Practise the $p0 words shown on this page.';
  }

  @override
  String get learnChooseReviewSession => 'Choose review session';

  @override
  String get learnWeeklyGoalSaved => 'Weekly goal saved.';

  @override
  String learnLastSyncedP0(Object? p0) {
    return 'Last synced: $p0';
  }

  @override
  String get learnGetAShortPlanFocusedOnWords =>
      'Get a short plan focused on words you could not recall yourself.';

  @override
  String learnMovementSequenceImageP0P1(Object? p0, Object? p1) {
    return 'Movement sequence · Image $p0/$p1';
  }

  @override
  String learnSentenceReviewP0P1(Object? p0, Object? p1) {
    return 'Sentence review: $p0 · $p1';
  }

  @override
  String learnP0SignsLearnWithoutACamera(Object? p0) {
    return '$p0 signs · Learn without a camera';
  }

  @override
  String get learnDelete => 'Delete';

  @override
  String get learnTapToWatchSignVideo => 'Tap to watch sign video';

  @override
  String get learnPractiseTheseWords => 'Practise these words';

  @override
  String get learnWhatDoesThisSignMean => 'What does this sign mean?';

  @override
  String learnP0OfYourWords10WordsPage(Object? p0) {
    return '$p0 of your words · 10 words/page';
  }

  @override
  String learnNoWordsP0OnThisDay(Object? p0) {
    return 'No words $p0 on this day';
  }

  @override
  String get learnUnableToReadDownloadsReopenTheApp =>
      'Unable to read downloads. Reopen the app.';

  @override
  String get learnStopCamera => 'Stop camera';

  @override
  String get learnLearning => 'Learning';

  @override
  String get learnAIAssistedFeedback => 'AI-assisted feedback';

  @override
  String get learnPauseVideo => 'Pause video';

  @override
  String learnP010Points(Object? p0) {
    return '$p0 / 10 points';
  }

  @override
  String learnRememberAtLeastP0P1ComponentWords(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Remember at least $p0/$p1 component words (≥ 80%) to unlock $p2.';
  }

  @override
  String learnP0WordsMovedToRemembered(Object? p0) {
    return '$p0 words moved to Remembered.';
  }

  @override
  String get learnSavedTopic => 'Saved topic';

  @override
  String get learnUnableToConnectToTheServerYour =>
      'Unable to connect to the server. Your practice is kept so you can retry.';

  @override
  String learnYouHaveP0WordsDueForReview(Object? p0) {
    return 'You have $p0 words due for review';
  }

  @override
  String get learnSkipSentences => 'Skip sentences';

  @override
  String get learnPrevious => 'Previous';

  @override
  String get learnTryAShorterKeywordOrAnotherTopic =>
      'Try a shorter keyword or another topic name.';

  @override
  String get learnStudy => 'Study';

  @override
  String get learnQuestionAboutThisWord => 'Question about this word';

  @override
  String get learnRecordingDuration => 'Recording duration';

  @override
  String get learnCustom => 'Custom';

  @override
  String learnP0WordsDueSentenceCountUnavailable(Object? p0) {
    return '$p0 words due · Sentence count unavailable';
  }

  @override
  String get learnDeleteWord => 'Delete word';

  @override
  String get learnSentenceReviewBatchComplete =>
      'Sentence review batch complete!';

  @override
  String get learnWhenIsThisWordUsed => 'When is this word used?';

  @override
  String learnMoveP0Earlier(Object? p0) {
    return 'Move “$p0” earlier';
  }

  @override
  String learnSignForQuestionP0(Object? p0) {
    return 'Sign for question $p0';
  }

  @override
  String learnLastRecordedAtP0(Object? p0) {
    return 'Last recorded at $p0';
  }

  @override
  String learnP0WordsAndSentencesDueAboutP1(Object? p0, Object? p1) {
    return '$p0 words and sentences due · About $p1 minutes';
  }

  @override
  String get learnFourDistinctVideosAndAnswersAreNeeded =>
      'Four distinct videos and answers are needed for practice.';

  @override
  String get learnProgressHasBeenReset => 'Progress has been reset.';

  @override
  String get learnLoadingReviewSchedule => 'Loading review schedule';

  @override
  String learnViewImageP0(Object? p0) {
    return 'View image $p0';
  }

  @override
  String learnContinueLearningP0(Object? p0) {
    return 'Continue learning: $p0';
  }

  @override
  String get learnYourAnswerMatchesTheWordOrA =>
      'Your answer matches the word or a dictionary name.';

  @override
  String get learnContinueLesson => 'Continue lesson';

  @override
  String get learnSync => 'sync';

  @override
  String get learnDictionary => 'Dictionary';

  @override
  String get learnSentencesUnderstood => 'Sentences understood';

  @override
  String get learnViewFeedbackAndAShortReviewPlan =>
      'View feedback and a short review plan based on this quiz.';

  @override
  String get learnCompareYourMovementsWithTheSampleThis =>
      'Compare your movements with the sample. This section does not score or record video.';

  @override
  String get learnUnableToLoadContentPleaseTryAgain =>
      'Unable to load content. Please try again.';

  @override
  String get learnStudyPractise => 'Study & practise';

  @override
  String learnSampleSimilarityP0OutOf100Pass(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Sample similarity $p0 out of 100, pass threshold $p1 percent. $p2.';
  }

  @override
  String learnReviewP0DueSentencesNow(Object? p0) {
    return 'Review $p0 due sentences now';
  }

  @override
  String get learnNoSentenceMistakesInTheLast7 =>
      'No sentence mistakes in the last 7 days.';

  @override
  String get learnResultsSavedReturnToTodaySReview =>
      'Results saved. Return to Today’s review for the latest queue.';

  @override
  String get learnNoTopicsInThisSectionYet => 'No topics in this section yet';

  @override
  String learnShowP0MoreSubtopics(Object? p0) {
    return 'Show $p0 more subtopics';
  }

  @override
  String get learnRetryReviewSchedule => 'Retry review schedule';

  @override
  String get learnStudyGoalComplete => 'Study goal complete';

  @override
  String get learnNotCorrectAfter5AttemptsYouCan =>
      'Not correct after 5 attempts. You can move to another question.';

  @override
  String get learnSyncing => 'Syncing…';

  @override
  String learnLastIncorrectAttemptP0(Object? p0) {
    return 'Last incorrect attempt: $p0';
  }

  @override
  String learnAddedP0AtPositionP1(Object? p0, Object? p1) {
    return 'Added “$p0” at position $p1.';
  }

  @override
  String get learnViewResults => 'View results';

  @override
  String get learnUnableToLoadTheVideoTapReload =>
      'Unable to load the video. Tap Reload or view the image sequence below.';

  @override
  String get learnTodaySReviewQueueIsTemporarilyIncomplete =>
      'Today’s review queue is temporarily incomplete.';

  @override
  String get learnRecordingProgress => 'Recording progress';

  @override
  String get learnUnableToOpenReviewUpdateTheSchedule =>
      'Unable to open review. Update the schedule and retry.';

  @override
  String get learnNoDateYet => 'No date yet';

  @override
  String get learnNoConfirmedScoreYet => 'No confirmed score yet.';

  @override
  String get learnThisDeviceDoesNotSupportCameraProcessing =>
      'This device does not support camera processing yet';

  @override
  String learnStartWithP0(Object? p0) {
    return 'Start with: $p0';
  }

  @override
  String learnViewStepP0OfP1(Object? p0, Object? p1) {
    return 'View step $p0 of $p1';
  }

  @override
  String get learnUnableToGetAISuggestionsReviewResults =>
      'Unable to get AI suggestions. Review results have been saved.';

  @override
  String learnTopicGroupP0P1SubtopicsP2Words(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
  ) {
    return 'Topic group $p0, $p1 subtopics, $p2 words, remembered $p3 of $p4 words';
  }

  @override
  String get learnSyncResults => 'Sync results';

  @override
  String get learnPleaseTryAgain => 'Please try again.';

  @override
  String get learnOnlyRecordedAttemptsAppearHere =>
      'Only recorded attempts appear here.';

  @override
  String learnP0QuizAttemptsTodayCountedAs1(Object? p0) {
    return '$p0 quiz attempts today, counted as 1 reviewed word.';
  }

  @override
  String learnRememberedP0OfP1ComponentWordsAt(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Remembered $p0 of $p1 component words; at least $p2 are needed to unlock';
  }

  @override
  String get learnUseSavedPosition => 'Use saved position';

  @override
  String learnP0Subtopics(Object? p0) {
    return '$p0 subtopics';
  }

  @override
  String get learnUnableToLoadTheSlowSampleCheck =>
      'Unable to load the slow sample. Check your connection and retry.';

  @override
  String get learnContinueReview => 'Continue review';

  @override
  String get learnCopyOnThisDeviceReadyForOffline =>
      'Copy on this device · ready for offline use';

  @override
  String get learnYourPositionChangedOnAnotherDevice =>
      'Your position changed on another device';

  @override
  String get learnLearnSignsByTopic => 'Learn signs by topic';

  @override
  String learnUnlockedP0P1SentencesWatchAReal(Object? p0, Object? p1) {
    return 'Unlocked $p0/$p1 sentences · Watch a real signer and choose the correct Vietnamese meaning.';
  }

  @override
  String get learnViewSummary => 'View summary';

  @override
  String get learnReviewAnswers => 'Review answers';

  @override
  String get learnAllSignsInThisTopicGroupedAs =>
      'All signs in this topic, grouped as Not studied and Learning.';

  @override
  String get learnThisWeek => 'This week';

  @override
  String get learnUnableToStartANewReview => 'Unable to start a new review.';

  @override
  String learnViewEachStepP0FramesInSequence(Object? p0) {
    return 'View each step, $p0 frames in sequence';
  }

  @override
  String get learnStartTopic => 'Start topic';

  @override
  String get learnCollapseAll => 'Collapse all';

  @override
  String get learnUnableToPlayTheSignVideoCheck =>
      'Unable to play the sign video. Check your connection and tap Reload.';

  @override
  String get learnTheModelNeedsMoreTimeToPrepare =>
      'The model needs more time to prepare. You can wait or try again.';

  @override
  String get learnReturnToTheLessonAndCompleteCamera =>
      'Return to the lesson and complete camera practice before confirming the result.';

  @override
  String get learnWordsJustReviewed => 'Words just reviewed';

  @override
  String learnP0MoreToReachP1(Object? p0, Object? p1) {
    return '$p0% more to reach $p1%';
  }

  @override
  String get learnScoringAndWaitingForServerConfirmation =>
      'Scoring and waiting for server confirmation…';

  @override
  String get learnTheCameraIsOpenButRecognitionIs =>
      'The camera is open but recognition is not connected. Try reconnecting.';

  @override
  String get learnOfflineCameraPractice => 'Offline camera practice';

  @override
  String get learnWordsOpenedButNotAnsweredCorrectlyOn =>
      'Words opened but not answered correctly on the first practice attempt.';

  @override
  String get learnSyncingPractice => 'Syncing practice…';

  @override
  String learnP0SentencesNeedReviewP1ResolvedP2(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return '$p0 sentences need review · $p1 resolved · $p2 unavailable';
  }

  @override
  String learnSearchP0Subtopics(Object? p0) {
    return 'Search $p0 subtopics...';
  }

  @override
  String learnP0Learning(Object? p0) {
    return '$p0 learning';
  }

  @override
  String get learnChooseAGoalFrom1To2000 => 'Choose a goal from 1 to 2000.';

  @override
  String get learnYouCompletedBothGoalsToday =>
      'You completed both goals today!';

  @override
  String get learnSocialUseVietnamese => 'Social use (Vietnamese)';

  @override
  String learnIncorrectP0P1AttemptsP2(Object? p0, Object? p1, Object? p2) {
    return 'Incorrect $p0/$p1 attempts · $p2%';
  }

  @override
  String learnReviewP0DueWords(Object? p0) {
    return 'Review $p0 due words';
  }

  @override
  String get learnYourShouldersAndUpperBodyAreUnclear =>
      'Your shoulders and upper body are unclear. Move back and improve the lighting in front of you.';

  @override
  String get learnReviewSigns => 'Review signs';

  @override
  String get learnCameraPracticeAttempt => 'Camera practice attempt';

  @override
  String get learnHowGoalsAreCounted => 'How goals are counted';

  @override
  String get learnKeepPractising => 'Keep practising';

  @override
  String get learnWordsToStrengthen => 'Words to strengthen';

  @override
  String get learnGoToPractice => 'Go to practice';

  @override
  String get learnTheSessionChangedReloadedTheServerS =>
      'The session changed. Reloaded the server’s current state.';

  @override
  String get learnCheckingSequence => 'Checking sequence…';

  @override
  String get learnUnableToSaveTheCameraResult =>
      'Unable to save the camera result.';

  @override
  String get learnSearchWordsOrTopics => 'Search words or topics...';

  @override
  String learnP0WordsP1(Object? p0, Object? p1) {
    return '$p0 words $p1';
  }

  @override
  String get learnReloadLesson => 'Reload lesson';

  @override
  String get learnFindATopicYouLike => 'Find a topic you like...';

  @override
  String get learnNoCameraFound => 'No camera found';

  @override
  String get learnUnableToUpdateStorageReopenThisScreen =>
      'Unable to update storage. Reopen this screen and retry.';

  @override
  String get learnSavingReview => 'Saving review…';

  @override
  String get learnThisQuestionAttemptExpiredAfter30Minutes =>
      'This question attempt expired after 30 minutes. Create a new attempt to continue.';

  @override
  String learnSignPassAtP0(Object? p0) {
    return 'Sign · Pass at ≥ $p0%';
  }

  @override
  String get learnRememberedWordsWithAutomaticSpacedReviewAfter =>
      'Remembered words with automatic spaced review after 3 → 7 → 14 → 30 days.';

  @override
  String get learnNotYetRecalled => 'Not yet recalled';

  @override
  String learnRememberedP0P1Words(Object? p0, Object? p1) {
    return 'Remembered $p0/$p1 words';
  }

  @override
  String get learnYourAccountChangedReopenYourGoals =>
      'Your account changed. Reopen your goals.';

  @override
  String get learnRelatedOrOppositeWords => 'Related or opposite words?';

  @override
  String learnSourceP0(Object? p0) {
    return 'Source: $p0';
  }

  @override
  String get learnSavedStatusIsTheLatestWordUpdate =>
      'Saved status is the latest word update when individual attempt logs are unavailable.';

  @override
  String get learnTheAssistantIsAnswering => 'The assistant is answering…';

  @override
  String get learnNextWord => 'Next word';

  @override
  String get learnLoadingCameraPolicy => 'Loading camera policy…';

  @override
  String get learnUnableToLoadReview => 'Unable to load review.';

  @override
  String get learnOpeningReview => 'Opening review…';

  @override
  String get learnCheckAnswer => 'Check answer';

  @override
  String get learnContinueSentenceReviewFlexibleGoal =>
      'Continue sentence review (flexible goal)';

  @override
  String get learnWordsNotYetRememberedAnswerCorrectlyOn =>
      'Words not yet Remembered. Answer correctly on the first practice attempt to move them to Remembered.';

  @override
  String learnP0Minutes(Object? p0) {
    return '$p0 minutes';
  }

  @override
  String get learnViewSummaryReturnToTodaySReview =>
      'View summary & return to Today’s review';

  @override
  String get learnRecallProgress => 'Recall progress';

  @override
  String get learnReady => 'Ready';

  @override
  String learnWordsAnsweredIncorrectlyInTheLastP0(Object? p0) {
    return 'Words answered incorrectly in the last $p0 days.';
  }

  @override
  String get learnWeeklyGoalUnit => 'Weekly goal unit';

  @override
  String get learnInvalidRecognitionResponseReconnectTheCamera =>
      'Invalid recognition response. Reconnect the camera.';

  @override
  String get learnStatusLegend => 'Status legend';

  @override
  String learnUnderstoodP0OfP1SentenceLessonsUnlocked(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Understood $p0 of $p1 sentence lessons, unlocked $p2 of $p3 sentences';
  }

  @override
  String learnRemoveP0FromTheSequence(Object? p0) {
    return 'Remove “$p0” from the sequence';
  }

  @override
  String get learnThisWordWillBeRemovedFromYour =>
      'This word will be removed from your private list.';

  @override
  String get learnExpandAll => 'Expand all';

  @override
  String get learnNoSentencesDueForReview => 'No sentences due for review';

  @override
  String get learnThePreviousAttemptDidNotPassPerform =>
      'The previous attempt did not pass. Perform the sign again following the sample.';

  @override
  String learnP0SentenceItemsIn7Days(Object? p0) {
    return '$p0 sentence items in 7 days';
  }

  @override
  String get learnWordTopic => 'Word / Topic';

  @override
  String learnSignsInSentencesP0P1Correct(Object? p0, Object? p1) {
    return 'Signs in sentences: $p0/$p1 correct.';
  }

  @override
  String get learnKeepYourHandsInTheFrameThroughout =>
      'Keep your hands in the frame throughout the sign, then try again.';

  @override
  String get learnTodaySReview => 'Today’s review';

  @override
  String get learnFinishingAReviewImmediatelyUpdatesWhatRemains =>
      'Finishing a review immediately updates what remains in today’s goal.';

  @override
  String learnP0SubtopicsP1Words(Object? p0, Object? p1) {
    return '$p0 subtopics · $p1 words';
  }

  @override
  String get learnLearningOptions => 'Learning options';

  @override
  String get learnChooseAWordBelowToStudyAnd =>
      'Choose a word below to study and complete practice. Answer correctly on the first attempt to move it to Remembered.';

  @override
  String get learnStudyCountsSelfAssessedWordsReviewCounts =>
      'Study counts self-assessed words. Review counts words in completed camera quizzes. Each word counts once per day in each group. Older history containing only a status does not count as a study attempt.';

  @override
  String get learnViewRecordedWordsStudyTimesAndReview =>
      'View recorded words, study times and review results, newest first.';

  @override
  String get learnANetworkErrorPreventedLoadingTheSign =>
      'A network error prevented loading the sign video. Check your connection and tap Reload.';

  @override
  String get learnSomeComponentSignsInThisSentenceAre =>
      'Some component signs in this sentence are not fully published, so it cannot be unlocked yet.';

  @override
  String get learnNoActivityInThisPeriodYet =>
      'No activity in this period yet.';

  @override
  String get learnSyncConflictOpenOfflineRecovery =>
      'Sync conflict · Open offline recovery';

  @override
  String get learnSentenceMistakes7Days => 'Sentence mistakes · 7 days';

  @override
  String get learnRemainingToday => 'Remaining today';

  @override
  String get learnNeedsMorePractice => 'Needs more practice';

  @override
  String learnSavedResultP010Points(Object? p0) {
    return 'Saved result: $p0 / 10 points';
  }

  @override
  String get learnExploreTopics => 'Explore topics';

  @override
  String get learnNextTopic => 'Next topic';

  @override
  String learnMoveP0Later(Object? p0) {
    return 'Move “$p0” later';
  }

  @override
  String get learnStartLearning => 'Start learning';

  @override
  String get learnYouHaveNotFinishedThisReviewChecked =>
      'You have not finished this review. Checked answers are kept; save to continue later.';

  @override
  String get learnCollapseLearningTips => 'Collapse learning tips';

  @override
  String get learnSeconds => 'seconds';

  @override
  String learnWeeklyGoalP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Weekly goal: $p0/$p1 $p2';
  }

  @override
  String get learnBackToCollection => 'Back to collection';

  @override
  String get learnUnableToSaveGoalsPleaseTryAgain =>
      'Unable to save goals. Please try again.';

  @override
  String get learnComplete => 'Complete';

  @override
  String get learnWordsAnsweredCorrectlyOnTheFirstPractice =>
      'Words answered correctly on the first practice attempt.';

  @override
  String get learnUnlocksAfterThePreviousLessonTapTo =>
      ', unlocks after the previous lesson, tap to preview';

  @override
  String get learnViewUnlockRequirements => 'View unlock requirements';

  @override
  String get learnGiveAnExampleSentenceUsingThisWord =>
      'Give an example sentence using this word';

  @override
  String get learnUnableToCheckYourAnswerIsKept =>
      'Unable to check. Your answer is kept so you can retry.';

  @override
  String get learnActivity => 'Activity';

  @override
  String get learnScoring => 'Scoring…';

  @override
  String get learnLoadingSentenceMistakes => 'Loading sentence mistakes';

  @override
  String learnComparisonScoreBarPassThresholdP0Percent(Object? p0, Object? p1) {
    return 'Comparison score bar, pass threshold $p0 percent. $p1.';
  }

  @override
  String get learnUnableToOpenTheCameraYouCan =>
      'Unable to open the camera. You can still view the sample and continue reviewing.';

  @override
  String get learnLearningWordStatusLegend => 'Learning word status legend';

  @override
  String learnThisBatchP0P1DueSentencesUp(Object? p0, Object? p1, Object? p2) {
    return 'This batch: $p0/$p1 due sentences (up to $p2 per batch).';
  }

  @override
  String get learnNoComparisonSampleIsAvailableYet =>
      'No comparison sample is available yet.';

  @override
  String get learnFavouriteSigns => 'Favourite signs';

  @override
  String get learnIExpressedTheSameMeaning => 'I expressed the same meaning';

  @override
  String get learnCorrect => 'Correct!';

  @override
  String get learnUnableToSaveYourSelfAssessmentPlease =>
      'Unable to save your self-assessment. Please try again.';

  @override
  String get learnContinueRecallReview => 'Continue recall review';

  @override
  String get learnComeBackWhenThisTopicHasMore =>
      'Come back when this topic has more words.';

  @override
  String learnDeleteP0(Object? p0) {
    return 'Delete “$p0”?';
  }

  @override
  String get learnWhenStorageIsFullTheLeastUsed =>
      'When storage is full, the least-used topic is removed automatically. Unsynced results are always kept.';

  @override
  String get learnPracticeResults => 'Practice results';

  @override
  String get learnUnableToLoadTheWeeklyGoalPlease =>
      'Unable to load the weekly goal. Please try again.';

  @override
  String get learnShowingFiguresFromTheLastUpdate =>
      'Showing figures from the last update';

  @override
  String get learnOpeningPractice => 'Opening practice…';

  @override
  String get learnOpenWordLessonNow => 'Open word lesson now';

  @override
  String get learnUnableToSaveResultsKeepThisScreen =>
      'Unable to save results. Keep this screen open and retry.';

  @override
  String get learnManageDownloads => 'Manage downloads';

  @override
  String learnThisSessionHasUpToP0Words(Object? p0) {
    return 'This session has up to $p0 words (maximum 20 per session and within today’s remaining goal).';
  }

  @override
  String get learnNoMatchingWordsOnThisPageChoose =>
      'No matching words on this page. Choose another page or view all.';

  @override
  String learnPassAtP0(Object? p0) {
    return 'Pass at $p0%';
  }

  @override
  String get learnOpenViewEachStepToCompareEach =>
      '• Open View each step to compare each movement slowly before camera practice.';

  @override
  String get learnReviewSuggestions => 'Review suggestions';

  @override
  String get learnSort => 'Sort';

  @override
  String get learnTodaySReviewSentences => 'Today’s review · Sentences';

  @override
  String get learnFrom1To2000 => 'From 1 to 2000';

  @override
  String get learnSignVideoReloaded => 'Sign video reloaded.';

  @override
  String learnThisBatchP0P1SentencesReviewedP2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'This batch $p0$p1 sentences · Reviewed $p2/$p3';
  }

  @override
  String get learnReconnect => 'Reconnect';

  @override
  String get learnAbout2MBPerWordIncludingVideos =>
      'About 2 MB per word, including videos, images and camera samples.';

  @override
  String get learnOpenTopicsInProgress => 'Open topics in progress';

  @override
  String get learnStillNeed => 'Still need ';

  @override
  String learnLicenceP0(Object? p0) {
    return 'Licence: $p0';
  }

  @override
  String get learnFrameRateIsLowCloseOtherApps =>
      'Frame rate is low. Close other apps and improve the lighting in front of you.';

  @override
  String get learnTodaySPlan => 'Today’s plan';

  @override
  String get learnReviewOnTime => 'Review on time';

  @override
  String learnAnswerP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Answer $p0: $p1$p2';
  }

  @override
  String get learnReadyToTurnOnTheCamera => 'Ready to turn on the camera';

  @override
  String get learnReachRemembered => 'Reach Remembered';

  @override
  String get learnLearningTips => 'Learning tips';

  @override
  String get learnRememberedWordsDueForPeriodicSpacedReview =>
      'Remembered words due for periodic spaced review.';

  @override
  String get learnProgressChangedDuringTheReviewTheLatest =>
      'Progress changed during the review. The latest status was kept.';

  @override
  String get learnStatus => 'Status';

  @override
  String get learnReviewQuiz => 'Review quiz';

  @override
  String learnOpenTopicGroupP0(Object? p0) {
    return 'Open topic group $p0';
  }

  @override
  String get learnCorrectOnFirstAttemptThisSession =>
      'Correct on first attempt (this session)';

  @override
  String get learnReadyToMoveToTheNextLesson =>
      'Ready to move to the next lesson.';

  @override
  String get learnSelfAssessment => 'Self-assessment';

  @override
  String get learnYourTrialSessionExpiredSignInTo =>
      'Your trial session expired. Sign in to continue.';

  @override
  String get learnWhatWouldYouLikeToKnowAbout =>
      'What would you like to know about this word? The assistant uses the dictionary; watch the sample video to observe the movements.';

  @override
  String get learnDownloadedManageDownload => 'Downloaded · Manage download';

  @override
  String get learnLessonList => 'Lesson list';

  @override
  String get learnKeepYourFaceShouldersAndBothHands =>
      'Keep your face, shoulders and both hands in the frame, then start.';

  @override
  String get learnHintUsed => 'Hint used';

  @override
  String learnP0ResultsPendingSync(Object? p0) {
    return '$p0 results pending sync';
  }

  @override
  String learnAnswerVietnameseP0(Object? p0) {
    return 'Answer (Vietnamese): $p0';
  }

  @override
  String get learnYourHandsAreUnclearMoveThemInto =>
      'Your hands are unclear. Move them into the light and avoid covering them.';

  @override
  String get learnEachQuestionAttemptCanBeSubmittedOnce =>
      'Each question attempt can be submitted once. Review the video, then create a new attempt with a new answer order.';

  @override
  String learnBackToTodaySReviewP0Words(Object? p0) {
    return 'Back to Today’s review ($p0 words left)';
  }

  @override
  String get learnReviewNextSentenceBatch => 'Review next sentence batch';

  @override
  String get learnCloseOtherAppsAndImproveTheLighting =>
      'Close other apps and improve the lighting in front of you.';

  @override
  String get learnPractiseSigns => 'Practise signs';

  @override
  String get learnUnavailableTheSentenceVersionChangedReturnTo =>
      'Unavailable: the sentence version changed. Return to Mistakes notebook.';

  @override
  String get learnMorePracticeRecommended => 'More practice recommended';

  @override
  String get learnYouFinishedThisReview => 'You finished this review';

  @override
  String get learnReferenceMeaningAwaitingEditorialReview =>
      'Reference meaning, awaiting editorial review';

  @override
  String get learnClearSearch => 'Clear search';

  @override
  String get learnReviewSampleVideo => 'Review sample video';

  @override
  String get learnUnableToFinishReview => 'Unable to finish review.';

  @override
  String learnWordsNotYetRememberedInThisTopic(Object? p0, Object? p1) {
    return 'Words not yet remembered in this topic (showing $p0/$p1)';
  }

  @override
  String get learnThisTopicHasNoPublishedSentenceLessons =>
      'This topic has no published sentence lessons yet';

  @override
  String get learnAdvanced => 'Advanced';

  @override
  String get learnReloadTopics => 'Reload topics';

  @override
  String learnP0P1WordsCorrectOnFirstAttempt(Object? p0, Object? p1) {
    return '$p0 / $p1 words correct on first attempt';
  }

  @override
  String learnP0WordsNeedMoreReview(Object? p0) {
    return '$p0 words need more review';
  }

  @override
  String get learnYouCanPractiseMoreAtAnyTime =>
      'You can practise more at any time.';

  @override
  String get learnUnlockedSentences => 'Unlocked sentences';

  @override
  String get learnTheServerSTopicContentOrPolicy =>
      'The server’s topic content or policy has changed.';

  @override
  String learnDownloadingForOfflineUseP0P1(Object? p0, Object? p1) {
    return 'Downloading for offline use ($p0/$p1)';
  }

  @override
  String get learnUpdateQueue => 'Update queue';

  @override
  String get learnResendThisAttemptSResult => 'Resend this attempt’s result';

  @override
  String get learnDownloadForOfflineLearning => 'Download for offline learning';

  @override
  String get learnTime => 'Time';

  @override
  String get learnUnableToOpenPracticeReloadMistakesAnd =>
      'Unable to open practice. Reload mistakes and retry.';

  @override
  String get learnEnterTheMeaningYouRecallOrChoose =>
      'Enter the meaning you recall, or choose Not yet recalled.';

  @override
  String get learnPreparingAdvice => 'Preparing advice';

  @override
  String get learnUpdate => 'Update';

  @override
  String learnReachP0ToUnlockPractice(Object? p0) {
    return 'Reach $p0% to unlock practice.';
  }

  @override
  String get learnThatSOkayReviewTheSampleTry =>
      'That’s okay. Review the sample, try to recall the meaning and review again later.';

  @override
  String get learnNeedsMoreReview => 'Needs more review';

  @override
  String get learnTopicDownloadUpdatedReopenItOrTap =>
      'Topic download updated. Reopen it or tap Sync.';

  @override
  String get learnUnlocksAfterThePreviousLessonPreview =>
      'Unlocks after the previous lesson · Preview';

  @override
  String get learnUnresolved => 'Unresolved';

  @override
  String get learnLeaveReview => 'Leave review?';

  @override
  String get learnEachAttemptCanBeSubmittedOnceYou =>
      'Each attempt can be submitted once. You can watch the slow video before submitting.';

  @override
  String learnLessonP0OfP1(Object? p0, Object? p1) {
    return 'Lesson $p0 of $p1';
  }

  @override
  String learnP0StepP1P2(Object? p0, Object? p1, Object? p2) {
    return '$p0 · Step $p1/$p2';
  }

  @override
  String get learnTheSignLibraryWasUpdatedStartA =>
      'The sign library was updated. Start a new review to use current images, videos and answers. Completed results are kept.';

  @override
  String get learnEnterAVietnameseWordOrPhrase =>
      'Enter a Vietnamese word or phrase';

  @override
  String get learnHowIsItDifferentFromWordsIn =>
      'How is it different from words in this topic?';

  @override
  String learnRecognizedP0(Object? p0) {
    return 'Recognized: $p0';
  }

  @override
  String get learnLoadingMistakes => 'Loading mistakes';

  @override
  String learnP0P1UnmatchedAttemptsP2(Object? p0, Object? p1, Object? p2) {
    return '$p0 / $p1 unmatched attempts ($p2%)';
  }

  @override
  String get learnWordsDueForSpacedReviewToday =>
      'Words due for spaced review today.';

  @override
  String get learnContinueWithNewWords => 'Continue with new words';

  @override
  String learnToReachP0Words(Object? p0) {
    return ' to reach $p0 words';
  }

  @override
  String learnYouUnderstoodAllP0PublishedSentencesIn(Object? p0) {
    return 'You understood all $p0 published sentences in this topic.';
  }

  @override
  String get learnSaveNextQuestion => 'Save & next question';

  @override
  String get learnPreviousTopic => 'Previous topic';

  @override
  String get learnSkipKeepThisWordInNeedsReview =>
      'Skip — keep this word in Needs review';

  @override
  String learnReviewedP0OfP1SentencesInThis(Object? p0, Object? p1) {
    return 'Reviewed $p0 of $p1 sentences in this batch';
  }

  @override
  String get learnShowMore => 'Show more';

  @override
  String learnCorrectAnswerVietnameseP0(Object? p0) {
    return 'Correct answer (Vietnamese): $p0';
  }

  @override
  String get learnNoSubmittedCameraQuizzesOrUnmatchedWords =>
      'No submitted camera quizzes or unmatched words in the last 30 days. Open Learning → topic → Needs review to start.';

  @override
  String get learnChecking => 'Checking…';

  @override
  String get learnAnotherAppIsUsingTheCamera =>
      'Another app is using the camera';

  @override
  String learnAllGroupsP0(Object? p0) {
    return 'All groups ($p0)';
  }

  @override
  String get learnTapABarToViewADay =>
      'Tap a bar to view a day; swipe sideways if needed.';

  @override
  String get learnLoop => 'Loop';

  @override
  String get learnNoWordsToStrengthenYet => 'No words to strengthen yet';

  @override
  String get learnWeeklyGoal => 'Weekly goal';

  @override
  String get learnViewDetails => 'View details';

  @override
  String get learnNextStep => 'Next step';

  @override
  String learnCameraPracticeP0(Object? p0) {
    return 'Camera practice · $p0';
  }

  @override
  String get learnUnableToSavePleaseTryAgain =>
      'Unable to save. Please try again.';

  @override
  String learnYouReachedTodaySGoalP0P1(Object? p0, Object? p1) {
    return 'You reached today’s goal ($p0/$p1)';
  }

  @override
  String get learnPart22SignsInSentences => 'Part 2/2 · Signs in sentences';

  @override
  String get learnScoringIssueReported => 'Scoring issue reported';

  @override
  String get learnResendSelectedAnswer => 'Resend selected answer';

  @override
  String learnP0Words(Object? p0) {
    return '$p0 words';
  }

  @override
  String get learnSpeed => 'Speed:';

  @override
  String get learnYouCompletedYourWeeklyGoal =>
      'You completed your weekly goal!';

  @override
  String get learnAIConnected => 'AI connected';

  @override
  String get learnTryAnotherKeywordOrClearTheSelected =>
      'Try another keyword or clear the selected filter.';

  @override
  String get learnAskAssistant => 'Ask assistant';

  @override
  String get learnNoImageYet => 'No image yet';

  @override
  String learnP0Topics10TopicsPage(Object? p0) {
    return '$p0 topics · 10 topics/page';
  }

  @override
  String get learnADayStudyingWordsOrReviewingWords =>
      'A day studying words or reviewing words/sentences counts towards your streak. Sentence reviews do not qualify for rewards; rewards still depend on word activity. If you have not studied today, your streak stays until the end of the day. Missing a full day restarts it. Streak freezes are not available.';

  @override
  String get learnTheWeekRunsFromMondayToSunday =>
      'The week runs from Monday to Sunday. Study minutes count server-recorded activity, not time with the app open.';

  @override
  String learnGetReadyP0Variant2(Object? p0) {
    return 'Get ready $p0';
  }

  @override
  String get learnNoCameraFoundVariant2 => 'No camera found.';

  @override
  String get learnReviewVariant2 => 'Review';

  @override
  String get learnNewWordsVariant2 => 'New words';

  @override
  String learnRememberedP0P1WordsVariant2(Object? p0, Object? p1) {
    return 'Remembered $p0 / $p1 words';
  }

  @override
  String get learnContinueLearningVariant2 => 'Continue learning';

  @override
  String get learnEditVariant2 => 'Edit';

  @override
  String learnTopicP0OfP1P2P3P4Variant2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
    Object? p5,
    Object? p6,
    Object? p7,
  ) {
    return 'Topic $p0 of $p1, $p2, $p3, $p4 words, $p5, remembered $p6 of $p7 words';
  }

  @override
  String learnTopicP0P1Variant2(Object? p0, Object? p1) {
    return 'Topic: $p0. $p1';
  }

  @override
  String get learnMinutesVariant2 => 'Minutes';

  @override
  String get learnWordsVariant2 => 'Words';

  @override
  String get learnRememberedVariant2 => 'Remembered ';

  @override
  String get learnUnableToDecodeTheSignVideoTapVariant2 =>
      'Unable to decode the sign video. Tap Reload or try another device.';

  @override
  String get learn05Variant2 => '0.5×';

  @override
  String get learnDownloadForOfflineLearningVariant2 =>
      'Download for offline learning';

  @override
  String learnTopicP0Variant2(Object? p0) {
    return 'Topic: $p0';
  }

  @override
  String get learnDeleteDownloadVariant2 => 'Delete download';

  @override
  String learnP0P1WordsVariant2(Object? p0, Object? p1) {
    return '$p0, $p1 words';
  }

  @override
  String get learnNextWordVariant2 => 'Next word';

  @override
  String get learnThisReviewUsesAnEarlierVersionReturnVariant2 =>
      'This review uses an earlier version. Return to the topic and start a new video quiz.';

  @override
  String learnQuestionP0P1Variant2(Object? p0, Object? p1) {
    return 'Question $p0 · $p1';
  }

  @override
  String learnTodaySReviewGoalReachedP0P1Variant2(Object? p0, Object? p1) {
    return 'Today’s review goal reached ($p0/$p1).';
  }

  @override
  String learnTodaySReviewP0P1P2AttemptsVariant2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Today’s review: $p0/$p1 · $p2 attempts left$p3';
  }

  @override
  String get learnLockedVariant2 => 'Locked';

  @override
  String learnMovedP0ToPositionP1Variant2(Object? p0, Object? p1) {
    return 'Moved “$p0” to position $p1.';
  }

  @override
  String get learnReloadingSignVideoVariant2 => 'Reloading sign video';

  @override
  String learnWordsNotYetRememberedInThisTopicVariant2(Object? p0) {
    return 'Words not yet remembered in this topic ($p0)';
  }

  @override
  String learnTodaySCombinedPlanStep1ReviewVariant2(Object? p0) {
    return 'Today’s combined plan: Step 1 review words ($p0) · Goal complete after step 1';
  }

  @override
  String learnReachP0ToUnlockTheNextLessonVariant2(Object? p0) {
    return 'Reach $p0% to unlock the next lesson.';
  }

  @override
  String get learnNextVariant2 => 'Next';

  @override
  String get learnChangeGoals => 'Change goals';

  @override
  String get learnUnableToLoadDataPleaseTryAgain =>
      'Unable to load data. Please try again.';

  @override
  String get learnNextPage => 'Next page';

  @override
  String get learnEnglishMeaningUnavailable => 'English meaning unavailable';

  @override
  String get learnVslDisclaimer =>
      'You are learning Vietnamese Sign Language (VSL). English meanings explain Vietnamese words; these are not ASL or BSL signs.';

  @override
  String get learnVietnameseContent => 'Vietnamese learning content (VSL)';

  @override
  String learnP0RememberedP1OfP2Words(Object? p0, Object? p1, Object? p2) {
    return ', $p0, remembered $p1 of $p2 words';
  }

  @override
  String get learnExpand => 'Expand';

  @override
  String get learnUnableToConnectToTheAssistantYou =>
      'Unable to connect to the assistant. You can try again.';

  @override
  String learnNoExampleSentenceIsSavedToPractise(Object? p0, Object? p1) {
    return 'No example sentence is saved. To practise the meaning, complete: “$p0” means $p1';
  }

  @override
  String get learnNoExampleSentenceYetAskYourTeacher =>
      'No example sentence yet. Ask your teacher for a sentence in the right context.';

  @override
  String learnUnableToLoadMeaningsFromThisTopic(Object? p0) {
    return 'Unable to load meanings from this topic for comparison. $p0';
  }

  @override
  String learnAssociateP0WithP1P2WatchThe(Object? p0, Object? p1, Object? p2) {
    return 'Associate “$p0” with $p1. ${p2}Watch the sample, practise with the camera and review tomorrow.';
  }

  @override
  String learnUnableToLoadRelatedOrOppositeWords(Object? p0) {
    return 'Unable to load related or opposite words for “$p0”. Check the dictionary; sharing a topic does not mean words are synonyms.';
  }

  @override
  String learnIn30SecondsReadTheMeaningOf(Object? p0) {
    return 'In 30 seconds: read the meaning of “$p0” (10 seconds), watch the sample (10 seconds), hide it and recall (10 seconds). Review tomorrow.';
  }

  @override
  String learnP0IsUsedToMeanP1(Object? p0, Object? p1) {
    return '“$p0” is used to mean: $p1';
  }

  @override
  String get learnNoMatchingInformationFoundOpenTheDictionary =>
      'No matching information found. Open the dictionary or watch the sample video.';

  @override
  String get learnWords2 => ' words';

  @override
  String get learnTopic => 'Topic';

  @override
  String learnP0SentencesInTotal(Object? p0) {
    return ' ($p0 sentences in total)';
  }

  @override
  String learnAndP0Words(Object? p0) {
    return ' and $p0 words';
  }

  @override
  String get learnNotRecognizedSkipped => 'Not recognized (skipped)';

  @override
  String get learnCorrectAnswer2 => ', correct answer';

  @override
  String get learnNotCorrectYet2 => ', not correct yet';

  @override
  String get learnLocked2 => ', locked';

  @override
  String get learnUnderstood2 => ', understood';

  @override
  String learnP0SentencesDueInTotalP1Left(Object? p0, Object? p1) {
    return ' ($p0 sentences due in total; $p1 left in the next batch).';
  }

  @override
  String learnTodaySProgressP0P1P2Attempts2(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return ' Today’s progress: $p0/$p1 · $p2 attempts left.';
  }

  @override
  String get learnSentenceSpacedReviewIsUpdatedIndependentlyOf =>
      ' Sentence spaced review is updated independently of individual word progress.';

  @override
  String learnYouPractisedAllUnlockedSentencesP0Sentences(Object? p0) {
    return 'You practised all unlocked sentences. $p0 sentences are still locked until you remember more words in this topic.';
  }

  @override
  String get learnYouCompletedAllSentenceLessonsInThis =>
      'You completed all sentence lessons in this topic. Sentence spaced review is tracked independently of individual word progress.';

  @override
  String learnP0WordsStillDue(Object? p0) {
    return ' · $p0 words still due';
  }

  @override
  String get learnLocked3 => ' · Locked';

  @override
  String get learnNotCorrectYet3 => 'Not correct yet.';

  @override
  String learnVietnameseMeaningP0(Object? p0) {
    return ' Vietnamese meaning: “$p0”.';
  }

  @override
  String get learnCorrect2 => 'Correct';

  @override
  String get learnSavedPositionUsed => 'Saved position applied';

  @override
  String get learnOfflinePositionPending => 'Offline · Position pending sync.';

  @override
  String get learnPositionPending => 'Not synced · Position pending sync.';

  @override
  String get learnSentenceWordsLocked =>
      'Remember more component words to unlock this sentence.';

  @override
  String get learnSentenceUnavailable =>
      'This sentence lesson is unavailable. Reload the topic.';

  @override
  String get learnSentenceChoicesUnavailable =>
      'Not enough sentences with distinct meanings to create choices. You can still watch the sample.';

  @override
  String get learnSentenceOrderUnavailable =>
      'The sign order is not approved yet. Try the meaning exercise.';

  @override
  String get learnSentenceChanged =>
      'Content or review schedule changed. Reload the list.';

  @override
  String get learnSentenceExpired =>
      'This question attempt expired. Create a new attempt.';

  @override
  String get learnSentenceSubmitted =>
      'This attempt was submitted. Reload the result or create a new attempt.';

  @override
  String get learnPracticePassed => 'Practice passed';

  @override
  String get learnPracticeNotPassed => 'Practice not passed';

  @override
  String get learnProgressNotUpdated => ' · Progress not updated';

  @override
  String learnOfflineTopicSummary(Object? count, Object? status) {
    return '$count words · ready offline$status';
  }

  @override
  String learnOfflineConflicts(Object? count) {
    return ' · $count conflicts';
  }

  @override
  String learnOfflinePending(Object? count) {
    return ' · $count pending sync';
  }

  @override
  String learnSignP0(Object? p0) {
    return 'Sign “$p0” · ';
  }

  @override
  String learnP0Topics(Object? p0) {
    return ' · $p0 topics';
  }

  @override
  String learnP0WordsNeedReview(Object? p0) {
    return ', $p0 words need review';
  }

  @override
  String get learnStudied2 => 'studied';

  @override
  String get learnReviewed2 => 'reviewed';

  @override
  String get learnPositionSaved => 'Position saved';

  @override
  String get learnLoadingContent => 'Loading content…';

  @override
  String get learnQueueChooseDuration =>
      'Choose a duration to review due words and sentences.';

  @override
  String get learnQueueNoDueItems =>
      'No words or sentences are due for review.';

  @override
  String get restUnableToLoadAvatars => 'Unable to load avatars.';

  @override
  String get restUnableToLoadNotificationsPleaseRetry =>
      'Unable to load notifications. Please retry.';

  @override
  String get restAYearOfLearning => 'A year of learning';

  @override
  String restP0P1WordsPerSessionUpTo10(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 words',
      one: '$p1 word',
      zero: '$p1 words',
    );
    return '$p0: $_temp0 per session · up to 10 words.';
  }

  @override
  String get restSignSavedToCollection => 'Sign saved to collection.';

  @override
  String get restUnableToOpenTheReviewPleaseRetry =>
      'Unable to open the review. Please retry.';

  @override
  String get restChooseACollectionToSaveTheSign =>
      'Choose a collection to save the sign';

  @override
  String get restEnableSharing => 'Enable sharing';

  @override
  String get restEnableNotificationsInAppSettings =>
      'Enable notifications in app settings.';

  @override
  String get restUnableToEquipPleaseRetry => 'Unable to equip. Please retry.';

  @override
  String get restContentIsTooLongCopyJustTheCollection =>
      'Content is too long. Copy just the collection link.';

  @override
  String get restAllTopics => 'All topics';

  @override
  String get restCheckDeviceScheduleAgain => 'Check device schedule again';

  @override
  String get restTextCopied => 'Text copied.';

  @override
  String restP024Earned(Object? p0) {
    return '$p0/24 earned';
  }

  @override
  String get restAddSigns => 'Add signs';

  @override
  String get restExplorePublicCollections => 'Explore public collections';

  @override
  String get restSearchPublicCollections => 'Search public collections';

  @override
  String get restSending => 'Sending…';

  @override
  String get restUnableToPlayVideoYouCanRetry =>
      'Unable to play video. You can retry.';

  @override
  String get restPublicInExplore => 'Public in Explore';

  @override
  String get restSwitchToDarkMode => 'Switch to dark mode';

  @override
  String restP0SentencesDueForReview(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 sentences',
      one: '$p0 sentence',
      zero: '$p0 sentences',
    );
    return '$_temp0 due for review';
  }

  @override
  String get restCanceling => 'Canceling…';

  @override
  String restP0WordsDueForReview(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 words',
      one: '$p0 word',
      zero: '$p0 words',
    );
    return '$_temp0 due for review';
  }

  @override
  String get restEquipNow => 'Equip now';

  @override
  String get restPhoneNotifications => 'Phone notifications';

  @override
  String get restNextImage => 'Next image';

  @override
  String get restOtherDevice => 'Other device';

  @override
  String get restPublicSigns => 'Public signs';

  @override
  String get restEarned => 'earned';

  @override
  String get restExistingPersonalWords => 'Existing personal words';

  @override
  String restP0DaysAgo(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 days',
      one: '$p0 day',
      zero: '$p0 days',
    );
    return '$_temp0 ago';
  }

  @override
  String get restSelectUpTo200WordsAtATime =>
      'Select up to 200 words at a time.';

  @override
  String get restLearnEveryDayToEarnYourFirstReward =>
      'Learn every day to earn your first reward.';

  @override
  String get restLoadMore => 'Load more';

  @override
  String get restRemoveFavorite => 'Remove favorite';

  @override
  String get restAddWordsToCollection => 'Add words to collection';

  @override
  String get restStopPreview => 'Stop preview';

  @override
  String restP0P1MilestonesUnlocked(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 milestones',
      one: '$p1 milestone',
      zero: '$p1 milestones',
    );
    return '$p0/$_temp0 unlocked';
  }

  @override
  String get restText => 'Text';

  @override
  String get restChangeAvatar => 'Change avatar';

  @override
  String get restChooseAToolYourCameraAndMicrophoneTurn =>
      'Choose a tool. Your camera and microphone turn on only with your permission.';

  @override
  String restShareCodeP0(Object? p0) {
    return 'Share code $p0';
  }

  @override
  String restP0ImageP1(Object? p0, Object? p1) {
    return '$p0, image $p1';
  }

  @override
  String restP0MoreNewRewards(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 more new rewards',
      one: '$p0 more new reward',
      zero: '$p0 more new rewards',
    );
    return '$_temp0';
  }

  @override
  String get restSaveToMyCollections => 'Save to my collections';

  @override
  String restP0MinutesAgo(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 minutes',
      one: '$p0 minute',
      zero: '$p0 minutes',
    );
    return '$_temp0 ago';
  }

  @override
  String get restUnableToEnableNotificationsPleaseRetry =>
      'Unable to enable notifications. Please retry.';

  @override
  String get restExampleCommunicationAtTheDoctorS =>
      'Example: Communication at the doctor’s';

  @override
  String get restAllowNotifications => 'Allow notifications';

  @override
  String get restTheAccountHasChanged => 'The account has changed.';

  @override
  String get restConversationNotFound => 'Conversation not found';

  @override
  String get restDataIsUsedToAuthenticateYouProvideFeatures =>
      'Data is used to authenticate you, provide features and protect your account. App data is stored in the server database. Google processes Google sign-in under its own policies.';

  @override
  String get restSpeakOrTypeVietnameseThenTapTranslateTo =>
      'Speak or type Vietnamese, then tap “Translate” to see signs.';

  @override
  String get restViewFingerspelling => 'View fingerspelling';

  @override
  String get restResubmitContentForReview => 'Resubmit content for review?';

  @override
  String restDeleteAllP0NotificationsThisCannotBeUndone(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 notifications',
      one: '$p0 notification',
      zero: '$p0 notifications',
    );
    return 'Delete all $_temp0? This cannot be undone.';
  }

  @override
  String get restWonderful => 'Wonderful';

  @override
  String get restPreviewCollection => 'Preview collection';

  @override
  String get restConversationDetails => 'Conversation details';

  @override
  String get restTheStudyRemindersCategoryIsDisabledInYour =>
      'The “Study reminders” category is disabled in your phone’s notification settings.';

  @override
  String get restSignVoiceNoLongerSupportsFacebookSignInExisting =>
      'SignVoice no longer supports Facebook sign-in. Existing account data is retained. If you have no password or linked Google account, contact the support email on the web /privacy page to verify ownership. Google sign-in provides an account identifier, name and email when available. Email sign-in uses your email, name and a hashed password. The system stores your profile, settings, sign-in sessions and conversations/favorites when you use server storage.';

  @override
  String restP0LetterP1(Object? p0, Object? p1) {
    return '$p0 (letter $p1)';
  }

  @override
  String restGettingStartedP0(Object? p0) {
    return 'Getting started · $p0';
  }

  @override
  String restP0P1Characters(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 characters',
      one: '$p1 character',
      zero: '$p1 characters',
    );
    return '$p0/$_temp0';
  }

  @override
  String get restOpenIfRemindersAreMissing => 'Open if reminders are missing';

  @override
  String get restDeleteAllConversations => 'Delete all conversations';

  @override
  String get restMicrophoneOff => 'Microphone off';

  @override
  String get restWaitingForSignUpdates => 'Waiting for sign updates';

  @override
  String get restTextSavedToConversationHistory =>
      'Text saved to conversation history.';

  @override
  String get restPasteFromClipboard => 'Paste from clipboard';

  @override
  String get restDeleteConversation => 'Delete conversation';

  @override
  String get restYouCanDenyCameraMicrophoneAccessRevokeSign =>
      'You can deny camera/microphone access, revoke sign-in sessions, delete conversation history or request permanent account deletion. Go to Profile → Privacy → Permanently delete account and verify with your current password or Google sign-in within 10 minutes. Requests have a 7-day waiting period. During this period the account can only view data or cancel the request; other sessions are revoked. Sign in again to view the deletion date or cancel. Backup deletion timelines have not been confirmed by the operator. The append-only audit ledger retains technical identifiers without names, emails or content; trial allowance records retain a device hash and timestamps for integrity and abuse prevention. These identifiers are no longer linked to the deleted profile. Deleting your SignVoice account does not delete your Google account.';

  @override
  String get restChooseAStudyTimeToBuildADaily =>
      'Choose a study time to build a daily habit.';

  @override
  String get restDeletedDataAndSupport => 'Deleted data and support';

  @override
  String get restQRCodeOpensTheSharedCollection =>
      'QR code opens the shared collection';

  @override
  String get restNothingCapturedYet => 'Nothing captured yet';

  @override
  String get restYourStudySchedule => 'Your study schedule';

  @override
  String get restUnread => 'Unread';

  @override
  String get restImagesShowBasicLettersToneMarksAreRetained =>
      'Images show basic letters; tone marks are retained in the text.';

  @override
  String get restYouMustSignInAgainWithin10Minutes =>
      'You must sign in again within 10 minutes to verify account ownership.';

  @override
  String get restWatchMovement => 'Watch movement';

  @override
  String get restShowInPublicExplore => 'Show in public Explore';

  @override
  String get restManage => 'Manage';

  @override
  String get restSwitchToLightMode => 'Switch to light mode';

  @override
  String get restSignInSecurity => 'Sign-in & security';

  @override
  String get restOpenProfile => 'Open profile';

  @override
  String restP0LetSLearnForAFewMinutes(Object? p0) {
    return '$p0. Let’s learn for a few minutes.';
  }

  @override
  String get restPlay => 'Play';

  @override
  String get restKeepPrivate => 'Keep private';

  @override
  String restSignVideoP0(Object? p0) {
    return 'Sign video: $p0';
  }

  @override
  String get restDataSignVoiceProcesses => 'Data SignVoice processes';

  @override
  String get restPersonal => 'Personal';

  @override
  String get restCreateACollectionToSaveThisSign =>
      'Create a collection to save this sign.';

  @override
  String get restPasting => 'Pasting…';

  @override
  String get restFirebaseAcceptedTheSendRequestCheckYourDevice =>
      'Firebase accepted the send request. Check your device for the notification.';

  @override
  String restBeyondAYearP0(Object? p0) {
    return 'Beyond a year · $p0';
  }

  @override
  String get restRefreshReviews => 'Refresh reviews';

  @override
  String get restPhoneNotificationsAreNotAllowed =>
      'Phone notifications are not allowed.';

  @override
  String get restRefreshPublicCollections => 'Refresh public collections';

  @override
  String get restYouReAllCaughtUp => 'You’re all caught up!';

  @override
  String get restTextMustContain12000Characters =>
      'Text must contain 1–2,000 characters.';

  @override
  String get restIncreaseTextSize => 'Increase text size';

  @override
  String get restDeleteCollection => 'Delete collection';

  @override
  String get restViewInSequence => 'View in sequence';

  @override
  String get restSharedCollection => 'Shared collection';

  @override
  String get restPhoneNotificationsAreAvailableInTheAndroidApp =>
      'Phone notifications are available in the Android app. You can still view notifications here.';

  @override
  String get restNotificationSavedTheServerIsWaitingToRetry =>
      'Notification saved; the server is waiting to retry delivery.';

  @override
  String get restSignInSessions => 'Sign-in sessions';

  @override
  String restP0SignsP1Saves(int p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 signs',
      one: '$p0 sign',
      zero: '$p0 signs',
    );
    String _temp1 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 saves',
      one: '$p1 save',
      zero: '$p1 saves',
    );
    return '$_temp0 · $_temp1';
  }

  @override
  String get restDeleteNotification => 'Delete notification';

  @override
  String get restSaveFavoriteSigns => 'Save favorite signs';

  @override
  String get restPurposeAndProcessors => 'Purpose and processors';

  @override
  String get restTranscriptReceived => 'Transcript received';

  @override
  String get restCancelExport => 'Cancel export';

  @override
  String get restOtherSessionsAreRevokedDuringThe7Day =>
      'Other sessions are revoked. During the 7-day waiting period the account can only view data or cancel the request from the deletion notice. Sign in and cancel before deletion is performed to unlock your account. After the scheduled date, the deletion job runs at server startup and every 6 hours while the server is active. Server sleep or errors may delay deletion.';

  @override
  String get restAfter7DaysYourProfileSettingsSessionsLearning =>
      'After 7 days, your profile, settings, sessions, learning progress and history, conversations, favorites, personal words and collections, notes, notifications and rewards will be permanently deleted. Public dictionary content is retained with the author’s name removed. Deleted data cannot be recovered.';

  @override
  String get restOnlyYouCanSeeThisNoteEvenWhen =>
      'Only you can see this note, even when sharing the collection.';

  @override
  String get restForExampleDoctorSVisitOrEverydayCommunication =>
      'For example, “Doctor’s visit” or “Everyday communication”. Choose words from the dictionary.';

  @override
  String get restPrivateNote => 'Private note';

  @override
  String get restViewReward => 'View reward';

  @override
  String get restTwoWayCommunicationInVietnameseSignLanguageFor =>
      'Two-way communication in Vietnamese Sign Language for deaf, hard-of-hearing and hearing people.';

  @override
  String get restRevokeSession => 'Revoke session?';

  @override
  String get restNoUngroupedPersonalWords => 'No ungrouped personal words';

  @override
  String get rest1SignInToTheSignVoiceAccountYou =>
      '1. Sign in to the SignVoice account you want to delete.\n2. Go to Profile → Privacy → Permanently delete account.\n3. Enter your current password or sign in with Google again within 10 minutes, type XÓA and confirm deletion after 7 days.';

  @override
  String get restShareLinkOrCode => 'Share link or code';

  @override
  String get restNotificationPermissionNeeded =>
      'Notification permission needed';

  @override
  String get restNoPublicCollectionsYet => 'No public collections yet';

  @override
  String get restCurrentPasswordToChangeEmail =>
      'Current password to change email';

  @override
  String get restIncludesProgressAndSentenceExercisesLargeExportsMay =>
      'Includes progress and sentence exercises. Large exports may take time; retry if interrupted.';

  @override
  String get restHideQRCode => 'Hide QR code';

  @override
  String get restNoSignsFound => 'No signs found';

  @override
  String get restIllustrativeSigns => 'Illustrative signs';

  @override
  String get restCollectionCover => 'Collection cover';

  @override
  String get restSignInToSaveCollection => 'Sign in to save collection';

  @override
  String get restUnableToLoadReviewsRetryWhenConnected =>
      'Unable to load reviews. Retry when connected.';

  @override
  String get restUnableToSaveNotificationSettingsPleaseRetry =>
      'Unable to save notification settings. Please retry.';

  @override
  String get restTheWordsMayHaveBeenRemovedFromThe =>
      'The words may have been removed from the library.';

  @override
  String get restViewDataDeletionInstructions =>
      'View data deletion instructions';

  @override
  String get restMultipleSignsHaveTheSameNameVariantsMust =>
      'Multiple signs have the same name; variants must be reviewed before display.';

  @override
  String get restTryADifferentNameOrSpelling =>
      'Try a different name or spelling.';

  @override
  String get restGuestTrial => 'Guest trial';

  @override
  String get restUpdating => 'Updating…';

  @override
  String get restTranscript => 'Transcript';

  @override
  String get restThisCollectionIsBlockedOthersCannotOpenIts =>
      'This collection is blocked. Others cannot open its link or QR code. Check the reason on the collection page, edit and resubmit.';

  @override
  String get restThisDevice => 'This device';

  @override
  String get restPublicCollections => 'Public collections';

  @override
  String get restNoVideoForThisSegmentTapNextTo =>
      'No video for this segment. Tap next to view the following segment.';

  @override
  String get restMarkAsRead => 'Mark as read';

  @override
  String get restStudyTime => 'Study time';

  @override
  String get restTestPushNotification => 'Test push notification';

  @override
  String get restLoadingNotifications => 'Loading notifications';

  @override
  String get restReplay => 'Replay';

  @override
  String get restChecking => 'Checking…';

  @override
  String get restSignUp => 'Sign up';

  @override
  String get restChooseAnExistingCollectionOrCreateOne =>
      'Choose an existing collection or create one.';

  @override
  String get restDiscardSelection => 'Discard selection';

  @override
  String get restYourRightsAndDataDeletion => 'Your rights and data deletion';

  @override
  String get restSpeechSign => 'Speech → Sign';

  @override
  String restTodaySGoalP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Today’s goal: $p0/$p1 $p2';
  }

  @override
  String get restViewTheQuickGuide => 'View the quick guide';

  @override
  String get restReceiveUpdates => 'Receive updates';

  @override
  String get restLetPeopleFindThisCollectionInSignVoiceTurning =>
      'Let people find this collection in SignVoice. Turning this off keeps the private link active.';

  @override
  String get restNewWordsAndReviewRemindersWillAppearHere =>
      'New words and review reminders will appear here.';

  @override
  String get restRewardsAreTemporarilyDisabled =>
      'Rewards are temporarily disabled.';

  @override
  String get restNoSignVideoYet => 'No sign video yet';

  @override
  String get restDataDeletedYouAreStillSignedIn =>
      'Data deleted. You are still signed in.';

  @override
  String get restUnableToCompleteThisActionCheckNotificationPermissions =>
      'Unable to complete this action. Check notification permissions and retry.';

  @override
  String get restAddAtLeastOneLibraryWordForOthers =>
      'Add at least one library word for others to view. Personal words remain private to your account.';

  @override
  String get restShareCollection => 'Share collection';

  @override
  String get restPreviousImage => 'Previous image';

  @override
  String get restSpeakOrTypeVietnameseToSeeTheCorresponding =>
      'Speak or type Vietnamese to see the corresponding signs.';

  @override
  String restAchievementP0(Object? p0) {
    return 'Achievement · $p0';
  }

  @override
  String get restSignsFollowWordsPhrasesInTheTextThis =>
      'Signs follow words/phrases in the text. This is not a grammatical sign language translation.';

  @override
  String get restRecentlyPublished => 'Recently published';

  @override
  String get restUseNow => 'Use now';

  @override
  String restImageP0P1SwipeToFollowTheMovement(Object? p0, Object? p1) {
    return 'Image $p0/$p1 · Swipe to follow the movement';
  }

  @override
  String get restRemoveSignFromCollection => 'Remove sign from collection?';

  @override
  String get restPrivacyPolicy => 'Privacy policy';

  @override
  String get restCameraAndMicrophone => 'Camera and microphone';

  @override
  String get restUnableToOpenNotificationPleaseRetry =>
      'Unable to open notification. Please retry.';

  @override
  String get restDeletePersonalWord => 'Delete personal word';

  @override
  String get restNextReminder => 'Next reminder';

  @override
  String get restDecreaseTextSize => 'Decrease text size';

  @override
  String get restNameAZ => 'Name: A–Z';

  @override
  String get restClaimViewRewards => 'Claim / View rewards';

  @override
  String get restExactRemindersAreNotAllowedAndroidMayDelay =>
      'Exact reminders are not allowed. Android may delay your schedule.';

  @override
  String get restFindingSigns => 'Finding signs…';

  @override
  String get restFavorites => 'Favorites';

  @override
  String get restPleaseSpeakClearlyInVietnamese =>
      'Please speak clearly in Vietnamese';

  @override
  String get restExactReminderPermissionChecked =>
      'Exact reminder permission checked.';

  @override
  String get restPreviewImagesWatchTheVideoToFollowThe =>
      'Preview images; watch the video to follow the movement.';

  @override
  String restFingerspellP0(Object? p0) {
    return 'Fingerspell $p0';
  }

  @override
  String get restDescriptionOptional => 'Description (optional)';

  @override
  String get restLinkGoogle => 'Link Google';

  @override
  String get restExplore => 'Explore';

  @override
  String get restPreviouslyLoadedDataMayBeOutOfDate =>
      'Previously loaded data may be out of date.';

  @override
  String get restTapTranslateToSeeSigns => 'Tap “Translate” to see signs.';

  @override
  String get restSubmittedAwaitingReview => 'Submitted · Awaiting review';

  @override
  String get restCollections => 'Collections';

  @override
  String get restCheckIfRemindersStopWhenTheScreenIs =>
      'Check if reminders stop when the screen is off';

  @override
  String get restSessionRevoked => 'Session revoked.';

  @override
  String restP0P1Milestones(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 milestones',
      one: '$p1 milestone',
      zero: '$p1 milestones',
    );
    return '$p0/$_temp0';
  }

  @override
  String restP0P1P2Rewards(Object? p0, Object? p1, int p2) {
    String _temp0 = intl.Intl.pluralLogic(
      p2,
      locale: localeName,
      other: '$p2 rewards',
      one: '$p2 reward',
      zero: '$p2 rewards',
    );
    return '$p0, $p1, $_temp0';
  }

  @override
  String get restCodeCopied => 'Code copied.';

  @override
  String get restRevoke => 'Revoke';

  @override
  String get restSaturday => 'Saturday';

  @override
  String get restManageCollection => 'Manage collection';

  @override
  String get restAddToCollection => 'Add to collection';

  @override
  String get restThisCollectionIsEmpty => 'This collection is empty';

  @override
  String get restUndo => 'Undo';

  @override
  String get restNotificationsAreNotAllowedEnableThemInApp =>
      'Notifications are not allowed. Enable them in app settings and retry.';

  @override
  String get restEnterAVietnameseWord => 'Enter a Vietnamese word';

  @override
  String get restScheduledStudyReminders => 'Scheduled study reminders';

  @override
  String restP0HoursAgo(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 hours',
      one: '$p0 hour',
      zero: '$p0 hours',
    );
    return '$_temp0 ago';
  }

  @override
  String get restUnableToChooseAnImagePleaseRetry =>
      'Unable to choose an image. Please retry.';

  @override
  String restP0P1P2SignsP3(Object? p0, Object? p1, int p2, Object? p3) {
    final intl.NumberFormat p2NumberFormat = intl.NumberFormat.decimalPattern(
      localeName,
    );
    final String p2String = p2NumberFormat.format(p2);

    String _temp0 = intl.Intl.pluralLogic(
      p2,
      locale: localeName,
      other: '$p2String signs',
      one: '$p2String sign',
      zero: '$p2String signs',
    );
    return '$p0–$p1 / $_temp0$p3';
  }

  @override
  String get restDataDeletionInstructions => 'Data deletion instructions';

  @override
  String get restPublishCollectionInExplore => 'Publish collection in Explore?';

  @override
  String get restNoActiveSessions => 'No active sessions.';

  @override
  String get restJustNow => 'Just now';

  @override
  String get restExploreANewTopic => 'Explore a new topic';

  @override
  String get restUnableToSubmitReportPleaseRetry =>
      'Unable to submit report. Please retry.';

  @override
  String get restConversationHistoryDeleted => 'Conversation history deleted.';

  @override
  String get restEveryLearningSessionIsAStepForward =>
      'Every learning session is a step forward.';

  @override
  String get restTodaySReminderTimeHasPassedTheApp =>
      'Today’s reminder time has passed. The app will remind you on the next scheduled day.';

  @override
  String get restKeepEditing => 'Keep editing';

  @override
  String get restYourNote => 'Your note';

  @override
  String get restNoNotificationsYet => 'No notifications yet';

  @override
  String get restAddNote => 'Add note';

  @override
  String get restThursday => 'Thursday';

  @override
  String get restDuringThe7DayWaitingPeriodOtherSessions =>
      'During the 7-day waiting period, other sessions are revoked. The account can only view data or cancel the request. Sign in again to cancel before deletion is performed.';

  @override
  String get restDeleteData => 'Delete data';

  @override
  String get restTranslate => 'Translate';

  @override
  String get restReviewThisCollection => 'Review this collection';

  @override
  String get restIssueToReport => 'Issue to report';

  @override
  String get restAllowSignVoiceToRunInTheBackgroundIn =>
      'Allow SignVoice to run in the background in battery settings.';

  @override
  String get restSignCollections => 'Sign collections';

  @override
  String get restWednesday => 'Wednesday';

  @override
  String get restDisableShareCode => 'Disable share code';

  @override
  String get restSendTheCurrentNameCoverImageDescriptionAnd =>
      'Send the current name, cover image, description and library words to moderators. Personal words, notes and progress are not sent. The collection keeps its current status while waiting.';

  @override
  String get restNoAchievementsOfThisTypeYetKeepLearning =>
      'No achievements of this type yet. Keep learning to unlock them.';

  @override
  String get restStudyScheduleSaved => 'Study schedule saved.';

  @override
  String get restProfileSavedToTheServer => 'Profile saved to the server.';

  @override
  String get restHowWouldYouLikeToCommunicate =>
      'How would you like to communicate?';

  @override
  String restPreviewVideoP0(Object? p0) {
    return 'Preview video: $p0';
  }

  @override
  String get restNoDetailedInstructionsForThisSignYet =>
      'No detailed instructions for this sign yet.';

  @override
  String get restTestReminderIn1Minute => 'Test reminder in 1 minute';

  @override
  String get restReason => 'Reason';

  @override
  String get restDescribeTheIssueUsingAtLeast5Characters =>
      'Describe the issue using at least 5 characters.';

  @override
  String get restCreatePersonalWord => 'Create personal word';

  @override
  String get restEditCollection => 'Edit collection';

  @override
  String get restPopular => 'Popular';

  @override
  String get restTermsOfUse => 'Terms of use';

  @override
  String get restUnableToMarkNotificationPleaseRetry =>
      'Unable to mark notification. Please retry.';

  @override
  String get restUnableToSavePleaseRetry => 'Unable to save. Please retry.';

  @override
  String get restYourSpeechOrTextAppearsHere =>
      'Your speech or text appears here.';

  @override
  String get restRemoveFromCollection => 'Remove from collection';

  @override
  String get restDictionaryWordsNotesAndProgressAreKeptPersonal =>
      'Dictionary words, notes and progress are kept. Personal words remain in the ungrouped list so you can add them to another collection.';

  @override
  String get restDeselect => 'Deselect';

  @override
  String restSignP0TopicP1(Object? p0, Object? p1) {
    return 'Sign: $p0, topic $p1';
  }

  @override
  String get restSignDetails => 'Sign details';

  @override
  String restP0PublicSigns(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 public signs',
      one: '$p0 public sign',
      zero: '$p0 public signs',
    );
    return '$_temp0';
  }

  @override
  String get restOpenSignVideo => 'Open sign video';

  @override
  String restThisDeletesAllP0ConversationsInYourAccount(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 conversations',
      one: '$p0 conversation',
      zero: '$p0 conversations',
    );
    return 'This deletes all $_temp0 in your account, including other pages. This cannot be undone.';
  }

  @override
  String get restReturnToTheAppAfterCheckingSettings =>
      'Return to the app after checking settings.';

  @override
  String get restNoWordsToLookUp => 'No words to look up.';

  @override
  String get restAboutTheApp => 'About the app';

  @override
  String get restTodaySReview => 'Today’s review';

  @override
  String get restKeepChoosing => 'Keep choosing';

  @override
  String get restGoodMorning => 'Good morning,';

  @override
  String get restOpenWebsite => 'Open website';

  @override
  String get restAbout => 'About';

  @override
  String get restReportContent => 'Report content';

  @override
  String get restUnableToRevealCodePleaseRetry =>
      'Unable to reveal code. Please retry.';

  @override
  String get restTopics => 'Topics';

  @override
  String get restManageConversations => 'Manage conversations';

  @override
  String get restUseDefaultAvatarColor => 'Use default avatar color';

  @override
  String restP0ReachedP1OfP2Milestones(Object? p0, Object? p1, int p2) {
    String _temp0 = intl.Intl.pluralLogic(
      p2,
      locale: localeName,
      other: '$p2 milestones',
      one: '$p2 milestone',
      zero: '$p2 milestones',
    );
    return '$p0, reached $p1 of $_temp0';
  }

  @override
  String get restPermissionsHelp => 'Permissions & help';

  @override
  String get restYouHaveUnsavedChangesTapSaveSettingsTo =>
      'You have unsaved changes. Tap “Save settings” to apply the new schedule.';

  @override
  String get restDeleting => 'Deleting…';

  @override
  String get restEditPersonalWord => 'Edit personal word';

  @override
  String get restYouCanStillFindThisSignInThe =>
      'You can still find this sign in the dictionary.';

  @override
  String get restSpeakAloud => 'Speak aloud';

  @override
  String get restStartWithAFewFamiliarSigns =>
      'Start with a few familiar signs.';

  @override
  String get restPressToSearch => 'Press / to search';

  @override
  String restP0ItemsPageP1P2(int p0, Object? p1, Object? p2) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 items',
      one: '$p0 item',
      zero: '$p0 items',
    );
    return '$_temp0 · Page $p1/$p2';
  }

  @override
  String restContinueP0(Object? p0) {
    return 'Continue: $p0';
  }

  @override
  String restP0PersonalWordsOnlyYouCanSeeThem(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 personal words',
      one: '$p0 personal word',
      zero: '$p0 personal words',
    );
    return '$_temp0 · only you can see them';
  }

  @override
  String restP0FingerspellP1(Object? p0, Object? p1) {
    return '$p0 · fingerspell “$p1”';
  }

  @override
  String get restAddYourFirstSign => 'Add your first sign';

  @override
  String get restPersonalWordOnlyYouCanSeeIt =>
      'Personal word · only you can see it';

  @override
  String get restAdditionalDetails => 'Additional details';

  @override
  String get restLater => 'Later';

  @override
  String get restLoadingReviews => 'Loading reviews…';

  @override
  String get restThisConversationWillBeRemovedFromHistory =>
      'This conversation will be removed from history.';

  @override
  String get restExploreLessons => 'Explore lessons';

  @override
  String get restAllConversationsForThisAccountWillBeDeleted =>
      'All conversations for this account will be deleted from the server. Other data will be kept.';

  @override
  String restP0P1Days(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 days',
      one: '$p1 day',
      zero: '$p1 days',
    );
    return '$p0–$_temp0';
  }

  @override
  String get restConversationCopied => 'Conversation copied.';

  @override
  String get restReload => 'Reload';

  @override
  String get restNoDictionaryEntrySelected => 'No dictionary entry selected.';

  @override
  String get restClearFiltersToDeleteAll => 'Clear filters to delete all';

  @override
  String get restTestNotificationSentToYourPhone =>
      'Test notification sent to your phone.';

  @override
  String restIPP0(Object? p0) {
    return 'IP: $p0';
  }

  @override
  String get restEnabling => 'Enabling…';

  @override
  String get learnNoHandsRetry => 'No hands detected. Try again.';

  @override
  String get restSaveSettings => 'Save settings';

  @override
  String get restTryAShorterNameOrADifferentSpelling =>
      'Try a shorter name or a different spelling.';

  @override
  String restP0P1YouRetainAllYourDataAnd(Object? p0, Object? p1) {
    return '$p0. $p1 You retain all your data and can edit the collection.';
  }

  @override
  String get restThisEntryHasNoUsableImagesOrVideo =>
      'This entry has no usable images or video.';

  @override
  String get restCurrent => 'Current';

  @override
  String
  get restDeleteFavoritesConversationsLookupHistoryLearningProgressNotes =>
      'Delete favorites, conversations, lookup history, learning progress, notes, collections, notifications and settings. This cannot be undone. Your account and sign-in remain; lifetime rewards are kept to prevent duplicate grants.';

  @override
  String get restCommunityCollectionsWillAppearHereExploreThePublic =>
      'Community collections will appear here. Explore the public dictionary while waiting for new collections.';

  @override
  String get restChooseFromLibrary => 'Choose from library';

  @override
  String get restExportPersonalData => 'Export personal data';

  @override
  String get restUnableToDeleteNotificationPleaseRetry =>
      'Unable to delete notification. Please retry.';

  @override
  String get restTheseWordsHaveNotBeenAddedToThe =>
      'These words have not been added to the collection.';

  @override
  String get restCloseNotification => 'Close notification';

  @override
  String get restTestReminderScheduledFor1MinuteFromNow =>
      'Test reminder scheduled for 1 minute from now. You can turn off the screen to check it.';

  @override
  String get restUnableToOpenSharingUseCopyLinkAnd =>
      'Unable to open sharing. Use “Copy link” and paste into Zalo or a message.';

  @override
  String get restUnableToReadTheClipboardPressAndHold =>
      'Unable to read the clipboard. Press and hold the field to paste.';

  @override
  String get restChooseLibraryWordsImagesAndVideosAreShared =>
      'Choose library words. Images and videos are shared; no upload is needed.';

  @override
  String restDeleteAllP0Conversations(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 conversations',
      one: '$p0 conversation',
      zero: '$p0 conversations',
    );
    return 'Delete all $_temp0?';
  }

  @override
  String get restWaiting => 'Waiting';

  @override
  String get restEditNote => 'Edit note';

  @override
  String get restCreateCollection => 'Create collection';

  @override
  String get restLinkCopied => 'Link copied.';

  @override
  String get restSaveToTheAppSDocumentsFolderOn =>
      'Save to the app’s Documents folder on this device';

  @override
  String get restRequestDeletionAfter7Days => 'Request deletion after 7 days';

  @override
  String get restTranslating => 'Translating…';

  @override
  String get restCopyCode => 'Copy code';

  @override
  String get restNameZA => 'Name: Z–A';

  @override
  String get restUnableToChangeAvatarPleaseRetry =>
      'Unable to change avatar. Please retry.';

  @override
  String get restShowQRCode => 'Show QR code';

  @override
  String get restConversationActions => 'Conversation actions';

  @override
  String get restSaveThisConversation => 'Save this conversation';

  @override
  String get restNoFavoriteSignsYet => 'No favorite signs yet';

  @override
  String get restStatsGoals => 'Stats & goals';

  @override
  String get restSpeakAgain => 'Speak again';

  @override
  String get restLoadMoreConversations => 'Load more conversations';

  @override
  String get restUseTheCameraToRecognizeSignsAndTurn =>
      'Use the camera to recognize signs and turn them into speech.';

  @override
  String get restOnlyYouCanSeePersonalWordsPreviouslyCreated =>
      'Only you can see personal words. Previously created words remain under “Add existing personal word”.';

  @override
  String get restSaveCollection => 'Save collection';

  @override
  String restP0P1WordsRemembered(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 words',
      one: '$p1 word',
      zero: '$p1 words',
    );
    return '$p0/$_temp0 remembered';
  }

  @override
  String get restNameMustBe250Characters => 'Name must be 2–50 characters.';

  @override
  String get restSearchSigns => 'Search signs';

  @override
  String get restChooseAnIssueReportsAreReviewedAndDo =>
      'Choose an issue. Reports are reviewed and do not automatically block collections. Your identity is not shown to staff.';

  @override
  String get restChooseAStudyTimeBetween0800And =>
      'Choose a study time between 08:00 and 21:59.';

  @override
  String restPerseveranceP0(Object? p0) {
    return 'Perseverance · $p0';
  }

  @override
  String get restRemoveAvatar => 'Remove avatar';

  @override
  String get restOpeningReview => 'Opening review…';

  @override
  String get restShareViaApp => 'Share via app';

  @override
  String get restAchieved => 'achieved';

  @override
  String restYouEarnedP0Rewards(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 rewards',
      one: '$p0 reward',
      zero: '$p0 rewards',
    );
    return 'You earned $_temp0!';
  }

  @override
  String get restTapTheHeartToSaveSignsHere =>
      'Tap the heart to save signs here.';

  @override
  String get restDeleteLearningAndPersonalData =>
      'Delete learning and personal data';

  @override
  String get restDataActionsRequireAServerConnection =>
      'Data actions require a server connection.';

  @override
  String restRewardIllustrationP0(Object? p0) {
    return 'Reward illustration: $p0';
  }

  @override
  String restCompletedP0P1Milestones(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 milestones',
      one: '$p1 milestone',
      zero: '$p1 milestones',
    );
    return 'Completed $p0/$_temp0';
  }

  @override
  String get rest1Year365Days => '1 year · 365 days';

  @override
  String get restSunday => 'Sunday';

  @override
  String get restSigns => 'Signs';

  @override
  String get restTuesday => 'Tuesday';

  @override
  String get restTestScheduledAndroidMayDelayItBecauseExact =>
      'Test scheduled. Android may delay it because exact reminders are not allowed.';

  @override
  String restStudyReminderAtP0P1(Object? p0, Object? p1) {
    return 'Study reminder at $p0:$p1';
  }

  @override
  String get restDeviceScheduleCheckedAgain => 'Device schedule checked again.';

  @override
  String get restCheckWhetherYourPhoneDisplaysNotifications =>
      'Check whether your phone displays notifications';

  @override
  String get restPleaseEnterYourCurrentPassword =>
      'Please enter your current password.';

  @override
  String get restPublicNavigation => 'Public navigation';

  @override
  String get restRepeatOn => 'Repeat on';

  @override
  String get restReturnToTheCollectionAndChooseAddWords =>
      'Return to the collection and choose Add words → Create personal word.';

  @override
  String get restFindCollectionsPeopleHaveChosenToSharePopularity =>
      'Find collections people have chosen to share. Popularity is based on saves in the past 30 days. Preview and save your own copy to learn your way.';

  @override
  String get restStartRecognition => 'Start recognition';

  @override
  String restRemoveFavoriteP0(Object? p0) {
    return 'Remove favorite $p0';
  }

  @override
  String get restLinkingGoogle => 'Linking Google…';

  @override
  String get restReloadNote => 'Reload note';

  @override
  String get restCancelRequest => 'Cancel request';

  @override
  String get restDeleteHistory => 'Delete history?';

  @override
  String get restTestNotificationNow => 'Test notification now';

  @override
  String restLearnNowP0P1Words(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 words',
      one: '$p1 word',
      zero: '$p1 words',
    );
    return 'Learn now: $p0 ($_temp0)';
  }

  @override
  String get restUnableToCopySelectAndCopyTheCode =>
      'Unable to copy. Select and copy the code below.';

  @override
  String get restLoadingSignExample => 'Loading sign example';

  @override
  String get restExampleXinChOCMNVietnamese =>
      'Example: Xin chào, cảm ơn (Vietnamese)';

  @override
  String get restTurnOnMicrophone => 'Turn on microphone';

  @override
  String get restThePersonalWordAndItsImagesWillBe =>
      'The personal word and its images will be deleted from your account. This cannot be undone.';

  @override
  String get restLoadPrivateImage => 'Load private image';

  @override
  String get restShareCode => 'Share code';

  @override
  String get restChoosingImage => 'Choosing image…';

  @override
  String get restProgress => 'Progress';

  @override
  String get restThisRecordWillBeDeletedFromTheServer =>
      'This record will be deleted from the server.';

  @override
  String get restEnterACollectionName => 'Enter a collection name.';

  @override
  String get restOpeningLibrary => 'Opening library…';

  @override
  String get restChooseAStudyTimeAndDaysThatSuit =>
      'Choose a study time and days that suit you.';

  @override
  String get restCommunicate => 'Communicate';

  @override
  String get restYouHaveNoCollectionsYet => 'You have no collections yet';

  @override
  String get restBatteryAndBackgroundActivity =>
      'Battery and background activity';

  @override
  String get restSubmitForReview => 'Submit for review';

  @override
  String get restAllowed => 'Allowed';

  @override
  String restAddP0Signs(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 signs',
      one: '$p0 sign',
      zero: '$p0 signs',
    );
    return 'Add $_temp0';
  }

  @override
  String get restIHaveACodeOrLink => 'I have a code or link';

  @override
  String get restNoPublishedSignsForThisSegmentYet =>
      'No published signs for this segment yet.';

  @override
  String get restViewSigns => 'View signs';

  @override
  String restP0SignsP1DueForReview(int p0, Object? p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 signs',
      one: '$p0 sign',
      zero: '$p0 signs',
    );
    return '$_temp0 · $p1 due for review';
  }

  @override
  String get restThisDeviceWillNeedToSignInAgain =>
      'This device will need to sign in again.';

  @override
  String get restUnableToSendPushCheckYourConnectionAnd =>
      'Unable to send push. Check your connection and device registration.';

  @override
  String get restNotificationDeleted => 'Notification deleted';

  @override
  String get restRequestPermanentDeletionInSignVoice =>
      'Request permanent deletion in SignVoice';

  @override
  String get restStartWithASmallCollection => 'Start with a small collection';

  @override
  String get restUnableToLoadRewardsPleaseRetry =>
      'Unable to load rewards. Please retry.';

  @override
  String restP0Earned(Object? p0) {
    return '$p0 earned';
  }

  @override
  String get restHelloWelcomeToSignVoice => 'Hello, welcome to SignVoice';

  @override
  String get restImportCollection => 'Import collection';

  @override
  String get restFullScreen => 'Full screen';

  @override
  String get restSearchConversations => 'Search conversations…';

  @override
  String get restViewAll => 'View all';

  @override
  String get restNoPublishedSignsYet => 'No published signs yet.';

  @override
  String get restMonday => 'Monday';

  @override
  String get restResubmitForReview => 'Resubmit for review';

  @override
  String get restSeeMovementsClearlyAndExploreWordsByTopic =>
      'See movements clearly and explore words by topic.';

  @override
  String get restCreateSignInPassword => 'Create sign-in password';

  @override
  String get restToday => 'Today';

  @override
  String get restLearningSpace => 'Learning space';

  @override
  String get restSignSpeech => 'Sign → Speech';

  @override
  String get restNoCodeOrLinkInTheClipboard =>
      'No code or link in the clipboard.';

  @override
  String get restUnableToLoadSignsYourTextHasBeen =>
      'Unable to load signs. Your text has been kept.';

  @override
  String get restListening => 'Listening…';

  @override
  String get restExample => 'Example';

  @override
  String get restFingerspellingFallback => 'Fingerspelling fallback';

  @override
  String get restScanWithAnotherPhoneSCameraToOpen =>
      'Scan with another phone’s camera to open the collection.';

  @override
  String restEnlargeP0ImageP1(Object? p0, Object? p1) {
    return 'Enlarge $p0, image $p1';
  }

  @override
  String get restSearchSignsInCollection => 'Search signs in collection';

  @override
  String get restSaveNote => 'Save note';

  @override
  String get restYouReceiveAnIndependentCopyOfTheLibrary =>
      'You receive an independent copy of the library words. The owner’s personal words, notes and progress are not copied.';

  @override
  String get restNoMatchingCollections => 'No matching collections';

  @override
  String get restSomeReviewsCouldNotBeLoaded =>
      'Some reviews could not be loaded.';

  @override
  String get restSpeakOrType => 'Speak or type';

  @override
  String
  get restYourProfileSettingsSessionsConversationsFavoritesLookupHistory =>
      'Your profile, settings, sessions, conversations, favorites, lookup history, learning progress and history, personal words and collections, notes, notifications, rewards and recovery snapshots will be permanently deleted. Only anonymized audit traces are retained. If you cannot sign in, find the support email on the web /data-deletion page using Open website below. Provide your account name and sign-in method so the operator can verify ownership and confirm the scope before proceeding. Do not send passwords, OTPs or access tokens. Public dictionary content is retained with the author’s name removed. The append-only audit ledger retains technical identifiers without names, emails or content; the independent trial allowance record retains a device hash and timestamps for integrity and abuse prevention. These identifiers are no longer linked to the deleted profile. The operator must separately confirm how file-based operational logs and backups are handled.';

  @override
  String get restReportReceivedStaffWillReviewTheContent =>
      'Report received. Staff will review the content.';

  @override
  String restMilestoneProgressP0(Object? p0) {
    return 'Milestone progress $p0';
  }

  @override
  String get restCategory => 'Category';

  @override
  String get restTheScheduledDate => 'the scheduled date';

  @override
  String get restGroupSignsBySituationAndReviewYourWay =>
      'Group signs by situation and review your way.';

  @override
  String get restCloseImportDialog => 'Close import dialog';

  @override
  String get restPasteHere => 'Paste here';

  @override
  String get restSelectAtLeastOneStudyDay => 'Select at least one study day.';

  @override
  String get restAMilestoneToBeProudOf => 'A milestone to be proud of';

  @override
  String get restShareTheCoverImageAndLibraryWordsYour =>
      'Share the cover image and library words. Your personal words, notes and progress are not shared.';

  @override
  String get restPleaseEnterADescription => 'Please enter a description.';

  @override
  String restReviewP0Sentences(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 sentences',
      one: '$p0 sentence',
      zero: '$p0 sentences',
    );
    return 'Review $_temp0';
  }

  @override
  String get restSignDictionary => 'Sign dictionary';

  @override
  String get restSpeech => 'Speech';

  @override
  String get restEveryoneCanFindTheNameCoverImageDescription =>
      'Everyone can find the name, cover image, description and library words. Personal words, notes and progress are not shared. You can unpublish at any time.';

  @override
  String restP0DaysToGo(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 days',
      one: '$p0 day',
      zero: '$p0 days',
    );
    return '$_temp0 to go';
  }

  @override
  String get restGoToPage => 'Go to page';

  @override
  String get restSignVoiceSupportsCommunicationAndSignLanguageReferenceCheck =>
      'SignVoice supports communication and sign language reference. Check recognition results before using them in important conversations.';

  @override
  String get restTheAppRequestsPermissionOnlyWhenYouUse =>
      'The app requests permission only when you use the relevant feature. Camera frames are sent to SignVoice’s AI service for recognition; the app does not deliberately record video. Speech is processed by your device or browser’s speech recognition service. Text you choose to save may remain in conversation history.';

  @override
  String get restGoogleLinked => 'Google linked';

  @override
  String restYourAccountWillBePermanentlyDeletedOnP0(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 days',
      one: '$p1 day',
      zero: '$p1 days',
    );
    return 'Your account will be permanently deleted on $p0 ($_temp0 remaining). You can only view data or cancel the request.';
  }

  @override
  String restStopPreviewP0(Object? p0) {
    return 'Stop preview: $p0';
  }

  @override
  String get restCloseThisWindowAndOpenTheSignAgain =>
      'Close this window and open the sign again to view the new version.';

  @override
  String get restRepeatOnSelectedDays => 'Repeat on selected days.';

  @override
  String get restSaveJSONFile => 'Save JSON file';

  @override
  String get restSaveContentFromACommunicationSessionToView =>
      'Save content from a communication session to view it here.';

  @override
  String get restDeleteAll => 'Delete all';

  @override
  String get restSearchCollections => 'Search collections';

  @override
  String get restDiscardSelectedWords => 'Discard selected words?';

  @override
  String get restCollectionResubmittedForReview =>
      'Collection resubmitted for review.';

  @override
  String get restSignsYouHaveSaved => 'Signs you have saved.';

  @override
  String get restChooseAnIssueToReview => 'Choose an issue to review.';

  @override
  String restP0WordsInProgress(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 words',
      one: '$p0 word',
      zero: '$p0 words',
    );
    return '$_temp0 in progress';
  }

  @override
  String restFavoriteP0(Object? p0) {
    return 'Favorite $p0';
  }

  @override
  String get restUseACollectionLinkOrA32Character =>
      'Use a collection link or a 32-character share code.';

  @override
  String restOptionsForSignP0(Object? p0) {
    return 'Options for sign $p0';
  }

  @override
  String get restExploreTheDictionary => 'Explore the dictionary';

  @override
  String get restAdding => 'Adding…';

  @override
  String get restStop => 'Stop';

  @override
  String get restLoadingVideo => 'Loading video…';

  @override
  String get restOpenNavigation => 'Open navigation';

  @override
  String get restAddFavorite => 'Add favorite';

  @override
  String get restRefreshCollection => 'Refresh collection';

  @override
  String get restSetStudySchedule => 'Set study schedule';

  @override
  String get restPasteALinkOrCodeYouReceivedTo =>
      'Paste a link or code you received to preview someone’s collection.';

  @override
  String get restWordSentenceReviews => 'word/sentence reviews';

  @override
  String get restInUse => 'In use';

  @override
  String get restSubmitting => 'Submitting…';

  @override
  String get restChooseUngroupedPersonalWordsIncludingWordsYouCreated =>
      'Choose ungrouped personal words, including words you created earlier. Images and content are kept.';

  @override
  String get restClaim => 'Claim';

  @override
  String restLastActiveP0(Object? p0) {
    return 'Last active: $p0';
  }

  @override
  String restP0P1(Object? p0, Object? p1) {
    return '$p0, $p1';
  }

  @override
  String get restSignInToEarnLearningRewards =>
      'Sign in to earn learning rewards.';

  @override
  String restDeleteP0Conversations(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 conversations',
      one: '$p0 conversation',
      zero: '$p0 conversations',
    );
    return 'Delete $_temp0';
  }

  @override
  String get restGoogleLinkedYouCanUseGoogleToSign =>
      'Google linked. You can use Google to sign in next time.';

  @override
  String get restEnterVietnameseTextToTranslateIntoSigns =>
      'Enter Vietnamese text to translate into signs';

  @override
  String get restCollectionName => 'Collection name';

  @override
  String get restShareASignVoiceCollection => 'Share a SignVoice collection';

  @override
  String get restRead => 'Read';

  @override
  String get restPleaseEnterVietnameseTextItCannotBeEmpty =>
      'Please enter Vietnamese text; it cannot be empty.';

  @override
  String restVersion(String version) {
    return 'Version $version';
  }

  @override
  String get restSignInToSaveFavoriteSignsAndView =>
      'Sign in to save favorite signs and view them across your devices.';

  @override
  String get restSavingCollection => 'Saving collection…';

  @override
  String get restCopyLink => 'Copy link';

  @override
  String get restDeleteConversationHistory => 'Delete conversation history';

  @override
  String get restYouEarnedANewReward => 'You earned a new reward';

  @override
  String get restGuestsCanBrowseThePublicCatalogAndTry =>
      'Guests can browse the public catalog and try translation for a limited time. The trial allowance record contains no camera images, audio, conversations or email. Create an account to save conversations, favorites and sync data.';

  @override
  String get restTurnHandSignsIntoTextAndSpeech =>
      'Turn hand signs into text and speech.';

  @override
  String get restGoodEvening => 'Good evening,';

  @override
  String get restNewSignsAndReviewSuggestionsStudySchedulesAre =>
      'New signs and review suggestions. Study schedules are set separately.';

  @override
  String get restReportCollection => 'Report collection';

  @override
  String get restWatchTheVideoAndChooseTheCorrectMeaning =>
      'Watch the video and choose the correct meaning.';

  @override
  String get restViewSignExample => 'View sign example';

  @override
  String get restUnableToPlayVideoYouCanStillView =>
      'Unable to play video. You can still view sign images.';

  @override
  String get rest7DayWaitingPeriodAndCancellation =>
      '7-day waiting period and cancellation';

  @override
  String get restMemoryTipsContextOrConfusingWords =>
      'Memory tips, context or confusing words';

  @override
  String get restPublish => 'Publish';

  @override
  String get restChooseYourFirstLesson => 'Choose your first lesson';

  @override
  String get restUnableToUpdateYourGoalsAndLearningStreak =>
      'Unable to update your goals and learning streak.';

  @override
  String restP0CollectionsLoaded(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 collections',
      one: '$p0 collection',
      zero: '$p0 collections',
    );
    return '$_temp0 loaded';
  }

  @override
  String get restFriday => 'Friday';

  @override
  String get restThisSignWasJustUpdated => 'This sign was just updated';

  @override
  String get restCopied => 'Copied.';

  @override
  String get restSpeakOrTypeVietnameseToSeeSignImages =>
      'Speak or type Vietnamese to see sign images and videos.';

  @override
  String get restGoodAfternoon => 'Good afternoon,';

  @override
  String restIncludesP0OfYourPersonalWords(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: 'Includes $p0 of your personal words',
      one: 'Includes $p0 of your personal words',
      zero: 'Includes $p0 of your personal words',
    );
    return '$_temp0';
  }

  @override
  String get restYourAchievements => 'Your achievements';

  @override
  String get restSaveChanges => 'Save changes';

  @override
  String get restEarnedAvatars => 'Earned avatars';

  @override
  String get restExactReminders => 'Exact reminders';

  @override
  String get restNoAvailableWordsInThisCollection =>
      'No available words in this collection';

  @override
  String get restUnableToSaveRewardPleaseRetry =>
      'Unable to save reward. Please retry.';

  @override
  String get restAlreadyInCollection => 'Already in collection';

  @override
  String get restSignInWithAPermanentAccountToSubmit =>
      'Sign in with a permanent account to submit a report.';

  @override
  String get restTypeXAToConfirm => 'Type XÓA to confirm';

  @override
  String get restSharedByLink => 'Shared by link';

  @override
  String get restAddExistingPersonalWord => 'Add existing personal word';

  @override
  String get restAddWords => 'Add words';

  @override
  String get restAddCoverImage => 'Add cover image';

  @override
  String get restSubmitReport => 'Submit report';

  @override
  String get restChooseAPublishedTopicToWatchExampleVideos =>
      'Choose a published topic to watch example videos. You can learn without a camera.';

  @override
  String get restTryADifferentKeywordOrTopic =>
      'Try a different keyword or topic.';

  @override
  String get restYouSkippedTheTourYouCanStillStart =>
      'You skipped the tour. You can still start your first lesson without a camera.';

  @override
  String get restSelectTheCodeToCopyItManually =>
      'Select the code to copy it manually.';

  @override
  String restLearnTheP0CollectionOnSignVoiceP1(Object? p0, Object? p1) {
    return 'Learn the “$p0” collection on SignVoice:\n$p1';
  }

  @override
  String get restClear => 'Clear';

  @override
  String get restTryAShorterNameOrDifferentKeyword =>
      'Try a shorter name or different keyword.';

  @override
  String get restPermanentlyDeleteAccount => 'Permanently delete account';

  @override
  String restAvatarColorP0(Object? p0) {
    return 'Avatar color $p0';
  }

  @override
  String get restNewest => 'Newest';

  @override
  String get restSavedRemindersMayBeDelayedBecauseExactAlarms =>
      'Saved. Reminders may be delayed because exact alarms are not allowed.';

  @override
  String get restTapAddWordsToChooseLibrarySignsOr =>
      'Tap Add words to choose library signs or create personal words with your own images, videos and examples.';

  @override
  String get restHowToSign => 'How to sign';

  @override
  String get restNotAllowedRemindersMayBeDelayed =>
      'Not allowed · reminders may be delayed';

  @override
  String get restNoMatchingConversations => 'No matching conversations';

  @override
  String get restEquip => 'Equip';

  @override
  String get restCopy => 'Copy';

  @override
  String get restTapToRemove => 'Tap to remove';

  @override
  String get restCompleteALessonTodayToStartANew =>
      'Complete a lesson today to start a new streak.';

  @override
  String get restCompleteALessonTodayToLightUpYour =>
      'Complete a lesson today to light up your first streak.';

  @override
  String get restRevealVoucher => 'Reveal voucher';

  @override
  String restP0MoreDaysToEarnP1(int p0, Object? p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 more days',
      one: '$p0 more day',
      zero: '$p0 more days',
    );
    return '$_temp0 to earn $p1';
  }

  @override
  String restProgressP0(Object? p0) {
    return 'Progress: $p0';
  }

  @override
  String restUsingP0TapToRemove(Object? p0) {
    return 'Using $p0, tap to remove';
  }

  @override
  String get restLearningStreak => 'Learning streak';

  @override
  String restEquipP0(Object? p0) {
    return 'Equip $p0';
  }

  @override
  String get restDays => 'days';

  @override
  String get restWonderfulYouReBuildingASteadyLearningHabit =>
      'Wonderful, you’re building a steady learning habit!';

  @override
  String restEarnedP0(Object? p0) {
    return 'Earned $p0';
  }

  @override
  String get restRare => 'Rare';

  @override
  String get restEpic => 'Epic';

  @override
  String get restLegendary => 'Legendary';

  @override
  String get restCommon => 'Common';

  @override
  String get restBadges => 'Badges';

  @override
  String get restTitles => 'Titles';

  @override
  String get restPictures => 'Pictures';

  @override
  String get restInappropriateContent => 'Inappropriate content';

  @override
  String get restIncorrectOrMisleadingContent =>
      'Incorrect or misleading content';

  @override
  String get restAdvertisingOrSpam => 'Advertising or spam';

  @override
  String get restCopyrightViolation => 'Copyright violation';

  @override
  String get restOtherIssue => 'Other issue';

  @override
  String get restIncorrectContent => 'Incorrect content';

  @override
  String get restIncorrectSignVideo => 'Incorrect sign video';

  @override
  String get restOtherReason => 'Other reason';

  @override
  String get restUnableToAccessTheMicrophoneOpenAndroidSettings =>
      'Unable to access the microphone. Open Android Settings → Apps → SignVoice → App info → Permissions → Microphone, allow access and retry.';

  @override
  String get restUnableToSaveProfile => 'Unable to save profile.';

  @override
  String get restUnableToDeleteData => 'Unable to delete data.';

  @override
  String get restUnableToDeleteHistory => 'Unable to delete history.';

  @override
  String get restAvatarFrames => 'Avatar frames';

  @override
  String get restCachedData => 'Showing cached data';

  @override
  String get restUnknown => 'Unknown';

  @override
  String get restKeepLearningToUnlock => 'Keep learning to unlock';

  @override
  String get restCongratulationsOnYourNewReward =>
      'Congratulations on your new reward!';

  @override
  String get restLocked => 'locked';

  @override
  String get restPreview => 'Preview';

  @override
  String get restUnableToLinkGoogle => 'Unable to link Google.';

  @override
  String get restUnableToSaveChanges => 'Unable to save changes.';

  @override
  String get restThisRecordDoesNotExistOrHasBeen =>
      'This record does not exist or has been deleted.';

  @override
  String get restUnableToSave => 'Unable to save.';

  @override
  String get restUnableToDelete => 'Unable to delete.';

  @override
  String get restUnableToSaveFavorite => 'Unable to save favorite.';

  @override
  String get restThisEntryWasDeletedOrIsNoLonger =>
      'This entry was deleted or is no longer published.';

  @override
  String get restUnableToSaveStudySchedule => 'Unable to save study schedule.';

  @override
  String get restUnableToSaveConversation => 'Unable to save conversation.';

  @override
  String get restSharingIsBlockedForThisCollection =>
      'Sharing is blocked for this collection';

  @override
  String get restThisCollectionIsHiddenFromExplore =>
      'This collection is hidden from Explore';

  @override
  String restNextMilestoneInP0Days(int p0) {
    String _temp0 = intl.Intl.pluralLogic(
      p0,
      locale: localeName,
      other: '$p0 days',
      one: '$p0 day',
      zero: '$p0 days',
    );
    return 'next milestone in $_temp0';
  }

  @override
  String restImageP0(Object? p0) {
    return 'Image $p0';
  }

  @override
  String restJsonFileSavedP0(Object? p0) {
    return 'JSON file saved: $p0';
  }

  @override
  String get restJsonSharingOpenedChooseAnAppToShare =>
      'JSON sharing opened. Choose an app to share or save the data.';

  @override
  String get restDiscardUnsavedChanges => 'Discard unsaved changes?';

  @override
  String get restYourPersonalWordHasUnsavedChanges =>
      'Your personal word has unsaved changes.';

  @override
  String get restKeepWriting => 'Keep writing';

  @override
  String get restDiscardChanges => 'Discard changes';

  @override
  String get restImageMustBeSmallerThan1MbChoose =>
      'Image must be smaller than 1 MB. Choose a smaller image.';

  @override
  String get restChooseAJpgPngOrWebpImage => 'Choose a JPG, PNG or WebP image.';

  @override
  String get restUnableToSaveWordPleaseRetry =>
      'Unable to save word. Please retry.';

  @override
  String get restCreatePersonalWordInCollection =>
      'Create personal word in collection';

  @override
  String get restCreateYourOwnLearningCardsOnlyYourAccount =>
      'Create your own learning cards. Only your account can see these words.';

  @override
  String get restWordOrPhrase => 'Word or phrase *';

  @override
  String get restExampleXinChOVietnamese => 'Example: Xin chào (Vietnamese)';

  @override
  String get restEnterAWordYouWantToLearn => 'Enter a word you want to learn.';

  @override
  String get restMeaning => 'Meaning *';

  @override
  String get restAddAMeaningToHelpWithReview =>
      'Add a meaning to help with review.';

  @override
  String get restRemoveImage => 'Remove image';

  @override
  String get restAddSignImage => 'Add sign image';

  @override
  String get restChangeImage => 'Change image';

  @override
  String get restExampleSentenceOptional => 'Example sentence (optional)';

  @override
  String get restHttpsVideoLinkOptional => 'HTTPS video link (optional)';

  @override
  String get restEnterALinkStartingWithHttps =>
      'Enter a link starting with https://';

  @override
  String get restMemoryTipsReferenceSource => 'Memory tips / reference source';

  @override
  String get restSaveWord => 'Save word';

  @override
  String get restProfileHistoryDeleteError => 'Unable to delete history.';

  @override
  String get restProfileImageError =>
      'Unable to choose an image. Please retry.';

  @override
  String get restSearchCollectionSigns => 'Search signs';

  @override
  String get restAddToCollectionShort => 'Add to collection';

  @override
  String get restPreviewReceivedCollection => 'Preview collection';

  @override
  String get restShareCollectionDialog => 'Share collection';

  @override
  String get restRewardAvatarPicture => 'Avatar picture';

  @override
  String get restRewardVoucher => 'Voucher';

  @override
  String get restConfirmDeleteLearningAndPersonalData =>
      'Delete learning and personal data?';

  @override
  String restStreakProgressDays(Object? p0, int p1) {
    String _temp0 = intl.Intl.pluralLogic(
      p1,
      locale: localeName,
      other: '$p1 days',
      one: '$p1 day',
      zero: '$p1 days',
    );
    return '$p0/$_temp0';
  }

  @override
  String get restConfirmDeleteConversation => 'Delete conversation?';

  @override
  String get restConfirmDeleteCollection => 'Delete collection?';

  @override
  String get restConfirmDeletePersonalWord => 'Delete personal word?';

  @override
  String get restRewardAvatarFrame => 'Avatar frame';

  @override
  String get restMicrophonePermissionRecovery =>
      'Unable to access the microphone. Allow microphone access in your browser or device settings, then retry.';

  @override
  String restStreakDayUnit(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'days',
      one: 'day',
      zero: 'days',
    );
    return '$_temp0';
  }

  @override
  String restChooseImageSmallerThanKb(int size) {
    return 'Choose an image smaller than $size KB.';
  }

  @override
  String get restSpeechNetworkError =>
      'Unable to connect to the speech recognition service. Check your Internet connection and try again.';

  @override
  String get restSpeechNoSpeechError =>
      'No speech was recognized. Tap the microphone to try again.';

  @override
  String get restSpeechNotAvailableError =>
      'Speech recognition is not available. Check device support and try again.';

  @override
  String get restSpeechRecognitionError =>
      'Unable to recognize speech. Check the microphone and try again.';

  @override
  String get learnTipKeepSigningHandInView =>
      'Keep your signing hand in view for the whole sign. Either hand works, and the other hand isn\'t needed.';

  @override
  String get learnKeepYourFaceShouldersAndSigningHand =>
      'Keep your face, shoulders and signing hand in the frame, then start.';

  @override
  String get learnKeepYourFaceShouldersAndHands =>
      'Keep your face, shoulders and hands in the frame, then start.';

  @override
  String get learnLiveHandNone => 'No hand in view';

  @override
  String get learnLiveHandSecond => 'Second hand not in view';

  @override
  String get learnLiveEdgeWarn => 'Hand at the edge: move it inward';

  @override
  String get learnLiveShouldersWarn => 'Shoulders not in view: sit back';

  @override
  String learnSelectMistakeWord(String word) {
    return 'Select $word to practise';
  }

  @override
  String get learnChooseMistakeWords =>
      'Choose words to practise. With none selected, you will practise all words shown.';

  @override
  String learnSelectedMistakeWords(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count words selected',
      one: '1 word selected',
    );
    return '$_temp0';
  }

  @override
  String get learnPractiseSelectedMistakeWords => 'Practise selected words';

  @override
  String get learnOfflineLearningOptionDesc =>
      'Download topics to view and review signs offline.';

  @override
  String get learnLearningHistoryOptionDesc =>
      'Review studied words and recent practice results.';

  @override
  String get learnStatisticsGoalsOptionDesc =>
      'Track progress, streaks, and daily study goals.';

  @override
  String get homeSignSpeechShortDesc => 'Turn hand signs into speech.';

  @override
  String get homeSpeechImagesShortDesc => 'Speak or type to see signs.';

  @override
  String get restAllowCameraTitle => 'Allow camera access';

  @override
  String get restAllowCameraHint =>
      'Keep your hands and upper body centered in the frame to begin.';

  @override
  String get restAllowCameraButton => 'Allow camera';

  @override
  String get restStopCamera => 'Stop camera';

  @override
  String get restModePrefix => 'Mode: ';

  @override
  String get restModeWords => 'Words/phrases';

  @override
  String get restModeLetters => 'Letters';

  @override
  String get restModeDigits => 'Digits';

  @override
  String get restModeAll => 'Letters and digits';

  @override
  String get restResultsAndSentence => 'Results & Sentence';

  @override
  String get restRecognizedSign => 'Recognized sign';

  @override
  String get restWaitingResult => 'Waiting';

  @override
  String get restRecognized => 'Recognized';

  @override
  String get restUnclearRecognition => 'Not clear';

  @override
  String get restCameraNotOpened => 'Camera unavailable';

  @override
  String get restAiNotConnected => 'AI offline';

  @override
  String get restAddToSentence => 'Add to sentence';

  @override
  String restSentenceDraftCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Sentence draft ($count items)',
      one: 'Sentence draft (1 item)',
    );
    return '$_temp0';
  }

  @override
  String get restSentenceEmptyHint =>
      'No words yet. Tap “Add to sentence” to build a sentence.';

  @override
  String get restClearSentence => 'Clear';

  @override
  String get restSaveConversation => 'Save';

  @override
  String get restSavingConversation => 'Saving…';

  @override
  String get restRecognitionSettings => 'Recognition settings';

  @override
  String get collectionPublishModerationBlocked =>
      'This collection is under moderation. Edit it and resubmit for review.';

  @override
  String get collectionPublishEmpty =>
      'Add at least one public sign before publishing.';

  @override
  String get commMode => 'Mode';

  @override
  String get commAutoSpeak => 'Read results aloud';

  @override
  String get commTranslationLanguage => 'Sentence translation language';

  @override
  String get commSignLanguage => 'Sign language';

  @override
  String get commVoiceLanguage => 'Voice language';

  @override
  String get commVietnamese => 'Vietnamese';

  @override
  String get commCloseSettings => 'Close settings';

  @override
  String get commSaveSettings => 'Save';

  @override
  String get commNextWordSuggestions => 'Next word suggestions';

  @override
  String get commTranslateSentence => 'Translate sentence';

  @override
  String get commTranslating => 'Translating…';

  @override
  String get commVoiceUnavailable => 'Speech is unavailable on this device.';

  @override
  String get commUsingEnglishVoice =>
      'Vietnamese voice unavailable. Using English.';

  @override
  String get commUsingVietnameseVoice =>
      'English voice unavailable. Using Vietnamese.';

  @override
  String get commSettingsRecognitionGroup => 'Recognition';

  @override
  String get commSettingsSpeechGroup => 'Translation & speech';

  @override
  String get commReadVietnamese => 'Speak in Vietnamese';

  @override
  String get commReadEnglish => 'Speak in English';

  @override
  String get learnDueSummaryZero => '0 due';

  @override
  String learnDueCountChip(int p0) {
    return '$p0 due';
  }

  @override
  String learnDueDailyLimitChip(int p0) {
    return '$p0 due · Goal met';
  }

  @override
  String learnDueSummaryChip(int p0, int p1) {
    return '$p0 due · ~$p1 min';
  }

  @override
  String learnDueWordsChip(int p0) {
    return '$p0 words due';
  }

  @override
  String get learnReadyForTodayReview => 'Ready for today’s review.';

  @override
  String get learnMistakesOptionDesc =>
      'Review words and sentences you missed.';

  @override
  String learnLastP0Days(int p0) {
    return '$p0 days';
  }

  @override
  String learnP0UnresolvedChip(int p0) {
    return '$p0 unresolved';
  }

  @override
  String get learnSentenceMistakesShortNote =>
      'Server-scored answers from the last 7 days; older items expire.';

  @override
  String learnTopicGroupCompactStats(int p0, int p1, int p2) {
    return '$p0 topics · $p1 signs · $p2/$p0 done';
  }

  @override
  String get learnDecreaseRecordingDuration => 'Decrease recording duration';

  @override
  String get learnIncreaseRecordingDuration => 'Increase recording duration';

  @override
  String get learnRecordingDurationRangeLabel =>
      'Recording duration (2–8 seconds)';

  @override
  String get learnEndTopicSentenceReview => 'Sentence review';

  @override
  String get learnEndTopicSentenceReviewHint =>
      'Sign each word of the sentence in order with your camera.';

  @override
  String get learnCombinedReview => 'Combined review';

  @override
  String get learnCombinedReviewDesc =>
      'Interleaves word camera recall with sentence items.';

  @override
  String get learnWordCameraReview => 'Word camera recall';

  @override
  String get learnSentenceCameraReview => 'Sentence camera review';

  @override
  String get learnReviewWithCamera => 'Review with camera';

  @override
  String get learnStartCombinedReview => 'Start combined review';

  @override
  String get learnTurnOnCamera => 'Turn on camera';

  @override
  String get learnCameraPrivacyNote =>
      'Camera stays off until you tap \"Turn on camera\". Frames are processed only on your device and never uploaded.';

  @override
  String get learnStagePrepare => 'Prepare';

  @override
  String get learnStageSign => 'Sign';

  @override
  String get learnStageResult => 'Result';

  @override
  String get learnHandFrameGuide =>
      'Keep your face, shoulders, and hands inside the frame';

  @override
  String learnSignWordInOrder(int p0, int p1, String p2) {
    return 'Sign word $p0/$p1: $p2';
  }

  @override
  String learnSentenceProgressCounter(int p0, int p1) {
    return 'Sentence $p0/$p1';
  }

  @override
  String learnCombinedItemCounter(int p0, int p1) {
    return 'Item $p0/$p1';
  }

  @override
  String get learnSelfCheckMode => 'Self-check';

  @override
  String get learnSelfCheckNoTemplateNote =>
      'No camera template for this word — using self-check with the reference video.';

  @override
  String get learnSelfCheckNoCameraNote =>
      'Camera unavailable or permission denied — using self-check with the reference video.';

  @override
  String get learnProvisionalOrderSelfCheckNote =>
      'Provisional constituent word list (signing order not yet owner-approved) — using self-check for this sentence.';

  @override
  String get learnSelfCheckSwitchBtn => 'Self-check without camera';

  @override
  String get learnSelfCheckPrompt =>
      'Recall and perform the sign first, then open the reference video to compare.';

  @override
  String get learnSelfCheckRevealVideo => 'Watch reference video';

  @override
  String get learnSelfCheckQuestion =>
      'Compare with the reference video — did you sign it correctly?';

  @override
  String get learnSelfCheckCorrect => 'Correct';

  @override
  String get learnSelfCheckIncorrect => 'Not yet';

  @override
  String get learnReferenceVideoCompare => 'Reference video to compare';

  @override
  String learnCameraMatchPassedP0(int p0) {
    return 'Passed · $p0%';
  }

  @override
  String learnCameraMatchRetryP0(int p0) {
    return 'Try again · $p0%';
  }

  @override
  String get learnSignAgain => 'Sign again';

  @override
  String get learnNextItem => 'Next item';

  @override
  String get learnSummaryWordsToRetry => 'Words to retry';

  @override
  String get learnRetryMissedWords => 'Retry missed words';

  @override
  String get learnAllWordsPassedSummary =>
      'Great job! You passed every sign in this session.';

  @override
  String learnSummaryPassedCountP0P1(int p0, int p1) {
    return 'Passed $p0/$p1 words';
  }

  @override
  String get learnFallbackWordRecallNote =>
      'This topic has no unlocked sentences yet — falling back to word camera recall.';

  @override
  String learnCombinedPlanDetailP0P1(int p0, int p1) {
    return 'Combined session interleaves up to $p0 due words and $p1 due sentences (camera or self-check).';
  }

  @override
  String get learnCameraDefaultCombinedNote =>
      'Combined review (words + sentences with camera) is the default. Without a camera or template, it falls back to self-check.';

  @override
  String get learnFinishAndBack => 'Finish';

  @override
  String get hwStudentSection => 'Assignments';

  @override
  String get hwStudentTodo => 'To do';

  @override
  String get hwStudentOverdue => 'Overdue';

  @override
  String get hwStudentDone => 'Done';

  @override
  String get hwStudentEmpty => 'No assignments in this view.';

  @override
  String get hwStudentContinue => 'Continue';

  @override
  String get hwStudentDoHomework => 'Start practice';

  @override
  String get hwStudentViewDetail => 'Assignment details';

  @override
  String get hwStudentItemsTitle => 'Assigned items';

  @override
  String get hwStudentItemTodo => 'To do';

  @override
  String get hwStudentItemReview => 'Needs review';

  @override
  String get hwStudentItemDone => 'Done';

  @override
  String get hwStudentItemUnavailable => 'Unavailable';

  @override
  String get hwStatusNotStarted => 'Not started';

  @override
  String get hwStatusInProgress => 'In progress';

  @override
  String get hwStatusDone => 'Done';

  @override
  String get hwStatusDoneLate => 'Done late';

  @override
  String get hwStatusLate => 'Late';

  @override
  String hwDueAt(String date) {
    return 'Due: $date';
  }

  @override
  String hwActiveTimeEstimate(String duration) {
    return 'Time (est.): $duration';
  }

  @override
  String get hwMinShort => 'm';

  @override
  String get hwSecShort => 's';

  @override
  String get hwLoading => 'Loading assignments…';

  @override
  String get hwLoadMore => 'Load more';

  @override
  String get hwMorePagesHint =>
      'No matching assignments in the loaded pages yet. Select \"Load more\" to check remaining pages.';

  @override
  String get hwLoadFailed => 'Unable to load assignments.';

  @override
  String get hwNotReady => 'Homework feature is not ready yet';

  @override
  String get hwUnavailable =>
      'This assignment is no longer available or you have not accepted the updated consent.';

  @override
  String get hwOpenItemFailed =>
      'Unable to open this assignment item. Please try again.';

  @override
  String get hwConsent2026Banner =>
      'Class sharing terms updated to version 2026-12-16: adds start/completion times, estimated active time and accuracy within assigned work only. Email, camera videos, outside activity and other classes remain private.';

  @override
  String get hwConsent2026Detail =>
      'Version 2026-12-16: Your teacher sees your alias, assignment progress, start/completion times, estimated active time and accuracy within assigned work. Email, camera videos, activity outside assignments and other classes are never shared.';

  @override
  String get hwMarkRemembered => 'Mark as remembered';

  @override
  String get hwReviewItem => 'Review this sign';

  @override
  String get hwAssignmentContextBanner =>
      'Working inside assignment context · Camera off by default';

  @override
  String get themePickerTitle => 'Choose theme';

  @override
  String get themePickerSubtitle =>
      'Choose colours and subtle motifs for your SignVoice workspace.';

  @override
  String get themeSectionLabel => 'Interface theme';

  @override
  String get themeChangeAction => 'Change theme';

  @override
  String get themeSeasonalTitle => 'Seasonal';

  @override
  String themeSeasonalWithName(String season) {
    return 'Seasonal · $season';
  }

  @override
  String get themeSeasonalSubtitle =>
      'Follows the theme scheduled for the current season.';

  @override
  String get themeSeasonalDisabled => 'Seasonal theme is currently turned off.';

  @override
  String get themeDefaultTitle => 'Default';

  @override
  String get themeDefaultSubtitle => 'Standard SignVoice blue palette';

  @override
  String get themeDisplayMode => 'Display mode';

  @override
  String get themeModeSystemLong => 'System';

  @override
  String get themeBackgroundMotion => 'Background motion';

  @override
  String get themeBackgroundMotionSubtitle =>
      'Subtle animated motif matching the selected theme.';

  @override
  String get themeMotionReducedBySystem =>
      'Turned off by your device\'s reduce-motion setting.';

  @override
  String themeSelectedSummary(String name) {
    return 'Selected: $name';
  }

  @override
  String get themeSavedDeviceNote => 'Saved on this device';

  @override
  String get themeSavedAccountNote => 'Synced with your account';

  @override
  String get themeDone => 'Done';

  @override
  String get themeHighContrastActive =>
      'Device high-contrast mode overrides decorative theme colours.';

  @override
  String get adminThemesNavTitle => 'Themes';

  @override
  String get adminThemesNavDescription =>
      'Themes, palettes, and seasonal schedule';

  @override
  String get adminThemesTitle => 'Manage themes';

  @override
  String get adminThemesAddTooltip => 'Add theme';

  @override
  String get adminThemesSeasonalHeading => 'Seasonal theme';

  @override
  String adminThemesSeasonalPreview(String name) {
    return 'Users on \"Seasonal\" currently see: $name';
  }

  @override
  String get adminThemesEnableSeasonal => 'Enable seasonal themes';

  @override
  String get adminThemesSeasonalOverrideLabel => 'Active seasonal theme';

  @override
  String get adminThemesSeasonalAuto => 'Automatic by month (VN)';

  @override
  String get adminThemesSaveSeasonal => 'Save seasonal settings';

  @override
  String get adminThemesSavedSeasonal => 'Seasonal appearance settings saved.';

  @override
  String adminThemesListHeading(int count) {
    return 'Theme list ($count)';
  }

  @override
  String get adminThemesMoveUp => 'Move up';

  @override
  String get adminThemesMoveDown => 'Move down';

  @override
  String get adminThemesEditAction => 'Edit';

  @override
  String get adminThemesDeleteAction => 'Delete';

  @override
  String get adminThemesDeleteTitle => 'Delete theme?';

  @override
  String adminThemesDeleteMessage(String name) {
    return 'Theme \"$name\" will be disabled. Users currently on it will fall back to seasonal or default.';
  }

  @override
  String adminThemesEnabledToast(String name) {
    return 'Enabled theme $name.';
  }

  @override
  String adminThemesDisabledToast(String name) {
    return 'Disabled theme $name.';
  }

  @override
  String get adminThemesReorderedToast => 'Updated theme order.';

  @override
  String adminThemesDeletedToast(String name) {
    return 'Deleted theme $name.';
  }

  @override
  String get adminThemesCreatedToast => 'Theme created.';

  @override
  String adminThemesUpdatedToast(String name) {
    return 'Updated theme $name.';
  }

  @override
  String get adminThemesCreateTitle => 'Add theme';

  @override
  String adminThemesEditTitle(String name) {
    return 'Edit theme: $name';
  }

  @override
  String get adminThemesSlugLabel => 'Theme key (slug)';

  @override
  String get adminThemesSlugHint => 'e.g. summer-bloom';

  @override
  String get adminThemesSlugError =>
      'Use 2–40 lowercase letters, digits and hyphens (not seasonal)';

  @override
  String get adminThemesNameLabel => 'Theme name';

  @override
  String get adminThemesNameError => 'Enter a theme name';

  @override
  String get adminThemesTaglineLabel => 'Short tagline';

  @override
  String get adminThemesKindLabel => 'Theme kind';

  @override
  String get adminThemesKindStandard => 'Standard';

  @override
  String get adminThemesSeasonLabel => 'Season';

  @override
  String get adminThemesSeasonSpring => 'Spring';

  @override
  String get adminThemesSeasonSummer => 'Summer';

  @override
  String get adminThemesSeasonAutumn => 'Autumn';

  @override
  String get adminThemesSeasonWinter => 'Winter';

  @override
  String get adminThemesArtworkLabel => 'Artwork';

  @override
  String get adminThemesMotifLabel => 'Background motif';

  @override
  String get adminThemesLightPaletteHeading => 'Light palette (Hex)';

  @override
  String get adminThemesDarkPaletteHeading => 'Dark palette (Hex)';

  @override
  String get adminThemesBackgroundColorLabel => 'Background';

  @override
  String get adminThemesHexError => 'Use hex #RRGGBB';

  @override
  String get adminThemesContrastWarning =>
      'Warning: some colour pairs do not meet WCAG AA contrast (>= 4.5:1).';

  @override
  String get learnMissingLeftHandCorrection =>
      'Left hand is not fully in the camera frame: bring both hands into the frame; sit back so both hands are visible.';

  @override
  String get learnMissingRightHandCorrection =>
      'Right hand is not fully in the camera frame: bring both hands into the frame; sit back so both hands are visible.';

  @override
  String get signGuideDialogHeader => 'Get started with SignVoice';

  @override
  String get signGuideStepShortLabel => 'Sign';

  @override
  String get signGuideStepTitle => 'Sign recognition';

  @override
  String get signGuideStepSubtitle =>
      'Detailed steps for positioning the camera, signing, picking results, and building sentences.';

  @override
  String get signGuideButtonLabel => 'Guide';

  @override
  String get signGuideButtonTooltip => 'Sign recognition guide';

  @override
  String get signGuideClose => 'Close';

  @override
  String get signGuidePrepareTitle => 'Prepare';

  @override
  String get signGuidePrepareBody =>
      'Place your device at chest height, ~0.8–1.2 m away, framing your head to waist and both hands; light from the front and avoid backlighting; keep the background tidy and sleeves clear of your wrists.';

  @override
  String get signGuideCameraTitle => 'Turn on the camera';

  @override
  String get signGuideCameraBody =>
      'Tap “Allow camera” and choose Allow when your device asks for permission. Once the camera feed appears, you are ready (on supported phones with skeleton display enabled, a hand skeleton also appears over your hands).';

  @override
  String get signGuideRoundTitle => 'One recognition round';

  @override
  String get signGuideRoundBody =>
      'Count down 3‑2‑1 → recording runs for about 3 seconds: perform ONE complete sign at normal speed, starting and ending with your hands at rest.';

  @override
  String get signGuideSelectTitle => 'Pick a result';

  @override
  String get signGuideSelectBody =>
      'Up to 3 results appear. Tap a result to select it right away. On supported phones, you can hold up 1 / 2 / 3 fingers (one hand in frame, palm toward the camera: 1 = index, 2 = index + middle, 3 = index + middle + ring) for about 1 second until the ring around the number fills; otherwise, tap a result. If none match, tap “Retry”.';

  @override
  String get signGuideSentenceTitle => 'Build a sentence & pause';

  @override
  String get signGuideSentenceBody =>
      'The chosen word joins your sentence and the next round starts automatically; tap the camera during the countdown to pause, and tap again to resume. When finished, tap “Speak aloud” (or Save / Translate sentence).';

  @override
  String get signGuideTroubleshootTitle => 'If a sign is not recognized';

  @override
  String get signGuideTroubleshootBody =>
      'Make sure both hands are fully in frame (and the hand skeleton appears on both hands on supported phones); step back slightly or add front lighting; sign a bit slower and clearer; or review the sample video in the Dictionary.';

  @override
  String get signGuidePrivacyLine =>
      'Privacy: to recognize signs, hand points — and camera frames when the device has no on-device hand detector or the service needs frames for the active mode — are sent to the configured SignVoice AI service; they are not stored by default.';

  @override
  String get signGuideRecordBarLabel => 'Recording sign';

  @override
  String get signGuideFinger1 => 'Index';

  @override
  String get signGuideFinger2 => 'Index + middle';

  @override
  String get signGuideFinger3 => 'Index + middle + ring';

  @override
  String firstRunStepPill(int current, int total) {
    return 'Step $current/$total';
  }

  @override
  String firstRunProgressSemantics(int current, int total) {
    return 'Getting-started progress: step $current of $total';
  }

  @override
  String get firstRunSkipTour => 'Skip the tour';

  @override
  String get firstRunSkipStep => 'Skip this step';

  @override
  String get firstRunBack => 'Back';

  @override
  String get firstRunContinue => 'Continue';

  @override
  String get firstRunSaveAndContinue => 'Save and continue';

  @override
  String get firstRunSaving => 'Saving…';

  @override
  String get firstRunStartLearning => 'Start learning';

  @override
  String get cameraPermissionGuideTitle => 'Permission guide';

  @override
  String get cameraPermissionGuideNative =>
      'Enable Camera permission in Settings, then come back and tap Retry.';

  @override
  String get cameraPermissionGuideWeb =>
      '1. Tap Allow camera and choose Allow when prompted.\n2. If blocked: open Site settings → Camera → Allow, then try again.';

  @override
  String get cameraOpenSettings => 'Open Settings';

  @override
  String get cameraOpenSettingsFailed =>
      'Couldn\'t open Settings. Please open your device settings.';
}
