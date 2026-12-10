import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_vi.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('vi'),
  ];

  /// No description provided for @noticeReminderTitle.
  ///
  /// In vi, this message translates to:
  /// **'Đến giờ học ký hiệu'**
  String get noticeReminderTitle;

  /// No description provided for @noticeReminderBody.
  ///
  /// In vi, this message translates to:
  /// **'Dành vài phút học và ôn lại ký hiệu cùng SignVoice nhé.'**
  String get noticeReminderBody;

  /// No description provided for @noticeStudyChannel.
  ///
  /// In vi, this message translates to:
  /// **'Nhắc học'**
  String get noticeStudyChannel;

  /// No description provided for @noticeStudyChannelDescription.
  ///
  /// In vi, this message translates to:
  /// **'Lịch học do bạn lựa chọn'**
  String get noticeStudyChannelDescription;

  /// No description provided for @noticeUpdatesChannel.
  ///
  /// In vi, this message translates to:
  /// **'Thông báo SignVoice'**
  String get noticeUpdatesChannel;

  /// No description provided for @noticeUpdatesDescription.
  ///
  /// In vi, this message translates to:
  /// **'Từ mới và ôn tập ký hiệu'**
  String get noticeUpdatesDescription;

  /// No description provided for @noticeTestTitle.
  ///
  /// In vi, this message translates to:
  /// **'Nhắc học SignVoice'**
  String get noticeTestTitle;

  /// No description provided for @noticeTestBody.
  ///
  /// In vi, this message translates to:
  /// **'Thông báo trên thiết bị đã hoạt động. Cùng học ký hiệu nhé!'**
  String get noticeTestBody;

  /// No description provided for @noticeScheduleTestTitle.
  ///
  /// In vi, this message translates to:
  /// **'Thử lịch nhắc học SignVoice'**
  String get noticeScheduleTestTitle;

  /// No description provided for @noticeScheduleTestBody.
  ///
  /// In vi, this message translates to:
  /// **'Lịch nhắc trên điện thoại đã hoạt động.'**
  String get noticeScheduleTestBody;

  /// No description provided for @noticePermissionRequired.
  ///
  /// In vi, this message translates to:
  /// **'Hãy cho phép thông báo trong Cài đặt ứng dụng.'**
  String get noticePermissionRequired;

  /// No description provided for @noticeInboxError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được thông báo. Hãy thử lại.'**
  String get noticeInboxError;

  /// No description provided for @noticePushRegisterError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đăng ký được push. Nhắc học trên máy vẫn hoạt động độc lập.'**
  String get noticePushRegisterError;

  /// No description provided for @noticePushRetryError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đăng ký được push. Hãy thử lại khi có mạng.'**
  String get noticePushRetryError;

  /// No description provided for @noticeDisplayError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa hiện được thông báo. Kiểm tra quyền của ứng dụng.'**
  String get noticeDisplayError;

  /// No description provided for @noticePushInitializeError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa khởi tạo được push Firebase. Nhắc học trên máy vẫn dùng được.'**
  String get noticePushInitializeError;

  /// No description provided for @noticeUpdateError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cập nhật được thông báo trên thiết bị.'**
  String get noticeUpdateError;

  /// No description provided for @noticeScheduleMissing.
  ///
  /// In vi, this message translates to:
  /// **'Lịch chưa được cài trên máy.'**
  String get noticeScheduleMissing;

  /// No description provided for @noticeScheduleError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cài được lịch nhắc trên điện thoại. Hãy kiểm tra quyền và thử lại.'**
  String get noticeScheduleError;

  /// No description provided for @noticeInitializeError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa khởi tạo được thông báo trên máy này.'**
  String get noticeInitializeError;

  /// No description provided for @noticeTestScheduleMissing.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cài được lịch thử.'**
  String get noticeTestScheduleMissing;

  /// SignVoice interface: back
  ///
  /// In vi, this message translates to:
  /// **'Quay lại'**
  String get back;

  /// SignVoice interface: cancel
  ///
  /// In vi, this message translates to:
  /// **'Hủy'**
  String get cancel;

  /// SignVoice interface: save
  ///
  /// In vi, this message translates to:
  /// **'Lưu'**
  String get save;

  /// SignVoice interface: confirm
  ///
  /// In vi, this message translates to:
  /// **'Xác nhận'**
  String get confirm;

  /// SignVoice interface: retry
  ///
  /// In vi, this message translates to:
  /// **'Thử lại'**
  String get retry;

  /// SignVoice interface: refresh
  ///
  /// In vi, this message translates to:
  /// **'Làm mới'**
  String get refresh;

  /// SignVoice interface: home
  ///
  /// In vi, this message translates to:
  /// **'Trang chủ'**
  String get home;

  /// SignVoice interface: learning
  ///
  /// In vi, this message translates to:
  /// **'Học tập'**
  String get learning;

  /// SignVoice interface: history
  ///
  /// In vi, this message translates to:
  /// **'Lịch sử'**
  String get history;

  /// SignVoice interface: profile
  ///
  /// In vi, this message translates to:
  /// **'Cá nhân'**
  String get profile;

  /// SignVoice interface: profilePage
  ///
  /// In vi, this message translates to:
  /// **'Hồ sơ'**
  String get profilePage;

  /// SignVoice interface: admin
  ///
  /// In vi, this message translates to:
  /// **'Quản trị'**
  String get admin;

  /// SignVoice interface: communication
  ///
  /// In vi, this message translates to:
  /// **'Giao tiếp'**
  String get communication;

  /// SignVoice interface: conversations
  ///
  /// In vi, this message translates to:
  /// **'Hội thoại'**
  String get conversations;

  /// SignVoice interface: overview
  ///
  /// In vi, this message translates to:
  /// **'Tổng quan'**
  String get overview;

  /// SignVoice interface: logout
  ///
  /// In vi, this message translates to:
  /// **'Đăng xuất'**
  String get logout;

  /// SignVoice interface: account
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản'**
  String get account;

  /// SignVoice interface: guest
  ///
  /// In vi, this message translates to:
  /// **'Khách'**
  String get guest;

  /// SignVoice interface: accountData
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu tài khoản'**
  String get accountData;

  /// SignVoice interface: loadFailed
  ///
  /// In vi, this message translates to:
  /// **'Không tải được dữ liệu.'**
  String get loadFailed;

  /// SignVoice interface: access
  ///
  /// In vi, this message translates to:
  /// **'Quyền truy cập'**
  String get access;

  /// SignVoice interface: forbidden
  ///
  /// In vi, this message translates to:
  /// **'Bạn không có quyền truy cập trang này.'**
  String get forbidden;

  /// SignVoice interface: notFound
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy trang'**
  String get notFound;

  /// SignVoice interface: invalidLink
  ///
  /// In vi, this message translates to:
  /// **'Liên kết không hợp lệ'**
  String get invalidLink;

  /// SignVoice interface: missingPage
  ///
  /// In vi, this message translates to:
  /// **'Trang này không tồn tại hoặc liên kết đã thay đổi.'**
  String get missingPage;

  /// SignVoice interface: accountClosed
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản đã được đóng. Dữ liệu vẫn được giữ.'**
  String get accountClosed;

  /// SignVoice interface: tagline
  ///
  /// In vi, this message translates to:
  /// **'Kết nối giao tiếp, xóa nhòa khoảng cách'**
  String get tagline;

  /// SignVoice interface: onboardingSign
  ///
  /// In vi, this message translates to:
  /// **'Biến ký hiệu thành lời nói'**
  String get onboardingSign;

  /// SignVoice interface: onboardingSpeech
  ///
  /// In vi, this message translates to:
  /// **'Lắng nghe bằng văn bản'**
  String get onboardingSpeech;

  /// SignVoice interface: onboardingDictionary
  ///
  /// In vi, this message translates to:
  /// **'Khám phá ngôn ngữ ký hiệu'**
  String get onboardingDictionary;

  /// SignVoice interface: onboardingSignDescription
  ///
  /// In vi, this message translates to:
  /// **'Dùng camera để nhận diện ký hiệu tay và chuyển thành văn bản hoặc giọng nói.'**
  String get onboardingSignDescription;

  /// SignVoice interface: onboardingSpeechDescription
  ///
  /// In vi, this message translates to:
  /// **'Chuyển giọng nói tiếng Việt thành văn bản lớn, dễ đọc — giúp người khiếm thính tham gia hội thoại.'**
  String get onboardingSpeechDescription;

  /// SignVoice interface: onboardingDictionaryDescription
  ///
  /// In vi, this message translates to:
  /// **'Từ điển tương tác với hướng dẫn từng ký hiệu giao tiếp cơ bản hàng ngày.'**
  String get onboardingDictionaryDescription;

  /// SignVoice interface: skip
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua'**
  String get skip;

  /// SignVoice interface: start
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu'**
  String get start;

  /// SignVoice interface: continueLabel
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục'**
  String get continueLabel;

  /// SignVoice interface: emailRequired
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập email.'**
  String get emailRequired;

  /// SignVoice interface: emailInvalid
  ///
  /// In vi, this message translates to:
  /// **'Email không đúng định dạng.'**
  String get emailInvalid;

  /// SignVoice interface: passwordShort
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu cần ít nhất 8 ký tự.'**
  String get passwordShort;

  /// SignVoice interface: oauthUnavailable
  ///
  /// In vi, this message translates to:
  /// **'Không tải được trạng thái Google. Đăng nhập email vẫn khả dụng.'**
  String get oauthUnavailable;

  /// SignVoice interface: termsRequired
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng đồng ý với điều khoản để tiếp tục.'**
  String get termsRequired;

  /// SignVoice interface: googleFailed
  ///
  /// In vi, this message translates to:
  /// **'Không đăng nhập được Google.'**
  String get googleFailed;

  /// SignVoice interface: authMethods
  ///
  /// In vi, this message translates to:
  /// **'Ứng dụng hiện hỗ trợ đăng nhập Google và email. Vui lòng chọn một trong hai.'**
  String get authMethods;

  /// SignVoice interface: registered
  ///
  /// In vi, this message translates to:
  /// **'Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.'**
  String get registered;

  /// SignVoice interface: loginFailed
  ///
  /// In vi, this message translates to:
  /// **'Không thể đăng nhập. Vui lòng thử lại.'**
  String get loginFailed;

  /// SignVoice interface: loginHeading
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập SignVoice'**
  String get loginHeading;

  /// SignVoice interface: loginDescription
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục kết nối cùng SignVoice.'**
  String get loginDescription;

  /// SignVoice interface: fullName
  ///
  /// In vi, this message translates to:
  /// **'Họ và tên'**
  String get fullName;

  /// SignVoice interface: nameExample
  ///
  /// In vi, this message translates to:
  /// **'Nguyễn Văn A'**
  String get nameExample;

  /// SignVoice interface: nameRequired
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập họ và tên.'**
  String get nameRequired;

  /// SignVoice interface: password
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu'**
  String get password;

  /// SignVoice interface: passwordHint
  ///
  /// In vi, this message translates to:
  /// **'Tối thiểu 8 ký tự'**
  String get passwordHint;

  /// SignVoice interface: showPassword
  ///
  /// In vi, this message translates to:
  /// **'Hiện mật khẩu'**
  String get showPassword;

  /// SignVoice interface: hidePassword
  ///
  /// In vi, this message translates to:
  /// **'Ẩn mật khẩu'**
  String get hidePassword;

  /// SignVoice interface: passwordLettersDigits
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu cần có chữ cái và số.'**
  String get passwordLettersDigits;

  /// SignVoice interface: confirmPassword
  ///
  /// In vi, this message translates to:
  /// **'Xác nhận mật khẩu'**
  String get confirmPassword;

  /// SignVoice interface: repeatPassword
  ///
  /// In vi, this message translates to:
  /// **'Nhập lại mật khẩu'**
  String get repeatPassword;

  /// SignVoice interface: showConfirmation
  ///
  /// In vi, this message translates to:
  /// **'Hiện mật khẩu xác nhận'**
  String get showConfirmation;

  /// SignVoice interface: hideConfirmation
  ///
  /// In vi, this message translates to:
  /// **'Ẩn mật khẩu xác nhận'**
  String get hideConfirmation;

  /// SignVoice interface: confirmationMismatch
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu xác nhận không khớp.'**
  String get confirmationMismatch;

  /// SignVoice interface: acceptTerms
  ///
  /// In vi, this message translates to:
  /// **'Tôi đồng ý với Điều khoản dịch vụ và Chính sách quyền riêng tư.'**
  String get acceptTerms;

  /// SignVoice interface: forgotPasswordLink
  ///
  /// In vi, this message translates to:
  /// **'Quên mật khẩu?'**
  String get forgotPasswordLink;

  /// SignVoice interface: createAccount
  ///
  /// In vi, this message translates to:
  /// **'Tạo tài khoản'**
  String get createAccount;

  /// SignVoice interface: signIn
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập'**
  String get signIn;

  /// SignVoice interface: retryAuthMethods
  ///
  /// In vi, this message translates to:
  /// **'Thử tải lại phương thức đăng nhập'**
  String get retryAuthMethods;

  /// SignVoice interface: or
  ///
  /// In vi, this message translates to:
  /// **'hoặc'**
  String get or;

  /// SignVoice interface: googleContinue
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục với Google'**
  String get googleContinue;

  /// SignVoice interface: registerLink
  ///
  /// In vi, this message translates to:
  /// **'Chưa có tài khoản? Đăng ký'**
  String get registerLink;

  /// SignVoice interface: requestFailed
  ///
  /// In vi, this message translates to:
  /// **'Không thể gửi yêu cầu. Vui lòng thử lại.'**
  String get requestFailed;

  /// SignVoice interface: forgotPassword
  ///
  /// In vi, this message translates to:
  /// **'Quên mật khẩu'**
  String get forgotPassword;

  /// SignVoice interface: checkEmail
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra email của bạn'**
  String get checkEmail;

  /// SignVoice interface: recoverAccount
  ///
  /// In vi, this message translates to:
  /// **'Khôi phục tài khoản'**
  String get recoverAccount;

  /// SignVoice interface: resetEmailSent
  ///
  /// In vi, this message translates to:
  /// **'Nếu email này có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu. Kiểm tra cả thư rác. Liên kết hết hạn sau 15 phút.'**
  String get resetEmailSent;

  /// SignVoice interface: resetEmailPrompt
  ///
  /// In vi, this message translates to:
  /// **'Nhập email của bạn để yêu cầu liên kết đặt lại mật khẩu.'**
  String get resetEmailPrompt;

  /// SignVoice interface: sending
  ///
  /// In vi, this message translates to:
  /// **'Đang gửi...'**
  String get sending;

  /// SignVoice interface: sendRequest
  ///
  /// In vi, this message translates to:
  /// **'Gửi yêu cầu'**
  String get sendRequest;

  /// SignVoice interface: backToSignIn
  ///
  /// In vi, this message translates to:
  /// **'Quay lại đăng nhập'**
  String get backToSignIn;

  /// SignVoice interface: passwordChangeFailed
  ///
  /// In vi, this message translates to:
  /// **'Không thể đổi mật khẩu. Vui lòng thử lại.'**
  String get passwordChangeFailed;

  /// SignVoice interface: resetPassword
  ///
  /// In vi, this message translates to:
  /// **'Đặt lại mật khẩu'**
  String get resetPassword;

  /// SignVoice interface: passwordChanged
  ///
  /// In vi, this message translates to:
  /// **'Đã đổi mật khẩu'**
  String get passwordChanged;

  /// SignVoice interface: createNewPassword
  ///
  /// In vi, this message translates to:
  /// **'Tạo mật khẩu mới'**
  String get createNewPassword;

  /// SignVoice interface: sessionsRevoked
  ///
  /// In vi, this message translates to:
  /// **'Các phiên đăng nhập cũ đã được thu hồi. Hãy đăng nhập bằng mật khẩu mới.'**
  String get sessionsRevoked;

  /// SignVoice interface: resetInvalid
  ///
  /// In vi, this message translates to:
  /// **'Liên kết không hợp lệ. Vui lòng yêu cầu liên kết mới.'**
  String get resetInvalid;

  /// SignVoice interface: newLink
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu liên kết mới'**
  String get newLink;

  /// SignVoice interface: passwordRules
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu cần 8–128 ký tự, có ít nhất một chữ cái và một chữ số.'**
  String get passwordRules;

  /// SignVoice interface: newPassword
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu mới'**
  String get newPassword;

  /// SignVoice interface: passwordLong
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu tối đa 128 ký tự.'**
  String get passwordLong;

  /// SignVoice interface: passwordLetterNumber
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu cần có chữ cái và chữ số.'**
  String get passwordLetterNumber;

  /// SignVoice interface: repeatNewPassword
  ///
  /// In vi, this message translates to:
  /// **'Nhập lại mật khẩu mới'**
  String get repeatNewPassword;

  /// SignVoice interface: repeatMismatch
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu nhập lại không khớp.'**
  String get repeatMismatch;

  /// SignVoice interface: saving
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu...'**
  String get saving;

  /// SignVoice interface: saveNewPassword
  ///
  /// In vi, this message translates to:
  /// **'Lưu mật khẩu mới'**
  String get saveNewPassword;

  /// SignVoice interface: createSignInPassword
  ///
  /// In vi, this message translates to:
  /// **'Tạo mật khẩu đăng nhập'**
  String get createSignInPassword;

  /// SignVoice interface: changePassword
  ///
  /// In vi, this message translates to:
  /// **'Đổi mật khẩu'**
  String get changePassword;

  /// SignVoice interface: passwordCreatedNotice
  ///
  /// In vi, this message translates to:
  /// **'Đã tạo mật khẩu. Bạn có thể đăng nhập bằng Google hoặc email và mật khẩu mới.'**
  String get passwordCreatedNotice;

  /// SignVoice interface: passwordChangedNotice
  ///
  /// In vi, this message translates to:
  /// **'Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.'**
  String get passwordChangedNotice;

  /// SignVoice interface: passwordSaveFailed
  ///
  /// In vi, this message translates to:
  /// **'Chưa đổi được mật khẩu. Hãy thử lại.'**
  String get passwordSaveFailed;

  /// SignVoice interface: externalPasswordNotice
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản Google quản lý mật khẩu tại Google. Nếu trước đây chỉ dùng Facebook, xem trang Quyền riêng tư để liên hệ hỗ trợ xác minh quyền sở hữu. Tài khoản dùng thử cần tạo tài khoản email trước.'**
  String get externalPasswordNotice;

  /// SignVoice interface: googlePasswordNotice
  ///
  /// In vi, this message translates to:
  /// **'Tạo mật khẩu cho email Google hiện tại. Google và email/mật khẩu sẽ dùng chung tài khoản và tiến trình học. Bạn cần vừa đăng nhập Google trong vòng 10 phút. Sau khi tạo thành công, hãy đăng nhập lại.'**
  String get googlePasswordNotice;

  /// SignVoice interface: changePasswordNotice
  ///
  /// In vi, this message translates to:
  /// **'Nhập mật khẩu hiện tại và nhập mật khẩu mới hai lần. Sau khi đổi thành công, bạn cần đăng nhập lại trên các thiết bị.'**
  String get changePasswordNotice;

  /// SignVoice interface: currentPassword
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu hiện tại'**
  String get currentPassword;

  /// SignVoice interface: currentPasswordHint
  ///
  /// In vi, this message translates to:
  /// **'Nhập mật khẩu đang dùng'**
  String get currentPasswordHint;

  /// SignVoice interface: currentPasswordRequired
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập mật khẩu hiện tại.'**
  String get currentPasswordRequired;

  /// SignVoice interface: newPasswordHint
  ///
  /// In vi, this message translates to:
  /// **'Nhập mật khẩu mới'**
  String get newPasswordHint;

  /// SignVoice interface: newPasswordRules
  ///
  /// In vi, this message translates to:
  /// **'Dùng 8–128 ký tự, gồm chữ cái và số; khác mật khẩu hiện tại.'**
  String get newPasswordRules;

  /// SignVoice interface: passwordDifferent
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu mới phải khác mật khẩu hiện tại.'**
  String get passwordDifferent;

  /// SignVoice interface: repeatNewPasswordHint
  ///
  /// In vi, this message translates to:
  /// **'Nhập lại chính xác mật khẩu mới'**
  String get repeatNewPasswordHint;

  /// SignVoice interface: repeatNewPasswordRequired
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập lại mật khẩu mới.'**
  String get repeatNewPasswordRequired;

  /// SignVoice interface: repeatNotMatching
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu nhập lại chưa khớp.'**
  String get repeatNotMatching;

  /// SignVoice interface: newPasswordValidation
  ///
  /// In vi, this message translates to:
  /// **'Dùng 8–128 ký tự, gồm chữ cái và số.'**
  String get newPasswordValidation;

  /// SignVoice interface: voiceSettings
  ///
  /// In vi, this message translates to:
  /// **'Cài đặt giọng nói'**
  String get voiceSettings;

  /// SignVoice interface: appearance
  ///
  /// In vi, this message translates to:
  /// **'Giao diện & Trợ năng'**
  String get appearance;

  /// SignVoice interface: settingsFailed
  ///
  /// In vi, this message translates to:
  /// **'Không lưu được cài đặt.'**
  String get settingsFailed;

  /// SignVoice interface: guestChoices
  ///
  /// In vi, this message translates to:
  /// **'Bạn đang dùng thử. Các lựa chọn này sẽ được giữ và lưu vào tài khoản khi đăng nhập.'**
  String get guestChoices;

  /// SignVoice interface: speechSpeed
  ///
  /// In vi, this message translates to:
  /// **'Tốc độ đọc'**
  String get speechSpeed;

  /// SignVoice interface: speechPitch
  ///
  /// In vi, this message translates to:
  /// **'Cao độ'**
  String get speechPitch;

  /// SignVoice interface: autoPlay
  ///
  /// In vi, this message translates to:
  /// **'Tự động phát'**
  String get autoPlay;

  /// SignVoice interface: autoSpeakDescription
  ///
  /// In vi, this message translates to:
  /// **'Tự đọc khi xác nhận câu'**
  String get autoSpeakDescription;

  /// SignVoice interface: previewVoice
  ///
  /// In vi, this message translates to:
  /// **'Nghe thử giọng đọc'**
  String get previewVoice;

  /// SignVoice interface: vietnameseVoice
  ///
  /// In vi, this message translates to:
  /// **'Giọng tiếng Việt phụ thuộc trình duyệt hoặc thiết bị.'**
  String get vietnameseVoice;

  /// SignVoice interface: theme
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề'**
  String get theme;

  /// SignVoice interface: systemTheme
  ///
  /// In vi, this message translates to:
  /// **'Hệ thống'**
  String get systemTheme;

  /// SignVoice interface: lightTheme
  ///
  /// In vi, this message translates to:
  /// **'Sáng'**
  String get lightTheme;

  /// SignVoice interface: darkTheme
  ///
  /// In vi, this message translates to:
  /// **'Tối'**
  String get darkTheme;

  /// SignVoice interface: fontSize
  ///
  /// In vi, this message translates to:
  /// **'Cỡ chữ'**
  String get fontSize;

  /// SignVoice interface: highContrast
  ///
  /// In vi, this message translates to:
  /// **'Tương phản cao'**
  String get highContrast;

  /// SignVoice interface: settingsSync
  ///
  /// In vi, this message translates to:
  /// **'Áp dụng ngay và đồng bộ theo tài khoản.'**
  String get settingsSync;

  /// SignVoice interface: language
  ///
  /// In vi, this message translates to:
  /// **'Ngôn ngữ / Language'**
  String get language;

  /// SignVoice interface: languageScope
  ///
  /// In vi, this message translates to:
  /// **'Ngôn ngữ giao diện. Nội dung ký hiệu và giọng đọc vẫn là tiếng Việt.'**
  String get languageScope;

  /// SignVoice interface: localeOffline
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu trên thiết bị. Sẽ đồng bộ khi kết nối lại.'**
  String get localeOffline;

  /// SignVoice interface: collapseNavigation
  ///
  /// In vi, this message translates to:
  /// **'Thu gọn thanh điều hướng'**
  String get collapseNavigation;

  /// SignVoice interface: expandNavigation
  ///
  /// In vi, this message translates to:
  /// **'Mở thanh điều hướng'**
  String get expandNavigation;

  /// SignVoice interface: collapse
  ///
  /// In vi, this message translates to:
  /// **'Thu gọn'**
  String get collapse;

  /// SignVoice interface: sidebarAccount
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản trên thanh điều hướng'**
  String get sidebarAccount;

  /// SignVoice interface: accountMenu
  ///
  /// In vi, this message translates to:
  /// **'Menu tài khoản'**
  String get accountMenu;

  /// SignVoice interface: guestData
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu khách và thời hạn'**
  String get guestData;

  /// SignVoice interface: studySchedule
  ///
  /// In vi, this message translates to:
  /// **'Lịch học'**
  String get studySchedule;

  /// SignVoice interface: administrator
  ///
  /// In vi, this message translates to:
  /// **'Quản trị viên'**
  String get administrator;

  /// SignVoice interface: staff
  ///
  /// In vi, this message translates to:
  /// **'Nhân viên'**
  String get staff;

  /// SignVoice interface: user
  ///
  /// In vi, this message translates to:
  /// **'Người dùng'**
  String get user;

  /// SignVoice interface: pleaseSignIn
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng đăng nhập để tiếp tục.'**
  String get pleaseSignIn;

  /// SignVoice interface: rewards
  ///
  /// In vi, this message translates to:
  /// **'Phần thưởng'**
  String get rewards;

  /// SignVoice interface: rewardDescription
  ///
  /// In vi, this message translates to:
  /// **'Huy hiệu và mốc học liên tục'**
  String get rewardDescription;

  /// SignVoice interface: onboardingAgain
  ///
  /// In vi, this message translates to:
  /// **'Xem lại hướng dẫn bắt đầu'**
  String get onboardingAgain;

  /// SignVoice interface: onboardingAgainDescription
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu, camera và lộ trình học'**
  String get onboardingAgainDescription;

  /// SignVoice interface: adminArea
  ///
  /// In vi, this message translates to:
  /// **'Khu vực quản trị'**
  String get adminArea;

  /// SignVoice interface: adminPermissions
  ///
  /// In vi, this message translates to:
  /// **'Truy cập theo quyền của tài khoản'**
  String get adminPermissions;

  /// SignVoice interface: editProfile
  ///
  /// In vi, this message translates to:
  /// **'Chỉnh sửa hồ sơ'**
  String get editProfile;

  /// SignVoice interface: accountDetails
  ///
  /// In vi, this message translates to:
  /// **'Thông tin tài khoản và vai trò sử dụng'**
  String get accountDetails;

  /// SignVoice interface: privacy
  ///
  /// In vi, this message translates to:
  /// **'Quyền riêng tư'**
  String get privacy;

  /// SignVoice interface: privacyDescription
  ///
  /// In vi, this message translates to:
  /// **'Chính sách, phiên đăng nhập và dữ liệu cá nhân'**
  String get privacyDescription;

  /// SignVoice interface: application
  ///
  /// In vi, this message translates to:
  /// **'Ứng dụng'**
  String get application;

  /// SignVoice interface: voiceDescription
  ///
  /// In vi, this message translates to:
  /// **'Tốc độ, cao độ và tự động phát âm thanh'**
  String get voiceDescription;

  /// SignVoice interface: appearanceDescription
  ///
  /// In vi, this message translates to:
  /// **'Chế độ tối, cỡ chữ và độ tương phản cao'**
  String get appearanceDescription;

  /// SignVoice interface: reminder
  ///
  /// In vi, this message translates to:
  /// **'Lịch nhắc học'**
  String get reminder;

  /// SignVoice interface: reminderDescription
  ///
  /// In vi, this message translates to:
  /// **'Giờ và ngày nhắc học'**
  String get reminderDescription;

  /// SignVoice interface: dataSync
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ dữ liệu'**
  String get dataSync;

  /// SignVoice interface: dataSyncDescription
  ///
  /// In vi, this message translates to:
  /// **'Trạng thái sao lưu từ điển & hội thoại'**
  String get dataSyncDescription;

  /// SignVoice interface: other
  ///
  /// In vi, this message translates to:
  /// **'Khác'**
  String get other;

  /// SignVoice interface: about
  ///
  /// In vi, this message translates to:
  /// **'Thông tin ứng dụng'**
  String get about;

  /// SignVoice interface: aboutDescription
  ///
  /// In vi, this message translates to:
  /// **'Phiên bản SignVoice & điều khoản'**
  String get aboutDescription;

  /// SignVoice interface: endTrial
  ///
  /// In vi, this message translates to:
  /// **'Kết thúc dùng thử'**
  String get endTrial;

  /// SignVoice interface: synced
  ///
  /// In vi, this message translates to:
  /// **'Đã đồng bộ'**
  String get synced;

  /// SignVoice interface: unknownDevice
  ///
  /// In vi, this message translates to:
  /// **'Không rõ thiết bị'**
  String get unknownDevice;

  /// SignVoice interface: unknownTime
  ///
  /// In vi, this message translates to:
  /// **'Chưa có thời gian'**
  String get unknownTime;

  /// SignVoice interface: genericError
  ///
  /// In vi, this message translates to:
  /// **'Chưa thực hiện được yêu cầu. Vui lòng thử lại.'**
  String get genericError;

  /// SignVoice interface: networkError
  ///
  /// In vi, this message translates to:
  /// **'Không có kết nối mạng. Kiểm tra mạng rồi bấm Thử lại.'**
  String get networkError;

  /// SignVoice interface: serverBusy
  ///
  /// In vi, this message translates to:
  /// **'Máy chủ đang bận, thử lại sau ít phút.'**
  String get serverBusy;

  /// SignVoice interface: sessionExpired
  ///
  /// In vi, this message translates to:
  /// **'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'**
  String get sessionExpired;

  /// SignVoice interface: invalidCredentials
  ///
  /// In vi, this message translates to:
  /// **'Email hoặc mật khẩu không đúng.'**
  String get invalidCredentials;

  /// SignVoice interface: emailInUse
  ///
  /// In vi, this message translates to:
  /// **'Email đã được sử dụng.'**
  String get emailInUse;

  /// SignVoice interface: rateLimited
  ///
  /// In vi, this message translates to:
  /// **'Bạn thao tác quá nhanh. Vui lòng thử lại sau.'**
  String get rateLimited;

  /// SignVoice interface: invalidResetToken
  ///
  /// In vi, this message translates to:
  /// **'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'**
  String get invalidResetToken;

  /// SignVoice interface: validationError
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng kiểm tra thông tin đã nhập.'**
  String get validationError;

  /// Current interface text size
  ///
  /// In vi, this message translates to:
  /// **'{pixels}px ({percent}%)'**
  String fontSizeValue(int pixels, int percent);

  /// SignVoice interface: authFailed
  ///
  /// In vi, this message translates to:
  /// **'Không thể xác thực. Vui lòng thử lại.'**
  String get authFailed;

  /// SignVoice interface: accountUnavailable
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản không khả dụng. Vui lòng liên hệ hỗ trợ.'**
  String get accountUnavailable;

  /// SignVoice interface: accountLocked
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản đang bị khóa. Vui lòng thử lại sau.'**
  String get accountLocked;

  /// SignVoice interface: oauthCancelled
  ///
  /// In vi, this message translates to:
  /// **'Đã hủy đăng nhập Google.'**
  String get oauthCancelled;

  /// SignVoice interface: oauthCollision
  ///
  /// In vi, this message translates to:
  /// **'Email đã có tài khoản. Hãy đăng nhập bằng phương thức đã đăng ký.'**
  String get oauthCollision;

  /// SignVoice interface: oauthExpired
  ///
  /// In vi, this message translates to:
  /// **'Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.'**
  String get oauthExpired;

  /// SignVoice interface: oauthDisabled
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập Google hiện không khả dụng. Vui lòng dùng email.'**
  String get oauthDisabled;

  /// SignVoice interface: reauthenticationRequired
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng đăng nhập lại bằng Google trước khi tạo mật khẩu.'**
  String get reauthenticationRequired;

  /// SignVoice interface: offlineLearning
  ///
  /// In vi, this message translates to:
  /// **'Học ngoại tuyến'**
  String get offlineLearning;

  /// SignVoice interface: offlineDescription
  ///
  /// In vi, this message translates to:
  /// **'Tải chủ đề · Xem trạng thái · Đồng bộ khi có mạng'**
  String get offlineDescription;

  /// SignVoice interface: notifications
  ///
  /// In vi, this message translates to:
  /// **'Thông báo'**
  String get notifications;

  /// SignVoice interface: closeNotifications
  ///
  /// In vi, this message translates to:
  /// **'Đóng thông báo'**
  String get closeNotifications;

  /// Learning history pagination summary
  ///
  /// In vi, this message translates to:
  /// **'{total, plural, =0{Không có bản ghi} other{{total} bản ghi}} · {pageSize} mục/trang'**
  String historySummary(int total, int pageSize);

  /// Notification button accessible name
  ///
  /// In vi, this message translates to:
  /// **'{count, plural, =0{Thông báo} other{Thông báo, {count} chưa đọc}}'**
  String unreadNotifications(int count);

  /// Offline library profile menu description
  ///
  /// In vi, this message translates to:
  /// **'Bản tải xuống, dung lượng và kết quả chờ đồng bộ'**
  String get offlineEmpty;

  /// Offline library profile menu status
  ///
  /// In vi, this message translates to:
  /// **'{topics} chủ đề đã tải · {pending} chờ đồng bộ'**
  String offlinePending(int topics, int pending);

  /// Offline library profile menu status
  ///
  /// In vi, this message translates to:
  /// **'{topics} chủ đề đã tải · {conflicts} xung đột cần xử lý'**
  String offlineConflicts(int topics, int conflicts);

  /// Account sync settings: syncLoading
  ///
  /// In vi, this message translates to:
  /// **'Đang tải dữ liệu từ máy chủ...'**
  String get syncLoading;

  /// Account sync settings: syncNever
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải dữ liệu thành công.'**
  String get syncNever;

  /// Account sync settings: favoriteSigns
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu yêu thích'**
  String get favoriteSigns;

  /// Account sync settings: syncNow
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ ngay'**
  String get syncNow;

  /// Account sync settings: syncDone
  ///
  /// In vi, this message translates to:
  /// **'Đã tải lại dữ liệu đã lưu trên máy chủ.'**
  String get syncDone;

  /// Account sync settings: syncFailed
  ///
  /// In vi, this message translates to:
  /// **'Không đồng bộ được.'**
  String get syncFailed;

  /// Account sync settings: syncDescription
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ hồ sơ, cài đặt, yêu thích và hội thoại từ máy chủ.'**
  String get syncDescription;

  /// Most recent account sync time
  ///
  /// In vi, this message translates to:
  /// **'Tải gần nhất: {time}'**
  String lastSynced(String time);
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'vi'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'vi':
      return AppLocalizationsVi();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
