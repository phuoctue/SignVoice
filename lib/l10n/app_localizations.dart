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

  /// No description provided for @classScanQr.
  ///
  /// In vi, this message translates to:
  /// **'Quét mã QR'**
  String get classScanQr;

  /// No description provided for @classQrInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Mã QR không hợp lệ. Hãy quét mã lớp SignVoice.'**
  String get classQrInvalid;

  /// No description provided for @classQrPermission.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép dùng camera để quét mã lớp.'**
  String get classQrPermission;

  /// No description provided for @classQrUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Không mở được camera. Vui lòng thử lại.'**
  String get classQrUnavailable;

  /// No description provided for @classQrOpenSettings.
  ///
  /// In vi, this message translates to:
  /// **'Mở cài đặt'**
  String get classQrOpenSettings;

  /// No description provided for @classQrSettingsFailed.
  ///
  /// In vi, this message translates to:
  /// **'Không mở được cài đặt. Hãy cấp quyền camera trong cài đặt ứng dụng.'**
  String get classQrSettingsFailed;

  /// No description provided for @classCodeShortHint.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ xem trước, chưa tham gia ngay.'**
  String get classCodeShortHint;

  /// No description provided for @classAliasShort.
  ///
  /// In vi, this message translates to:
  /// **'Tên trong lớp'**
  String get classAliasShort;

  /// No description provided for @classQrHint.
  ///
  /// In vi, this message translates to:
  /// **'Đưa mã QR lớp vào khung'**
  String get classQrHint;

  /// No description provided for @classQrTorchOn.
  ///
  /// In vi, this message translates to:
  /// **'Bật đèn pin'**
  String get classQrTorchOn;

  /// No description provided for @classQrTorchOff.
  ///
  /// In vi, this message translates to:
  /// **'Tắt đèn pin'**
  String get classQrTorchOff;

  /// No description provided for @learnCameraDiagnosticCode.
  ///
  /// In vi, this message translates to:
  /// **'Mã lỗi'**
  String get learnCameraDiagnosticCode;

  /// No description provided for @aiServiceUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Dịch vụ nhận diện AI hiện chưa sẵn sàng. Hãy thử lại sau.'**
  String get aiServiceUnavailable;

  /// No description provided for @aiServiceSlow.
  ///
  /// In vi, this message translates to:
  /// **'Dịch vụ nhận diện AI phản hồi quá chậm. Hãy thử lại sau.'**
  String get aiServiceSlow;

  /// No description provided for @aiServiceConnectionFailed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa kết nối được dịch vụ nhận diện AI. Hãy thử lại.'**
  String get aiServiceConnectionFailed;

  /// No description provided for @collectionPublishTitle.
  ///
  /// In vi, this message translates to:
  /// **'Đăng bộ lên khám phá?'**
  String get collectionPublishTitle;

  /// No description provided for @collectionAllowLearn.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép lưu về để học'**
  String get collectionAllowLearn;

  /// No description provided for @collectionAllowLearnHelp.
  ///
  /// In vi, this message translates to:
  /// **'Khi tắt, người học cần xin phép bạn trước khi lưu bản sao.'**
  String get collectionAllowLearnHelp;

  /// No description provided for @collectionAllowTeach.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép dùng để dạy'**
  String get collectionAllowTeach;

  /// No description provided for @collectionAllowTeachHelp.
  ///
  /// In vi, this message translates to:
  /// **'Khi tắt, giáo viên cần xin phép bạn trước khi dùng bộ để dạy.'**
  String get collectionAllowTeachHelp;

  /// No description provided for @collectionPermissionsChanged.
  ///
  /// In vi, this message translates to:
  /// **'Quyền đã thay đổi ở nơi khác. Đã tải lại giá trị mới; hãy kiểm tra rồi đăng lại.'**
  String get collectionPermissionsChanged;

  /// No description provided for @collectionPermissionConflict.
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu đã thay đổi hoặc chưa thể gửi lại. Hãy tải lại và kiểm tra trạng thái.'**
  String get collectionPermissionConflict;

  /// No description provided for @collectionRequestLearn.
  ///
  /// In vi, this message translates to:
  /// **'Xin lưu về để học'**
  String get collectionRequestLearn;

  /// No description provided for @collectionRequestLearnHelp.
  ///
  /// In vi, this message translates to:
  /// **'Gửi yêu cầu tới chủ bộ. Khi được đồng ý, bạn có thể lưu một bản sao để học.'**
  String get collectionRequestLearnHelp;

  /// No description provided for @collectionRequestMessage.
  ///
  /// In vi, this message translates to:
  /// **'Lời nhắn (không bắt buộc)'**
  String get collectionRequestMessage;

  /// No description provided for @collectionRequestSend.
  ///
  /// In vi, this message translates to:
  /// **'Gửi yêu cầu'**
  String get collectionRequestSend;

  /// No description provided for @collectionRequestPending.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ chủ bộ duyệt'**
  String get collectionRequestPending;

  /// No description provided for @collectionRequestApproved.
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu đã được đồng ý'**
  String get collectionRequestApproved;

  /// No description provided for @collectionRequestRejected.
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu đã bị từ chối'**
  String get collectionRequestRejected;

  /// No description provided for @collectionRequestRevoked.
  ///
  /// In vi, this message translates to:
  /// **'Quyền đã bị thu hồi'**
  String get collectionRequestRevoked;

  /// No description provided for @collectionRequestCooldown.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có thể gửi lại sau 24 giờ kể từ khi bị từ chối hoặc thu hồi quyền.'**
  String get collectionRequestCooldown;

  /// No description provided for @collectionRequestsTitle.
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu quyền dùng bộ'**
  String get collectionRequestsTitle;

  /// No description provided for @collectionRequestsEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có yêu cầu nào.'**
  String get collectionRequestsEmpty;

  /// No description provided for @collectionRequestKindLearn.
  ///
  /// In vi, this message translates to:
  /// **'Lưu về để học'**
  String get collectionRequestKindLearn;

  /// No description provided for @collectionRequestKindTeach.
  ///
  /// In vi, this message translates to:
  /// **'Dùng để dạy'**
  String get collectionRequestKindTeach;

  /// No description provided for @collectionRequestApprove.
  ///
  /// In vi, this message translates to:
  /// **'Đồng ý'**
  String get collectionRequestApprove;

  /// No description provided for @collectionRequestDecline.
  ///
  /// In vi, this message translates to:
  /// **'Từ chối'**
  String get collectionRequestDecline;

  /// No description provided for @collectionRequestConfirm.
  ///
  /// In vi, this message translates to:
  /// **'Xác nhận'**
  String get collectionRequestConfirm;

  /// No description provided for @classMyTitle.
  ///
  /// In vi, this message translates to:
  /// **'Lớp của tôi'**
  String get classMyTitle;

  /// No description provided for @classMyIntro.
  ///
  /// In vi, this message translates to:
  /// **'Tham gia lớp, xem lời mời và tự quản lý sự đồng ý.'**
  String get classMyIntro;

  /// No description provided for @classRefresh.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại danh sách lớp'**
  String get classRefresh;

  /// No description provided for @classJoinTitle.
  ///
  /// In vi, this message translates to:
  /// **'Tham gia lớp'**
  String get classJoinTitle;

  /// No description provided for @classCode.
  ///
  /// In vi, this message translates to:
  /// **'Mã lớp hoặc liên kết'**
  String get classCode;

  /// No description provided for @classCodeHelp.
  ///
  /// In vi, this message translates to:
  /// **'Dán mã lớp hoặc liên kết từ mã QR. Mở liên kết chỉ xem trước, chưa tham gia lớp.'**
  String get classCodeHelp;

  /// No description provided for @classPreview.
  ///
  /// In vi, this message translates to:
  /// **'Xem lớp'**
  String get classPreview;

  /// No description provided for @classInvitations.
  ///
  /// In vi, this message translates to:
  /// **'Lời mời dành cho bạn'**
  String get classInvitations;

  /// No description provided for @classTeacher.
  ///
  /// In vi, this message translates to:
  /// **'Giáo viên'**
  String get classTeacher;

  /// No description provided for @classReview.
  ///
  /// In vi, this message translates to:
  /// **'Xem và đồng ý'**
  String get classReview;

  /// No description provided for @classDecline.
  ///
  /// In vi, this message translates to:
  /// **'Từ chối lời mời'**
  String get classDecline;

  /// No description provided for @classMyEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Bạn chưa tham gia lớp nào. Nhập mã hoặc mở lời mời từ giáo viên để bắt đầu.'**
  String get classMyEmpty;

  /// No description provided for @classArchived.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu trữ'**
  String get classArchived;

  /// No description provided for @classPending.
  ///
  /// In vi, this message translates to:
  /// **'Chờ duyệt'**
  String get classPending;

  /// No description provided for @classActive.
  ///
  /// In vi, this message translates to:
  /// **'Đang tham gia'**
  String get classActive;

  /// No description provided for @classSuspended.
  ///
  /// In vi, this message translates to:
  /// **'Lớp đang tạm dừng.'**
  String get classSuspended;

  /// No description provided for @classWaiting.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ giáo viên duyệt. Bạn có thể hủy yêu cầu bất cứ lúc nào.'**
  String get classWaiting;

  /// No description provided for @classRenewHelp.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung đồng ý đã thay đổi. Giáo viên chưa thấy thông tin của bạn cho tới khi bạn đồng ý lại.'**
  String get classRenewHelp;

  /// No description provided for @classRenew.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại và đồng ý'**
  String get classRenew;

  /// No description provided for @classLeave.
  ///
  /// In vi, this message translates to:
  /// **'Rời lớp'**
  String get classLeave;

  /// No description provided for @classLeaveConfirm.
  ///
  /// In vi, this message translates to:
  /// **'Rời lớp và rút đồng ý chia sẻ? Thông tin ngừng hiển thị ngay, dữ liệu học cá nhân vẫn được giữ.'**
  String get classLeaveConfirm;

  /// No description provided for @classPrevious.
  ///
  /// In vi, this message translates to:
  /// **'Trang trước'**
  String get classPrevious;

  /// No description provided for @classNext.
  ///
  /// In vi, this message translates to:
  /// **'Trang tiếp'**
  String get classNext;

  /// No description provided for @classLoading.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lớp học…'**
  String get classLoading;

  /// No description provided for @classConsentTitle.
  ///
  /// In vi, this message translates to:
  /// **'Trước khi tham gia lớp'**
  String get classConsentTitle;

  /// No description provided for @classUnverified.
  ///
  /// In vi, this message translates to:
  /// **'Lớp nháp · giáo viên đang chờ duyệt'**
  String get classUnverified;

  /// No description provided for @classConsentSummary.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đồng ý chia sẻ tên và tiến độ bài giao, kể cả đã học trước, cho giáo viên; không chia sẻ email, video hay hoạt động riêng. Bạn có thể rời lớp để dừng chia sẻ; CSV giáo viên đã tải không thể thu hồi.'**
  String get classConsentSummary;

  /// No description provided for @classConsentPhase.
  ///
  /// In vi, this message translates to:
  /// **'Hiện tại lớp chỉ quản lý thành viên; bài giao và bảng tiến độ sẽ được bổ sung sau.'**
  String get classConsentPhase;

  /// No description provided for @classConsentLeave.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có thể rút đồng ý bằng cách rời lớp bất cứ lúc nào. Thông tin ngừng hiển thị ngay; dữ liệu học cá nhân vẫn được giữ.'**
  String get classConsentLeave;

  /// No description provided for @classAlias.
  ///
  /// In vi, this message translates to:
  /// **'Tên bạn muốn dùng trong lớp'**
  String get classAlias;

  /// No description provided for @classAliasHelp.
  ///
  /// In vi, this message translates to:
  /// **'Điền sẵn tên tài khoản nếu có. Bạn có thể sửa tên này, tối đa 40 ký tự; không dùng email hoặc đường dẫn.'**
  String get classAliasHelp;

  /// No description provided for @classAliasInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng dùng 1–40 ký tự, không nhập email, đường dẫn hoặc ký tự điều khiển.'**
  String get classAliasInvalid;

  /// No description provided for @classEligibility.
  ///
  /// In vi, this message translates to:
  /// **'Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.'**
  String get classEligibility;

  /// No description provided for @classAccept.
  ///
  /// In vi, this message translates to:
  /// **'Đồng ý và tham gia'**
  String get classAccept;

  /// No description provided for @classOpen.
  ///
  /// In vi, this message translates to:
  /// **'Tự vào sau khi đồng ý'**
  String get classOpen;

  /// No description provided for @classApprove.
  ///
  /// In vi, this message translates to:
  /// **'Chờ giáo viên duyệt'**
  String get classApprove;

  /// No description provided for @classAliasEdit.
  ///
  /// In vi, this message translates to:
  /// **'Đổi tên trong lớp'**
  String get classAliasEdit;

  /// No description provided for @classAliasClear.
  ///
  /// In vi, this message translates to:
  /// **'Dùng tên ngẫu nhiên an toàn'**
  String get classAliasClear;

  /// No description provided for @classCodeInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Mã lớp không hợp lệ hoặc đã hết hạn.'**
  String get classCodeInvalid;

  /// No description provided for @classFull.
  ///
  /// In vi, this message translates to:
  /// **'Lớp hoặc danh sách chờ đã đầy. Vui lòng liên hệ giáo viên.'**
  String get classFull;

  /// No description provided for @classConsentChanged.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung đồng ý đã thay đổi. Vui lòng xem lại lớp trước khi tham gia.'**
  String get classConsentChanged;

  /// No description provided for @classRemovedError.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã được gỡ khỏi lớp. Hãy liên hệ giáo viên để được phép tham gia lại.'**
  String get classRemovedError;

  /// No description provided for @classActionFailed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thực hiện được. Vui lòng tải lại và thử lại.'**
  String get classActionFailed;

  /// No description provided for @learnCameraNoCameraCount.
  ///
  /// In vi, this message translates to:
  /// **'Không áp dụng: không có camera'**
  String get learnCameraNoCameraCount;

  /// No description provided for @learnCameraPermissionDeniedCount.
  ///
  /// In vi, this message translates to:
  /// **'Không áp dụng: chưa cấp quyền camera'**
  String get learnCameraPermissionDeniedCount;

  /// No description provided for @learnContinueWithoutCamera.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục không dùng camera'**
  String get learnContinueWithoutCamera;

  /// No description provided for @learnCameraNotApplicable.
  ///
  /// In vi, this message translates to:
  /// **'Camera: không áp dụng'**
  String get learnCameraNotApplicable;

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

  /// No description provided for @noticePermissionExplanation.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép SignVoice gửi thông báo để nhận nhắc học và cập nhật trên thanh thông báo, kể cả khi đóng ứng dụng. Biểu tượng ứng dụng hiển thị số chưa đọc hoặc dấu chấm tùy trình khởi chạy. Bạn có thể tắt quyền này trong Cài đặt điện thoại.'**
  String get noticePermissionExplanation;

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

  /// SignVoice interface: classesTab
  ///
  /// In vi, this message translates to:
  /// **'Lớp học'**
  String get classesTab;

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

  /// No description provided for @voiceHint.
  ///
  /// In vi, this message translates to:
  /// **'Giọng đọc mặc định theo ngôn ngữ ứng dụng. Nếu thiếu giọng, hãy cài dữ liệu giọng đọc trên thiết bị.'**
  String get voiceHint;

  /// No description provided for @voiceName.
  ///
  /// In vi, this message translates to:
  /// **'{code, select, en{tiếng Anh} other{tiếng Việt}}'**
  String voiceName(String code);

  /// No description provided for @voiceMissing.
  ///
  /// In vi, this message translates to:
  /// **'Chưa dùng được giọng {language}. Hãy kiểm tra bộ đọc và cài dữ liệu giọng nói trên thiết bị.'**
  String voiceMissing(Object language);

  /// No description provided for @voiceReady.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhận giọng {language}. Bấm Phát để nghe.'**
  String voiceReady(Object language);

  /// No description provided for @voiceInstall.
  ///
  /// In vi, this message translates to:
  /// **'Cài giọng {language}'**
  String voiceInstall(Object language);

  /// No description provided for @voiceReading.
  ///
  /// In vi, this message translates to:
  /// **'Đang đọc {language}…'**
  String voiceReading(Object language);

  /// No description provided for @voiceDevice.
  ///
  /// In vi, this message translates to:
  /// **'Sử dụng giọng {language} được cài trên thiết bị.'**
  String voiceDevice(Object language);

  /// No description provided for @voiceSettingsPath.
  ///
  /// In vi, this message translates to:
  /// **'Mở Cài đặt thiết bị → Chuyển văn bản thành giọng nói.'**
  String get voiceSettingsPath;

  /// No description provided for @translationInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Hãy rút ngắn câu hoặc bỏ ký tự đặc biệt. Mỗi lần dịch tối đa 40 từ hoặc cụm từ, mỗi cụm tối đa 40 ký tự.'**
  String get translationInvalid;

  /// No description provided for @translationUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Dịch câu tạm thời không khả dụng. Câu gốc vẫn được giữ. Hãy thử lại sau.'**
  String get translationUnavailable;

  /// No description provided for @translationNetwork.
  ///
  /// In vi, this message translates to:
  /// **'Không kết nối được dịch vụ dịch câu. Hãy kiểm tra mạng và thử lại.'**
  String get translationNetwork;

  /// No description provided for @translationAuth.
  ///
  /// In vi, this message translates to:
  /// **'Hãy đăng nhập lại để dịch câu.'**
  String get translationAuth;

  /// No description provided for @translationLimited.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã dịch quá nhiều lần. Hãy đợi một phút rồi thử lại.'**
  String get translationLimited;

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
  /// **'Ngôn ngữ giao diện. Bạn có thể chọn giọng đọc riêng trong Cài đặt giọng nói.'**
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
  /// **'Mục tiêu, camera, nhận diện ký hiệu và lộ trình học'**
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
  /// **'Ngôn ngữ, tốc độ, cao độ và tự động phát âm thanh'**
  String get voiceDescription;

  /// SignVoice interface: appearanceDescription
  ///
  /// In vi, this message translates to:
  /// **'Chế độ tối, cỡ chữ và ngôn ngữ'**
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

  /// No description provided for @learnNoResultsPendingSync.
  ///
  /// In vi, this message translates to:
  /// **'Không có kết quả nào đang chờ đồng bộ.'**
  String get learnNoResultsPendingSync;

  /// No description provided for @learnNext.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp theo'**
  String get learnNext;

  /// No description provided for @learnFeedbackReviewSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Nhận xét & gợi ý ôn tập'**
  String get learnFeedbackReviewSuggestions;

  /// No description provided for @learnSomeResultsConflictWithServerDataChoose.
  ///
  /// In vi, this message translates to:
  /// **'Có kết quả xung đột với dữ liệu máy chủ. Chọn Mở chủ đề, Tải lại chủ đề hoặc Bỏ kết quả xung đột bên dưới.'**
  String get learnSomeResultsConflictWithServerDataChoose;

  /// No description provided for @learnUnableToLoadTopicPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được chủ đề. Hãy thử lại.'**
  String get learnUnableToLoadTopicPleaseTryAgain;

  /// No description provided for @learnTapADayToSeeWordsStudied.
  ///
  /// In vi, this message translates to:
  /// **'Chạm vào một ngày để xem các từ đã học và ôn.'**
  String get learnTapADayToSeeWordsStudied;

  /// No description provided for @learnWaitingForTheFirstCameraFrame.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ khung hình đầu tiên từ camera...'**
  String get learnWaitingForTheFirstCameraFrame;

  /// No description provided for @learnYouRecalledItYourself.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã tự nhớ được'**
  String get learnYouRecalledItYourself;

  /// No description provided for @learnWatchSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Xem video ký hiệu'**
  String get learnWatchSignVideo;

  /// No description provided for @learnNoSyncAttemptsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có lượt đồng bộ nào'**
  String get learnNoSyncAttemptsYet;

  /// No description provided for @learnWordsYouHaveNeverOpenedOrPractised.
  ///
  /// In vi, this message translates to:
  /// **'Từ bạn chưa mở bài học hoặc luyện tập lần nào.'**
  String get learnWordsYouHaveNeverOpenedOrPractised;

  /// No description provided for @learnWithSupport.
  ///
  /// In vi, this message translates to:
  /// **'Có hỗ trợ'**
  String get learnWithSupport;

  /// No description provided for @learnMeaningYouRecallVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Nghĩa bạn nhớ'**
  String get learnMeaningYouRecallVietnamese;

  /// No description provided for @learnStudyRecorded.
  ///
  /// In vi, this message translates to:
  /// **'Đã ghi nhận học'**
  String get learnStudyRecorded;

  /// No description provided for @learnSpeedP0.
  ///
  /// In vi, this message translates to:
  /// **'Tốc độ {p0}'**
  String learnSpeedP0(Object? p0);

  /// No description provided for @learnWatchSampleAt05Speed.
  ///
  /// In vi, this message translates to:
  /// **'Xem video mẫu chậm 0,5×'**
  String get learnWatchSampleAt05Speed;

  /// No description provided for @learnUnableToGetAIFeedbackYourScore.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lấy được nhận xét AI. Điểm và kết quả của bạn đã được lưu.'**
  String get learnUnableToGetAIFeedbackYourScore;

  /// No description provided for @learnYouReachedTheReportingLimitPleaseTry.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã đạt giới hạn báo cáo. Vui lòng thử lại vào ngày mai.'**
  String get learnYouReachedTheReportingLimitPleaseTry;

  /// No description provided for @learnWatchAgain.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại'**
  String get learnWatchAgain;

  /// No description provided for @learnReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn'**
  String get learnReview;

  /// No description provided for @learnUnlockedSentencesComplete.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành các câu đã mở khóa!'**
  String get learnUnlockedSentencesComplete;

  /// No description provided for @learnNoWordsLeftInThisSection.
  ///
  /// In vi, this message translates to:
  /// **'Không còn từ trong mục này'**
  String get learnNoWordsLeftInThisSection;

  /// No description provided for @learnStudyAndReviewAttemptsWillAppearHere.
  ///
  /// In vi, this message translates to:
  /// **'Các lượt học và ôn tập sẽ xuất hiện ở đây khi được ghi nhận.'**
  String get learnStudyAndReviewAttemptsWillAppearHere;

  /// No description provided for @learnPlayVideo.
  ///
  /// In vi, this message translates to:
  /// **'Phát video'**
  String get learnPlayVideo;

  /// No description provided for @learnClearTheSearchOrSelectAll.
  ///
  /// In vi, this message translates to:
  /// **'Thử xóa từ khóa hoặc chuyển sang bộ lọc Tất cả.'**
  String get learnClearTheSearchOrSelectAll;

  /// No description provided for @learnGetReviewSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Nhận gợi ý ôn tập'**
  String get learnGetReviewSuggestions;

  /// No description provided for @learnPractiseAgainFromTheStart.
  ///
  /// In vi, this message translates to:
  /// **'Luyện lại từ đầu'**
  String get learnPractiseAgainFromTheStart;

  /// No description provided for @learnP0P1Complete.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} hoàn thành'**
  String learnP0P1Complete(Object? p0, Object? p1);

  /// No description provided for @learnTopicP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề {p0}/{p1}'**
  String learnTopicP0P1(Object? p0, Object? p1);

  /// No description provided for @learnUnableToSubmitYourChoicesAreKept.
  ///
  /// In vi, this message translates to:
  /// **'Chưa nộp được bài. Lựa chọn được giữ lại; hãy thử nộp lại.'**
  String get learnUnableToSubmitYourChoicesAreKept;

  /// No description provided for @learnChooseAnAnswerForQuestionP0Before.
  ///
  /// In vi, this message translates to:
  /// **'Hãy chọn đáp án cho câu {p0} trước khi nộp.'**
  String learnChooseAnAnswerForQuestionP0Before(Object? p0);

  /// No description provided for @learnConfirmDiscard.
  ///
  /// In vi, this message translates to:
  /// **'Xác nhận bỏ'**
  String get learnConfirmDiscard;

  /// No description provided for @learnLessonP0P1P2.
  ///
  /// In vi, this message translates to:
  /// **'Bài {p0} / {p1} · {p2}'**
  String learnLessonP0P1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnUpdatingTodaySReviewQueue.
  ///
  /// In vi, this message translates to:
  /// **'Đang cập nhật hàng đợi Ôn hôm nay…'**
  String get learnUpdatingTodaySReviewQueue;

  /// No description provided for @learnYouConfirmedTheSameMeaningReviewAgain.
  ///
  /// In vi, this message translates to:
  /// **'Bạn tự xác nhận cùng nghĩa · sẽ ôn lại'**
  String get learnYouConfirmedTheSameMeaningReviewAgain;

  /// No description provided for @learnSearchSubtopics.
  ///
  /// In vi, this message translates to:
  /// **'Tìm chủ đề con'**
  String get learnSearchSubtopics;

  /// No description provided for @learnTopicP0OfP1P2P3P4.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề {p0} trên {p1}, {p2}, {p3}, {p4} từ{p5}'**
  String learnTopicP0OfP1P2P3P4(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
    Object? p5,
  );

  /// No description provided for @learnPause.
  ///
  /// In vi, this message translates to:
  /// **'Tạm dừng'**
  String get learnPause;

  /// No description provided for @learnDailyProgress.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ ngày'**
  String get learnDailyProgress;

  /// No description provided for @learnCompletedFilesAreKeptForResumingInterrupted.
  ///
  /// In vi, this message translates to:
  /// **'Các tệp hoàn tất được giữ để tiếp tục. Tệp đang tải sẽ tải lại khi bị ngắt. Cập nhật sẽ tải nội dung mới của chủ đề.'**
  String get learnCompletedFilesAreKeptForResumingInterrupted;

  /// No description provided for @learnChoicesAreSavedWhenChangingQuestionsOr.
  ///
  /// In vi, this message translates to:
  /// **'Lựa chọn được lưu khi chuyển câu hoặc nộp bài. Bạn có thể quay lại để đổi đáp án.'**
  String get learnChoicesAreSavedWhenChangingQuestionsOr;

  /// No description provided for @learnAHandLeftTheFrameOrWas.
  ///
  /// In vi, this message translates to:
  /// **'Tay rời khung hoặc bị che giữa động tác - giữ tay liên tục trong khung.'**
  String get learnAHandLeftTheFrameOrWas;

  /// No description provided for @learnSummaryOfYourLearningData.
  ///
  /// In vi, this message translates to:
  /// **'Tổng hợp từ dữ liệu học tập'**
  String get learnSummaryOfYourLearningData;

  /// No description provided for @learnP0P1SentencesUnderstood.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} câu đã hiểu'**
  String learnP0P1SentencesUnderstood(Object? p0, Object? p1);

  /// No description provided for @learnP0ResultsPendingSyncP1ConflictsTo.
  ///
  /// In vi, this message translates to:
  /// **'{p0} kết quả chờ đồng bộ · {p1} xung đột cần xử lý'**
  String learnP0ResultsPendingSyncP1ConflictsTo(Object? p0, Object? p1);

  /// No description provided for @learnPreparingSuggestionsYouCanViewYourResults.
  ///
  /// In vi, this message translates to:
  /// **'Đang chuẩn bị gợi ý. Bạn có thể xem lại kết quả trong lúc chờ.'**
  String get learnPreparingSuggestionsYouCanViewYourResults;

  /// No description provided for @learnLearningAssistant.
  ///
  /// In vi, this message translates to:
  /// **'Trợ lý học tập'**
  String get learnLearningAssistant;

  /// No description provided for @learnCameraPermissionHasNotBeenGranted.
  ///
  /// In vi, this message translates to:
  /// **'Chưa được cấp quyền camera'**
  String get learnCameraPermissionHasNotBeenGranted;

  /// No description provided for @learnSelfPractice.
  ///
  /// In vi, this message translates to:
  /// **'Tự thực hành'**
  String get learnSelfPractice;

  /// No description provided for @learnUnderstood.
  ///
  /// In vi, this message translates to:
  /// **'Đã hiểu'**
  String get learnUnderstood;

  /// No description provided for @learnVIETNAMESEMEANING.
  ///
  /// In vi, this message translates to:
  /// **'NGHĨA TIẾNG VIỆT'**
  String get learnVIETNAMESEMEANING;

  /// No description provided for @learnUnableToSendTheReportYouCan.
  ///
  /// In vi, this message translates to:
  /// **'Chưa gửi được báo cáo. Bạn có thể thử lại.'**
  String get learnUnableToSendTheReportYouCan;

  /// No description provided for @learnYourAnswerIsCloseCheckAccentsSpelling.
  ///
  /// In vi, this message translates to:
  /// **'Câu nhập khá gần đáp án. Hãy kiểm tra dấu, chính tả và ý nghĩa trước khi tự đối chiếu.'**
  String get learnYourAnswerIsCloseCheckAccentsSpelling;

  /// No description provided for @learnPreviousWord.
  ///
  /// In vi, this message translates to:
  /// **'Từ trước'**
  String get learnPreviousWord;

  /// No description provided for @learnLessonsInThisGroup.
  ///
  /// In vi, this message translates to:
  /// **'Bài trong nhóm'**
  String get learnLessonsInThisGroup;

  /// No description provided for @learnPracticeReview.
  ///
  /// In vi, this message translates to:
  /// **'Luyện / Ôn'**
  String get learnPracticeReview;

  /// No description provided for @learnUnableToPlaySignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Không phát được video ký hiệu'**
  String get learnUnableToPlaySignVideo;

  /// No description provided for @learnWaitingForHandAndPoseLandmarks.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ điểm tay và tư thế…'**
  String get learnWaitingForHandAndPoseLandmarks;

  /// No description provided for @learnTryReloadingInAFewMinutes.
  ///
  /// In vi, this message translates to:
  /// **'Hãy thử tải lại sau ít phút.'**
  String get learnTryReloadingInAFewMinutes;

  /// No description provided for @learnLearningWordsBecomeRememberedWhenAnsweredCorrectly.
  ///
  /// In vi, this message translates to:
  /// **'Từ đang học được ghi nhớ khi trả lời đúng ngay lần đầu.'**
  String get learnLearningWordsBecomeRememberedWhenAnsweredCorrectly;

  /// No description provided for @learnQuestionP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Câu {p0} / {p1}'**
  String learnQuestionP0P1(Object? p0, Object? p1);

  /// No description provided for @learnCreateNewWord.
  ///
  /// In vi, this message translates to:
  /// **'Tạo từ mới'**
  String get learnCreateNewWord;

  /// No description provided for @learnTemporaryResultsRemainOnThisDeviceOpen.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả tạm vẫn được giữ trên máy. Mở đúng chủ đề, tải lại bản mới nhất hoặc bỏ kết quả xung đột để các lượt khác đồng bộ tiếp.'**
  String get learnTemporaryResultsRemainOnThisDeviceOpen;

  /// No description provided for @learnTopicsInProgress.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề đang học'**
  String get learnTopicsInProgress;

  /// No description provided for @learnWatchTheSampleTryToRecallThen.
  ///
  /// In vi, this message translates to:
  /// **'Xem mẫu, thử tự nhớ rồi nhập nghĩa bên dưới.'**
  String get learnWatchTheSampleTryToRecallThen;

  /// No description provided for @learnMoveToEnd.
  ///
  /// In vi, this message translates to:
  /// **'Xếp cuối lượt'**
  String get learnMoveToEnd;

  /// No description provided for @learnUnableToSaveYourCurrentInputIs.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được bài. Nội dung đang nhập vẫn được giữ.'**
  String get learnUnableToSaveYourCurrentInputIs;

  /// No description provided for @learnSaveWeeklyGoal.
  ///
  /// In vi, this message translates to:
  /// **'Lưu mục tiêu tuần'**
  String get learnSaveWeeklyGoal;

  /// No description provided for @learnLetSRelearnThisWord.
  ///
  /// In vi, this message translates to:
  /// **'Cùng học lại từ này'**
  String get learnLetSRelearnThisWord;

  /// No description provided for @learnConnectingToAI.
  ///
  /// In vi, this message translates to:
  /// **'Đang kết nối AI'**
  String get learnConnectingToAI;

  /// No description provided for @learnNoLessonsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có bài học'**
  String get learnNoLessonsYet;

  /// No description provided for @learnChooseAFamiliarTopicViewImagesAnd.
  ///
  /// In vi, this message translates to:
  /// **'Chọn một chủ đề gần gũi. Xem ảnh, video và học từng nhóm 10 từ.'**
  String get learnChooseAFamiliarTopicViewImagesAnd;

  /// No description provided for @learnYouHaveAnUnfinishedPracticeSession.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có phiên luyện tập chưa hoàn tất.'**
  String get learnYouHaveAnUnfinishedPracticeSession;

  /// No description provided for @learnAWordQualifiesWhenAllQuizzesAre.
  ///
  /// In vi, this message translates to:
  /// **'Một từ đạt điều kiện khi mọi quiz đúng lần đầu và camera bắt buộc đã đạt hoặc được miễn.'**
  String get learnAWordQualifiesWhenAllQuizzesAre;

  /// No description provided for @learnP0Lessons.
  ///
  /// In vi, this message translates to:
  /// **'{p0} bài'**
  String learnP0Lessons(Object? p0);

  /// No description provided for @learnWatchTheVideoOrImageSequenceThen.
  ///
  /// In vi, this message translates to:
  /// **'Xem video hoặc chuỗi ảnh, rồi chọn một đáp án.'**
  String get learnWatchTheVideoOrImageSequenceThen;

  /// No description provided for @learnLessonP0.
  ///
  /// In vi, this message translates to:
  /// **'Bài {p0}'**
  String learnLessonP0(Object? p0);

  /// No description provided for @learnReferenceMeaningAIDraftAwaitingEditorialReview.
  ///
  /// In vi, this message translates to:
  /// **'Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)'**
  String get learnReferenceMeaningAIDraftAwaitingEditorialReview;

  /// No description provided for @learnWatchTheSampleThenPractiseWithThe.
  ///
  /// In vi, this message translates to:
  /// **'Xem mẫu rồi thực hành bằng camera.'**
  String get learnWatchTheSampleThenPractiseWithThe;

  /// No description provided for @learnReportReceivedThankYou.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhận báo cáo. Cảm ơn bạn!'**
  String get learnReportReceivedThankYou;

  /// No description provided for @learnTryTheSignAgain.
  ///
  /// In vi, this message translates to:
  /// **'Làm lại ký hiệu'**
  String get learnTryTheSignAgain;

  /// No description provided for @learnCameraRecognizedP0.
  ///
  /// In vi, this message translates to:
  /// **'Camera nhận diện: {p0}'**
  String learnCameraRecognizedP0(Object? p0);

  /// No description provided for @learnLessonP0P1P2P3TapFor.
  ///
  /// In vi, this message translates to:
  /// **'Bài {p0}, {p1}{p2}{p3}. Chạm để xem chi tiết ký hiệu'**
  String learnLessonP0P1P2P3TapFor(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnWordsSentences.
  ///
  /// In vi, this message translates to:
  /// **'từ/câu'**
  String get learnWordsSentences;

  /// No description provided for @learnReviewResults.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả ôn tập'**
  String get learnReviewResults;

  /// No description provided for @learnLessonProgressP0OfP1.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ bài học {p0} trên {p1}'**
  String learnLessonProgressP0OfP1(Object? p0, Object? p1);

  /// No description provided for @learnManageP0PendingSync.
  ///
  /// In vi, this message translates to:
  /// **'Quản lý ({p0} chờ đồng bộ)'**
  String learnManageP0PendingSync(Object? p0);

  /// No description provided for @learnBestP0.
  ///
  /// In vi, this message translates to:
  /// **'Cao nhất {p0}%'**
  String learnBestP0(Object? p0);

  /// No description provided for @learnSending.
  ///
  /// In vi, this message translates to:
  /// **'Đang gửi…'**
  String get learnSending;

  /// No description provided for @learnCheck.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra'**
  String get learnCheck;

  /// No description provided for @learnP0GroupsP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} nhóm {p1}'**
  String learnP0GroupsP1(Object? p0, Object? p1);

  /// No description provided for @learnUnableToLoadMistakesPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được sổ lỗi. Hãy thử lại.'**
  String get learnUnableToLoadMistakesPleaseTryAgain;

  /// No description provided for @learnDiscardOnlyThePendingResultForP0.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ bỏ bản chờ của \"{p0}\" trên máy này. Tiến độ đã có trên máy chủ được giữ nguyên.'**
  String learnDiscardOnlyThePendingResultForP0(Object? p0);

  /// No description provided for @learnTheMobileDefaultIsRecallMeaningFor.
  ///
  /// In vi, this message translates to:
  /// **'Mặc định trên điện thoại là Tự nhớ nghĩa (luyện nhớ chủ động). Bạn có thể đổi sang Chọn nghĩa đúng và lựa chọn sẽ được nhớ.'**
  String get learnTheMobileDefaultIsRecallMeaningFor;

  /// No description provided for @learnMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Ý nghĩa'**
  String get learnMeaning;

  /// No description provided for @learnP0QuestionsStillNotAnsweredCorrectly.
  ///
  /// In vi, this message translates to:
  /// **'Còn {p0} câu chưa giải đúng'**
  String learnP0QuestionsStillNotAnsweredCorrectly(Object? p0);

  /// No description provided for @learnPreviousTopicP0.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề trước: {p0}'**
  String learnPreviousTopicP0(Object? p0);

  /// No description provided for @learnPassed.
  ///
  /// In vi, this message translates to:
  /// **'Đã đạt'**
  String get learnPassed;

  /// No description provided for @learnSentenceReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn tập câu'**
  String get learnSentenceReview;

  /// No description provided for @learnP0OfflineSyncConflicts.
  ///
  /// In vi, this message translates to:
  /// **'Có {p0} xung đột đồng bộ ngoại tuyến'**
  String learnP0OfflineSyncConflicts(Object? p0);

  /// No description provided for @learnLoadingQuestionVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải video câu hỏi…'**
  String get learnLoadingQuestionVideo;

  /// No description provided for @learnTopicsWithPublishedWordsWillAppearHere.
  ///
  /// In vi, this message translates to:
  /// **'Các chủ đề có từ đã xuất bản sẽ xuất hiện tại đây.'**
  String get learnTopicsWithPublishedWordsWillAppearHere;

  /// No description provided for @learnYouFoundTheMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã tìm ra nghĩa'**
  String get learnYouFoundTheMeaning;

  /// No description provided for @learnPractiseWithTheSample.
  ///
  /// In vi, this message translates to:
  /// **'Tự thực hành với mẫu'**
  String get learnPractiseWithTheSample;

  /// No description provided for @learnYourCurrentInputHasNotBeenSaved.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung đang nhập chưa được lưu. Lưu lại để ôn tiếp sau.'**
  String get learnYourCurrentInputHasNotBeenSaved;

  /// No description provided for @learnStep2ReviewDueSentencesP0.
  ///
  /// In vi, this message translates to:
  /// **'Bước 2 · Ôn câu đến hạn ({p0})'**
  String learnStep2ReviewDueSentencesP0(Object? p0);

  /// No description provided for @learnNextQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Câu tiếp'**
  String get learnNextQuestion;

  /// No description provided for @learnComponentWords.
  ///
  /// In vi, this message translates to:
  /// **' từ thành phần'**
  String get learnComponentWords;

  /// No description provided for @learnCorrectAnswer.
  ///
  /// In vi, this message translates to:
  /// **'đáp án đúng'**
  String get learnCorrectAnswer;

  /// No description provided for @learnDownloadedLearnOffline.
  ///
  /// In vi, this message translates to:
  /// **'Đã tải · Học ngoại tuyến'**
  String get learnDownloadedLearnOffline;

  /// No description provided for @learnViewStepsAsImages.
  ///
  /// In vi, this message translates to:
  /// **'Xem các bước bằng ảnh'**
  String get learnViewStepsAsImages;

  /// No description provided for @learnUnableToLoadTheWordListPlease.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được danh sách từ. Hãy thử lại.'**
  String get learnUnableToLoadTheWordListPlease;

  /// No description provided for @learnThisWordDoesNotRequireCameraPractice.
  ///
  /// In vi, this message translates to:
  /// **'Từ này không cần thực hành camera.'**
  String get learnThisWordDoesNotRequireCameraPractice;

  /// No description provided for @learnReviewP0DueSentences.
  ///
  /// In vi, this message translates to:
  /// **'Ôn {p0} câu đến hạn'**
  String learnReviewP0DueSentences(Object? p0);

  /// No description provided for @learnLoadWeeklyGoal.
  ///
  /// In vi, this message translates to:
  /// **'Tải mục tiêu tuần'**
  String get learnLoadWeeklyGoal;

  /// No description provided for @learnTodaySReviewP0P1P2Attempts.
  ///
  /// In vi, this message translates to:
  /// **'Ôn hôm nay: {p0}/{p1} · Còn {p2} lượt'**
  String learnTodaySReviewP0P1P2Attempts(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnSaveExit.
  ///
  /// In vi, this message translates to:
  /// **'Lưu & thoát'**
  String get learnSaveExit;

  /// No description provided for @learnThereAreP0SentencesDueEachBatch.
  ///
  /// In vi, this message translates to:
  /// **'Hiện có {p0} câu đến hạn. Mỗi đợt tối đa {p1} câu; mục tiêu ngày là mục tiêu mềm, bạn có thể tiếp tục ôn câu ở đợt sau.'**
  String learnThereAreP0SentencesDueEachBatch(Object? p0, Object? p1);

  /// No description provided for @learnNextLesson.
  ///
  /// In vi, this message translates to:
  /// **'Bài tiếp theo'**
  String get learnNextLesson;

  /// No description provided for @learnOpenATopicInExploreAndTap.
  ///
  /// In vi, this message translates to:
  /// **'Mở một chủ đề trong Khám phá rồi bấm \"Tải học ngoại tuyến\" hoặc biểu tượng tải xuống ở góc trên.'**
  String get learnOpenATopicInExploreAndTap;

  /// No description provided for @learnNotCorrectYetObserveTheSignAnd.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đúng. Hãy quan sát ký hiệu và thử lại.'**
  String get learnNotCorrectYetObserveTheSignAnd;

  /// No description provided for @learnTheContentVersionChanged.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung đã đổi phiên bản.'**
  String get learnTheContentVersionChanged;

  /// No description provided for @learnExploreDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá từ điển'**
  String get learnExploreDictionary;

  /// No description provided for @learnP0FrequentlyMissedWordsArePrioritisedFor.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ hay sai được ưu tiên ôn trước'**
  String learnP0FrequentlyMissedWordsArePrioritisedFor(Object? p0);

  /// No description provided for @learnAfterSubmittingACameraQuizWordsThat.
  ///
  /// In vi, this message translates to:
  /// **'Sau khi nộp quiz camera, các từ từng nhận diện chưa khớp sẽ xuất hiện ở đây.'**
  String get learnAfterSubmittingACameraQuizWordsThat;

  /// No description provided for @learnNoRecordsFound.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tìm thấy bản ghi'**
  String get learnNoRecordsFound;

  /// No description provided for @learnCameraPractice.
  ///
  /// In vi, this message translates to:
  /// **'Thực hành camera'**
  String get learnCameraPractice;

  /// No description provided for @learnNotStarted.
  ///
  /// In vi, this message translates to:
  /// **'Chưa bắt đầu'**
  String get learnNotStarted;

  /// No description provided for @learnChooseATopicInExploreAndTap.
  ///
  /// In vi, this message translates to:
  /// **'Chọn một chủ đề trong Khám phá và bấm Bắt đầu học.'**
  String get learnChooseATopicInExploreAndTap;

  /// No description provided for @learnPositionP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Vị trí {p0}: {p1}'**
  String learnPositionP0P1(Object? p0, Object? p1);

  /// No description provided for @learnResendCameraResult.
  ///
  /// In vi, this message translates to:
  /// **'Gửi lại kết quả camera'**
  String get learnResendCameraResult;

  /// No description provided for @learnUnableToOpenReviewPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được bài ôn tập. Hãy thử lại.'**
  String get learnUnableToOpenReviewPleaseTryAgain;

  /// No description provided for @learnBackToDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Về trang Từ điển'**
  String get learnBackToDictionary;

  /// No description provided for @learnP0P1Words.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} từ'**
  String learnP0P1Words(Object? p0, Object? p1);

  /// No description provided for @learnReorder.
  ///
  /// In vi, this message translates to:
  /// **'Xếp lại'**
  String get learnReorder;

  /// No description provided for @learnQuestionStepP0.
  ///
  /// In vi, this message translates to:
  /// **'câu hỏi, bước {p0}'**
  String learnQuestionStepP0(Object? p0);

  /// No description provided for @learnYouViewedAllLessonsInThisTopic.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã xem hết các bài trong chủ đề.'**
  String get learnYouViewedAllLessonsInThisTopic;

  /// No description provided for @learnPleaseWait.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng chờ…'**
  String get learnPleaseWait;

  /// No description provided for @learnLoadingVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải video...'**
  String get learnLoadingVideo;

  /// No description provided for @learnP0.
  ///
  /// In vi, this message translates to:
  /// **'{p0}'**
  String learnP0(Object? p0);

  /// No description provided for @learnDateP0StudiedP1WordsReviewedP2.
  ///
  /// In vi, this message translates to:
  /// **'Ngày {p0}: học {p1} từ · ôn {p2} từ/câu'**
  String learnDateP0StudiedP1WordsReviewedP2(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnLoadNextSentenceBatch.
  ///
  /// In vi, this message translates to:
  /// **'Tải đợt câu tiếp theo'**
  String get learnLoadNextSentenceBatch;

  /// No description provided for @learnPreviousPage.
  ///
  /// In vi, this message translates to:
  /// **'Trang trước'**
  String get learnPreviousPage;

  /// No description provided for @learnWatchTheDirectionOfMovementAgainAt.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại hướng di chuyển ở tốc độ 0,5×.'**
  String get learnWatchTheDirectionOfMovementAgainAt;

  /// No description provided for @learnWordSelfCheckResult.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả tự kiểm tra từ'**
  String get learnWordSelfCheckResult;

  /// No description provided for @learnWordsAppearHereAutomaticallyAFewDays.
  ///
  /// In vi, this message translates to:
  /// **'Các từ sẽ tự động xuất hiện ở đây sau vài ngày kể từ khi bạn đạt “Đã nhớ”. Hãy học ký hiệu và trả lời đúng ngay lần đầu trong phần luyện tập để bắt đầu lịch ôn tập.'**
  String get learnWordsAppearHereAutomaticallyAFewDays;

  /// No description provided for @learnFilteringPageP0P1ChangePageTo.
  ///
  /// In vi, this message translates to:
  /// **'Đang lọc trên trang {p0}/{p1}. Chuyển trang để tìm thêm.'**
  String learnFilteringPageP0P1ChangePageTo(Object? p0, Object? p1);

  /// No description provided for @learnEnterAWholeNumberFrom1To.
  ///
  /// In vi, this message translates to:
  /// **'Nhập số nguyên từ 1 đến {p0}.'**
  String learnEnterAWholeNumberFrom1To(Object? p0);

  /// No description provided for @learnRemembered.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ'**
  String get learnRemembered;

  /// No description provided for @learnGoalVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu'**
  String get learnGoalVietnamese;

  /// No description provided for @learnSelectedP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Đã chọn {p0}/{p1}'**
  String learnSelectedP0P1(Object? p0, Object? p1);

  /// No description provided for @learnPublicDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Từ điển công khai'**
  String get learnPublicDictionary;

  /// No description provided for @learnWatchVideoAndChooseAnAnswer.
  ///
  /// In vi, this message translates to:
  /// **'Xem video và chọn đáp án'**
  String get learnWatchVideoAndChooseAnAnswer;

  /// No description provided for @learn075.
  ///
  /// In vi, this message translates to:
  /// **'0.75×'**
  String get learn075;

  /// No description provided for @learnStepP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Bước {p0}/{p1}'**
  String learnStepP0P1(Object? p0, Object? p1);

  /// No description provided for @learnProgressWasNotUpdated.
  ///
  /// In vi, this message translates to:
  /// **'Không cập nhật tiến độ.'**
  String get learnProgressWasNotUpdated;

  /// No description provided for @learnAIDidNotReturnACameraResult.
  ///
  /// In vi, this message translates to:
  /// **'AI chưa trả kết quả từ camera trong 15 giây. Hãy thử kết nối lại.'**
  String get learnAIDidNotReturnACameraResult;

  /// No description provided for @learnTheHandsRequiredByTheSampleWere.
  ///
  /// In vi, this message translates to:
  /// **'Mẫu cần tay chưa được nhận diện đủ - giữ các tay như mẫu trong khung suốt động tác.'**
  String get learnTheHandsRequiredByTheSampleWere;

  /// No description provided for @learnNewWordsDay.
  ///
  /// In vi, this message translates to:
  /// **'Từ mới/ngày'**
  String get learnNewWordsDay;

  /// No description provided for @learnRecognizedP0YouCanSaveTheResult.
  ///
  /// In vi, this message translates to:
  /// **'Đã ghi nhận: {p0}. Bạn có thể lưu kết quả.'**
  String learnRecognizedP0YouCanSaveTheResult(Object? p0);

  /// No description provided for @learn05.
  ///
  /// In vi, this message translates to:
  /// **'0,5×'**
  String get learn05;

  /// No description provided for @learnViewEachStep.
  ///
  /// In vi, this message translates to:
  /// **'Xem từng bước'**
  String get learnViewEachStep;

  /// No description provided for @learnUnableToLoadTheLearningAssistantPlease.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được trợ lý học tập. Hãy thử lại.'**
  String get learnUnableToLoadTheLearningAssistantPlease;

  /// No description provided for @learnFirstAttemptDidNotPass.
  ///
  /// In vi, this message translates to:
  /// **'Lần thử đầu chưa đạt'**
  String get learnFirstAttemptDidNotPass;

  /// No description provided for @learnArrangeTheSignsInTheCorrectOrder.
  ///
  /// In vi, this message translates to:
  /// **'Sắp xếp các ký hiệu theo đúng thứ tự'**
  String get learnArrangeTheSignsInTheCorrectOrder;

  /// No description provided for @learn28Seconds.
  ///
  /// In vi, this message translates to:
  /// **'2–8 giây'**
  String get learn28Seconds;

  /// No description provided for @learnEachCorrectlyRecognizedSignEarns10Points.
  ///
  /// In vi, this message translates to:
  /// **'Từng ký hiệu camera nhận diện đúng được tính 10 điểm và chuyển sang Đã nhớ. Các từ chưa khớp vẫn ở mục Cần ôn.'**
  String get learnEachCorrectlyRecognizedSignEarns10Points;

  /// No description provided for @learnSubmitReview.
  ///
  /// In vi, this message translates to:
  /// **'Nộp bài ôn tập?'**
  String get learnSubmitReview;

  /// No description provided for @learnAIIsWritingFeedbackScoresAndAnswers.
  ///
  /// In vi, this message translates to:
  /// **'AI đang viết nhận xét. Điểm và đáp án đã được lưu; bạn có thể xem lại trong lúc chờ.'**
  String get learnAIIsWritingFeedbackScoresAndAnswers;

  /// No description provided for @learnReviewGoalComplete.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành mục tiêu ôn'**
  String get learnReviewGoalComplete;

  /// No description provided for @learnAIAssistantSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý từ trợ lý AI'**
  String get learnAIAssistantSuggestions;

  /// No description provided for @learnUnderstoodP0P1SentencesUnlockedP2P3.
  ///
  /// In vi, this message translates to:
  /// **'Đã hiểu {p0}/{p1} câu · Mở khóa {p2}/{p3}'**
  String learnUnderstoodP0P1SentencesUnlockedP2P3(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnRemovedP0FromTheSequence.
  ///
  /// In vi, this message translates to:
  /// **'Đã bỏ “{p0}” khỏi thứ tự.'**
  String learnRemovedP0FromTheSequence(Object? p0);

  /// No description provided for @learnSyncP0.
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ: {p0}'**
  String learnSyncP0(Object? p0);

  /// No description provided for @learnReviewSign.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại ký hiệu'**
  String get learnReviewSign;

  /// No description provided for @learnVideoIsProcessedOnlyOnYourDevice.
  ///
  /// In vi, this message translates to:
  /// **'Video chỉ xử lý trên máy bạn'**
  String get learnVideoIsProcessedOnlyOnYourDevice;

  /// No description provided for @learnEdit.
  ///
  /// In vi, this message translates to:
  /// **'Chỉnh sửa'**
  String get learnEdit;

  /// No description provided for @learnNeedsReview.
  ///
  /// In vi, this message translates to:
  /// **'Cần ôn'**
  String get learnNeedsReview;

  /// No description provided for @learnUnableToLoadStatisticsPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được thống kê. Hãy thử lại.'**
  String get learnUnableToLoadStatisticsPleaseTryAgain;

  /// No description provided for @learnStay.
  ///
  /// In vi, this message translates to:
  /// **'Ở lại'**
  String get learnStay;

  /// No description provided for @learnSearchWordsInTopic.
  ///
  /// In vi, this message translates to:
  /// **'Tìm kiếm từ trong chủ đề'**
  String get learnSearchWordsInTopic;

  /// No description provided for @learnViewSampleAndMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Xem mẫu và ý nghĩa'**
  String get learnViewSampleAndMeaning;

  /// No description provided for @learnRecalledCorrectly.
  ///
  /// In vi, this message translates to:
  /// **'Tự nhớ đúng'**
  String get learnRecalledCorrectly;

  /// No description provided for @learnTheOfflineSessionClosedBecauseTheAccount.
  ///
  /// In vi, this message translates to:
  /// **'Phiên học ngoại tuyến đã đóng vì tài khoản hoặc bản tải thay đổi.'**
  String get learnTheOfflineSessionClosedBecauseTheAccount;

  /// No description provided for @learnP0StudiedP1ReviewedP2.
  ///
  /// In vi, this message translates to:
  /// **'{p0}: học {p1}, ôn {p2}'**
  String learnP0StudiedP1ReviewedP2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnSyncConflictP0.
  ///
  /// In vi, this message translates to:
  /// **'Xung đột đồng bộ · {p0}'**
  String learnSyncConflictP0(Object? p0);

  /// No description provided for @learnSentencesDue.
  ///
  /// In vi, this message translates to:
  /// **'Câu đến hạn'**
  String get learnSentencesDue;

  /// No description provided for @learnExitWithoutSaving.
  ///
  /// In vi, this message translates to:
  /// **'Thoát không lưu'**
  String get learnExitWithoutSaving;

  /// No description provided for @learnTheSentenceOrTopicWasArchivedOr.
  ///
  /// In vi, this message translates to:
  /// **'Câu hoặc chủ đề đã được lưu trữ hoặc ngừng xuất bản.'**
  String get learnTheSentenceOrTopicWasArchivedOr;

  /// No description provided for @learnCorrectInThisSession.
  ///
  /// In vi, this message translates to:
  /// **'Đúng trong phiên'**
  String get learnCorrectInThisSession;

  /// No description provided for @learnReviewNextSentenceBatchP0SentencesLeft.
  ///
  /// In vi, this message translates to:
  /// **'Ôn đợt câu tiếp theo (còn {p0} câu)'**
  String learnReviewNextSentenceBatchP0SentencesLeft(Object? p0);

  /// No description provided for @learnExampleVietnameseP0.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: {p0}'**
  String learnExampleVietnameseP0(Object? p0);

  /// No description provided for @learnPractiseCameraAgain.
  ///
  /// In vi, this message translates to:
  /// **'Luyện lại camera'**
  String get learnPractiseCameraAgain;

  /// No description provided for @learnDeleteDownload.
  ///
  /// In vi, this message translates to:
  /// **'Xóa bản tải xuống?'**
  String get learnDeleteDownload;

  /// No description provided for @learnAutomaticReviewReminders.
  ///
  /// In vi, this message translates to:
  /// **'Tự động nhắc ôn'**
  String get learnAutomaticReviewReminders;

  /// No description provided for @learnPreviousLessonGroup.
  ///
  /// In vi, this message translates to:
  /// **'Nhóm bài trước'**
  String get learnPreviousLessonGroup;

  /// No description provided for @learnMatchedSignP0.
  ///
  /// In vi, this message translates to:
  /// **'Đúng ký hiệu “{p0}”'**
  String learnMatchedSignP0(Object? p0);

  /// No description provided for @learnP0WordsP1Unresolved.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ · {p1} chưa khắc phục'**
  String learnP0WordsP1Unresolved(Object? p0, Object? p1);

  /// No description provided for @learnGoToNextSentence.
  ///
  /// In vi, this message translates to:
  /// **'Sang câu tiếp theo'**
  String get learnGoToNextSentence;

  /// No description provided for @learnP0SentencesToReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} câu cần ôn'**
  String learnP0SentencesToReview(Object? p0);

  /// No description provided for @learnUnderstandMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Hiểu nghĩa'**
  String get learnUnderstandMeaning;

  /// No description provided for @learnPractice.
  ///
  /// In vi, this message translates to:
  /// **'Luyện tập'**
  String get learnPractice;

  /// No description provided for @learnOfflineDownloadedCopy.
  ///
  /// In vi, this message translates to:
  /// **'Ngoại tuyến · bản tải xuống'**
  String get learnOfflineDownloadedCopy;

  /// No description provided for @learnThisIsASelfAssessmentTheWord.
  ///
  /// In vi, this message translates to:
  /// **'Phần này là tự đánh giá. Từ vẫn ở Cần ôn cho đến khi bạn tự nhớ lại.'**
  String get learnThisIsASelfAssessmentTheWord;

  /// No description provided for @learnGetReadyP0.
  ///
  /// In vi, this message translates to:
  /// **'Chuẩn bị: {p0}'**
  String learnGetReadyP0(Object? p0);

  /// No description provided for @learnMistakesNotebook.
  ///
  /// In vi, this message translates to:
  /// **'Sổ lỗi'**
  String get learnMistakesNotebook;

  /// No description provided for @learnInvalidSentenceLessonLink.
  ///
  /// In vi, this message translates to:
  /// **'Đường dẫn bài học câu không hợp lệ.'**
  String get learnInvalidSentenceLessonLink;

  /// No description provided for @learnReloadingSignerSVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lại video người ký...'**
  String get learnReloadingSignerSVideo;

  /// No description provided for @learnStartCountdown321.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu · đếm ngược 3–2–1'**
  String get learnStartCountdown321;

  /// No description provided for @learnBestScoreP0OutOf100.
  ///
  /// In vi, this message translates to:
  /// **'Điểm cao nhất {p0} trên 100.'**
  String learnBestScoreP0OutOf100(Object? p0);

  /// No description provided for @learnSuggestedFirstLesson.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý bài học đầu tiên'**
  String get learnSuggestedFirstLesson;

  /// No description provided for @learnReadyToStudyDownloadedWordCardsOffline.
  ///
  /// In vi, this message translates to:
  /// **'Sẵn sàng học thẻ từ khi mất mạng'**
  String get learnReadyToStudyDownloadedWordCardsOffline;

  /// No description provided for @learnTodaySPlanReviewP0DueWords.
  ///
  /// In vi, this message translates to:
  /// **'Lộ trình hôm nay: Ôn {p0} từ đến hạn'**
  String learnTodaySPlanReviewP0DueWords(Object? p0);

  /// No description provided for @learnUnableToGetAHintYouCan.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lấy được gợi ý. Bạn có thể thử lại.'**
  String get learnUnableToGetAHintYouCan;

  /// No description provided for @learnOpenSettings.
  ///
  /// In vi, this message translates to:
  /// **'Mở Cài đặt'**
  String get learnOpenSettings;

  /// No description provided for @learnUnableToSaveYourChoiceTheAnswer.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được lựa chọn. Đáp án vẫn được giữ trên màn hình; hãy thử lại.'**
  String get learnUnableToSaveYourChoiceTheAnswer;

  /// No description provided for @learnReadyForEndOfGroupPracticeTo.
  ///
  /// In vi, this message translates to:
  /// **'Đã sẵn sàng luyện tập cuối nhóm để ghi nhớ từ.'**
  String get learnReadyForEndOfGroupPracticeTo;

  /// No description provided for @learnCreateNewSession.
  ///
  /// In vi, this message translates to:
  /// **'Tạo phiên mới'**
  String get learnCreateNewSession;

  /// No description provided for @learnSourceNotesVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Nguồn & ghi chú'**
  String get learnSourceNotesVietnamese;

  /// No description provided for @learnSavingResult.
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu kết quả…'**
  String get learnSavingResult;

  /// No description provided for @learnYourCamera.
  ///
  /// In vi, this message translates to:
  /// **'Camera của bạn'**
  String get learnYourCamera;

  /// No description provided for @learnBackToDictionaryTopics.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại danh sách chủ đề Từ điển'**
  String get learnBackToDictionaryTopics;

  /// No description provided for @learnNoSentenceLessonDataYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có dữ liệu bài học câu'**
  String get learnNoSentenceLessonDataYet;

  /// No description provided for @learnCheckMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra nghĩa'**
  String get learnCheckMeaning;

  /// No description provided for @learnArrangedP0P1Cards.
  ///
  /// In vi, this message translates to:
  /// **'Đã xếp {p0}/{p1} thẻ'**
  String learnArrangedP0P1Cards(Object? p0, Object? p1);

  /// No description provided for @learnSignTopic.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề ký hiệu'**
  String get learnSignTopic;

  /// No description provided for @learnThisTopicHasAnUnfinishedRecallReview.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề có bài tự nhớ nghĩa đang làm. Hãy hoàn tất bài đó để bắt đầu bài chọn đáp án.'**
  String get learnThisTopicHasAnUnfinishedRecallReview;

  /// No description provided for @learnP0StepP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0}, bước {p1}'**
  String learnP0StepP1(Object? p0, Object? p1);

  /// No description provided for @learnRecognitionMatchedTheTargetWord.
  ///
  /// In vi, this message translates to:
  /// **'Nhận diện khớp từ mục tiêu'**
  String get learnRecognitionMatchedTheTargetWord;

  /// No description provided for @learnCancelAndTurnOffCamera.
  ///
  /// In vi, this message translates to:
  /// **'Hủy và tắt camera'**
  String get learnCancelAndTurnOffCamera;

  /// No description provided for @learnProcessingP0FramesSecondP1Mode.
  ///
  /// In vi, this message translates to:
  /// **'Máy xử lý ~{p0} khung/giây · chế độ {p1}.'**
  String learnProcessingP0FramesSecondP1Mode(Object? p0, Object? p1);

  /// No description provided for @learnRecalledWithAHintReviewAgain.
  ///
  /// In vi, this message translates to:
  /// **'Nhớ với gợi ý · sẽ ôn lại'**
  String get learnRecalledWithAHintReviewAgain;

  /// No description provided for @learnResultsAreStillSavedLocallyReconnectIf.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả vẫn được giữ trên máy. Hãy kết nối lại; nếu chính sách đã đổi, tải lại chủ đề trước khi tiếp tục.'**
  String get learnResultsAreStillSavedLocallyReconnectIf;

  /// No description provided for @learnP0WordsStillNeedReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ vẫn Cần ôn.'**
  String learnP0WordsStillNeedReview(Object? p0);

  /// No description provided for @learnKeepBothHandsInTheFrame.
  ///
  /// In vi, this message translates to:
  /// **'Đưa hai tay vào khung hình.'**
  String get learnKeepBothHandsInTheFrame;

  /// No description provided for @learnKeepYourShouldersAndUpperBodyIn.
  ///
  /// In vi, this message translates to:
  /// **'Giữ vai và thân trên trong khung.'**
  String get learnKeepYourShouldersAndUpperBodyIn;

  /// No description provided for @learnUnableToOpenTheOnlineTopicCheck.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được chủ đề trực tuyến. Hãy kiểm tra mạng rồi thử lại.'**
  String get learnUnableToOpenTheOnlineTopicCheck;

  /// No description provided for @learnDiscardConflictingResult.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ kết quả xung đột'**
  String get learnDiscardConflictingResult;

  /// No description provided for @learnYouAreActingALittleQuicklyWait.
  ///
  /// In vi, this message translates to:
  /// **'Bạn thao tác hơi nhanh. Hãy chờ một chút rồi thử lại.'**
  String get learnYouAreActingALittleQuicklyWait;

  /// No description provided for @learnSubmit.
  ///
  /// In vi, this message translates to:
  /// **'Nộp bài'**
  String get learnSubmit;

  /// No description provided for @learnP0Signs.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ký hiệu'**
  String learnP0Signs(Object? p0);

  /// No description provided for @learnCompleteP0.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành ({p0})'**
  String learnCompleteP0(Object? p0);

  /// No description provided for @learnDateP0.
  ///
  /// In vi, this message translates to:
  /// **'Ngày {p0}'**
  String learnDateP0(Object? p0);

  /// No description provided for @learnNormalSpeed.
  ///
  /// In vi, this message translates to:
  /// **'Tốc độ bình thường'**
  String get learnNormalSpeed;

  /// No description provided for @learnUnableToDecodeTheSignVideoTap.
  ///
  /// In vi, this message translates to:
  /// **'Không giải mã được video ký hiệu. Hãy bấm “Thử tải lại” hoặc xem chuỗi ảnh bên dưới.'**
  String get learnUnableToDecodeTheSignVideoTap;

  /// No description provided for @learnReload.
  ///
  /// In vi, this message translates to:
  /// **'Thử tải lại'**
  String get learnReload;

  /// No description provided for @learnSavedStatus.
  ///
  /// In vi, this message translates to:
  /// **'Trạng thái đã lưu'**
  String get learnSavedStatus;

  /// No description provided for @learnTodaySReviewDueSentenceQueue.
  ///
  /// In vi, this message translates to:
  /// **'Ôn hôm nay · Hàng đợi câu đến hạn'**
  String get learnTodaySReviewDueSentenceQueue;

  /// No description provided for @learnRetryThisQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Thử lại câu này'**
  String get learnRetryThisQuestion;

  /// No description provided for @learnStatusP0.
  ///
  /// In vi, this message translates to:
  /// **'Trạng thái: {p0}'**
  String learnStatusP0(Object? p0);

  /// No description provided for @learnResolved.
  ///
  /// In vi, this message translates to:
  /// **'Đã khắc phục'**
  String get learnResolved;

  /// No description provided for @learnCancelDownloadKeepForLater.
  ///
  /// In vi, this message translates to:
  /// **'Hủy tải · giữ để tiếp tục'**
  String get learnCancelDownloadKeepForLater;

  /// No description provided for @learnWordSentenceReviewsPerDay.
  ///
  /// In vi, this message translates to:
  /// **'Lượt ôn từ/câu mỗi ngày'**
  String get learnWordSentenceReviewsPerDay;

  /// No description provided for @learn1.
  ///
  /// In vi, this message translates to:
  /// **'1×'**
  String get learn1;

  /// No description provided for @learnRecognitionServiceConnectionLost.
  ///
  /// In vi, this message translates to:
  /// **'Mất kết nối dịch vụ nhận diện.'**
  String get learnRecognitionServiceConnectionLost;

  /// No description provided for @learnClearFilters.
  ///
  /// In vi, this message translates to:
  /// **'Xóa bộ lọc'**
  String get learnClearFilters;

  /// No description provided for @learnAll.
  ///
  /// In vi, this message translates to:
  /// **'Tất cả'**
  String get learnAll;

  /// No description provided for @learnHistoryForThisWord.
  ///
  /// In vi, this message translates to:
  /// **'Lịch sử từ này'**
  String get learnHistoryForThisWord;

  /// No description provided for @learnSentenceLessonsAppearOnceARealSigner.
  ///
  /// In vi, this message translates to:
  /// **'Các bài học câu chỉ xuất hiện khi đã có video người ký thật và được duyệt đầy đủ. Hãy tiếp tục học và ôn các từ trong chủ đề này trước nhé.'**
  String get learnSentenceLessonsAppearOnceARealSigner;

  /// No description provided for @learnPreparingYourLearningPlan.
  ///
  /// In vi, this message translates to:
  /// **'Đang chuẩn bị kế hoạch học…'**
  String get learnPreparingYourLearningPlan;

  /// No description provided for @learnP0WordsDueWithinTodaySGoal.
  ///
  /// In vi, this message translates to:
  /// **'Còn {p0} từ đến hạn trong mục tiêu hôm nay.'**
  String learnP0WordsDueWithinTodaySGoal(Object? p0);

  /// No description provided for @learnNewWords.
  ///
  /// In vi, this message translates to:
  /// **'từ mới'**
  String get learnNewWords;

  /// No description provided for @learnP0SignP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ký hiệu {p1}'**
  String learnP0SignP1(Object? p0, Object? p1);

  /// No description provided for @learnShowMeaningToSelfCheck.
  ///
  /// In vi, this message translates to:
  /// **'Hiện nghĩa để tự kiểm tra'**
  String get learnShowMeaningToSelfCheck;

  /// No description provided for @learnSignUnderReview.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu đang ôn'**
  String get learnSignUnderReview;

  /// No description provided for @learnWords.
  ///
  /// In vi, this message translates to:
  /// **'từ'**
  String get learnWords;

  /// No description provided for @learnThisQuizHasNoQuestionsReturnTo.
  ///
  /// In vi, this message translates to:
  /// **'Bài này chưa có câu hỏi. Hãy về chủ đề để tạo lại bài.'**
  String get learnThisQuizHasNoQuestionsReturnTo;

  /// No description provided for @learnViewWordList.
  ///
  /// In vi, this message translates to:
  /// **'Xem danh sách từ'**
  String get learnViewWordList;

  /// No description provided for @learnIncorrectP0P1Attempts.
  ///
  /// In vi, this message translates to:
  /// **'Sai {p0}/{p1} lượt'**
  String learnIncorrectP0P1Attempts(Object? p0, Object? p1);

  /// No description provided for @learnChooseASelfAssessmentInTheResult.
  ///
  /// In vi, this message translates to:
  /// **'Chọn một cách tự đối chiếu trong thẻ kết quả để mở “Từ tiếp”.'**
  String get learnChooseASelfAssessmentInTheResult;

  /// No description provided for @learnTheRecognitionServiceEncounteredAnError.
  ///
  /// In vi, this message translates to:
  /// **'Dịch vụ nhận diện gặp lỗi.'**
  String get learnTheRecognitionServiceEncounteredAnError;

  /// No description provided for @learnFramesInSequence.
  ///
  /// In vi, this message translates to:
  /// **'Khung hình theo thứ tự'**
  String get learnFramesInSequence;

  /// No description provided for @learnNoSampleImagesOrVideoAreAvailable.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có ảnh/video mẫu để xem cho từ này.'**
  String get learnNoSampleImagesOrVideoAreAvailable;

  /// No description provided for @learnFollowTheSampleOnceOrTwiceThen.
  ///
  /// In vi, this message translates to:
  /// **'• Tập làm theo 1–2 lần rồi nhấn xác nhận để sang bước thực hành camera.'**
  String get learnFollowTheSampleOnceOrTwiceThen;

  /// No description provided for @learnCreateNewQuestionAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Tạo lượt câu hỏi mới'**
  String get learnCreateNewQuestionAttempt;

  /// No description provided for @learnNoMatchingTopicsFound.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tìm thấy chủ đề phù hợp'**
  String get learnNoMatchingTopicsFound;

  /// No description provided for @learnThisWordingIsNotInTheAnswer.
  ///
  /// In vi, this message translates to:
  /// **'Cách diễn đạt này chưa có trong đáp án. Bạn có thể tự đối chiếu ý nghĩa bên dưới.'**
  String get learnThisWordingIsNotInTheAnswer;

  /// No description provided for @learnViewAllWords.
  ///
  /// In vi, this message translates to:
  /// **'Xem tất cả từ'**
  String get learnViewAllWords;

  /// No description provided for @learnRecordingYourSignCompleteTheMovementThen.
  ///
  /// In vi, this message translates to:
  /// **'Đang thu ký hiệu. Làm đủ động tác rồi hạ tay.'**
  String get learnRecordingYourSignCompleteTheMovementThen;

  /// No description provided for @learnTodaySProgressP0P1P2Attempts.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ hôm nay: {p0}/{p1} · Còn {p2} lượt'**
  String learnTodaySProgressP0P1P2Attempts(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnFormat.
  ///
  /// In vi, this message translates to:
  /// **'Hình thức'**
  String get learnFormat;

  /// No description provided for @learnNoDownloadedTopicsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có chủ đề đã tải'**
  String get learnNoDownloadedTopicsYet;

  /// No description provided for @learnFilterPageP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Lọc nhanh trên trang {p0}/{p1}...'**
  String learnFilterPageP0P1(Object? p0, Object? p1);

  /// No description provided for @learnSomeChoicesAreNotSavedSavedReviews.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có lựa chọn chưa được lưu. Bài đã lưu có thể tiếp tục khi mở lại.'**
  String get learnSomeChoicesAreNotSavedSavedReviews;

  /// No description provided for @learnGettingHint.
  ///
  /// In vi, this message translates to:
  /// **'Đang lấy gợi ý…'**
  String get learnGettingHint;

  /// No description provided for @learnUnableToCompleteCameraPractice.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thực hiện được lượt camera'**
  String get learnUnableToCompleteCameraPractice;

  /// No description provided for @learnSearchSignsInTopic.
  ///
  /// In vi, this message translates to:
  /// **'Tìm ký hiệu trong chủ đề...'**
  String get learnSearchSignsInTopic;

  /// No description provided for @learnP0StudiedP1WordsReviewedP2Words.
  ///
  /// In vi, this message translates to:
  /// **'{p0}: học {p1} từ, ôn {p2} từ/câu'**
  String learnP0StudiedP1WordsReviewedP2Words(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnLiveHandAndPoseLandmarksPreviewImages.
  ///
  /// In vi, this message translates to:
  /// **'Xem trước điểm tay và tư thế trực tiếp, không lưu hình ảnh'**
  String get learnLiveHandAndPoseLandmarksPreviewImages;

  /// No description provided for @learnDiscardTheConflictingResult.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ kết quả đang xung đột?'**
  String get learnDiscardTheConflictingResult;

  /// No description provided for @learnSyncConflictOpenRecovery.
  ///
  /// In vi, this message translates to:
  /// **'Có xung đột đồng bộ · Mở xử lý'**
  String get learnSyncConflictOpenRecovery;

  /// No description provided for @learnCORRECTVIETNAMESEMEANING.
  ///
  /// In vi, this message translates to:
  /// **'NGHĨA ĐÚNG'**
  String get learnCORRECTVIETNAMESEMEANING;

  /// No description provided for @learnYouReachedTodaySReviewGoal.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã đạt mục tiêu ôn hôm nay!'**
  String get learnYouReachedTodaySReviewGoal;

  /// No description provided for @learnTopicP0.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề #{p0}'**
  String learnTopicP0(Object? p0);

  /// No description provided for @learnPractiseThisWordWithTheCameraTo.
  ///
  /// In vi, this message translates to:
  /// **'Thực hành camera từ này để cập nhật tiến độ'**
  String get learnPractiseThisWordWithTheCameraTo;

  /// No description provided for @learnReturnToTopic.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại chủ đề'**
  String get learnReturnToTopic;

  /// No description provided for @learnReviewDueSentencesP0.
  ///
  /// In vi, this message translates to:
  /// **'Ôn câu đến hạn ({p0})'**
  String learnReviewDueSentencesP0(Object? p0);

  /// No description provided for @learnINeedMoreReview.
  ///
  /// In vi, this message translates to:
  /// **'Tôi cần ôn thêm'**
  String get learnINeedMoreReview;

  /// No description provided for @learnSourceAI.
  ///
  /// In vi, this message translates to:
  /// **'Nguồn: AI'**
  String get learnSourceAI;

  /// No description provided for @learnReviewSample.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại mẫu'**
  String get learnReviewSample;

  /// No description provided for @learnTheDownloadHasMissingOrDamagedFiles.
  ///
  /// In vi, this message translates to:
  /// **'Bản tải có tệp thiếu hoặc hỏng. Hãy tải lại chủ đề.'**
  String get learnTheDownloadHasMissingOrDamagedFiles;

  /// No description provided for @learnUnableToReloadTheTopicCheckYour.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải lại được chủ đề. Hãy kiểm tra kết nối mạng.'**
  String get learnUnableToReloadTheTopicCheckYour;

  /// No description provided for @learnDownloadResumeUpdate.
  ///
  /// In vi, this message translates to:
  /// **'Tải / Tiếp tục / Cập nhật'**
  String get learnDownloadResumeUpdate;

  /// No description provided for @learnReloadingSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lại video ký hiệu...'**
  String get learnReloadingSignVideo;

  /// No description provided for @learnSelectSignCardsBelowToBuildThe.
  ///
  /// In vi, this message translates to:
  /// **'Chọn các thẻ ký hiệu bên dưới để xếp thành câu hoàn chỉnh. Dùng nút mũi tên lên/xuống để đổi thứ tự.'**
  String get learnSelectSignCardsBelowToBuildThe;

  /// No description provided for @learnRememberedP0P1WordsP2P3.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ {p0}/{p1} từ ({p2}%){p3}'**
  String learnRememberedP0P1WordsP2P3(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnOnlineCopyOnThisDevice.
  ///
  /// In vi, this message translates to:
  /// **'Trực tuyến · Bản tải trên thiết bị'**
  String get learnOnlineCopyOnThisDevice;

  /// No description provided for @learnFinishReview.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn tất lượt ôn'**
  String get learnFinishReview;

  /// No description provided for @learnOptionsForWordP0.
  ///
  /// In vi, this message translates to:
  /// **'Tùy chọn từ {p0}'**
  String learnOptionsForWordP0(Object? p0);

  /// No description provided for @learnDuration.
  ///
  /// In vi, this message translates to:
  /// **'Thời lượng'**
  String get learnDuration;

  /// No description provided for @learnOpenTopic.
  ///
  /// In vi, this message translates to:
  /// **'Mở chủ đề'**
  String get learnOpenTopic;

  /// No description provided for @learnP0WordsP1LearnersEnrolled.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ · {p1} người đã tham gia'**
  String learnP0WordsP1LearnersEnrolled(Object? p0, Object? p1);

  /// No description provided for @learnStorageP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Dung lượng: {p0} / {p1}'**
  String learnStorageP0P1(Object? p0, Object? p1);

  /// No description provided for @learnNextP0SentencesDueP1P2.
  ///
  /// In vi, this message translates to:
  /// **'Bước tiếp theo: còn {p0} câu đến hạn{p1}{p2}.'**
  String learnNextP0SentencesDueP1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnThisTopicNeeds4PublishedSentencesWith.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề hiện chưa đủ 4 câu đã xuất bản có nghĩa khác nhau để tạo 4 lựa chọn hợp lệ. Bạn vẫn có thể xem video người ký mẫu ở trên.'**
  String get learnThisTopicNeeds4PublishedSentencesWith;

  /// No description provided for @learnPreparing.
  ///
  /// In vi, this message translates to:
  /// **'Đang chuẩn bị…'**
  String get learnPreparing;

  /// No description provided for @learnP0RememberedP1P2WordsP3P4.
  ///
  /// In vi, this message translates to:
  /// **'• {p0}: đã nhớ {p1}/{p2} từ ({p3}%){p4}.'**
  String learnP0RememberedP1P2WordsP3P4(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
  );

  /// No description provided for @learnP0P1P2P3DayStreak.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} {p2} · Chuỗi {p3} ngày'**
  String learnP0P1P2P3DayStreak(Object? p0, Object? p1, Object? p2, Object? p3);

  /// No description provided for @learnCheckSequence.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra thứ tự'**
  String get learnCheckSequence;

  /// No description provided for @learnBackToTodaySReview.
  ///
  /// In vi, this message translates to:
  /// **'Về Ôn hôm nay'**
  String get learnBackToTodaySReview;

  /// No description provided for @learnP0Images.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ảnh'**
  String learnP0Images(Object? p0);

  /// No description provided for @learnYouCompletedTodaySGoals.
  ///
  /// In vi, this message translates to:
  /// **'Hôm nay bạn đã hoàn thành mục tiêu!'**
  String get learnYouCompletedTodaySGoals;

  /// No description provided for @learnSaving.
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu…'**
  String get learnSaving;

  /// No description provided for @learnRequestingCameraAccess.
  ///
  /// In vi, this message translates to:
  /// **'Xin quyền camera'**
  String get learnRequestingCameraAccess;

  /// No description provided for @learnTodaySCombinedPlanStep1Review.
  ///
  /// In vi, this message translates to:
  /// **'Lộ trình gộp hôm nay: Bước 1 ôn từ ({p0}) · Bước 2 ôn câu ({p1})'**
  String learnTodaySCombinedPlanStep1Review(Object? p0, Object? p1);

  /// No description provided for @learnQuestion.
  ///
  /// In vi, this message translates to:
  /// **'câu hỏi'**
  String get learnQuestion;

  /// No description provided for @learnLoadingSignerSVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải video người ký...'**
  String get learnLoadingSignerSVideo;

  /// No description provided for @learnCameraResultsSavedOnThisDevicePending.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả camera đã lưu trên máy · chờ đồng bộ'**
  String get learnCameraResultsSavedOnThisDevicePending;

  /// No description provided for @learnP0Days.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ngày'**
  String learnP0Days(Object? p0);

  /// No description provided for @learnTurnOffCamera.
  ///
  /// In vi, this message translates to:
  /// **'Tắt camera'**
  String get learnTurnOffCamera;

  /// No description provided for @learnContinuePractice.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục luyện tập'**
  String get learnContinuePractice;

  /// No description provided for @learnRefreshSentenceMistakes.
  ///
  /// In vi, this message translates to:
  /// **'Làm mới lỗi câu'**
  String get learnRefreshSentenceMistakes;

  /// No description provided for @learnP0WordsLeftToFinish.
  ///
  /// In vi, this message translates to:
  /// **'Còn {p0} từ để hoàn thành'**
  String learnP0WordsLeftToFinish(Object? p0);

  /// No description provided for @learnSIGNDESCRIPTIONVIETNAMESE.
  ///
  /// In vi, this message translates to:
  /// **'MÔ TẢ KÝ HIỆU'**
  String get learnSIGNDESCRIPTIONVIETNAMESE;

  /// No description provided for @learnPlayAtHalfSpeed.
  ///
  /// In vi, this message translates to:
  /// **'Phát chậm một nửa'**
  String get learnPlayAtHalfSpeed;

  /// No description provided for @learnContinueWithDueSentencesP0.
  ///
  /// In vi, this message translates to:
  /// **'Ôn tiếp câu đến hạn ({p0} câu)'**
  String learnContinueWithDueSentencesP0(Object? p0);

  /// No description provided for @learnTodaySReviewGoalReachedP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Ôn hôm nay: Đã đạt mục tiêu ({p0}/{p1})'**
  String learnTodaySReviewGoalReachedP0P1(Object? p0, Object? p1);

  /// No description provided for @learnStudySentences.
  ///
  /// In vi, this message translates to:
  /// **'Học câu'**
  String get learnStudySentences;

  /// No description provided for @learnP0NeedReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} cần ôn'**
  String learnP0NeedReview(Object? p0);

  /// No description provided for @learnUsageExampleVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ sử dụng'**
  String get learnUsageExampleVietnamese;

  /// No description provided for @learnChooseCorrectMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Chọn nghĩa đúng'**
  String get learnChooseCorrectMeaning;

  /// No description provided for @learnEnrolInThisTopicBeforePractising.
  ///
  /// In vi, this message translates to:
  /// **'Hãy ghi danh chủ đề trước khi luyện tập.'**
  String get learnEnrolInThisTopicBeforePractising;

  /// No description provided for @learnSomeQuestionsAreStillNotAnsweredCorrectly.
  ///
  /// In vi, this message translates to:
  /// **'Vẫn còn câu chưa giải đúng. Bạn có thể quay lại hoặc chủ động bỏ qua để hoàn tất.'**
  String get learnSomeQuestionsAreStillNotAnsweredCorrectly;

  /// No description provided for @learnOpenOfflineWordLesson.
  ///
  /// In vi, this message translates to:
  /// **'Mở bài từ ngoại tuyến'**
  String get learnOpenOfflineWordLesson;

  /// No description provided for @learnBackToWordList.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại danh sách từ'**
  String get learnBackToWordList;

  /// No description provided for @learnMinutes.
  ///
  /// In vi, this message translates to:
  /// **'phút'**
  String get learnMinutes;

  /// No description provided for @learnThisLessonIsLockedCompleteEarlierLessons.
  ///
  /// In vi, this message translates to:
  /// **'Bài này chưa mở. Hãy hoàn thành các bài trước.'**
  String get learnThisLessonIsLockedCompleteEarlierLessons;

  /// No description provided for @learnUnableToLoadReviewPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được bài ôn tập. Hãy thử lại.'**
  String get learnUnableToLoadReviewPleaseTryAgain;

  /// No description provided for @learnUnavailableTheSentenceChangedOrWasArchived.
  ///
  /// In vi, this message translates to:
  /// **'Không còn khả dụng: câu đã thay đổi hoặc được lưu trữ. Hãy quay lại Sổ lỗi.'**
  String get learnUnavailableTheSentenceChangedOrWasArchived;

  /// No description provided for @learnChoiceP0.
  ///
  /// In vi, this message translates to:
  /// **'lựa chọn {p0}'**
  String learnChoiceP0(Object? p0);

  /// No description provided for @learnRecording.
  ///
  /// In vi, this message translates to:
  /// **'Đang quay'**
  String get learnRecording;

  /// No description provided for @learnItemsPerPage.
  ///
  /// In vi, this message translates to:
  /// **'Số mục mỗi trang: '**
  String get learnItemsPerPage;

  /// No description provided for @learnNotCorrectYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đúng'**
  String get learnNotCorrectYet;

  /// No description provided for @learnUnableToFinishCheckedWordResultsAre.
  ///
  /// In vi, this message translates to:
  /// **'Chưa hoàn tất được bài. Kết quả từng từ đã kiểm tra được giữ lại.'**
  String get learnUnableToFinishCheckedWordResultsAre;

  /// No description provided for @learnOpenedP0.
  ///
  /// In vi, this message translates to:
  /// **'Đã mở ({p0})'**
  String learnOpenedP0(Object? p0);

  /// No description provided for @learnChooseAWeeklyNumberOfWordsOr.
  ///
  /// In vi, this message translates to:
  /// **'Chọn số từ hoặc phút học mỗi tuần.'**
  String get learnChooseAWeeklyNumberOfWordsOr;

  /// No description provided for @learnChooseTheVideoForThisVietnameseWord.
  ///
  /// In vi, this message translates to:
  /// **'Chọn video thể hiện từ sau'**
  String get learnChooseTheVideoForThisVietnameseWord;

  /// No description provided for @learnCheckingAnswer.
  ///
  /// In vi, this message translates to:
  /// **'Đang chấm đáp án…'**
  String get learnCheckingAnswer;

  /// No description provided for @learnWordsDue.
  ///
  /// In vi, this message translates to:
  /// **'Từ đến hạn'**
  String get learnWordsDue;

  /// No description provided for @learnPendingResultsHaveSyncedWithTheServer.
  ///
  /// In vi, this message translates to:
  /// **'Đã đồng bộ xong kết quả chờ với máy chủ.'**
  String get learnPendingResultsHaveSyncedWithTheServer;

  /// No description provided for @learnSaveChoicesBeforeLeaving.
  ///
  /// In vi, this message translates to:
  /// **'Lưu lựa chọn trước khi thoát?'**
  String get learnSaveChoicesBeforeLeaving;

  /// No description provided for @learnCreatingQuestionAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Đang tạo lượt câu hỏi…'**
  String get learnCreatingQuestionAttempt;

  /// No description provided for @learnAskAboutP0.
  ///
  /// In vi, this message translates to:
  /// **'Hỏi về “{p0}”'**
  String learnAskAboutP0(Object? p0);

  /// No description provided for @learnSignVideoForP0.
  ///
  /// In vi, this message translates to:
  /// **'Video ký hiệu {p0}'**
  String learnSignVideoForP0(Object? p0);

  /// No description provided for @learnP0WordsToReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ cần ôn'**
  String learnP0WordsToReview(Object? p0);

  /// No description provided for @learnDownloadedTopicsP0.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề đã tải ({p0})'**
  String learnDownloadedTopicsP0(Object? p0);

  /// No description provided for @learnP0P1FilesP2.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} tệp · {p2}'**
  String learnP0P1FilesP2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnUnableToCreateAMultipleChoiceQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thể tạo câu hỏi trắc nghiệm cho câu này'**
  String get learnUnableToCreateAMultipleChoiceQuestion;

  /// No description provided for @learnPreviousLesson.
  ///
  /// In vi, this message translates to:
  /// **'Bài trước'**
  String get learnPreviousLesson;

  /// No description provided for @learnLearningActivityUsesVietnamTimeUTC7.
  ///
  /// In vi, this message translates to:
  /// **'Hoạt động học tập theo giờ Việt Nam (UTC+7).'**
  String get learnLearningActivityUsesVietnamTimeUTC7;

  /// No description provided for @learnNoCameraSampleIsAvailableForThis.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.'**
  String get learnNoCameraSampleIsAvailableForThis;

  /// No description provided for @learnKeepYourHandsAndShouldersInThe.
  ///
  /// In vi, this message translates to:
  /// **'Giữ tay, vai trong khung và xem lại mẫu chậm.'**
  String get learnKeepYourHandsAndShouldersInThe;

  /// No description provided for @learnDetails.
  ///
  /// In vi, this message translates to:
  /// **'Chi tiết'**
  String get learnDetails;

  /// No description provided for @learnPerformTheSignNaturallyFollowingTheSample.
  ///
  /// In vi, this message translates to:
  /// **'Hãy thực hiện ký hiệu tự nhiên theo mẫu.'**
  String get learnPerformTheSignNaturallyFollowingTheSample;

  /// No description provided for @learnTodaySProgressReachedP0P1You.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ hôm nay đã đạt {p0}/{p1}. Bạn có thể tiếp tục ôn câu; đây là mục tiêu mềm, không phải giới hạn ngày.'**
  String learnTodaySProgressReachedP0P1You(Object? p0, Object? p1);

  /// No description provided for @learnDownloadOverWiFiOnly.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ tải qua Wi-Fi'**
  String get learnDownloadOverWiFiOnly;

  /// No description provided for @learnCloseLessonList.
  ///
  /// In vi, this message translates to:
  /// **'Đóng danh sách bài'**
  String get learnCloseLessonList;

  /// No description provided for @learnSearch.
  ///
  /// In vi, this message translates to:
  /// **'Tìm kiếm'**
  String get learnSearch;

  /// No description provided for @learnNoLearningHistoryYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có lịch sử học tập'**
  String get learnNoLearningHistoryYet;

  /// No description provided for @learnSentenceLessonTemporarilyUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Bài học câu tạm thời chưa khả dụng'**
  String get learnSentenceLessonTemporarilyUnavailable;

  /// No description provided for @learnCameraIsOnWaitingForRecognition.
  ///
  /// In vi, this message translates to:
  /// **'Camera đã bật. Đang chờ dịch vụ nhận diện...'**
  String get learnCameraIsOnWaitingForRecognition;

  /// No description provided for @learnPractiseSentenceAgain.
  ///
  /// In vi, this message translates to:
  /// **'Luyện lại câu'**
  String get learnPractiseSentenceAgain;

  /// No description provided for @learnNotEnoughDataToScore.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đủ dữ liệu để chấm.'**
  String get learnNotEnoughDataToScore;

  /// No description provided for @learnP0ToReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ôn tập'**
  String learnP0ToReview(Object? p0);

  /// No description provided for @learnYouEnteredP0.
  ///
  /// In vi, this message translates to:
  /// **'Bạn nhập: {p0}'**
  String learnYouEnteredP0(Object? p0);

  /// No description provided for @learnYouUsedAHintThisWordWill.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã dùng gợi ý. Từ này sẽ được ôn lại để củng cố.'**
  String get learnYouUsedAHintThisWordWill;

  /// No description provided for @learnResultsSavedOnThisDevicePendingSync.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả đã lưu trên máy · chờ đồng bộ'**
  String get learnResultsSavedOnThisDevicePendingSync;

  /// No description provided for @learnInstructionsVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn'**
  String get learnInstructionsVietnamese;

  /// No description provided for @learnUnableToRefreshContentShowingTheLoaded.
  ///
  /// In vi, this message translates to:
  /// **'Chưa làm mới được nội dung. Đang hiển thị danh sách đã tải.'**
  String get learnUnableToRefreshContentShowingTheLoaded;

  /// No description provided for @learnUnableToSaveReviewPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được bài. Hãy thử lại.'**
  String get learnUnableToSaveReviewPleaseTryAgain;

  /// No description provided for @learnWordsAndSentencesShareTheDailyGoal.
  ///
  /// In vi, this message translates to:
  /// **'Từ và câu dùng chung mục tiêu ngày. Xong lượt ôn từ, bạn có thể chuyển thẳng sang ôn câu hoặc về hàng đợi mới nhất.'**
  String get learnWordsAndSentencesShareTheDailyGoal;

  /// No description provided for @learnReviewBrieflyToStrengthenYourSignsAnd.
  ///
  /// In vi, this message translates to:
  /// **'Ôn nhanh để củng cố ký hiệu và cập nhật lịch nhắc.'**
  String get learnReviewBrieflyToStrengthenYourSignsAnd;

  /// No description provided for @learnUnableToLoadHistoryPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được lịch sử. Hãy thử lại.'**
  String get learnUnableToLoadHistoryPleaseTryAgain;

  /// No description provided for @learnTheDownloadIsNotReadyOrHas.
  ///
  /// In vi, this message translates to:
  /// **'Bản tải chưa sẵn sàng hoặc có tệp hỏng. Hãy tải lại chủ đề.'**
  String get learnTheDownloadIsNotReadyOrHas;

  /// No description provided for @learnAssessedBySignRecognition.
  ///
  /// In vi, this message translates to:
  /// **'Đánh giá bằng nhận diện ký hiệu'**
  String get learnAssessedBySignRecognition;

  /// No description provided for @learnBeginner.
  ///
  /// In vi, this message translates to:
  /// **'Cơ bản'**
  String get learnBeginner;

  /// No description provided for @learnEstimatedP0P1WordsActualSizeDepends.
  ///
  /// In vi, this message translates to:
  /// **'Ước tính {p0} · {p1} từ. Dung lượng thực tùy video.'**
  String learnEstimatedP0P1WordsActualSizeDepends(Object? p0, Object? p1);

  /// No description provided for @learnPlaceTheCameraAtEyeLevelSo.
  ///
  /// In vi, this message translates to:
  /// **'Đặt camera ngang mắt để thấy rõ mặt.'**
  String get learnPlaceTheCameraAtEyeLevelSo;

  /// No description provided for @learnOpenSentenceList.
  ///
  /// In vi, this message translates to:
  /// **'Mở danh sách câu'**
  String get learnOpenSentenceList;

  /// No description provided for @learnOnlyServerScoredAnswersFromTheLast.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ gồm đáp án do máy chủ chấm trong 7 ngày gần nhất. Các lượt cũ tự hết hạn; đây không phải lịch sử đầy đủ.'**
  String get learnOnlyServerScoredAnswersFromTheLast;

  /// No description provided for @learnTheMotionWasTooShortCompleteThe.
  ///
  /// In vi, this message translates to:
  /// **'Chuyển động quá ngắn - làm đủ động tác; thử Tùy chỉnh thời gian dài hơn.'**
  String get learnTheMotionWasTooShortCompleteThe;

  /// No description provided for @learnNoTopicDataYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có dữ liệu chủ đề'**
  String get learnNoTopicDataYet;

  /// No description provided for @learnWordP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Từ {p0} / {p1}'**
  String learnWordP0P1(Object? p0, Object? p1);

  /// No description provided for @learnSaveFinish.
  ///
  /// In vi, this message translates to:
  /// **'Lưu & hoàn tất'**
  String get learnSaveFinish;

  /// No description provided for @learnOpenOfflineLearning.
  ///
  /// In vi, this message translates to:
  /// **'Mở học ngoại tuyến'**
  String get learnOpenOfflineLearning;

  /// No description provided for @learnReviewDueSentencesP0Sentences.
  ///
  /// In vi, this message translates to:
  /// **'Ôn câu đến hạn ({p0} câu)'**
  String learnReviewDueSentencesP0Sentences(Object? p0);

  /// No description provided for @learnUnableToOpenSettingsOpenYourDevice.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được Cài đặt. Hãy mở Cài đặt của thiết bị.'**
  String get learnUnableToOpenSettingsOpenYourDevice;

  /// No description provided for @learnYouCompletedABatchOfP0Sentences.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã hoàn tất đợt ôn gồm {p0} câu{p1}{p2}'**
  String learnYouCompletedABatchOfP0Sentences(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnReachP0ToUnlockTheNextLesson.
  ///
  /// In vi, this message translates to:
  /// **'Đạt từ {p0}% để mở bài tiếp theo'**
  String learnReachP0ToUnlockTheNextLesson(Object? p0);

  /// No description provided for @learnContinueLearning.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục học'**
  String get learnContinueLearning;

  /// No description provided for @learnPracticeResultsSaved.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu kết quả luyện tập.'**
  String get learnPracticeResultsSaved;

  /// No description provided for @learnLearningHistory.
  ///
  /// In vi, this message translates to:
  /// **'Lịch sử học tập'**
  String get learnLearningHistory;

  /// No description provided for @learnRequestingCameraAccessTheMicrophoneIsNot.
  ///
  /// In vi, this message translates to:
  /// **'Đang xin quyền camera. Không sử dụng micro.'**
  String get learnRequestingCameraAccessTheMicrophoneIsNot;

  /// No description provided for @learnThePracticeSessionExpiredOrIsUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Phiên luyện tập đã hết hạn hoặc không còn khả dụng. Hãy tạo phiên mới.'**
  String get learnThePracticeSessionExpiredOrIsUnavailable;

  /// No description provided for @learnClose.
  ///
  /// In vi, this message translates to:
  /// **'Đóng'**
  String get learnClose;

  /// No description provided for @learnRecallMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Tự nhớ nghĩa'**
  String get learnRecallMeaning;

  /// No description provided for @learnReachedP0Words.
  ///
  /// In vi, this message translates to:
  /// **'Đã đạt mốc {p0} từ'**
  String learnReachedP0Words(Object? p0);

  /// No description provided for @learnRetryCreatingQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Thử tạo lại câu hỏi'**
  String get learnRetryCreatingQuestion;

  /// No description provided for @learnP0PassAtP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0}Đạt từ {p1}%'**
  String learnP0PassAtP1(Object? p0, Object? p1);

  /// No description provided for @learnReloading.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lại...'**
  String get learnReloading;

  /// No description provided for @learnFiveMinuteReviewSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý ôn trong 5 phút'**
  String get learnFiveMinuteReviewSuggestions;

  /// No description provided for @learnExploreSigns.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá ký hiệu'**
  String get learnExploreSigns;

  /// No description provided for @learnHideImageSequence.
  ///
  /// In vi, this message translates to:
  /// **'Thu gọn chuỗi ảnh'**
  String get learnHideImageSequence;

  /// No description provided for @learnP0Suggestions.
  ///
  /// In vi, this message translates to:
  /// **'{p0} gợi ý'**
  String learnP0Suggestions(Object? p0);

  /// No description provided for @learnUnsyncedResultsRemainOnThisDevice.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả chưa đồng bộ vẫn được giữ trên máy.'**
  String get learnUnsyncedResultsRemainOnThisDevice;

  /// No description provided for @learnNoMatchingSignsFound.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy ký hiệu phù hợp'**
  String get learnNoMatchingSignsFound;

  /// No description provided for @learnP0P1.
  ///
  /// In vi, this message translates to:
  /// **'{p0}{p1}'**
  String learnP0P1(Object? p0, Object? p1);

  /// No description provided for @learnStudied.
  ///
  /// In vi, this message translates to:
  /// **'Đã học'**
  String get learnStudied;

  /// No description provided for @learnNotAssessed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đánh giá'**
  String get learnNotAssessed;

  /// No description provided for @learnCameraPassed.
  ///
  /// In vi, this message translates to:
  /// **'Đã đạt camera'**
  String get learnCameraPassed;

  /// No description provided for @learnStep12WatchVideo.
  ///
  /// In vi, this message translates to:
  /// **'Bước 1/2 · Xem video'**
  String get learnStep12WatchVideo;

  /// No description provided for @learnYouStudiedForP0DaysInA.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã học liên tiếp {p0} ngày. Mỗi lần học đều là một bước tiến!'**
  String learnYouStudiedForP0DaysInA(Object? p0);

  /// No description provided for @learnP0P1RememberedP2.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} đã nhớ · {p2}%'**
  String learnP0P1RememberedP2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnStudyAndReviewActivity.
  ///
  /// In vi, this message translates to:
  /// **'Hoạt động học và ôn'**
  String get learnStudyAndReviewActivity;

  /// No description provided for @learnNoResultsFound.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tìm thấy kết quả'**
  String get learnNoResultsFound;

  /// No description provided for @learnUpdated.
  ///
  /// In vi, this message translates to:
  /// **'Đã cập nhật'**
  String get learnUpdated;

  /// No description provided for @learnCreateWordsAddSignPhotosAndExample.
  ///
  /// In vi, this message translates to:
  /// **'Tự tạo từ, thêm ảnh ký hiệu và câu ví dụ. Danh sách được lưu riêng theo tài khoản.'**
  String get learnCreateWordsAddSignPhotosAndExample;

  /// No description provided for @learnViewAllHistory.
  ///
  /// In vi, this message translates to:
  /// **'Xem tất cả lịch sử'**
  String get learnViewAllHistory;

  /// No description provided for @learnLocalTemporaryResultsNoLongerMatchThe.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả tạm trên máy không còn khớp với dữ liệu máy chủ.'**
  String get learnLocalTemporaryResultsNoLongerMatchThe;

  /// No description provided for @learnTheStartOrEndWasMissingReview.
  ///
  /// In vi, this message translates to:
  /// **'Thiếu nhịp đầu hoặc cuối - xem lại mẫu và thử Tùy chỉnh thời gian dài hơn.'**
  String get learnTheStartOrEndWasMissingReview;

  /// No description provided for @learnUnableToStartTopicPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa bắt đầu được chủ đề. Hãy thử lại.'**
  String get learnUnableToStartTopicPleaseTryAgain;

  /// No description provided for @learnKeep.
  ///
  /// In vi, this message translates to:
  /// **'Giữ lại'**
  String get learnKeep;

  /// No description provided for @learnRetryConnection.
  ///
  /// In vi, this message translates to:
  /// **'Thử lại kết nối'**
  String get learnRetryConnection;

  /// No description provided for @learnLessonsP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Bài {p0} – {p1}'**
  String learnLessonsP0P1(Object? p0, Object? p1);

  /// No description provided for @learnReturnToUnansweredQuestions.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại câu chưa giải'**
  String get learnReturnToUnansweredQuestions;

  /// No description provided for @learnPreviousQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Câu trước'**
  String get learnPreviousQuestion;

  /// No description provided for @learnReportScoringIssue.
  ///
  /// In vi, this message translates to:
  /// **'Báo chấm sai'**
  String get learnReportScoringIssue;

  /// No description provided for @learnTopicSentencesUnderstoodP0OfP1Unlocked.
  ///
  /// In vi, this message translates to:
  /// **'Câu của chủ đề: {p0} trên {p1} câu đã hiểu, đã mở khóa {p2} trên {p3} câu'**
  String learnTopicSentencesUnderstoodP0OfP1Unlocked(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnPractiseWordsToUnlock.
  ///
  /// In vi, this message translates to:
  /// **'Luyện từ để mở khóa'**
  String get learnPractiseWordsToUnlock;

  /// No description provided for @learnSampleSimilarity.
  ///
  /// In vi, this message translates to:
  /// **'Mức giống mẫu'**
  String get learnSampleSimilarity;

  /// No description provided for @learnYourTopics.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề của bạn'**
  String get learnYourTopics;

  /// No description provided for @learnUnableToChangePlaybackSpeedYouCan.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị chưa đổi được tốc độ. Bạn vẫn có thể xem ở tốc độ hiện tại.'**
  String get learnUnableToChangePlaybackSpeedYouCan;

  /// No description provided for @learnTipsToRememberThisSign.
  ///
  /// In vi, this message translates to:
  /// **'Mẹo nhớ ký hiệu này'**
  String get learnTipsToRememberThisSign;

  /// No description provided for @learnCorrectOnFirstAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Đúng ngay lần đầu'**
  String get learnCorrectOnFirstAttempt;

  /// No description provided for @learnShowLess.
  ///
  /// In vi, this message translates to:
  /// **'Thu gọn'**
  String get learnShowLess;

  /// No description provided for @learnIntermediate.
  ///
  /// In vi, this message translates to:
  /// **'Trung cấp'**
  String get learnIntermediate;

  /// No description provided for @learnLoadingImage.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải ảnh'**
  String get learnLoadingImage;

  /// No description provided for @learnNotStudied.
  ///
  /// In vi, this message translates to:
  /// **'Chưa học'**
  String get learnNotStudied;

  /// No description provided for @learnExpandLearningTips.
  ///
  /// In vi, this message translates to:
  /// **'Mở mẹo học'**
  String get learnExpandLearningTips;

  /// No description provided for @learnSentenceStudyComplete.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành phần học câu!'**
  String get learnSentenceStudyComplete;

  /// No description provided for @learnCorrectP0P1Questions.
  ///
  /// In vi, this message translates to:
  /// **'Đúng {p0}/{p1} câu'**
  String learnCorrectP0P1Questions(Object? p0, Object? p1);

  /// No description provided for @learnTodaySPlanReviewP0DueSentences.
  ///
  /// In vi, this message translates to:
  /// **'Lộ trình hôm nay: Ôn {p0} câu đến hạn'**
  String learnTodaySPlanReviewP0DueSentences(Object? p0);

  /// No description provided for @learnP0LearnersEnrolled.
  ///
  /// In vi, this message translates to:
  /// **'{p0} người đã tham gia'**
  String learnP0LearnersEnrolled(Object? p0);

  /// No description provided for @learnReviewTheSampleVideoSlowlyThenTry.
  ///
  /// In vi, this message translates to:
  /// **'Hãy xem lại video mẫu ở tốc độ chậm rồi thử lại.'**
  String get learnReviewTheSampleVideoSlowlyThenTry;

  /// No description provided for @learnUnknown.
  ///
  /// In vi, this message translates to:
  /// **'chưa xác định'**
  String get learnUnknown;

  /// No description provided for @learnNoWordsToReviewReturnToThe.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ để ôn. Hãy về chủ đề để thử lại.'**
  String get learnNoWordsToReviewReturnToThe;

  /// No description provided for @learnContinueFromHere.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục từ đây'**
  String get learnContinueFromHere;

  /// No description provided for @learnTopicNotFound.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy chủ đề'**
  String get learnTopicNotFound;

  /// No description provided for @learnVersionP0.
  ///
  /// In vi, this message translates to:
  /// **'Phiên bản {p0}'**
  String learnVersionP0(Object? p0);

  /// No description provided for @learnThisSentenceLessonIsLocked.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở khóa bài học câu này'**
  String get learnThisSentenceLessonIsLocked;

  /// No description provided for @learnP0P1WordsQualifiedInThisSession.
  ///
  /// In vi, this message translates to:
  /// **'{p0} / {p1} từ đạt điều kiện trong phiên'**
  String learnP0P1WordsQualifiedInThisSession(Object? p0, Object? p1);

  /// No description provided for @learnYourPersonalWordCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bộ từ mang dấu ấn của bạn'**
  String get learnYourPersonalWordCollection;

  /// No description provided for @learnViewSample.
  ///
  /// In vi, this message translates to:
  /// **'Xem mẫu'**
  String get learnViewSample;

  /// No description provided for @learnNotMatchedAIRecognizedP0.
  ///
  /// In vi, this message translates to:
  /// **'Chưa khớp: AI nhận diện “{p0}”'**
  String learnNotMatchedAIRecognizedP0(Object? p0);

  /// No description provided for @learnMatchTheFullRangeOfMotionIn.
  ///
  /// In vi, this message translates to:
  /// **'Thể hiện rõ biên độ chuyển động như mẫu.'**
  String get learnMatchTheFullRangeOfMotionIn;

  /// No description provided for @learnPractiseMoreSentences.
  ///
  /// In vi, this message translates to:
  /// **'Luyện thêm câu'**
  String get learnPractiseMoreSentences;

  /// No description provided for @learnQuestionSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Video ký hiệu câu hỏi'**
  String get learnQuestionSignVideo;

  /// No description provided for @learnDailyGoals.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu mỗi ngày'**
  String get learnDailyGoals;

  /// No description provided for @learnIndependentRecall.
  ///
  /// In vi, this message translates to:
  /// **'Tự nhớ'**
  String get learnIndependentRecall;

  /// No description provided for @learnEnter28Seconds.
  ///
  /// In vi, this message translates to:
  /// **'Nhập 2–8 giây'**
  String get learnEnter28Seconds;

  /// No description provided for @learnSendQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Gửi câu hỏi'**
  String get learnSendQuestion;

  /// No description provided for @learnReloadCameraPolicy.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại chính sách camera'**
  String get learnReloadCameraPolicy;

  /// No description provided for @learnYouCanRetryWithoutLimitTheQuiz.
  ///
  /// In vi, this message translates to:
  /// **'Có thể thử lại không giới hạn. Quiz chỉ ghi nhớ khi đúng lần đầu.'**
  String get learnYouCanRetryWithoutLimitTheQuiz;

  /// No description provided for @learnScoredReviewIsAvailableWhenOnlineWords.
  ///
  /// In vi, this message translates to:
  /// **'Ôn tập tính điểm sau khi có mạng. Từ cần ôn vẫn giữ quy tắc quiz trên máy chủ. Luyện câu và Ôn tập hôm nay (Today) chỉ thực hiện khi có mạng.'**
  String get learnScoredReviewIsAvailableWhenOnlineWords;

  /// No description provided for @learnTopicSentences.
  ///
  /// In vi, this message translates to:
  /// **'Câu của chủ đề'**
  String get learnTopicSentences;

  /// No description provided for @learnTheScoreAssessesRecallOfSignMeanings.
  ///
  /// In vi, this message translates to:
  /// **'Điểm đánh giá ghi nhớ nghĩa ký hiệu, chưa đánh giá động tác thực hành.'**
  String get learnTheScoreAssessesRecallOfSignMeanings;

  /// No description provided for @learnViewed.
  ///
  /// In vi, this message translates to:
  /// **'Đã xem'**
  String get learnViewed;

  /// No description provided for @learnLearningTipsNotesVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Mẹo học & ghi chú'**
  String get learnLearningTipsNotesVietnamese;

  /// No description provided for @learnPassThresholdP0.
  ///
  /// In vi, this message translates to:
  /// **'Mốc đạt {p0}%'**
  String learnPassThresholdP0(Object? p0);

  /// No description provided for @learnOfflineUsingDownloadedCopy.
  ///
  /// In vi, this message translates to:
  /// **'Ngoại tuyến · Dùng bản đã tải'**
  String get learnOfflineUsingDownloadedCopy;

  /// No description provided for @learnMatchedOnLatestAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Đã khớp gần nhất'**
  String get learnMatchedOnLatestAttempt;

  /// No description provided for @learnWritingFeedback.
  ///
  /// In vi, this message translates to:
  /// **'Đang viết nhận xét'**
  String get learnWritingFeedback;

  /// No description provided for @learnOfflineTemporaryResultsPendingServerConfirmation.
  ///
  /// In vi, this message translates to:
  /// **'Ngoại tuyến · Kết quả tạm lưu, chờ máy chủ xác nhận'**
  String get learnOfflineTemporaryResultsPendingServerConfirmation;

  /// No description provided for @learnLoadingSampleVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải video mẫu…'**
  String get learnLoadingSampleVideo;

  /// No description provided for @learnViewEachLessonThenPractiseWithVideos.
  ///
  /// In vi, this message translates to:
  /// **'Xem từng bài, sau đó luyện tập với video và nghĩa của từ.'**
  String get learnViewEachLessonThenPractiseWithVideos;

  /// No description provided for @learnCameraPracticePassed.
  ///
  /// In vi, this message translates to:
  /// **'Đạt thực hành camera.'**
  String get learnCameraPracticePassed;

  /// No description provided for @learnHowDoesYourAnswerCompare.
  ///
  /// In vi, this message translates to:
  /// **'Bạn tự đối chiếu thế nào?'**
  String get learnHowDoesYourAnswerCompare;

  /// No description provided for @learnUnableToScoreThisAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Chưa chấm được lượt này'**
  String get learnUnableToScoreThisAttempt;

  /// No description provided for @learnYouChoseVietnameseP0.
  ///
  /// In vi, this message translates to:
  /// **'Bạn chọn: {p0}'**
  String learnYouChoseVietnameseP0(Object? p0);

  /// No description provided for @learnSentencesInThisBatch.
  ///
  /// In vi, this message translates to:
  /// **'Số câu đợt này'**
  String get learnSentencesInThisBatch;

  /// No description provided for @learnPractiseWithCamera.
  ///
  /// In vi, this message translates to:
  /// **'Thực hành bằng camera'**
  String get learnPractiseWithCamera;

  /// No description provided for @learnYourListIsEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách của bạn đang trống'**
  String get learnYourListIsEmpty;

  /// No description provided for @learnOpenRecognitionCamera.
  ///
  /// In vi, this message translates to:
  /// **'Mở camera nhận diện'**
  String get learnOpenRecognitionCamera;

  /// No description provided for @learnReloadVideoP0.
  ///
  /// In vi, this message translates to:
  /// **'Thử tải lại video {p0}'**
  String learnReloadVideoP0(Object? p0);

  /// No description provided for @learnTheServerAlreadyRecordedThisResultFrom.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả này đã được máy chủ ghi nhận từ lần gửi trước (không tính lặp lại).'**
  String get learnTheServerAlreadyRecordedThisResultFrom;

  /// No description provided for @learnTopicNotStartedP0Signs.
  ///
  /// In vi, this message translates to:
  /// **'Chưa bắt đầu chủ đề, {p0} ký hiệu'**
  String learnTopicNotStartedP0Signs(Object? p0);

  /// No description provided for @learnCheckedP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Đã đối chiếu {p0}/{p1}'**
  String learnCheckedP0P1(Object? p0, Object? p1);

  /// No description provided for @learnChooseTheCorrectVietnameseMeaningOfThe.
  ///
  /// In vi, this message translates to:
  /// **'Chọn nghĩa đúng của câu bạn vừa xem'**
  String get learnChooseTheCorrectVietnameseMeaningOfThe;

  /// No description provided for @learnYourAccountSessionChangedReopenThisFrom.
  ///
  /// In vi, this message translates to:
  /// **'Phiên tài khoản đã thay đổi. Vui lòng mở lại từ tài khoản hiện tại.'**
  String get learnYourAccountSessionChangedReopenThisFrom;

  /// No description provided for @learnThisAttemptMayNotAccuratelyReflectYour.
  ///
  /// In vi, this message translates to:
  /// **'Lượt này chưa phản ánh chính xác động tác của bạn.'**
  String get learnThisAttemptMayNotAccuratelyReflectYour;

  /// No description provided for @learnScoreReachedP0ImproveFrameQuality.
  ///
  /// In vi, this message translates to:
  /// **'Điểm đạt {p0}%, cần tăng chất lượng khung hình'**
  String learnScoreReachedP0ImproveFrameQuality(Object? p0);

  /// No description provided for @learnThisReviewUsesAnEarlierVersionReturn.
  ///
  /// In vi, this message translates to:
  /// **'Đây là lượt ôn của phiên bản trước. Về chủ đề để bắt đầu bài tự nhớ nghĩa mới.'**
  String get learnThisReviewUsesAnEarlierVersionReturn;

  /// No description provided for @learnCloseSelfPractice.
  ///
  /// In vi, this message translates to:
  /// **'Đóng tự thực hành'**
  String get learnCloseSelfPractice;

  /// No description provided for @learnAnswerTheQuizToUnlockCameraContent.
  ///
  /// In vi, this message translates to:
  /// **'Hãy trả lời quiz để mở nội dung camera.'**
  String get learnAnswerTheQuizToUnlockCameraContent;

  /// No description provided for @learnPrivateCards.
  ///
  /// In vi, this message translates to:
  /// **'Thẻ riêng'**
  String get learnPrivateCards;

  /// No description provided for @learnUnableToLoadTheReviewSchedulePlease.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được lịch ôn. Hãy thử lại.'**
  String get learnUnableToLoadTheReviewSchedulePlease;

  /// No description provided for @learnHowDoesWordReinforcementWork.
  ///
  /// In vi, this message translates to:
  /// **'Mục củng cố hoạt động thế nào?'**
  String get learnHowDoesWordReinforcementWork;

  /// No description provided for @learnBackToTopic.
  ///
  /// In vi, this message translates to:
  /// **'Về chủ đề'**
  String get learnBackToTopic;

  /// No description provided for @learnTheRecognitionServiceDisconnected.
  ///
  /// In vi, this message translates to:
  /// **'Dịch vụ nhận diện đã ngắt kết nối.'**
  String get learnTheRecognitionServiceDisconnected;

  /// No description provided for @learnTurnOnTheCameraAndWaitFor.
  ///
  /// In vi, this message translates to:
  /// **'Bật camera và chờ AI nhận diện ký hiệu trước khi lưu.'**
  String get learnTurnOnTheCameraAndWaitFor;

  /// No description provided for @learnLoadingSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải video ký hiệu'**
  String get learnLoadingSignVideo;

  /// No description provided for @learnP0Attempts.
  ///
  /// In vi, this message translates to:
  /// **'{p0} lượt'**
  String learnP0Attempts(Object? p0);

  /// No description provided for @learnNoMatchingSubtopicsFound.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy chủ đề con phù hợp'**
  String get learnNoMatchingSubtopicsFound;

  /// No description provided for @learnNextTopicP0.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề tiếp: {p0}'**
  String learnNextTopicP0(Object? p0);

  /// No description provided for @learnSkipRemainingQuestionsAndFinish.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua câu còn lại và hoàn tất'**
  String get learnSkipRemainingQuestionsAndFinish;

  /// No description provided for @learnTheSampleDidNotMatchYetYou.
  ///
  /// In vi, this message translates to:
  /// **'Chưa khớp mẫu. Bạn có thể thử lại.'**
  String get learnTheSampleDidNotMatchYetYou;

  /// No description provided for @learnNoWordsInYourMistakesNotebookYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ nào trong sổ lỗi.'**
  String get learnNoWordsInYourMistakesNotebookYet;

  /// No description provided for @learnOfflineP0DownloadedTopics.
  ///
  /// In vi, this message translates to:
  /// **'Đang ngoại tuyến · {p0} chủ đề đã tải'**
  String learnOfflineP0DownloadedTopics(Object? p0);

  /// No description provided for @learnNextSentence.
  ///
  /// In vi, this message translates to:
  /// **'Câu tiếp theo'**
  String get learnNextSentence;

  /// No description provided for @learnSkipThisQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua câu này'**
  String get learnSkipThisQuestion;

  /// No description provided for @learnWatchTheSampleThenSignWithThe.
  ///
  /// In vi, this message translates to:
  /// **'Xem mẫu rồi mở camera và thực hiện ký hiệu. Khi AI hiện kết quả nhận diện, bạn có thể dừng camera và lưu. Video mẫu không phải kết quả camera.'**
  String get learnWatchTheSampleThenSignWithThe;

  /// No description provided for @learnPause05Sample.
  ///
  /// In vi, this message translates to:
  /// **'Tạm dừng mẫu 0,5×'**
  String get learnPause05Sample;

  /// No description provided for @learnUpdateReviewSchedule.
  ///
  /// In vi, this message translates to:
  /// **'Cập nhật lịch ôn'**
  String get learnUpdateReviewSchedule;

  /// No description provided for @learnAllP0.
  ///
  /// In vi, this message translates to:
  /// **'Tất cả ({p0})'**
  String learnAllP0(Object? p0);

  /// No description provided for @learnP0P1P2.
  ///
  /// In vi, this message translates to:
  /// **'{p0}. {p1}{p2}'**
  String learnP0P1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnSourceDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Nguồn: từ điển'**
  String get learnSourceDictionary;

  /// No description provided for @learnSyncWhenOnline.
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ khi có mạng'**
  String get learnSyncWhenOnline;

  /// No description provided for @learnSentenceLessonProgressUnderstoodP0OfP1.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ bài học câu: đã hiểu {p0} trên {p1} câu'**
  String learnSentenceLessonProgressUnderstoodP0OfP1(Object? p0, Object? p1);

  /// No description provided for @learnBasicReviewSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý ôn tập cơ bản'**
  String get learnBasicReviewSuggestions;

  /// No description provided for @learnUnableToLoadSentenceMistakesPleaseTry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được lỗi câu. Hãy thử lại.'**
  String get learnUnableToLoadSentenceMistakesPleaseTry;

  /// No description provided for @learnRetryWithCamera.
  ///
  /// In vi, this message translates to:
  /// **'Thử lại bằng camera'**
  String get learnRetryWithCamera;

  /// No description provided for @learnYourAccountChangedReopenTheLesson.
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản đã thay đổi. Hãy mở lại bài học.'**
  String get learnYourAccountChangedReopenTheLesson;

  /// No description provided for @learnRetryWithANewAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Thử lại với lượt mới'**
  String get learnRetryWithANewAttempt;

  /// No description provided for @learnSignImageForP0.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh ký hiệu {p0}'**
  String learnSignImageForP0(Object? p0);

  /// No description provided for @learnLoading.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải...'**
  String get learnLoading;

  /// No description provided for @learnSentenceListP0P1Understood.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách câu ({p0}/{p1} đã hiểu)'**
  String learnSentenceListP0P1Understood(Object? p0, Object? p1);

  /// No description provided for @learnStepP0.
  ///
  /// In vi, this message translates to:
  /// **'Bước {p0}'**
  String learnStepP0(Object? p0);

  /// No description provided for @learnP0P1OutOfP2P3.
  ///
  /// In vi, this message translates to:
  /// **'{p0} {p1} trên {p2} {p3}'**
  String learnP0P1OutOfP2P3(Object? p0, Object? p1, Object? p2, Object? p3);

  /// No description provided for @learnHowCanIRememberItIn30.
  ///
  /// In vi, this message translates to:
  /// **'Ghi nhớ trong 30 giây bằng cách nào?'**
  String get learnHowCanIRememberItIn30;

  /// No description provided for @learnOfflineLearningP0DownloadedTopics.
  ///
  /// In vi, this message translates to:
  /// **'Học ngoại tuyến · {p0} chủ đề đã tải'**
  String learnOfflineLearningP0DownloadedTopics(Object? p0);

  /// No description provided for @learnLetSCompare.
  ///
  /// In vi, this message translates to:
  /// **'Cùng đối chiếu'**
  String get learnLetSCompare;

  /// No description provided for @learnRetrySync.
  ///
  /// In vi, this message translates to:
  /// **'Thử đồng bộ lại'**
  String get learnRetrySync;

  /// No description provided for @learnRecallResultsSavedYouCanReviewEach.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả ghi nhớ được lưu. Bạn có thể xem lại từng từ và luyện thêm bất cứ lúc nào.'**
  String get learnRecallResultsSavedYouCanReviewEach;

  /// No description provided for @learnViewProgress.
  ///
  /// In vi, this message translates to:
  /// **'Nhìn lại tiến độ'**
  String get learnViewProgress;

  /// No description provided for @learnChooseAnotherFilterToKeepLearningOr.
  ///
  /// In vi, this message translates to:
  /// **'Chọn bộ lọc khác để tiếp tục học hoặc ôn tập.'**
  String get learnChooseAnotherFilterToKeepLearningOr;

  /// No description provided for @learnNoSentenceLessonsRemainDueInThe.
  ///
  /// In vi, this message translates to:
  /// **'Không còn bài học câu nào đến hạn trong hàng đợi. Quay về Ôn hôm nay để xem tiến độ ngày.'**
  String get learnNoSentenceLessonsRemainDueInThe;

  /// No description provided for @learnLockedRememberAtLeast80OfComponent.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở khóa · Ghi nhớ ít nhất 80% số từ thành phần trong chủ đề để mở bài học câu.'**
  String get learnLockedRememberAtLeast80OfComponent;

  /// No description provided for @learnLatestAttemptDidNotMatch.
  ///
  /// In vi, this message translates to:
  /// **'Lần gần nhất: chưa khớp'**
  String get learnLatestAttemptDidNotMatch;

  /// No description provided for @learnPractiseThisSentenceAgain.
  ///
  /// In vi, this message translates to:
  /// **'Luyện lại câu này'**
  String get learnPractiseThisSentenceAgain;

  /// No description provided for @learnStudyReviewOffline.
  ///
  /// In vi, this message translates to:
  /// **'Học / Ôn ngoại tuyến'**
  String get learnStudyReviewOffline;

  /// No description provided for @learnPreparingTheSampleAndOnDeviceProcessor.
  ///
  /// In vi, this message translates to:
  /// **'Đang chuẩn bị mẫu và bộ xử lý trên máy…'**
  String get learnPreparingTheSampleAndOnDeviceProcessor;

  /// No description provided for @learnViewSampleVideoOrImages.
  ///
  /// In vi, this message translates to:
  /// **'Xem video hoặc ảnh mẫu'**
  String get learnViewSampleVideoOrImages;

  /// No description provided for @learnReloadMistakes.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại sổ lỗi'**
  String get learnReloadMistakes;

  /// No description provided for @learnViewSign.
  ///
  /// In vi, this message translates to:
  /// **'Xem ký hiệu'**
  String get learnViewSign;

  /// No description provided for @learnRealSignerSVideo.
  ///
  /// In vi, this message translates to:
  /// **'Video người ký thật'**
  String get learnRealSignerSVideo;

  /// No description provided for @learnStep22CameraPractice.
  ///
  /// In vi, this message translates to:
  /// **'Bước 2/2 · Thực hành camera'**
  String get learnStep22CameraPractice;

  /// No description provided for @learnYouAnsweredP0P1QuestionsAfterSubmitting.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã chọn {p0}/{p1} câu. Sau khi nộp, bạn có thể xem đáp án và gợi ý ôn tập.'**
  String learnYouAnsweredP0P1QuestionsAfterSubmitting(Object? p0, Object? p1);

  /// No description provided for @learnStartReview.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu ôn'**
  String get learnStartReview;

  /// No description provided for @learnReviewSentences.
  ///
  /// In vi, this message translates to:
  /// **'Ôn câu'**
  String get learnReviewSentences;

  /// No description provided for @learnTheSampleIsNotUsableYetReload.
  ///
  /// In vi, this message translates to:
  /// **'Mẫu chưa đủ điều kiện. Hãy tải lại bài học.'**
  String get learnTheSampleIsNotUsableYetReload;

  /// No description provided for @learnUnableToDeleteTheWordPleaseTry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa xóa được từ. Hãy thử lại.'**
  String get learnUnableToDeleteTheWordPleaseTry;

  /// No description provided for @learnTheTopicOrWordIsNoLonger.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề hoặc mục từ không còn khả dụng như bản tải cũ.'**
  String get learnTheTopicOrWordIsNoLonger;

  /// No description provided for @learnClearedTheEntireSequenceToStartAgain.
  ///
  /// In vi, this message translates to:
  /// **'Đã xóa toàn bộ thứ tự để xếp lại.'**
  String get learnClearedTheEntireSequenceToStartAgain;

  /// No description provided for @learnReviewed.
  ///
  /// In vi, this message translates to:
  /// **'Đã ôn'**
  String get learnReviewed;

  /// No description provided for @learnLearnMoreWordsToUnlockRemainingSentences.
  ///
  /// In vi, this message translates to:
  /// **'Học thêm từ để mở khóa câu còn lại'**
  String get learnLearnMoreWordsToUnlockRemainingSentences;

  /// No description provided for @learnYourDeviceIsProcessingFramesSlowlyThis.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị đang xử lý khung hình chậm. Lượt này chưa phản ánh chính xác động tác của bạn.'**
  String get learnYourDeviceIsProcessingFramesSlowlyThis;

  /// No description provided for @learnANetworkErrorPreventedLoadingTheVideo.
  ///
  /// In vi, this message translates to:
  /// **'Không tải được video do lỗi kết nối mạng. Hãy kiểm tra mạng rồi bấm “Thử tải lại”.'**
  String get learnANetworkErrorPreventedLoadingTheVideo;

  /// No description provided for @learnStep1WordReviewDuration.
  ///
  /// In vi, this message translates to:
  /// **'Bước 1 · Thời lượng ôn từ'**
  String get learnStep1WordReviewDuration;

  /// No description provided for @learnLocked.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở khóa'**
  String get learnLocked;

  /// No description provided for @learnWatchARealSignerAndChooseThe.
  ///
  /// In vi, this message translates to:
  /// **'Xem video người ký thật và chọn nghĩa đúng của câu.'**
  String get learnWatchARealSignerAndChooseThe;

  /// No description provided for @learnP0Words10WordsPage.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ · 10 từ/trang'**
  String learnP0Words10WordsPage(Object? p0);

  /// No description provided for @learnRecognitionDidNotMatchTheTargetWord.
  ///
  /// In vi, this message translates to:
  /// **'Nhận diện chưa khớp từ mục tiêu'**
  String get learnRecognitionDidNotMatchTheTargetWord;

  /// No description provided for @learnDataBasedSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý theo dữ liệu'**
  String get learnDataBasedSuggestions;

  /// No description provided for @learnNoHandsDetectedKeepYourFullHands.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy tay. Đưa trọn tay và mặt vào khung hình.'**
  String get learnNoHandsDetectedKeepYourFullHands;

  /// No description provided for @learnAttemptedP05Times.
  ///
  /// In vi, this message translates to:
  /// **'Đã thử {p0} / 5 lần'**
  String learnAttemptedP05Times(Object? p0);

  /// No description provided for @learnCloseAssistant.
  ///
  /// In vi, this message translates to:
  /// **'Đóng trợ lý'**
  String get learnCloseAssistant;

  /// No description provided for @learnStart.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu'**
  String get learnStart;

  /// No description provided for @learnPreviousStep.
  ///
  /// In vi, this message translates to:
  /// **'Bước trước'**
  String get learnPreviousStep;

  /// No description provided for @learnContinueYourLessonsAndReviewOnTime.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục bài học và ôn tập đúng lúc.'**
  String get learnContinueYourLessonsAndReviewOnTime;

  /// No description provided for @learnWordsActuallyRecordedOnThisDayIn.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách từ thực tế đã ghi nhận trong ngày, theo giờ Việt Nam.'**
  String get learnWordsActuallyRecordedOnThisDayIn;

  /// No description provided for @learnOnlyDownloadedWordCardsAreSupportedOffline.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ hỗ trợ thẻ từ đã tải khi ngoại tuyến. Ôn tập hôm nay (Today), luyện câu và chấm điểm chính thức cần có mạng để máy chủ xác nhận.'**
  String get learnOnlyDownloadedWordCardsAreSupportedOffline;

  /// No description provided for @learnResolveConflicts.
  ///
  /// In vi, this message translates to:
  /// **'Xử lý xung đột'**
  String get learnResolveConflicts;

  /// No description provided for @learnClearTheSearchOrSelectAllGroups.
  ///
  /// In vi, this message translates to:
  /// **'Thử xóa từ khóa hoặc chuyển về bộ lọc Tất cả nhóm.'**
  String get learnClearTheSearchOrSelectAllGroups;

  /// No description provided for @learnYouRememberedP0WordsAndNoneAre.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã nhớ {p0} từ và hôm nay chưa có từ nào đến lịch ôn lại. Các từ đã nhớ sẽ tự động quay lại đây sau vài ngày (3 → 7 → 14 → 30 ngày) theo lịch lặp lại ngắt quãng.'**
  String learnYouRememberedP0WordsAndNoneAre(Object? p0);

  /// No description provided for @learnHint.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý'**
  String get learnHint;

  /// No description provided for @learnTodaySGoals.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu hôm nay'**
  String get learnTodaySGoals;

  /// No description provided for @learnUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Không còn khả dụng'**
  String get learnUnavailable;

  /// No description provided for @learnDetectedP0HandsCompleteTheSignP1.
  ///
  /// In vi, this message translates to:
  /// **'Đã thấy {p0} tay. Làm trọn ký hiệu “{p1}”, rồi hạ tay để kết thúc động tác.'**
  String learnDetectedP0HandsCompleteTheSignP1(Object? p0, Object? p1);

  /// No description provided for @learnTemporaryLearningResult.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả học tạm'**
  String get learnTemporaryLearningResult;

  /// No description provided for @learnViewAllSubtopics.
  ///
  /// In vi, this message translates to:
  /// **'Xem tất cả chủ đề con'**
  String get learnViewAllSubtopics;

  /// No description provided for @learnNotStudiedP0.
  ///
  /// In vi, this message translates to:
  /// **'Chưa học ({p0})'**
  String learnNotStudiedP0(Object? p0);

  /// No description provided for @learnUsingYourPreviousFormatP0YourNew.
  ///
  /// In vi, this message translates to:
  /// **'Đang dùng hình thức bạn đã chọn trước đó ({p0}). Lựa chọn mới sẽ được nhớ cho lần ôn sau.'**
  String learnUsingYourPreviousFormatP0YourNew(Object? p0);

  /// No description provided for @learnPlayVideoP0.
  ///
  /// In vi, this message translates to:
  /// **'Phát video {p0}'**
  String learnPlayVideoP0(Object? p0);

  /// No description provided for @learnNewWordsCountWhenProgressIsFirst.
  ///
  /// In vi, this message translates to:
  /// **'Từ mới là lần đầu ghi nhận tiến độ của từ. Mục tiêu ôn cộng từ trong quiz chọn video/nhớ lại/camera đã được máy chủ ghi nhận và câu trong chế độ ôn đã được chấm, mỗi từ hoặc câu tính một lần trong ngày, kể cả trả lời sai. Ôn câu là mục tiêu mềm; có thể ôn tiếp sau khi đạt. Chi tiết từng ngày chỉ liệt kê từ.'**
  String get learnNewWordsCountWhenProgressIsFirst;

  /// No description provided for @learnTapCreateNewWordToAddYour.
  ///
  /// In vi, this message translates to:
  /// **'Bấm Tạo từ mới để thêm thẻ học đầu tiên.'**
  String get learnTapCreateNewWordToAddYour;

  /// No description provided for @learnPendingSyncDataNoLongerMatchesThis.
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu chờ đồng bộ không còn phù hợp với phiên học hiện tại.'**
  String get learnPendingSyncDataNoLongerMatchesThis;

  /// No description provided for @learnStartANewReview.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu lượt ôn mới'**
  String get learnStartANewReview;

  /// No description provided for @learnMovedP0ToPositionP1.
  ///
  /// In vi, this message translates to:
  /// **'Đã chuyển “{p0}” lên vị trí {p1}.'**
  String learnMovedP0ToPositionP1(Object? p0, Object? p1);

  /// No description provided for @learnNoTopicsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có chủ đề'**
  String get learnNoTopicsYet;

  /// No description provided for @learnUnableToLoadCameraPolicyCheckYour.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được chính sách camera. Hãy kiểm tra mạng và thử lại.'**
  String get learnUnableToLoadCameraPolicyCheckYour;

  /// No description provided for @learnAdvice.
  ///
  /// In vi, this message translates to:
  /// **'Lời khuyên'**
  String get learnAdvice;

  /// No description provided for @learnUse05PlaybackToObserveHand.
  ///
  /// In vi, this message translates to:
  /// **'• Chuyển tốc độ 0,5× trong trình phát để quan sát rõ hình dạng bàn tay, hướng di chuyển và nét mặt.'**
  String get learnUse05PlaybackToObserveHand;

  /// No description provided for @learnP0SubtopicsP1Groups.
  ///
  /// In vi, this message translates to:
  /// **'{p0} chủ đề nhỏ · {p1} nhóm'**
  String learnP0SubtopicsP1Groups(Object? p0, Object? p1);

  /// No description provided for @learnYourGoals.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu của bạn'**
  String get learnYourGoals;

  /// No description provided for @learnWordsUsingHintsOrSelfAssessmentStay.
  ///
  /// In vi, this message translates to:
  /// **'Từ có gợi ý hoặc tự đối chiếu vẫn ở Cần ôn. Phần này ghi nhận hiểu nghĩa, không chấm động tác.'**
  String get learnWordsUsingHintsOrSelfAssessmentStay;

  /// No description provided for @learnLatestAttemptMatched.
  ///
  /// In vi, this message translates to:
  /// **'Lần gần nhất: đã khớp'**
  String get learnLatestAttemptMatched;

  /// No description provided for @learnOpenCameraToCheckYourMovements.
  ///
  /// In vi, this message translates to:
  /// **'Mở camera để soi động tác'**
  String get learnOpenCameraToCheckYourMovements;

  /// No description provided for @learnSkipOptionalCamera.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua camera tùy chọn'**
  String get learnSkipOptionalCamera;

  /// No description provided for @learn1OpenAStudiedTopicSelectNeeds.
  ///
  /// In vi, this message translates to:
  /// **'1. Vào chủ đề đã học, chọn bộ lọc Cần ôn → Bắt đầu quiz ôn tập. Nếu chưa có từ ôn, chọn Cần ôn ở từ đang học cần luyện.\n2. Làm ký hiệu bằng camera, ghi nhận kết quả từng từ rồi nộp quiz.\n3. Các từ chưa khớp được xếp theo số lượt cần luyện trong 30 ngày.\nNếu lần gần nhất đã khớp, từ vẫn có thể còn trong danh sách do các lượt chưa khớp trước đó. Xem lại mẫu hoặc mở chủ đề để luyện tiếp.'**
  String get learn1OpenAStudiedTopicSelectNeeds;

  /// No description provided for @learnSearchMyWords.
  ///
  /// In vi, this message translates to:
  /// **'Tìm trong từ của tôi...'**
  String get learnSearchMyWords;

  /// No description provided for @learnUnableToPreparePracticeCheckYourConnection.
  ///
  /// In vi, this message translates to:
  /// **'Chưa chuẩn bị được bài luyện tập. Hãy kiểm tra mạng và thử lại.'**
  String get learnUnableToPreparePracticeCheckYourConnection;

  /// No description provided for @learnStatisticsGoals.
  ///
  /// In vi, this message translates to:
  /// **'Thống kê & mục tiêu'**
  String get learnStatisticsGoals;

  /// No description provided for @learnTopicGroupProgressP0RememberedP1Of.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ nhóm chủ đề {p0}: {p1} trên {p2} từ đã nhớ, {p3} phần trăm'**
  String learnTopicGroupProgressP0RememberedP1Of(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnTopicProgressRememberedP0OfP1Words.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ chủ đề: {p0} trên {p1} từ đã nhớ, {p2} phần trăm'**
  String learnTopicProgressRememberedP0OfP1Words(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnPractiseTheP0WordsShownOnThis.
  ///
  /// In vi, this message translates to:
  /// **'Luyện {p0} từ đang hiển thị trên trang này.'**
  String learnPractiseTheP0WordsShownOnThis(Object? p0);

  /// No description provided for @learnChooseReviewSession.
  ///
  /// In vi, this message translates to:
  /// **'Chọn lượt ôn'**
  String get learnChooseReviewSession;

  /// No description provided for @learnWeeklyGoalSaved.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu mục tiêu tuần.'**
  String get learnWeeklyGoalSaved;

  /// No description provided for @learnLastSyncedP0.
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ gần nhất: {p0}'**
  String learnLastSyncedP0(Object? p0);

  /// No description provided for @learnGetAShortPlanFocusedOnWords.
  ///
  /// In vi, this message translates to:
  /// **'Nhận kế hoạch ngắn, tập trung vào những từ bạn chưa tự nhớ.'**
  String get learnGetAShortPlanFocusedOnWords;

  /// No description provided for @learnMovementSequenceImageP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Thứ tự động tác · Ảnh {p0}/{p1}'**
  String learnMovementSequenceImageP0P1(Object? p0, Object? p1);

  /// No description provided for @learnSentenceReviewP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Ôn câu: {p0} · {p1}'**
  String learnSentenceReviewP0P1(Object? p0, Object? p1);

  /// No description provided for @learnP0SignsLearnWithoutACamera.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ký hiệu · Học không cần camera'**
  String learnP0SignsLearnWithoutACamera(Object? p0);

  /// No description provided for @learnDelete.
  ///
  /// In vi, this message translates to:
  /// **'Xóa'**
  String get learnDelete;

  /// No description provided for @learnTapToWatchSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Chạm để xem video ký hiệu'**
  String get learnTapToWatchSignVideo;

  /// No description provided for @learnPractiseTheseWords.
  ///
  /// In vi, this message translates to:
  /// **'Luyện các từ này'**
  String get learnPractiseTheseWords;

  /// No description provided for @learnWhatDoesThisSignMean.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu này có nghĩa là gì?'**
  String get learnWhatDoesThisSignMean;

  /// No description provided for @learnP0OfYourWords10WordsPage.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ của bạn · 10 từ/trang'**
  String learnP0OfYourWords10WordsPage(Object? p0);

  /// No description provided for @learnNoWordsP0OnThisDay.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ {p0} trong ngày này'**
  String learnNoWordsP0OnThisDay(Object? p0);

  /// No description provided for @learnUnableToReadDownloadsReopenTheApp.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đọc được bản tải xuống. Hãy mở lại ứng dụng.'**
  String get learnUnableToReadDownloadsReopenTheApp;

  /// No description provided for @learnStopCamera.
  ///
  /// In vi, this message translates to:
  /// **'Dừng camera'**
  String get learnStopCamera;

  /// No description provided for @learnLearning.
  ///
  /// In vi, this message translates to:
  /// **'Đang học'**
  String get learnLearning;

  /// No description provided for @learnAIAssistedFeedback.
  ///
  /// In vi, this message translates to:
  /// **'Nhận xét có AI hỗ trợ'**
  String get learnAIAssistedFeedback;

  /// No description provided for @learnPauseVideo.
  ///
  /// In vi, this message translates to:
  /// **'Tạm dừng video'**
  String get learnPauseVideo;

  /// No description provided for @learnP010Points.
  ///
  /// In vi, this message translates to:
  /// **'{p0} / 10 điểm'**
  String learnP010Points(Object? p0);

  /// No description provided for @learnRememberAtLeastP0P1ComponentWords.
  ///
  /// In vi, this message translates to:
  /// **'Cần ghi nhớ ít nhất {p0}/{p1} từ thành phần (≥ 80%) để mở khóa {p2}.'**
  String learnRememberAtLeastP0P1ComponentWords(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnP0WordsMovedToRemembered.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ chuyển sang Đã nhớ.'**
  String learnP0WordsMovedToRemembered(Object? p0);

  /// No description provided for @learnSavedTopic.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề đã lưu'**
  String get learnSavedTopic;

  /// No description provided for @learnUnableToConnectToTheServerYour.
  ///
  /// In vi, this message translates to:
  /// **'Chưa kết nối được máy chủ. Bài luyện tập được giữ để bạn thử lại.'**
  String get learnUnableToConnectToTheServerYour;

  /// No description provided for @learnYouHaveP0WordsDueForReview.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có {p0} từ đến hạn ôn tập'**
  String learnYouHaveP0WordsDueForReview(Object? p0);

  /// No description provided for @learnSkipSentences.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua phần câu'**
  String get learnSkipSentences;

  /// No description provided for @learnPrevious.
  ///
  /// In vi, this message translates to:
  /// **'Trước'**
  String get learnPrevious;

  /// No description provided for @learnTryAShorterKeywordOrAnotherTopic.
  ///
  /// In vi, this message translates to:
  /// **'Thử từ khóa ngắn hơn hoặc tìm tên chủ đề khác.'**
  String get learnTryAShorterKeywordOrAnotherTopic;

  /// No description provided for @learnStudy.
  ///
  /// In vi, this message translates to:
  /// **'Học'**
  String get learnStudy;

  /// No description provided for @learnQuestionAboutThisWord.
  ///
  /// In vi, this message translates to:
  /// **'Câu hỏi về từ đang học'**
  String get learnQuestionAboutThisWord;

  /// No description provided for @learnRecordingDuration.
  ///
  /// In vi, this message translates to:
  /// **'Thời lượng ghi hình'**
  String get learnRecordingDuration;

  /// No description provided for @learnCustom.
  ///
  /// In vi, this message translates to:
  /// **'Tùy chỉnh'**
  String get learnCustom;

  /// No description provided for @learnP0WordsDueSentenceCountUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ đến hạn · Chưa cập nhật được số câu'**
  String learnP0WordsDueSentenceCountUnavailable(Object? p0);

  /// No description provided for @learnDeleteWord.
  ///
  /// In vi, this message translates to:
  /// **'Xóa từ'**
  String get learnDeleteWord;

  /// No description provided for @learnSentenceReviewBatchComplete.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn tất đợt ôn câu!'**
  String get learnSentenceReviewBatchComplete;

  /// No description provided for @learnWhenIsThisWordUsed.
  ///
  /// In vi, this message translates to:
  /// **'Từ này dùng khi nào?'**
  String get learnWhenIsThisWordUsed;

  /// No description provided for @learnMoveP0Earlier.
  ///
  /// In vi, this message translates to:
  /// **'Di chuyển “{p0}” lên trước'**
  String learnMoveP0Earlier(Object? p0);

  /// No description provided for @learnSignForQuestionP0.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu câu {p0}'**
  String learnSignForQuestionP0(Object? p0);

  /// No description provided for @learnLastRecordedAtP0.
  ///
  /// In vi, this message translates to:
  /// **'Ghi nhận gần nhất lúc {p0}'**
  String learnLastRecordedAtP0(Object? p0);

  /// No description provided for @learnP0WordsAndSentencesDueAboutP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ và câu đến hạn · Khoảng {p1} phút'**
  String learnP0WordsAndSentencesDueAboutP1(Object? p0, Object? p1);

  /// No description provided for @learnFourDistinctVideosAndAnswersAreNeeded.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đủ bốn video và đáp án khác nhau để luyện tập.'**
  String get learnFourDistinctVideosAndAnswersAreNeeded;

  /// No description provided for @learnProgressHasBeenReset.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ đã được đặt lại.'**
  String get learnProgressHasBeenReset;

  /// No description provided for @learnLoadingReviewSchedule.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lịch ôn'**
  String get learnLoadingReviewSchedule;

  /// No description provided for @learnViewImageP0.
  ///
  /// In vi, this message translates to:
  /// **'Xem ảnh {p0}'**
  String learnViewImageP0(Object? p0);

  /// No description provided for @learnContinueLearningP0.
  ///
  /// In vi, this message translates to:
  /// **'Học tiếp: {p0}'**
  String learnContinueLearningP0(Object? p0);

  /// No description provided for @learnYourAnswerMatchesTheWordOrA.
  ///
  /// In vi, this message translates to:
  /// **'Nghĩa bạn nhập khớp từ hoặc tên gọi trong từ điển.'**
  String get learnYourAnswerMatchesTheWordOrA;

  /// No description provided for @learnContinueLesson.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục bài học'**
  String get learnContinueLesson;

  /// No description provided for @learnSync.
  ///
  /// In vi, this message translates to:
  /// **'đồng bộ'**
  String get learnSync;

  /// No description provided for @learnDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Từ điển'**
  String get learnDictionary;

  /// No description provided for @learnSentencesUnderstood.
  ///
  /// In vi, this message translates to:
  /// **'Câu đã hiểu'**
  String get learnSentencesUnderstood;

  /// No description provided for @learnViewFeedbackAndAShortReviewPlan.
  ///
  /// In vi, this message translates to:
  /// **'Xem nhận xét và kế hoạch ôn ngắn dựa trên bài vừa làm.'**
  String get learnViewFeedbackAndAShortReviewPlan;

  /// No description provided for @learnCompareYourMovementsWithTheSampleThis.
  ///
  /// In vi, this message translates to:
  /// **'So sánh động tác của bạn với mẫu. Phần này không chấm điểm và không ghi hình.'**
  String get learnCompareYourMovementsWithTheSampleThis;

  /// No description provided for @learnUnableToLoadContentPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được nội dung. Hãy thử lại.'**
  String get learnUnableToLoadContentPleaseTryAgain;

  /// No description provided for @learnStudyPractise.
  ///
  /// In vi, this message translates to:
  /// **'Học & luyện tập'**
  String get learnStudyPractise;

  /// No description provided for @learnSampleSimilarityP0OutOf100Pass.
  ///
  /// In vi, this message translates to:
  /// **'Mức giống mẫu {p0} trên 100, mốc đạt {p1} phần trăm. {p2}.'**
  String learnSampleSimilarityP0OutOf100Pass(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnReviewP0DueSentencesNow.
  ///
  /// In vi, this message translates to:
  /// **'Ôn ngay {p0} câu đến hạn'**
  String learnReviewP0DueSentencesNow(Object? p0);

  /// No description provided for @learnNoSentenceMistakesInTheLast7.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có lỗi câu trong 7 ngày gần nhất.'**
  String get learnNoSentenceMistakesInTheLast7;

  /// No description provided for @learnResultsSavedReturnToTodaySReview.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả đã được lưu. Quay về Ôn hôm nay để xem hàng đợi mới nhất.'**
  String get learnResultsSavedReturnToTodaySReview;

  /// No description provided for @learnNoTopicsInThisSectionYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có chủ đề trong mục này'**
  String get learnNoTopicsInThisSectionYet;

  /// No description provided for @learnShowP0MoreSubtopics.
  ///
  /// In vi, this message translates to:
  /// **'Xem thêm {p0} chủ đề con'**
  String learnShowP0MoreSubtopics(Object? p0);

  /// No description provided for @learnRetryReviewSchedule.
  ///
  /// In vi, this message translates to:
  /// **'Thử lại lịch ôn'**
  String get learnRetryReviewSchedule;

  /// No description provided for @learnStudyGoalComplete.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành mục tiêu học'**
  String get learnStudyGoalComplete;

  /// No description provided for @learnNotCorrectAfter5AttemptsYouCan.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đúng sau 5 lần thử. Bạn có thể chuyển sang câu khác.'**
  String get learnNotCorrectAfter5AttemptsYouCan;

  /// No description provided for @learnSyncing.
  ///
  /// In vi, this message translates to:
  /// **'Đang đồng bộ…'**
  String get learnSyncing;

  /// No description provided for @learnLastIncorrectAttemptP0.
  ///
  /// In vi, this message translates to:
  /// **'Lần sai gần nhất: {p0}'**
  String learnLastIncorrectAttemptP0(Object? p0);

  /// No description provided for @learnAddedP0AtPositionP1.
  ///
  /// In vi, this message translates to:
  /// **'Đã thêm “{p0}” vào vị trí {p1}.'**
  String learnAddedP0AtPositionP1(Object? p0, Object? p1);

  /// No description provided for @learnViewResults.
  ///
  /// In vi, this message translates to:
  /// **'Xem kết quả'**
  String get learnViewResults;

  /// No description provided for @learnUnableToLoadTheVideoTapReload.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được video. Hãy bấm “Thử tải lại” hoặc xem chuỗi ảnh bên dưới.'**
  String get learnUnableToLoadTheVideoTapReload;

  /// No description provided for @learnTodaySReviewQueueIsTemporarilyIncomplete.
  ///
  /// In vi, this message translates to:
  /// **'Hàng đợi Ôn hôm nay tạm thời chưa đầy đủ.'**
  String get learnTodaySReviewQueueIsTemporarilyIncomplete;

  /// No description provided for @learnRecordingProgress.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ ghi hình'**
  String get learnRecordingProgress;

  /// No description provided for @learnUnableToOpenReviewUpdateTheSchedule.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được lượt ôn. Hãy cập nhật lịch ôn và thử lại.'**
  String get learnUnableToOpenReviewUpdateTheSchedule;

  /// No description provided for @learnNoDateYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có ngày'**
  String get learnNoDateYet;

  /// No description provided for @learnNoConfirmedScoreYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có điểm xác nhận.'**
  String get learnNoConfirmedScoreYet;

  /// No description provided for @learnThisDeviceDoesNotSupportCameraProcessing.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị chưa hỗ trợ xử lý camera'**
  String get learnThisDeviceDoesNotSupportCameraProcessing;

  /// No description provided for @learnStartWithP0.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu với: {p0}'**
  String learnStartWithP0(Object? p0);

  /// No description provided for @learnViewStepP0OfP1.
  ///
  /// In vi, this message translates to:
  /// **'Xem bước {p0} trên {p1}'**
  String learnViewStepP0OfP1(Object? p0, Object? p1);

  /// No description provided for @learnUnableToGetAISuggestionsReviewResults.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lấy được gợi ý AI. Kết quả ôn tập đã được lưu.'**
  String get learnUnableToGetAISuggestionsReviewResults;

  /// No description provided for @learnTopicGroupP0P1SubtopicsP2Words.
  ///
  /// In vi, this message translates to:
  /// **'Nhóm chủ đề {p0}, {p1} chủ đề con, {p2} từ, đã nhớ {p3} trên {p4} từ'**
  String learnTopicGroupP0P1SubtopicsP2Words(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
  );

  /// No description provided for @learnSyncResults.
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ kết quả'**
  String get learnSyncResults;

  /// No description provided for @learnPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Hãy thử lại.'**
  String get learnPleaseTryAgain;

  /// No description provided for @learnOnlyRecordedAttemptsAppearHere.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ các lượt được ghi nhận mới xuất hiện ở đây.'**
  String get learnOnlyRecordedAttemptsAppearHere;

  /// No description provided for @learnP0QuizAttemptsTodayCountedAs1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} lượt quiz trong ngày, tính 1 từ ôn.'**
  String learnP0QuizAttemptsTodayCountedAs1(Object? p0);

  /// No description provided for @learnRememberedP0OfP1ComponentWordsAt.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ {p0} trên {p1} từ thành phần, cần tối thiểu {p2} từ để mở khóa'**
  String learnRememberedP0OfP1ComponentWordsAt(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnUseSavedPosition.
  ///
  /// In vi, this message translates to:
  /// **'Dùng vị trí đã lưu'**
  String get learnUseSavedPosition;

  /// No description provided for @learnP0Subtopics.
  ///
  /// In vi, this message translates to:
  /// **'{p0} chủ đề con'**
  String learnP0Subtopics(Object? p0);

  /// No description provided for @learnUnableToLoadTheSlowSampleCheck.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được mẫu chậm. Hãy kiểm tra mạng rồi thử lại.'**
  String get learnUnableToLoadTheSlowSampleCheck;

  /// No description provided for @learnContinueReview.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục ôn'**
  String get learnContinueReview;

  /// No description provided for @learnCopyOnThisDeviceReadyForOffline.
  ///
  /// In vi, this message translates to:
  /// **'Bản tải trên thiết bị · sẵn sàng khi mất mạng'**
  String get learnCopyOnThisDeviceReadyForOffline;

  /// No description provided for @learnYourPositionChangedOnAnotherDevice.
  ///
  /// In vi, this message translates to:
  /// **'Vị trí đã thay đổi trên thiết bị khác'**
  String get learnYourPositionChangedOnAnotherDevice;

  /// No description provided for @learnLearnSignsByTopic.
  ///
  /// In vi, this message translates to:
  /// **'Học ký hiệu theo chủ đề'**
  String get learnLearnSignsByTopic;

  /// No description provided for @learnUnlockedP0P1SentencesWatchAReal.
  ///
  /// In vi, this message translates to:
  /// **'Đã mở khóa {p0}/{p1} câu · Xem video người ký thật và chọn nghĩa đúng.'**
  String learnUnlockedP0P1SentencesWatchAReal(Object? p0, Object? p1);

  /// No description provided for @learnViewSummary.
  ///
  /// In vi, this message translates to:
  /// **'Xem tổng kết'**
  String get learnViewSummary;

  /// No description provided for @learnReviewAnswers.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại đáp án'**
  String get learnReviewAnswers;

  /// No description provided for @learnAllSignsInThisTopicGroupedAs.
  ///
  /// In vi, this message translates to:
  /// **'Tất cả ký hiệu trong chủ đề, chia theo trạng thái Chưa học và Đang học.'**
  String get learnAllSignsInThisTopicGroupedAs;

  /// No description provided for @learnThisWeek.
  ///
  /// In vi, this message translates to:
  /// **'Tuần này'**
  String get learnThisWeek;

  /// No description provided for @learnUnableToStartANewReview.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được lượt ôn mới.'**
  String get learnUnableToStartANewReview;

  /// No description provided for @learnViewEachStepP0FramesInSequence.
  ///
  /// In vi, this message translates to:
  /// **'Xem từng bước, {p0} khung hình theo thứ tự'**
  String learnViewEachStepP0FramesInSequence(Object? p0);

  /// No description provided for @learnStartTopic.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu chủ đề'**
  String get learnStartTopic;

  /// No description provided for @learnCollapseAll.
  ///
  /// In vi, this message translates to:
  /// **'Thu gọn tất cả'**
  String get learnCollapseAll;

  /// No description provided for @learnUnableToPlayTheSignVideoCheck.
  ///
  /// In vi, this message translates to:
  /// **'Không phát được video ký hiệu. Vui lòng kiểm tra kết nối rồi bấm “Thử tải lại”.'**
  String get learnUnableToPlayTheSignVideoCheck;

  /// No description provided for @learnTheModelNeedsMoreTimeToPrepare.
  ///
  /// In vi, this message translates to:
  /// **'Mô hình đang cần thêm thời gian để chuẩn bị. Bạn có thể chờ thêm hoặc thử lại.'**
  String get learnTheModelNeedsMoreTimeToPrepare;

  /// No description provided for @learnReturnToTheLessonAndCompleteCamera.
  ///
  /// In vi, this message translates to:
  /// **'Hãy quay lại bài học và hoàn thành thực hành camera trước khi xác nhận kết quả.'**
  String get learnReturnToTheLessonAndCompleteCamera;

  /// No description provided for @learnWordsJustReviewed.
  ///
  /// In vi, this message translates to:
  /// **'Những từ vừa ôn'**
  String get learnWordsJustReviewed;

  /// No description provided for @learnP0MoreToReachP1.
  ///
  /// In vi, this message translates to:
  /// **'Còn thiếu {p0}% để chạm mốc {p1}%'**
  String learnP0MoreToReachP1(Object? p0, Object? p1);

  /// No description provided for @learnScoringAndWaitingForServerConfirmation.
  ///
  /// In vi, this message translates to:
  /// **'Đang chấm và chờ xác nhận từ máy chủ…'**
  String get learnScoringAndWaitingForServerConfirmation;

  /// No description provided for @learnTheCameraIsOpenButRecognitionIs.
  ///
  /// In vi, this message translates to:
  /// **'Camera đã mở nhưng chưa kết nối được dịch vụ nhận diện. Hãy thử kết nối lại.'**
  String get learnTheCameraIsOpenButRecognitionIs;

  /// No description provided for @learnOfflineCameraPractice.
  ///
  /// In vi, this message translates to:
  /// **'Luyện camera ngoại tuyến'**
  String get learnOfflineCameraPractice;

  /// No description provided for @learnWordsOpenedButNotAnsweredCorrectlyOn.
  ///
  /// In vi, this message translates to:
  /// **'Từ đã mở xem nhưng chưa trả lời đúng ngay lần đầu trong luyện tập.'**
  String get learnWordsOpenedButNotAnsweredCorrectlyOn;

  /// No description provided for @learnSyncingPractice.
  ///
  /// In vi, this message translates to:
  /// **'Đang đồng bộ luyện tập…'**
  String get learnSyncingPractice;

  /// No description provided for @learnP0SentencesNeedReviewP1ResolvedP2.
  ///
  /// In vi, this message translates to:
  /// **'{p0} câu cần ôn · {p1} đã khắc phục · {p2} không còn khả dụng'**
  String learnP0SentencesNeedReviewP1ResolvedP2(
    Object? p0,
    Object? p1,
    Object? p2,
  );

  /// No description provided for @learnSearchP0Subtopics.
  ///
  /// In vi, this message translates to:
  /// **'Tìm trong {p0} chủ đề con...'**
  String learnSearchP0Subtopics(Object? p0);

  /// No description provided for @learnP0Learning.
  ///
  /// In vi, this message translates to:
  /// **'{p0} đang học'**
  String learnP0Learning(Object? p0);

  /// No description provided for @learnChooseAGoalFrom1To2000.
  ///
  /// In vi, this message translates to:
  /// **'Chọn mục tiêu từ 1 đến 2000.'**
  String get learnChooseAGoalFrom1To2000;

  /// No description provided for @learnYouCompletedBothGoalsToday.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã hoàn thành cả hai mục tiêu hôm nay!'**
  String get learnYouCompletedBothGoalsToday;

  /// No description provided for @learnSocialUseVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Ứng dụng trong xã hội'**
  String get learnSocialUseVietnamese;

  /// No description provided for @learnIncorrectP0P1AttemptsP2.
  ///
  /// In vi, this message translates to:
  /// **'Sai {p0}/{p1} lượt · {p2}%'**
  String learnIncorrectP0P1AttemptsP2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnReviewP0DueWords.
  ///
  /// In vi, this message translates to:
  /// **'Ôn {p0} từ đến hạn'**
  String learnReviewP0DueWords(Object? p0);

  /// No description provided for @learnYourShouldersAndUpperBodyAreUnclear.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy rõ vai và thân trên - lùi máy và tăng ánh sáng phía trước.'**
  String get learnYourShouldersAndUpperBodyAreUnclear;

  /// No description provided for @learnReviewSigns.
  ///
  /// In vi, this message translates to:
  /// **'Ôn ký hiệu'**
  String get learnReviewSigns;

  /// No description provided for @learnCameraPracticeAttempt.
  ///
  /// In vi, this message translates to:
  /// **'Lượt luyện camera'**
  String get learnCameraPracticeAttempt;

  /// No description provided for @learnHowGoalsAreCounted.
  ///
  /// In vi, this message translates to:
  /// **'Cách tính mục tiêu'**
  String get learnHowGoalsAreCounted;

  /// No description provided for @learnKeepPractising.
  ///
  /// In vi, this message translates to:
  /// **'Luyện tiếp'**
  String get learnKeepPractising;

  /// No description provided for @learnWordsToStrengthen.
  ///
  /// In vi, this message translates to:
  /// **'Từ cần củng cố'**
  String get learnWordsToStrengthen;

  /// No description provided for @learnGoToPractice.
  ///
  /// In vi, this message translates to:
  /// **'Sang luyện tập'**
  String get learnGoToPractice;

  /// No description provided for @learnTheSessionChangedReloadedTheServerS.
  ///
  /// In vi, this message translates to:
  /// **'Phiên đã thay đổi. Đã tải lại trạng thái từ máy chủ.'**
  String get learnTheSessionChangedReloadedTheServerS;

  /// No description provided for @learnCheckingSequence.
  ///
  /// In vi, this message translates to:
  /// **'Đang chấm thứ tự…'**
  String get learnCheckingSequence;

  /// No description provided for @learnUnableToSaveTheCameraResult.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được kết quả camera.'**
  String get learnUnableToSaveTheCameraResult;

  /// No description provided for @learnSearchWordsOrTopics.
  ///
  /// In vi, this message translates to:
  /// **'Tìm từ hoặc chủ đề...'**
  String get learnSearchWordsOrTopics;

  /// No description provided for @learnP0WordsP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ {p1}'**
  String learnP0WordsP1(Object? p0, Object? p1);

  /// No description provided for @learnReloadLesson.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại bài học'**
  String get learnReloadLesson;

  /// No description provided for @learnFindATopicYouLike.
  ///
  /// In vi, this message translates to:
  /// **'Tìm chủ đề bạn quan tâm...'**
  String get learnFindATopicYouLike;

  /// No description provided for @learnNoCameraFound.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy camera'**
  String get learnNoCameraFound;

  /// No description provided for @learnUnableToUpdateStorageReopenThisScreen.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cập nhật được bộ nhớ. Hãy mở lại màn hình rồi thử lại.'**
  String get learnUnableToUpdateStorageReopenThisScreen;

  /// No description provided for @learnSavingReview.
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu bài…'**
  String get learnSavingReview;

  /// No description provided for @learnThisQuestionAttemptExpiredAfter30Minutes.
  ///
  /// In vi, this message translates to:
  /// **'Lượt câu hỏi đã quá hạn 30 phút. Hãy tạo lượt mới để tiếp tục.'**
  String get learnThisQuestionAttemptExpiredAfter30Minutes;

  /// No description provided for @learnSignPassAtP0.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu · Đạt ≥ {p0}%'**
  String learnSignPassAtP0(Object? p0);

  /// No description provided for @learnRememberedWordsWithAutomaticSpacedReviewAfter.
  ///
  /// In vi, this message translates to:
  /// **'Các từ đã ghi nhớ và sẽ tự động nhắc ôn theo lịch giãn cách 3 → 7 → 14 → 30 ngày.'**
  String get learnRememberedWordsWithAutomaticSpacedReviewAfter;

  /// No description provided for @learnNotYetRecalled.
  ///
  /// In vi, this message translates to:
  /// **'Chưa nhớ'**
  String get learnNotYetRecalled;

  /// No description provided for @learnRememberedP0P1Words.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ {p0}/{p1} từ'**
  String learnRememberedP0P1Words(Object? p0, Object? p1);

  /// No description provided for @learnYourAccountChangedReopenYourGoals.
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản đã thay đổi. Hãy mở lại mục tiêu.'**
  String get learnYourAccountChangedReopenYourGoals;

  /// No description provided for @learnRelatedOrOppositeWords.
  ///
  /// In vi, this message translates to:
  /// **'Từ trái nghĩa hoặc gần nghĩa?'**
  String get learnRelatedOrOppositeWords;

  /// No description provided for @learnSourceP0.
  ///
  /// In vi, this message translates to:
  /// **'Nguồn: {p0}'**
  String learnSourceP0(Object? p0);

  /// No description provided for @learnSavedStatusIsTheLatestWordUpdate.
  ///
  /// In vi, this message translates to:
  /// **'Trạng thái đã lưu là lần cập nhật gần nhất của từ chưa có nhật ký từng lượt.'**
  String get learnSavedStatusIsTheLatestWordUpdate;

  /// No description provided for @learnTheAssistantIsAnswering.
  ///
  /// In vi, this message translates to:
  /// **'Trợ lý đang trả lời…'**
  String get learnTheAssistantIsAnswering;

  /// No description provided for @learnNextWord.
  ///
  /// In vi, this message translates to:
  /// **'Từ tiếp theo'**
  String get learnNextWord;

  /// No description provided for @learnLoadingCameraPolicy.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải chính sách camera…'**
  String get learnLoadingCameraPolicy;

  /// No description provided for @learnUnableToLoadReview.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được bài ôn tập.'**
  String get learnUnableToLoadReview;

  /// No description provided for @learnOpeningReview.
  ///
  /// In vi, this message translates to:
  /// **'Đang mở lượt ôn…'**
  String get learnOpeningReview;

  /// No description provided for @learnCheckAnswer.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra đáp án'**
  String get learnCheckAnswer;

  /// No description provided for @learnContinueSentenceReviewFlexibleGoal.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục ôn câu (mục tiêu mềm)'**
  String get learnContinueSentenceReviewFlexibleGoal;

  /// No description provided for @learnWordsNotYetRememberedAnswerCorrectlyOn.
  ///
  /// In vi, this message translates to:
  /// **'Các từ chưa đạt “Đã nhớ”. Trả lời đúng ngay lần đầu trong luyện tập để chuyển sang Đã nhớ.'**
  String get learnWordsNotYetRememberedAnswerCorrectlyOn;

  /// No description provided for @learnP0Minutes.
  ///
  /// In vi, this message translates to:
  /// **'{p0} phút'**
  String learnP0Minutes(Object? p0);

  /// No description provided for @learnViewSummaryReturnToTodaySReview.
  ///
  /// In vi, this message translates to:
  /// **'Xem tổng kết & về Ôn hôm nay'**
  String get learnViewSummaryReturnToTodaySReview;

  /// No description provided for @learnRecallProgress.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ ghi nhớ'**
  String get learnRecallProgress;

  /// No description provided for @learnReady.
  ///
  /// In vi, this message translates to:
  /// **'Sẵn sàng'**
  String get learnReady;

  /// No description provided for @learnWordsAnsweredIncorrectlyInTheLastP0.
  ///
  /// In vi, this message translates to:
  /// **'Các từ đã trả lời sai trong {p0} ngày gần nhất.'**
  String learnWordsAnsweredIncorrectlyInTheLastP0(Object? p0);

  /// No description provided for @learnWeeklyGoalUnit.
  ///
  /// In vi, this message translates to:
  /// **'Đơn vị mục tiêu tuần'**
  String get learnWeeklyGoalUnit;

  /// No description provided for @learnInvalidRecognitionResponseReconnectTheCamera.
  ///
  /// In vi, this message translates to:
  /// **'Phản hồi nhận diện không hợp lệ. Hãy kết nối lại camera.'**
  String get learnInvalidRecognitionResponseReconnectTheCamera;

  /// No description provided for @learnStatusLegend.
  ///
  /// In vi, this message translates to:
  /// **'Chú thích trạng thái'**
  String get learnStatusLegend;

  /// No description provided for @learnUnderstoodP0OfP1SentenceLessonsUnlocked.
  ///
  /// In vi, this message translates to:
  /// **'Đã hiểu {p0} trên {p1} bài học câu, đã mở khóa {p2} trên {p3} câu'**
  String learnUnderstoodP0OfP1SentenceLessonsUnlocked(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnRemoveP0FromTheSequence.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ “{p0}” khỏi thứ tự'**
  String learnRemoveP0FromTheSequence(Object? p0);

  /// No description provided for @learnThisWordWillBeRemovedFromYour.
  ///
  /// In vi, this message translates to:
  /// **'Từ này sẽ được xóa khỏi danh sách riêng của bạn.'**
  String get learnThisWordWillBeRemovedFromYour;

  /// No description provided for @learnExpandAll.
  ///
  /// In vi, this message translates to:
  /// **'Mở rộng tất cả'**
  String get learnExpandAll;

  /// No description provided for @learnNoSentencesDueForReview.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có câu đến hạn ôn'**
  String get learnNoSentencesDueForReview;

  /// No description provided for @learnThePreviousAttemptDidNotPassPerform.
  ///
  /// In vi, this message translates to:
  /// **'Lần trước chưa đạt. Hãy thực hiện lại ký hiệu theo mẫu.'**
  String get learnThePreviousAttemptDidNotPassPerform;

  /// No description provided for @learnP0SentenceItemsIn7Days.
  ///
  /// In vi, this message translates to:
  /// **'{p0} mục câu trong 7 ngày'**
  String learnP0SentenceItemsIn7Days(Object? p0);

  /// No description provided for @learnWordTopic.
  ///
  /// In vi, this message translates to:
  /// **'Từ / Chủ đề'**
  String get learnWordTopic;

  /// No description provided for @learnSignsInSentencesP0P1Correct.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu trong câu: đúng {p0}/{p1} câu.'**
  String learnSignsInSentencesP0P1Correct(Object? p0, Object? p1);

  /// No description provided for @learnKeepYourHandsInTheFrameThroughout.
  ///
  /// In vi, this message translates to:
  /// **'Hãy giữ tay trong khung hình suốt động tác rồi thử lại.'**
  String get learnKeepYourHandsInTheFrameThroughout;

  /// No description provided for @learnTodaySReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn hôm nay'**
  String get learnTodaySReview;

  /// No description provided for @learnFinishingAReviewImmediatelyUpdatesWhatRemains.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn tất lượt ôn sẽ cập nhật ngay phần còn lại trong mục tiêu hôm nay.'**
  String get learnFinishingAReviewImmediatelyUpdatesWhatRemains;

  /// No description provided for @learnP0SubtopicsP1Words.
  ///
  /// In vi, this message translates to:
  /// **'{p0} chủ đề con · {p1} từ'**
  String learnP0SubtopicsP1Words(Object? p0, Object? p1);

  /// No description provided for @learnLearningOptions.
  ///
  /// In vi, this message translates to:
  /// **'Tùy chọn học tập'**
  String get learnLearningOptions;

  /// No description provided for @learnChooseAWordBelowToStudyAnd.
  ///
  /// In vi, this message translates to:
  /// **'Chọn một từ bên dưới để học và hoàn thành luyện tập (trả lời đúng ngay lần đầu để chuyển sang “Đã nhớ”).'**
  String get learnChooseAWordBelowToStudyAnd;

  /// No description provided for @learnStudyCountsSelfAssessedWordsReviewCounts.
  ///
  /// In vi, this message translates to:
  /// **'Học: số từ tự đánh giá. Ôn: số từ trong quiz camera đã hoàn tất. Mỗi từ chỉ tính một lần mỗi ngày trong từng nhóm; lịch sử cũ chỉ có trạng thái không được coi là một lượt học.'**
  String get learnStudyCountsSelfAssessedWordsReviewCounts;

  /// No description provided for @learnViewRecordedWordsStudyTimesAndReview.
  ///
  /// In vi, this message translates to:
  /// **'Xem các từ đã ghi nhận, thời điểm học và kết quả ôn tập, mới nhất trước.'**
  String get learnViewRecordedWordsStudyTimesAndReview;

  /// No description provided for @learnANetworkErrorPreventedLoadingTheSign.
  ///
  /// In vi, this message translates to:
  /// **'Không tải được video ký hiệu do lỗi kết nối mạng. Hãy kiểm tra mạng rồi bấm “Thử tải lại”.'**
  String get learnANetworkErrorPreventedLoadingTheSign;

  /// No description provided for @learnSomeComponentSignsInThisSentenceAre.
  ///
  /// In vi, this message translates to:
  /// **'Một số ký hiệu thành phần của câu này hiện chưa xuất bản đầy đủ nên hệ thống chưa thể mở khóa.'**
  String get learnSomeComponentSignsInThisSentenceAre;

  /// No description provided for @learnNoActivityInThisPeriodYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có hoạt động trong kỳ.'**
  String get learnNoActivityInThisPeriodYet;

  /// No description provided for @learnSyncConflictOpenOfflineRecovery.
  ///
  /// In vi, this message translates to:
  /// **'Có xung đột đồng bộ · Mở xử lý ngoại tuyến'**
  String get learnSyncConflictOpenOfflineRecovery;

  /// No description provided for @learnSentenceMistakes7Days.
  ///
  /// In vi, this message translates to:
  /// **'Lỗi câu · 7 ngày'**
  String get learnSentenceMistakes7Days;

  /// No description provided for @learnRemainingToday.
  ///
  /// In vi, this message translates to:
  /// **'Còn lại hôm nay'**
  String get learnRemainingToday;

  /// No description provided for @learnNeedsMorePractice.
  ///
  /// In vi, this message translates to:
  /// **'Cần luyện thêm'**
  String get learnNeedsMorePractice;

  /// No description provided for @learnSavedResultP010Points.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả đã lưu: {p0} / 10 điểm'**
  String learnSavedResultP010Points(Object? p0);

  /// No description provided for @learnExploreTopics.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá chủ đề'**
  String get learnExploreTopics;

  /// No description provided for @learnNextTopic.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề tiếp'**
  String get learnNextTopic;

  /// No description provided for @learnMoveP0Later.
  ///
  /// In vi, this message translates to:
  /// **'Di chuyển “{p0}” xuống sau'**
  String learnMoveP0Later(Object? p0);

  /// No description provided for @learnStartLearning.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu học'**
  String get learnStartLearning;

  /// No description provided for @learnYouHaveNotFinishedThisReviewChecked.
  ///
  /// In vi, this message translates to:
  /// **'Bạn chưa hoàn tất lượt ôn. Câu đã đối chiếu sẽ được giữ; bạn có thể lưu bài và ôn tiếp sau.'**
  String get learnYouHaveNotFinishedThisReviewChecked;

  /// No description provided for @learnCollapseLearningTips.
  ///
  /// In vi, this message translates to:
  /// **'Thu gọn mẹo học'**
  String get learnCollapseLearningTips;

  /// No description provided for @learnSeconds.
  ///
  /// In vi, this message translates to:
  /// **'giây'**
  String get learnSeconds;

  /// No description provided for @learnWeeklyGoalP0P1P2.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu tuần: {p0}/{p1} {p2}'**
  String learnWeeklyGoalP0P1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnBackToCollection.
  ///
  /// In vi, this message translates to:
  /// **'Về bộ sưu tập'**
  String get learnBackToCollection;

  /// No description provided for @learnUnableToSaveGoalsPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được mục tiêu. Hãy thử lại.'**
  String get learnUnableToSaveGoalsPleaseTryAgain;

  /// No description provided for @learnComplete.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành'**
  String get learnComplete;

  /// No description provided for @learnWordsAnsweredCorrectlyOnTheFirstPractice.
  ///
  /// In vi, this message translates to:
  /// **'Từ đã trả lời đúng ngay lần đầu trong phần luyện tập.'**
  String get learnWordsAnsweredCorrectlyOnTheFirstPractice;

  /// No description provided for @learnUnlocksAfterThePreviousLessonTapTo.
  ///
  /// In vi, this message translates to:
  /// **', mở sau bài trước, chạm để xem nhanh'**
  String get learnUnlocksAfterThePreviousLessonTapTo;

  /// No description provided for @learnViewUnlockRequirements.
  ///
  /// In vi, this message translates to:
  /// **'Xem điều kiện mở'**
  String get learnViewUnlockRequirements;

  /// No description provided for @learnGiveAnExampleSentenceUsingThisWord.
  ///
  /// In vi, this message translates to:
  /// **'Cho ví dụ câu dùng từ này'**
  String get learnGiveAnExampleSentenceUsingThisWord;

  /// No description provided for @learnUnableToCheckYourAnswerIsKept.
  ///
  /// In vi, this message translates to:
  /// **'Chưa kiểm tra được. Câu bạn nhập vẫn được giữ để thử lại.'**
  String get learnUnableToCheckYourAnswerIsKept;

  /// No description provided for @learnActivity.
  ///
  /// In vi, this message translates to:
  /// **'Hoạt động'**
  String get learnActivity;

  /// No description provided for @learnScoring.
  ///
  /// In vi, this message translates to:
  /// **'Đang chấm…'**
  String get learnScoring;

  /// No description provided for @learnLoadingSentenceMistakes.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lỗi câu'**
  String get learnLoadingSentenceMistakes;

  /// No description provided for @learnComparisonScoreBarPassThresholdP0Percent.
  ///
  /// In vi, this message translates to:
  /// **'Thanh điểm đối chiếu, mốc đạt {p0} phần trăm. {p1}.'**
  String learnComparisonScoreBarPassThresholdP0Percent(Object? p0, Object? p1);

  /// No description provided for @learnUnableToOpenTheCameraYouCan.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được camera. Bạn vẫn có thể xem mẫu và ôn tiếp.'**
  String get learnUnableToOpenTheCameraYouCan;

  /// No description provided for @learnLearningWordStatusLegend.
  ///
  /// In vi, this message translates to:
  /// **'Chú thích trạng thái từ học'**
  String get learnLearningWordStatusLegend;

  /// No description provided for @learnThisBatchP0P1DueSentencesUp.
  ///
  /// In vi, this message translates to:
  /// **'Đợt này {p0}/{p1} câu đến hạn (tối đa {p2} câu/đợt).'**
  String learnThisBatchP0P1DueSentencesUp(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnNoComparisonSampleIsAvailableYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có mẫu đối chiếu khả dụng.'**
  String get learnNoComparisonSampleIsAvailableYet;

  /// No description provided for @learnFavouriteSigns.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu yêu thích'**
  String get learnFavouriteSigns;

  /// No description provided for @learnIExpressedTheSameMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Tôi diễn đạt cùng nghĩa'**
  String get learnIExpressedTheSameMeaning;

  /// No description provided for @learnCorrect.
  ///
  /// In vi, this message translates to:
  /// **'Chính xác!'**
  String get learnCorrect;

  /// No description provided for @learnUnableToSaveYourSelfAssessmentPlease.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được phần tự đối chiếu. Hãy thử lại.'**
  String get learnUnableToSaveYourSelfAssessmentPlease;

  /// No description provided for @learnContinueRecallReview.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục bài tự nhớ nghĩa'**
  String get learnContinueRecallReview;

  /// No description provided for @learnComeBackWhenThisTopicHasMore.
  ///
  /// In vi, this message translates to:
  /// **'Hãy quay lại khi chủ đề có thêm từ.'**
  String get learnComeBackWhenThisTopicHasMore;

  /// No description provided for @learnDeleteP0.
  ///
  /// In vi, this message translates to:
  /// **'Xóa “{p0}”?'**
  String learnDeleteP0(Object? p0);

  /// No description provided for @learnWhenStorageIsFullTheLeastUsed.
  ///
  /// In vi, this message translates to:
  /// **'Khi đầy, chủ đề ít dùng nhất được xóa tự động. Kết quả chưa đồng bộ luôn được giữ lại.'**
  String get learnWhenStorageIsFullTheLeastUsed;

  /// No description provided for @learnPracticeResults.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả luyện tập'**
  String get learnPracticeResults;

  /// No description provided for @learnUnableToLoadTheWeeklyGoalPlease.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được mục tiêu tuần. Hãy thử lại.'**
  String get learnUnableToLoadTheWeeklyGoalPlease;

  /// No description provided for @learnShowingFiguresFromTheLastUpdate.
  ///
  /// In vi, this message translates to:
  /// **'Đang giữ số liệu lần cập nhật trước'**
  String get learnShowingFiguresFromTheLastUpdate;

  /// No description provided for @learnOpeningPractice.
  ///
  /// In vi, this message translates to:
  /// **'Đang mở bài luyện…'**
  String get learnOpeningPractice;

  /// No description provided for @learnOpenWordLessonNow.
  ///
  /// In vi, this message translates to:
  /// **'Mở bài từ ngay'**
  String get learnOpenWordLessonNow;

  /// No description provided for @learnUnableToSaveResultsKeepThisScreen.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được kết quả. Hãy giữ màn hình và thử lại.'**
  String get learnUnableToSaveResultsKeepThisScreen;

  /// No description provided for @learnManageDownloads.
  ///
  /// In vi, this message translates to:
  /// **'Quản lý tải'**
  String get learnManageDownloads;

  /// No description provided for @learnThisSessionHasUpToP0Words.
  ///
  /// In vi, this message translates to:
  /// **'Lượt này ước tính tối đa {p0} từ (tối đa 20 từ/lượt và trong mục tiêu còn lại hôm nay).'**
  String learnThisSessionHasUpToP0Words(Object? p0);

  /// No description provided for @learnNoMatchingWordsOnThisPageChoose.
  ///
  /// In vi, this message translates to:
  /// **'Không có từ phù hợp trên trang này. Hãy chọn trang khác hoặc xem tất cả.'**
  String get learnNoMatchingWordsOnThisPageChoose;

  /// No description provided for @learnPassAtP0.
  ///
  /// In vi, this message translates to:
  /// **'Đạt từ {p0}%'**
  String learnPassAtP0(Object? p0);

  /// No description provided for @learnOpenViewEachStepToCompareEach.
  ///
  /// In vi, this message translates to:
  /// **'• Mở “Xem từng bước” nếu cần đối chiếu chậm từng nhịp động tác trước khi luyện camera.'**
  String get learnOpenViewEachStepToCompareEach;

  /// No description provided for @learnReviewSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý ôn tập'**
  String get learnReviewSuggestions;

  /// No description provided for @learnSort.
  ///
  /// In vi, this message translates to:
  /// **'Sắp xếp'**
  String get learnSort;

  /// No description provided for @learnTodaySReviewSentences.
  ///
  /// In vi, this message translates to:
  /// **'Ôn hôm nay · Câu'**
  String get learnTodaySReviewSentences;

  /// No description provided for @learnFrom1To2000.
  ///
  /// In vi, this message translates to:
  /// **'Từ 1 đến 2000'**
  String get learnFrom1To2000;

  /// No description provided for @learnSignVideoReloaded.
  ///
  /// In vi, this message translates to:
  /// **'Đã tải lại video ký hiệu.'**
  String get learnSignVideoReloaded;

  /// No description provided for @learnThisBatchP0P1SentencesReviewedP2.
  ///
  /// In vi, this message translates to:
  /// **'Đợt này {p0}{p1} câu · Đã ôn {p2}/{p3}'**
  String learnThisBatchP0P1SentencesReviewedP2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnReconnect.
  ///
  /// In vi, this message translates to:
  /// **'Thử kết nối lại'**
  String get learnReconnect;

  /// No description provided for @learnAbout2MBPerWordIncludingVideos.
  ///
  /// In vi, this message translates to:
  /// **'Ước tính khoảng 2 MB mỗi từ, bao gồm video, ảnh và mẫu camera.'**
  String get learnAbout2MBPerWordIncludingVideos;

  /// No description provided for @learnOpenTopicsInProgress.
  ///
  /// In vi, this message translates to:
  /// **'Mở chủ đề đang học'**
  String get learnOpenTopicsInProgress;

  /// No description provided for @learnStillNeed.
  ///
  /// In vi, this message translates to:
  /// **'Còn thiếu '**
  String get learnStillNeed;

  /// No description provided for @learnLicenceP0.
  ///
  /// In vi, this message translates to:
  /// **'Giấy phép: {p0}'**
  String learnLicenceP0(Object? p0);

  /// No description provided for @learnFrameRateIsLowCloseOtherApps.
  ///
  /// In vi, this message translates to:
  /// **'Tốc độ khung hình thấp; hãy đóng bớt ứng dụng và tăng ánh sáng phía trước.'**
  String get learnFrameRateIsLowCloseOtherApps;

  /// No description provided for @learnTodaySPlan.
  ///
  /// In vi, this message translates to:
  /// **'Hôm nay nên làm'**
  String get learnTodaySPlan;

  /// No description provided for @learnReviewOnTime.
  ///
  /// In vi, this message translates to:
  /// **'Ôn đúng lúc'**
  String get learnReviewOnTime;

  /// No description provided for @learnAnswerP0P1P2.
  ///
  /// In vi, this message translates to:
  /// **'Đáp án {p0}: {p1}{p2}'**
  String learnAnswerP0P1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnReadyToTurnOnTheCamera.
  ///
  /// In vi, this message translates to:
  /// **'Sẵn sàng bật camera'**
  String get learnReadyToTurnOnTheCamera;

  /// No description provided for @learnReachRemembered.
  ///
  /// In vi, this message translates to:
  /// **'Đạt “Đã nhớ”'**
  String get learnReachRemembered;

  /// No description provided for @learnLearningTips.
  ///
  /// In vi, this message translates to:
  /// **'Mẹo học'**
  String get learnLearningTips;

  /// No description provided for @learnRememberedWordsDueForPeriodicSpacedReview.
  ///
  /// In vi, this message translates to:
  /// **'Từ đã nhớ đã đến ngày ôn tập định kỳ (lặp lại ngắt quãng).'**
  String get learnRememberedWordsDueForPeriodicSpacedReview;

  /// No description provided for @learnProgressChangedDuringTheReviewTheLatest.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ đã đổi trong lúc làm bài; giữ trạng thái mới nhất.'**
  String get learnProgressChangedDuringTheReviewTheLatest;

  /// No description provided for @learnStatus.
  ///
  /// In vi, this message translates to:
  /// **'Trạng thái'**
  String get learnStatus;

  /// No description provided for @learnReviewQuiz.
  ///
  /// In vi, this message translates to:
  /// **'Quiz ôn tập'**
  String get learnReviewQuiz;

  /// No description provided for @learnOpenTopicGroupP0.
  ///
  /// In vi, this message translates to:
  /// **'Mở nhóm chủ đề {p0}'**
  String learnOpenTopicGroupP0(Object? p0);

  /// No description provided for @learnCorrectOnFirstAttemptThisSession.
  ///
  /// In vi, this message translates to:
  /// **'Đúng ngay lần đầu (phiên này)'**
  String get learnCorrectOnFirstAttemptThisSession;

  /// No description provided for @learnReadyToMoveToTheNextLesson.
  ///
  /// In vi, this message translates to:
  /// **'Đã sẵn sàng chuyển sang bài tiếp theo.'**
  String get learnReadyToMoveToTheNextLesson;

  /// No description provided for @learnSelfAssessment.
  ///
  /// In vi, this message translates to:
  /// **'Tự đánh giá'**
  String get learnSelfAssessment;

  /// No description provided for @learnYourTrialSessionExpiredSignInTo.
  ///
  /// In vi, this message translates to:
  /// **'Phiên dùng thử đã hết hạn. Hãy đăng nhập để tiếp tục.'**
  String get learnYourTrialSessionExpiredSignInTo;

  /// No description provided for @learnWhatWouldYouLikeToKnowAbout.
  ///
  /// In vi, this message translates to:
  /// **'Bạn muốn hỏi gì về từ đang học? Trợ lý trả lời theo từ điển; hãy xem video mẫu để quan sát động tác.'**
  String get learnWhatWouldYouLikeToKnowAbout;

  /// No description provided for @learnDownloadedManageDownload.
  ///
  /// In vi, this message translates to:
  /// **'Đã tải ngoại tuyến · Mở quản lý bản tải'**
  String get learnDownloadedManageDownload;

  /// No description provided for @learnLessonList.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách bài'**
  String get learnLessonList;

  /// No description provided for @learnKeepYourFaceShouldersAndBothHands.
  ///
  /// In vi, this message translates to:
  /// **'Giữ mặt, vai và hai tay trong khung rồi bắt đầu.'**
  String get learnKeepYourFaceShouldersAndBothHands;

  /// No description provided for @learnHintUsed.
  ///
  /// In vi, this message translates to:
  /// **'Đã dùng gợi ý'**
  String get learnHintUsed;

  /// No description provided for @learnP0ResultsPendingSync.
  ///
  /// In vi, this message translates to:
  /// **'{p0} kết quả chờ đồng bộ'**
  String learnP0ResultsPendingSync(Object? p0);

  /// No description provided for @learnAnswerVietnameseP0.
  ///
  /// In vi, this message translates to:
  /// **'Đáp án: {p0}'**
  String learnAnswerVietnameseP0(Object? p0);

  /// No description provided for @learnYourHandsAreUnclearMoveThemInto.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy rõ bàn tay - đưa tay vào vùng sáng và tránh che khuất.'**
  String get learnYourHandsAreUnclearMoveThemInto;

  /// No description provided for @learnEachQuestionAttemptCanBeSubmittedOnce.
  ///
  /// In vi, this message translates to:
  /// **'Mỗi lượt câu hỏi chỉ nộp một lần. Xem lại video rồi tạo lượt mới để thử lại với thứ tự đáp án mới.'**
  String get learnEachQuestionAttemptCanBeSubmittedOnce;

  /// No description provided for @learnBackToTodaySReviewP0Words.
  ///
  /// In vi, this message translates to:
  /// **'Về Ôn hôm nay ({p0} từ còn lại)'**
  String learnBackToTodaySReviewP0Words(Object? p0);

  /// No description provided for @learnReviewNextSentenceBatch.
  ///
  /// In vi, this message translates to:
  /// **'Ôn đợt câu tiếp theo'**
  String get learnReviewNextSentenceBatch;

  /// No description provided for @learnCloseOtherAppsAndImproveTheLighting.
  ///
  /// In vi, this message translates to:
  /// **'Đóng bớt ứng dụng và tăng ánh sáng phía trước.'**
  String get learnCloseOtherAppsAndImproveTheLighting;

  /// No description provided for @learnPractiseSigns.
  ///
  /// In vi, this message translates to:
  /// **'Luyện ký hiệu'**
  String get learnPractiseSigns;

  /// No description provided for @learnUnavailableTheSentenceVersionChangedReturnTo.
  ///
  /// In vi, this message translates to:
  /// **'Không còn khả dụng: câu đã đổi phiên bản. Hãy quay lại Sổ lỗi.'**
  String get learnUnavailableTheSentenceVersionChangedReturnTo;

  /// No description provided for @learnMorePracticeRecommended.
  ///
  /// In vi, this message translates to:
  /// **'Nên luyện thêm'**
  String get learnMorePracticeRecommended;

  /// No description provided for @learnYouFinishedThisReview.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã hoàn tất lượt ôn'**
  String get learnYouFinishedThisReview;

  /// No description provided for @learnReferenceMeaningAwaitingEditorialReview.
  ///
  /// In vi, this message translates to:
  /// **'Nghĩa tham khảo, đang chờ biên tập'**
  String get learnReferenceMeaningAwaitingEditorialReview;

  /// No description provided for @learnClearSearch.
  ///
  /// In vi, this message translates to:
  /// **'Xóa tìm kiếm'**
  String get learnClearSearch;

  /// No description provided for @learnReviewSampleVideo.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại video mẫu'**
  String get learnReviewSampleVideo;

  /// No description provided for @learnUnableToFinishReview.
  ///
  /// In vi, this message translates to:
  /// **'Chưa hoàn tất được bài ôn tập.'**
  String get learnUnableToFinishReview;

  /// No description provided for @learnWordsNotYetRememberedInThisTopic.
  ///
  /// In vi, this message translates to:
  /// **'Các từ chưa nhớ trong chủ đề (hiển thị {p0}/{p1})'**
  String learnWordsNotYetRememberedInThisTopic(Object? p0, Object? p1);

  /// No description provided for @learnThisTopicHasNoPublishedSentenceLessons.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề này chưa có bài học câu đã xuất bản'**
  String get learnThisTopicHasNoPublishedSentenceLessons;

  /// No description provided for @learnAdvanced.
  ///
  /// In vi, this message translates to:
  /// **'Nâng cao'**
  String get learnAdvanced;

  /// No description provided for @learnReloadTopics.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại chủ đề'**
  String get learnReloadTopics;

  /// No description provided for @learnP0P1WordsCorrectOnFirstAttempt.
  ///
  /// In vi, this message translates to:
  /// **'{p0} / {p1} từ đúng ngay lần đầu'**
  String learnP0P1WordsCorrectOnFirstAttempt(Object? p0, Object? p1);

  /// No description provided for @learnP0WordsNeedMoreReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ cần ôn thêm'**
  String learnP0WordsNeedMoreReview(Object? p0);

  /// No description provided for @learnYouCanPractiseMoreAtAnyTime.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có thể luyện thêm bất cứ lúc nào.'**
  String get learnYouCanPractiseMoreAtAnyTime;

  /// No description provided for @learnUnlockedSentences.
  ///
  /// In vi, this message translates to:
  /// **'Câu đã mở khóa'**
  String get learnUnlockedSentences;

  /// No description provided for @learnTheServerSTopicContentOrPolicy.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung hoặc chính sách chủ đề trên máy chủ đã thay đổi.'**
  String get learnTheServerSTopicContentOrPolicy;

  /// No description provided for @learnDownloadingForOfflineUseP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải ngoại tuyến ({p0}/{p1})'**
  String learnDownloadingForOfflineUseP0P1(Object? p0, Object? p1);

  /// No description provided for @learnUpdateQueue.
  ///
  /// In vi, this message translates to:
  /// **'Cập nhật hàng đợi'**
  String get learnUpdateQueue;

  /// No description provided for @learnResendThisAttemptSResult.
  ///
  /// In vi, this message translates to:
  /// **'Gửi lại kết quả cùng lượt'**
  String get learnResendThisAttemptSResult;

  /// No description provided for @learnDownloadForOfflineLearning.
  ///
  /// In vi, this message translates to:
  /// **'Tải về để học ngoại tuyến'**
  String get learnDownloadForOfflineLearning;

  /// No description provided for @learnTime.
  ///
  /// In vi, this message translates to:
  /// **'Thời gian'**
  String get learnTime;

  /// No description provided for @learnUnableToOpenPracticeReloadMistakesAnd.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được bài luyện. Hãy tải lại sổ lỗi và thử lại.'**
  String get learnUnableToOpenPracticeReloadMistakesAnd;

  /// No description provided for @learnEnterTheMeaningYouRecallOrChoose.
  ///
  /// In vi, this message translates to:
  /// **'Nhập nghĩa bạn nhớ, hoặc chọn Chưa nhớ.'**
  String get learnEnterTheMeaningYouRecallOrChoose;

  /// No description provided for @learnPreparingAdvice.
  ///
  /// In vi, this message translates to:
  /// **'Đang chuẩn bị lời khuyên'**
  String get learnPreparingAdvice;

  /// No description provided for @learnUpdate.
  ///
  /// In vi, this message translates to:
  /// **'Cập nhật'**
  String get learnUpdate;

  /// No description provided for @learnReachP0ToUnlockPractice.
  ///
  /// In vi, this message translates to:
  /// **'Đạt từ {p0}% để mở luyện tập.'**
  String learnReachP0ToUnlockPractice(Object? p0);

  /// No description provided for @learnThatSOkayReviewTheSampleTry.
  ///
  /// In vi, this message translates to:
  /// **'Không sao. Xem lại mẫu, thử nhớ nghĩa rồi ôn lại sau.'**
  String get learnThatSOkayReviewTheSampleTry;

  /// No description provided for @learnNeedsMoreReview.
  ///
  /// In vi, this message translates to:
  /// **'Cần ôn thêm'**
  String get learnNeedsMoreReview;

  /// No description provided for @learnTopicDownloadUpdatedReopenItOrTap.
  ///
  /// In vi, this message translates to:
  /// **'Đã cập nhật bản tải chủ đề. Bạn có thể mở lại hoặc bấm Đồng bộ.'**
  String get learnTopicDownloadUpdatedReopenItOrTap;

  /// No description provided for @learnUnlocksAfterThePreviousLessonPreview.
  ///
  /// In vi, this message translates to:
  /// **'Mở sau bài trước · Xem nhanh'**
  String get learnUnlocksAfterThePreviousLessonPreview;

  /// No description provided for @learnUnresolved.
  ///
  /// In vi, this message translates to:
  /// **'Chưa khắc phục'**
  String get learnUnresolved;

  /// No description provided for @learnLeaveReview.
  ///
  /// In vi, this message translates to:
  /// **'Rời bài ôn tập?'**
  String get learnLeaveReview;

  /// No description provided for @learnEachAttemptCanBeSubmittedOnceYou.
  ///
  /// In vi, this message translates to:
  /// **'Mỗi lượt chỉ nộp một lần. Bạn có thể xem lại video chậm trước khi nộp.'**
  String get learnEachAttemptCanBeSubmittedOnceYou;

  /// No description provided for @learnLessonP0OfP1.
  ///
  /// In vi, this message translates to:
  /// **'Bài {p0} trên {p1}'**
  String learnLessonP0OfP1(Object? p0, Object? p1);

  /// No description provided for @learnP0StepP1P2.
  ///
  /// In vi, this message translates to:
  /// **'{p0} · Bước {p1}/{p2}'**
  String learnP0StepP1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnTheSignLibraryWasUpdatedStartA.
  ///
  /// In vi, this message translates to:
  /// **'Thư viện ký hiệu vừa được cập nhật. Hãy bắt đầu lượt ôn mới để dùng ảnh, video và đáp án hiện tại. Kết quả các lượt đã hoàn tất vẫn được giữ.'**
  String get learnTheSignLibraryWasUpdatedStartA;

  /// No description provided for @learnEnterAVietnameseWordOrPhrase.
  ///
  /// In vi, this message translates to:
  /// **'Nhập từ hoặc cụm từ tiếng Việt'**
  String get learnEnterAVietnameseWordOrPhrase;

  /// No description provided for @learnHowIsItDifferentFromWordsIn.
  ///
  /// In vi, this message translates to:
  /// **'Khác từ cùng chủ đề chỗ nào?'**
  String get learnHowIsItDifferentFromWordsIn;

  /// No description provided for @learnRecognizedP0.
  ///
  /// In vi, this message translates to:
  /// **'Nhận diện: {p0}'**
  String learnRecognizedP0(Object? p0);

  /// No description provided for @learnLoadingMistakes.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải sổ lỗi'**
  String get learnLoadingMistakes;

  /// No description provided for @learnP0P1UnmatchedAttemptsP2.
  ///
  /// In vi, this message translates to:
  /// **'{p0} / {p1} lượt chưa khớp ({p2}%)'**
  String learnP0P1UnmatchedAttemptsP2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnWordsDueForSpacedReviewToday.
  ///
  /// In vi, this message translates to:
  /// **'Các từ đã đến hạn ôn lại hôm nay theo lịch lặp lại ngắt quãng.'**
  String get learnWordsDueForSpacedReviewToday;

  /// No description provided for @learnContinueWithNewWords.
  ///
  /// In vi, this message translates to:
  /// **'Học tiếp từ mới'**
  String get learnContinueWithNewWords;

  /// No description provided for @learnToReachP0Words.
  ///
  /// In vi, this message translates to:
  /// **' để đạt mốc {p0} từ'**
  String learnToReachP0Words(Object? p0);

  /// No description provided for @learnYouUnderstoodAllP0PublishedSentencesIn.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã hiểu toàn bộ {p0} câu đã xuất bản trong chủ đề này.'**
  String learnYouUnderstoodAllP0PublishedSentencesIn(Object? p0);

  /// No description provided for @learnSaveNextQuestion.
  ///
  /// In vi, this message translates to:
  /// **'Lưu & câu tiếp'**
  String get learnSaveNextQuestion;

  /// No description provided for @learnPreviousTopic.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề trước'**
  String get learnPreviousTopic;

  /// No description provided for @learnSkipKeepThisWordInNeedsReview.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua — giữ từ này ở Cần ôn'**
  String get learnSkipKeepThisWordInNeedsReview;

  /// No description provided for @learnReviewedP0OfP1SentencesInThis.
  ///
  /// In vi, this message translates to:
  /// **'Đã ôn {p0} trên {p1} câu trong đợt này'**
  String learnReviewedP0OfP1SentencesInThis(Object? p0, Object? p1);

  /// No description provided for @learnShowMore.
  ///
  /// In vi, this message translates to:
  /// **'Xem thêm'**
  String get learnShowMore;

  /// No description provided for @learnCorrectAnswerVietnameseP0.
  ///
  /// In vi, this message translates to:
  /// **'Đáp án đúng: {p0}'**
  String learnCorrectAnswerVietnameseP0(Object? p0);

  /// No description provided for @learnNoSubmittedCameraQuizzesOrUnmatchedWords.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có quiz camera đã nộp hoặc chưa có từ nhận diện chưa khớp trong 30 ngày. Hãy vào Đang học → chủ đề → Cần ôn để bắt đầu.'**
  String get learnNoSubmittedCameraQuizzesOrUnmatchedWords;

  /// No description provided for @learnChecking.
  ///
  /// In vi, this message translates to:
  /// **'Đang đối chiếu…'**
  String get learnChecking;

  /// No description provided for @learnAnotherAppIsUsingTheCamera.
  ///
  /// In vi, this message translates to:
  /// **'Camera đang bận ở ứng dụng khác'**
  String get learnAnotherAppIsUsingTheCamera;

  /// No description provided for @learnAllGroupsP0.
  ///
  /// In vi, this message translates to:
  /// **'Tất cả nhóm ({p0})'**
  String learnAllGroupsP0(Object? p0);

  /// No description provided for @learnTapABarToViewADay.
  ///
  /// In vi, this message translates to:
  /// **'Chạm cột để xem từng ngày; vuốt ngang khi cần.'**
  String get learnTapABarToViewADay;

  /// No description provided for @learnLoop.
  ///
  /// In vi, this message translates to:
  /// **'Lặp lại'**
  String get learnLoop;

  /// No description provided for @learnNoWordsToStrengthenYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ cần củng cố'**
  String get learnNoWordsToStrengthenYet;

  /// No description provided for @learnWeeklyGoal.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu tuần'**
  String get learnWeeklyGoal;

  /// No description provided for @learnViewDetails.
  ///
  /// In vi, this message translates to:
  /// **'Xem chi tiết'**
  String get learnViewDetails;

  /// No description provided for @learnNextStep.
  ///
  /// In vi, this message translates to:
  /// **'Bước tiếp'**
  String get learnNextStep;

  /// No description provided for @learnCameraPracticeP0.
  ///
  /// In vi, this message translates to:
  /// **'Thực hành camera · {p0}'**
  String learnCameraPracticeP0(Object? p0);

  /// No description provided for @learnUnableToSavePleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được. Hãy thử lại.'**
  String get learnUnableToSavePleaseTryAgain;

  /// No description provided for @learnYouReachedTodaySGoalP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã đạt mục tiêu hôm nay ({p0}/{p1})'**
  String learnYouReachedTodaySGoalP0P1(Object? p0, Object? p1);

  /// No description provided for @learnPart22SignsInSentences.
  ///
  /// In vi, this message translates to:
  /// **'Phần 2/2 · Ký hiệu trong câu'**
  String get learnPart22SignsInSentences;

  /// No description provided for @learnScoringIssueReported.
  ///
  /// In vi, this message translates to:
  /// **'Đã báo chấm sai'**
  String get learnScoringIssueReported;

  /// No description provided for @learnResendSelectedAnswer.
  ///
  /// In vi, this message translates to:
  /// **'Gửi lại đáp án vừa chọn'**
  String get learnResendSelectedAnswer;

  /// No description provided for @learnP0Words.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ'**
  String learnP0Words(Object? p0);

  /// No description provided for @learnSpeed.
  ///
  /// In vi, this message translates to:
  /// **'Tốc độ:'**
  String get learnSpeed;

  /// No description provided for @learnYouCompletedYourWeeklyGoal.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã hoàn thành mục tiêu tuần!'**
  String get learnYouCompletedYourWeeklyGoal;

  /// No description provided for @learnAIConnected.
  ///
  /// In vi, this message translates to:
  /// **'AI đã kết nối'**
  String get learnAIConnected;

  /// No description provided for @learnTryAnotherKeywordOrClearTheSelected.
  ///
  /// In vi, this message translates to:
  /// **'Thử từ khóa khác hoặc xóa bộ lọc đang chọn.'**
  String get learnTryAnotherKeywordOrClearTheSelected;

  /// No description provided for @learnAskAssistant.
  ///
  /// In vi, this message translates to:
  /// **'Hỏi trợ lý'**
  String get learnAskAssistant;

  /// No description provided for @learnNoImageYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có ảnh'**
  String get learnNoImageYet;

  /// No description provided for @learnP0Topics10TopicsPage.
  ///
  /// In vi, this message translates to:
  /// **'{p0} chủ đề · 10 chủ đề/trang'**
  String learnP0Topics10TopicsPage(Object? p0);

  /// No description provided for @learnADayStudyingWordsOrReviewingWords.
  ///
  /// In vi, this message translates to:
  /// **'Một ngày học từ hoặc ôn từ/câu được tính vào chuỗi. Ôn câu không tính vào điều kiện nhận thưởng; phần thưởng vẫn dựa trên hoạt động từ. Hôm nay chưa học vẫn giữ chuỗi đến hết ngày; nghỉ trọn một ngày thì bắt đầu lại. Không có đóng băng chuỗi.'**
  String get learnADayStudyingWordsOrReviewingWords;

  /// No description provided for @learnTheWeekRunsFromMondayToSunday.
  ///
  /// In vi, this message translates to:
  /// **'Tuần từ thứ Hai đến Chủ nhật. Phút học là số phút có hoạt động được máy chủ ghi nhận, không phải thời gian mở ứng dụng.'**
  String get learnTheWeekRunsFromMondayToSunday;

  /// No description provided for @learnGetReadyP0Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Chuẩn bị {p0}'**
  String learnGetReadyP0Variant2(Object? p0);

  /// No description provided for @learnNoCameraFoundVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy camera.'**
  String get learnNoCameraFoundVariant2;

  /// No description provided for @learnReviewVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Ôn tập'**
  String get learnReviewVariant2;

  /// No description provided for @learnNewWordsVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Từ mới'**
  String get learnNewWordsVariant2;

  /// No description provided for @learnRememberedP0P1WordsVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ {p0} / {p1} từ'**
  String learnRememberedP0P1WordsVariant2(Object? p0, Object? p1);

  /// No description provided for @learnContinueLearningVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Học tiếp'**
  String get learnContinueLearningVariant2;

  /// No description provided for @learnEditVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Sửa'**
  String get learnEditVariant2;

  /// No description provided for @learnTopicP0OfP1P2P3P4Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề {p0} trên {p1}, {p2}, {p3}, {p4} từ, {p5}, đã nhớ {p6} trên {p7} từ'**
  String learnTopicP0OfP1P2P3P4Variant2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
    Object? p5,
    Object? p6,
    Object? p7,
  );

  /// No description provided for @learnTopicP0P1Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề: {p0}. {p1}'**
  String learnTopicP0P1Variant2(Object? p0, Object? p1);

  /// No description provided for @learnMinutesVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Phút'**
  String get learnMinutesVariant2;

  /// No description provided for @learnWordsVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Từ'**
  String get learnWordsVariant2;

  /// No description provided for @learnRememberedVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ '**
  String get learnRememberedVariant2;

  /// No description provided for @learnUnableToDecodeTheSignVideoTapVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Không giải mã được video ký hiệu. Hãy bấm “Thử tải lại” hoặc thử thiết bị khác.'**
  String get learnUnableToDecodeTheSignVideoTapVariant2;

  /// No description provided for @learn05Variant2.
  ///
  /// In vi, this message translates to:
  /// **'0.5×'**
  String get learn05Variant2;

  /// No description provided for @learnDownloadForOfflineLearningVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Tải học ngoại tuyến'**
  String get learnDownloadForOfflineLearningVariant2;

  /// No description provided for @learnTopicP0Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề: {p0}'**
  String learnTopicP0Variant2(Object? p0);

  /// No description provided for @learnDeleteDownloadVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Xóa bản tải'**
  String get learnDeleteDownloadVariant2;

  /// No description provided for @learnP0P1WordsVariant2.
  ///
  /// In vi, this message translates to:
  /// **'{p0}, {p1} từ'**
  String learnP0P1WordsVariant2(Object? p0, Object? p1);

  /// No description provided for @learnNextWordVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Từ tiếp'**
  String get learnNextWordVariant2;

  /// No description provided for @learnThisReviewUsesAnEarlierVersionReturnVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Đây là bài ôn tập của phiên bản cũ. Hãy về chủ đề và bắt đầu quiz xem video mới.'**
  String get learnThisReviewUsesAnEarlierVersionReturnVariant2;

  /// No description provided for @learnQuestionP0P1Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Câu {p0} · {p1}'**
  String learnQuestionP0P1Variant2(Object? p0, Object? p1);

  /// No description provided for @learnTodaySReviewGoalReachedP0P1Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Đã đạt mục tiêu ôn hôm nay ({p0}/{p1}).'**
  String learnTodaySReviewGoalReachedP0P1Variant2(Object? p0, Object? p1);

  /// No description provided for @learnTodaySReviewP0P1P2AttemptsVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Ôn hôm nay: {p0}/{p1} · Còn {p2} lượt{p3}'**
  String learnTodaySReviewP0P1P2AttemptsVariant2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  );

  /// No description provided for @learnLockedVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Khóa'**
  String get learnLockedVariant2;

  /// No description provided for @learnMovedP0ToPositionP1Variant2.
  ///
  /// In vi, this message translates to:
  /// **'Đã chuyển “{p0}” xuống vị trí {p1}.'**
  String learnMovedP0ToPositionP1Variant2(Object? p0, Object? p1);

  /// No description provided for @learnReloadingSignVideoVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lại video ký hiệu'**
  String get learnReloadingSignVideoVariant2;

  /// No description provided for @learnWordsNotYetRememberedInThisTopicVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Các từ chưa nhớ trong chủ đề ({p0})'**
  String learnWordsNotYetRememberedInThisTopicVariant2(Object? p0);

  /// No description provided for @learnTodaySCombinedPlanStep1ReviewVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Lộ trình gộp hôm nay: Bước 1 ôn từ ({p0}) · Hết mục tiêu sau bước 1'**
  String learnTodaySCombinedPlanStep1ReviewVariant2(Object? p0);

  /// No description provided for @learnReachP0ToUnlockTheNextLessonVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Đạt từ {p0}% để mở bài tiếp theo.'**
  String learnReachP0ToUnlockTheNextLessonVariant2(Object? p0);

  /// No description provided for @learnNextVariant2.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp'**
  String get learnNextVariant2;

  /// No description provided for @learnChangeGoals.
  ///
  /// In vi, this message translates to:
  /// **'Đổi mục tiêu'**
  String get learnChangeGoals;

  /// No description provided for @learnUnableToLoadDataPleaseTryAgain.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được dữ liệu. Hãy thử lại.'**
  String get learnUnableToLoadDataPleaseTryAgain;

  /// No description provided for @learnNextPage.
  ///
  /// In vi, this message translates to:
  /// **'Trang sau'**
  String get learnNextPage;

  /// No description provided for @learnEnglishMeaningUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có nghĩa tiếng Anh'**
  String get learnEnglishMeaningUnavailable;

  /// No description provided for @learnVslDisclaimer.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đang học Ngôn ngữ ký hiệu Việt Nam (VSL). Nghĩa tiếng Anh chỉ giải thích từ tiếng Việt; không phải ASL hay BSL.'**
  String get learnVslDisclaimer;

  /// No description provided for @learnVietnameseContent.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung tiếng Việt (VSL)'**
  String get learnVietnameseContent;

  /// No description provided for @learnP0RememberedP1OfP2Words.
  ///
  /// In vi, this message translates to:
  /// **', {p0}, đã nhớ {p1} trên {p2} từ'**
  String learnP0RememberedP1OfP2Words(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnExpand.
  ///
  /// In vi, this message translates to:
  /// **'Mở rộng'**
  String get learnExpand;

  /// No description provided for @learnUnableToConnectToTheAssistantYou.
  ///
  /// In vi, this message translates to:
  /// **'Chưa kết nối được trợ lý. Bạn có thể thử lại.'**
  String get learnUnableToConnectToTheAssistantYou;

  /// No description provided for @learnNoExampleSentenceIsSavedToPractise.
  ///
  /// In vi, this message translates to:
  /// **'Từ điển chưa lưu câu ví dụ. Để luyện nghĩa, hoàn thành câu: “{p0}” có nghĩa là {p1}'**
  String learnNoExampleSentenceIsSavedToPractise(Object? p0, Object? p1);

  /// No description provided for @learnNoExampleSentenceYetAskYourTeacher.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có câu ví dụ; hãy nhờ giáo viên cung cấp một câu đúng ngữ cảnh.'**
  String get learnNoExampleSentenceYetAskYourTeacher;

  /// No description provided for @learnUnableToLoadMeaningsFromThisTopic.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được nghĩa từ cùng chủ đề để so sánh. {p0}'**
  String learnUnableToLoadMeaningsFromThisTopic(Object? p0);

  /// No description provided for @learnAssociateP0WithP1P2WatchThe.
  ///
  /// In vi, this message translates to:
  /// **'Gắn “{p0}” với {p1}. {p2}Xem mẫu, luyện với camera rồi ôn lại vào ngày mai.'**
  String learnAssociateP0WithP1P2WatchThe(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnUnableToLoadRelatedOrOppositeWords.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được từ gần nghĩa hoặc trái nghĩa của “{p0}”. Hãy đối chiếu trong từ điển; cùng chủ đề không có nghĩa là đồng nghĩa.'**
  String learnUnableToLoadRelatedOrOppositeWords(Object? p0);

  /// No description provided for @learnIn30SecondsReadTheMeaningOf.
  ///
  /// In vi, this message translates to:
  /// **'Trong 30 giây: đọc nghĩa “{p0}” (10 giây), xem mẫu (10 giây), che mẫu và nhớ lại (10 giây). Ôn lại vào ngày mai.'**
  String learnIn30SecondsReadTheMeaningOf(Object? p0);

  /// No description provided for @learnP0IsUsedToMeanP1.
  ///
  /// In vi, this message translates to:
  /// **'“{p0}” dùng với nghĩa: {p1}'**
  String learnP0IsUsedToMeanP1(Object? p0, Object? p1);

  /// No description provided for @learnNoMatchingInformationFoundOpenTheDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tìm thấy dữ liệu khớp câu hỏi; hãy mở từ điển hoặc xem video mẫu.'**
  String get learnNoMatchingInformationFoundOpenTheDictionary;

  /// No description provided for @learnWords2.
  ///
  /// In vi, this message translates to:
  /// **' từ'**
  String get learnWords2;

  /// No description provided for @learnTopic.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề'**
  String get learnTopic;

  /// No description provided for @learnP0SentencesInTotal.
  ///
  /// In vi, this message translates to:
  /// **' (tổng {p0} câu)'**
  String learnP0SentencesInTotal(Object? p0);

  /// No description provided for @learnAndP0Words.
  ///
  /// In vi, this message translates to:
  /// **' và {p0} từ'**
  String learnAndP0Words(Object? p0);

  /// No description provided for @learnNotRecognizedSkipped.
  ///
  /// In vi, this message translates to:
  /// **'Chưa nhận diện (bỏ qua)'**
  String get learnNotRecognizedSkipped;

  /// No description provided for @learnCorrectAnswer2.
  ///
  /// In vi, this message translates to:
  /// **', đáp án đúng'**
  String get learnCorrectAnswer2;

  /// No description provided for @learnNotCorrectYet2.
  ///
  /// In vi, this message translates to:
  /// **', chưa đúng'**
  String get learnNotCorrectYet2;

  /// No description provided for @learnLocked2.
  ///
  /// In vi, this message translates to:
  /// **', chưa mở khóa'**
  String get learnLocked2;

  /// No description provided for @learnUnderstood2.
  ///
  /// In vi, this message translates to:
  /// **', đã hiểu'**
  String get learnUnderstood2;

  /// No description provided for @learnP0SentencesDueInTotalP1Left.
  ///
  /// In vi, this message translates to:
  /// **' (tổng {p0} câu đến hạn; còn {p1} câu ở đợt tiếp theo).'**
  String learnP0SentencesDueInTotalP1Left(Object? p0, Object? p1);

  /// No description provided for @learnTodaySProgressP0P1P2Attempts2.
  ///
  /// In vi, this message translates to:
  /// **' Tiến độ hôm nay: {p0}/{p1} · Còn {p2} lượt.'**
  String learnTodaySProgressP0P1P2Attempts2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @learnSentenceSpacedReviewIsUpdatedIndependentlyOf.
  ///
  /// In vi, this message translates to:
  /// **' Lịch ôn giãn cách cho câu được cập nhật độc lập với tiến độ từng từ.'**
  String get learnSentenceSpacedReviewIsUpdatedIndependentlyOf;

  /// No description provided for @learnYouPractisedAllUnlockedSentencesP0Sentences.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã luyện xong các câu hiện mở khóa. Còn {p0} câu đang khóa chờ bạn ghi nhớ thêm từ trong chủ đề.'**
  String learnYouPractisedAllUnlockedSentencesP0Sentences(Object? p0);

  /// No description provided for @learnYouCompletedAllSentenceLessonsInThis.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã hoàn tất toàn bộ bài học câu trong chủ đề này. Lịch ôn tập ngắt quãng cho câu được theo dõi độc lập với tiến độ từng từ.'**
  String get learnYouCompletedAllSentenceLessonsInThis;

  /// No description provided for @learnP0WordsStillDue.
  ///
  /// In vi, this message translates to:
  /// **' · Còn {p0} từ đến hạn'**
  String learnP0WordsStillDue(Object? p0);

  /// No description provided for @learnLocked3.
  ///
  /// In vi, this message translates to:
  /// **' · Chưa mở'**
  String get learnLocked3;

  /// No description provided for @learnNotCorrectYet3.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đúng.'**
  String get learnNotCorrectYet3;

  /// No description provided for @learnVietnameseMeaningP0.
  ///
  /// In vi, this message translates to:
  /// **' Nghĩa: “{p0}”.'**
  String learnVietnameseMeaningP0(Object? p0);

  /// No description provided for @learnCorrect2.
  ///
  /// In vi, this message translates to:
  /// **'Đúng'**
  String get learnCorrect2;

  /// No description provided for @learnSavedPositionUsed.
  ///
  /// In vi, this message translates to:
  /// **'Đã dùng vị trí đã lưu'**
  String get learnSavedPositionUsed;

  /// No description provided for @learnOfflinePositionPending.
  ///
  /// In vi, this message translates to:
  /// **'Ngoại tuyến · vị trí đang chờ đồng bộ.'**
  String get learnOfflinePositionPending;

  /// No description provided for @learnPositionPending.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đồng bộ · vị trí đang chờ đồng bộ.'**
  String get learnPositionPending;

  /// No description provided for @learnSentenceWordsLocked.
  ///
  /// In vi, this message translates to:
  /// **'Hãy ghi nhớ thêm từ thành phần để mở khóa câu.'**
  String get learnSentenceWordsLocked;

  /// No description provided for @learnSentenceUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Bài học câu không còn khả dụng. Hãy tải lại chủ đề.'**
  String get learnSentenceUnavailable;

  /// No description provided for @learnSentenceChoicesUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đủ câu có nghĩa khác nhau để tạo lựa chọn. Bạn vẫn có thể xem mẫu.'**
  String get learnSentenceChoicesUnavailable;

  /// No description provided for @learnSentenceOrderUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Thứ tự ký hiệu chưa được duyệt. Hãy thử bài hiểu nghĩa.'**
  String get learnSentenceOrderUnavailable;

  /// No description provided for @learnSentenceChanged.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung hoặc lịch ôn đã thay đổi. Hãy tải lại danh sách.'**
  String get learnSentenceChanged;

  /// No description provided for @learnSentenceExpired.
  ///
  /// In vi, this message translates to:
  /// **'Lượt câu hỏi đã hết hạn. Hãy tạo lượt mới.'**
  String get learnSentenceExpired;

  /// No description provided for @learnSentenceSubmitted.
  ///
  /// In vi, this message translates to:
  /// **'Lượt này đã nộp. Hãy tải lại kết quả hoặc tạo lượt mới.'**
  String get learnSentenceSubmitted;

  /// No description provided for @learnPracticePassed.
  ///
  /// In vi, this message translates to:
  /// **'Luyện tập đạt'**
  String get learnPracticePassed;

  /// No description provided for @learnPracticeNotPassed.
  ///
  /// In vi, this message translates to:
  /// **'Luyện tập chưa đạt'**
  String get learnPracticeNotPassed;

  /// No description provided for @learnProgressNotUpdated.
  ///
  /// In vi, this message translates to:
  /// **' · Chưa cập nhật tiến độ'**
  String get learnProgressNotUpdated;

  /// No description provided for @learnOfflineTopicSummary.
  ///
  /// In vi, this message translates to:
  /// **'{count} từ · sẵn sàng khi mất mạng{status}'**
  String learnOfflineTopicSummary(Object? count, Object? status);

  /// No description provided for @learnOfflineConflicts.
  ///
  /// In vi, this message translates to:
  /// **' · {count} xung đột'**
  String learnOfflineConflicts(Object? count);

  /// No description provided for @learnOfflinePending.
  ///
  /// In vi, this message translates to:
  /// **' · {count} chờ đồng bộ'**
  String learnOfflinePending(Object? count);

  /// No description provided for @learnSignP0.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu “{p0}” · '**
  String learnSignP0(Object? p0);

  /// No description provided for @learnP0Topics.
  ///
  /// In vi, this message translates to:
  /// **' · {p0} chủ đề'**
  String learnP0Topics(Object? p0);

  /// No description provided for @learnP0WordsNeedReview.
  ///
  /// In vi, this message translates to:
  /// **', cần ôn {p0} từ'**
  String learnP0WordsNeedReview(Object? p0);

  /// No description provided for @learnStudied2.
  ///
  /// In vi, this message translates to:
  /// **'đã học'**
  String get learnStudied2;

  /// No description provided for @learnReviewed2.
  ///
  /// In vi, this message translates to:
  /// **'đã ôn'**
  String get learnReviewed2;

  /// No description provided for @learnPositionSaved.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu vị trí'**
  String get learnPositionSaved;

  /// No description provided for @learnLoadingContent.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải nội dung…'**
  String get learnLoadingContent;

  /// No description provided for @learnQueueChooseDuration.
  ///
  /// In vi, this message translates to:
  /// **'Chọn thời lượng để ôn các từ và câu đến hạn.'**
  String get learnQueueChooseDuration;

  /// No description provided for @learnQueueNoDueItems.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ hoặc câu đến hạn ôn tập.'**
  String get learnQueueNoDueItems;

  /// No description provided for @restUnableToLoadAvatars.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được ảnh đại diện.'**
  String get restUnableToLoadAvatars;

  /// No description provided for @restUnableToLoadNotificationsPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được thông báo. Hãy thử lại.'**
  String get restUnableToLoadNotificationsPleaseRetry;

  /// No description provided for @restAYearOfLearning.
  ///
  /// In vi, this message translates to:
  /// **'Hành trình một năm'**
  String get restAYearOfLearning;

  /// No description provided for @restP0P1WordsPerSessionUpTo10.
  ///
  /// In vi, this message translates to:
  /// **'{p0}: {p1} từ/lượt · tối đa 10 từ.'**
  String restP0P1WordsPerSessionUpTo10(Object? p0, int p1);

  /// No description provided for @restSignSavedToCollection.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu ký hiệu vào bộ sưu tập.'**
  String get restSignSavedToCollection;

  /// No description provided for @restUnableToOpenTheReviewPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được bài ôn. Hãy thử lại.'**
  String get restUnableToOpenTheReviewPleaseRetry;

  /// No description provided for @restChooseACollectionToSaveTheSign.
  ///
  /// In vi, this message translates to:
  /// **'Chọn bộ để lưu ký hiệu'**
  String get restChooseACollectionToSaveTheSign;

  /// No description provided for @restEnableSharing.
  ///
  /// In vi, this message translates to:
  /// **'Bật chia sẻ'**
  String get restEnableSharing;

  /// No description provided for @restEnableNotificationsInAppSettings.
  ///
  /// In vi, this message translates to:
  /// **'Hãy bật quyền thông báo trong Cài đặt ứng dụng.'**
  String get restEnableNotificationsInAppSettings;

  /// No description provided for @restUnableToEquipPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa trang bị được. Hãy thử lại.'**
  String get restUnableToEquipPleaseRetry;

  /// No description provided for @restContentIsTooLongCopyJustTheCollection.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung quá dài. Hãy sao chép riêng liên kết của bộ.'**
  String get restContentIsTooLongCopyJustTheCollection;

  /// No description provided for @restAllTopics.
  ///
  /// In vi, this message translates to:
  /// **'Tất cả chủ đề'**
  String get restAllTopics;

  /// No description provided for @restCheckDeviceScheduleAgain.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra lại lịch trên máy'**
  String get restCheckDeviceScheduleAgain;

  /// No description provided for @restTextCopied.
  ///
  /// In vi, this message translates to:
  /// **'Đã sao chép văn bản.'**
  String get restTextCopied;

  /// No description provided for @restP024Earned.
  ///
  /// In vi, this message translates to:
  /// **'đã nhận {p0}/24'**
  String restP024Earned(Object? p0);

  /// No description provided for @restAddSigns.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ký hiệu'**
  String get restAddSigns;

  /// No description provided for @restExplorePublicCollections.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá bộ công khai'**
  String get restExplorePublicCollections;

  /// No description provided for @restSearchPublicCollections.
  ///
  /// In vi, this message translates to:
  /// **'Tìm bộ công khai'**
  String get restSearchPublicCollections;

  /// No description provided for @restSending.
  ///
  /// In vi, this message translates to:
  /// **'Đang gửi...'**
  String get restSending;

  /// No description provided for @restUnableToPlayVideoYouCanRetry.
  ///
  /// In vi, this message translates to:
  /// **'Không phát được video. Bạn có thể thử lại.'**
  String get restUnableToPlayVideoYouCanRetry;

  /// No description provided for @restPublicInExplore.
  ///
  /// In vi, this message translates to:
  /// **'Công khai trong khám phá'**
  String get restPublicInExplore;

  /// No description provided for @restSwitchToDarkMode.
  ///
  /// In vi, this message translates to:
  /// **'Chuyển sang giao diện tối'**
  String get restSwitchToDarkMode;

  /// No description provided for @restP0SentencesDueForReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} câu đến hạn ôn tập'**
  String restP0SentencesDueForReview(int p0);

  /// No description provided for @restCanceling.
  ///
  /// In vi, this message translates to:
  /// **'Đang hủy…'**
  String get restCanceling;

  /// No description provided for @restP0WordsDueForReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ đến hạn ôn tập'**
  String restP0WordsDueForReview(int p0);

  /// No description provided for @restEquipNow.
  ///
  /// In vi, this message translates to:
  /// **'Đeo ngay'**
  String get restEquipNow;

  /// No description provided for @restPhoneNotifications.
  ///
  /// In vi, this message translates to:
  /// **'Thông báo trên điện thoại'**
  String get restPhoneNotifications;

  /// No description provided for @restNextImage.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh tiếp'**
  String get restNextImage;

  /// No description provided for @restOtherDevice.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị khác'**
  String get restOtherDevice;

  /// No description provided for @restPublicSigns.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu công khai'**
  String get restPublicSigns;

  /// No description provided for @restEarned.
  ///
  /// In vi, this message translates to:
  /// **'đã nhận'**
  String get restEarned;

  /// No description provided for @restExistingPersonalWords.
  ///
  /// In vi, this message translates to:
  /// **'Từ riêng đã có'**
  String get restExistingPersonalWords;

  /// No description provided for @restP0DaysAgo.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ngày trước'**
  String restP0DaysAgo(int p0);

  /// No description provided for @restSelectUpTo200WordsAtATime.
  ///
  /// In vi, this message translates to:
  /// **'Tối đa 200 từ mỗi lần chọn.'**
  String get restSelectUpTo200WordsAtATime;

  /// No description provided for @restLearnEveryDayToEarnYourFirstReward.
  ///
  /// In vi, this message translates to:
  /// **'Học đều mỗi ngày để nhận phần thưởng đầu tiên.'**
  String get restLearnEveryDayToEarnYourFirstReward;

  /// No description provided for @restLoadMore.
  ///
  /// In vi, this message translates to:
  /// **'Tải thêm'**
  String get restLoadMore;

  /// No description provided for @restRemoveFavorite.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ yêu thích'**
  String get restRemoveFavorite;

  /// No description provided for @restAddWordsToCollection.
  ///
  /// In vi, this message translates to:
  /// **'Thêm từ vào bộ'**
  String get restAddWordsToCollection;

  /// No description provided for @restStopPreview.
  ///
  /// In vi, this message translates to:
  /// **'Dừng xem trước'**
  String get restStopPreview;

  /// No description provided for @restP0P1MilestonesUnlocked.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} mốc đã mở'**
  String restP0P1MilestonesUnlocked(Object? p0, int p1);

  /// No description provided for @restText.
  ///
  /// In vi, this message translates to:
  /// **'Văn bản'**
  String get restText;

  /// No description provided for @restChangeAvatar.
  ///
  /// In vi, this message translates to:
  /// **'Đổi ảnh đại diện'**
  String get restChangeAvatar;

  /// No description provided for @restChooseAToolYourCameraAndMicrophoneTurn.
  ///
  /// In vi, this message translates to:
  /// **'Chọn công cụ phù hợp. Camera và microphone chỉ bật khi bạn cho phép.'**
  String get restChooseAToolYourCameraAndMicrophoneTurn;

  /// No description provided for @restShareCodeP0.
  ///
  /// In vi, this message translates to:
  /// **'Mã chia sẻ {p0}'**
  String restShareCodeP0(Object? p0);

  /// No description provided for @restP0ImageP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0}, ảnh {p1}'**
  String restP0ImageP1(Object? p0, Object? p1);

  /// No description provided for @restP0MoreNewRewards.
  ///
  /// In vi, this message translates to:
  /// **'Còn {p0} phần thưởng mới'**
  String restP0MoreNewRewards(int p0);

  /// No description provided for @restSaveToMyCollections.
  ///
  /// In vi, this message translates to:
  /// **'Lưu vào bộ sưu tập của tôi'**
  String get restSaveToMyCollections;

  /// No description provided for @restP0MinutesAgo.
  ///
  /// In vi, this message translates to:
  /// **'{p0} phút trước'**
  String restP0MinutesAgo(int p0);

  /// No description provided for @restUnableToEnableNotificationsPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa bật được thông báo. Hãy thử lại.'**
  String get restUnableToEnableNotificationsPleaseRetry;

  /// No description provided for @restExampleCommunicationAtTheDoctorS.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: Giao tiếp khi đi khám'**
  String get restExampleCommunicationAtTheDoctorS;

  /// No description provided for @restAllowNotifications.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép thông báo'**
  String get restAllowNotifications;

  /// No description provided for @restTheAccountHasChanged.
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản đã thay đổi.'**
  String get restTheAccountHasChanged;

  /// No description provided for @restConversationNotFound.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy hội thoại'**
  String get restConversationNotFound;

  /// No description provided for @restDataIsUsedToAuthenticateYouProvideFeatures.
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu được dùng để xác thực, cung cấp chức năng và bảo vệ tài khoản. Dữ liệu ứng dụng được lưu trong cơ sở dữ liệu máy chủ; Google xử lý đăng nhập Google theo chính sách của họ.'**
  String get restDataIsUsedToAuthenticateYouProvideFeatures;

  /// No description provided for @restSpeakOrTypeVietnameseThenTapTranslateTo.
  ///
  /// In vi, this message translates to:
  /// **'Nói hoặc nhập văn bản rồi nhấn “Dịch” để xem ký hiệu.'**
  String get restSpeakOrTypeVietnameseThenTapTranslateTo;

  /// No description provided for @restViewFingerspelling.
  ///
  /// In vi, this message translates to:
  /// **'Xem đánh vần'**
  String get restViewFingerspelling;

  /// No description provided for @restResubmitContentForReview.
  ///
  /// In vi, this message translates to:
  /// **'Gửi lại nội dung để kiểm tra?'**
  String get restResubmitContentForReview;

  /// No description provided for @restDeleteAllP0NotificationsThisCannotBeUndone.
  ///
  /// In vi, this message translates to:
  /// **'Xóa toàn bộ {p0} thông báo? Không thể hoàn tác.'**
  String restDeleteAllP0NotificationsThisCannotBeUndone(int p0);

  /// No description provided for @restWonderful.
  ///
  /// In vi, this message translates to:
  /// **'Tuyệt vời'**
  String get restWonderful;

  /// No description provided for @restPreviewCollection.
  ///
  /// In vi, this message translates to:
  /// **'Xem trước bộ'**
  String get restPreviewCollection;

  /// No description provided for @restConversationDetails.
  ///
  /// In vi, this message translates to:
  /// **'Chi tiết hội thoại'**
  String get restConversationDetails;

  /// No description provided for @restTheStudyRemindersCategoryIsDisabledInYour.
  ///
  /// In vi, this message translates to:
  /// **'Mục “Nhắc học” đang bị tắt trong cài đặt thông báo của điện thoại.'**
  String get restTheStudyRemindersCategoryIsDisabledInYour;

  /// No description provided for @restSignVoiceNoLongerSupportsFacebookSignInExisting.
  ///
  /// In vi, this message translates to:
  /// **'SignVoice đã ngừng đăng nhập Facebook. Dữ liệu tài khoản cũ được giữ nguyên; nếu chưa có mật khẩu và chưa liên kết Google, hãy liên hệ email hỗ trợ trên bản web /privacy để xác minh quyền sở hữu. Khi đăng nhập bằng Google, SignVoice nhận mã định danh tài khoản, tên và email nếu nhà cung cấp trả về. Đăng nhập bằng email sử dụng email, tên và mật khẩu được băm. Hệ thống lưu hồ sơ, cài đặt, phiên đăng nhập và dữ liệu hội thoại/mục yêu thích khi bạn sử dụng chức năng lưu trên máy chủ.'**
  String get restSignVoiceNoLongerSupportsFacebookSignInExisting;

  /// No description provided for @restP0LetterP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} (chữ {p1})'**
  String restP0LetterP1(Object? p0, Object? p1);

  /// No description provided for @restGettingStartedP0.
  ///
  /// In vi, this message translates to:
  /// **'Khởi đầu · {p0}'**
  String restGettingStartedP0(Object? p0);

  /// No description provided for @restP0P1Characters.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} ký tự'**
  String restP0P1Characters(Object? p0, int p1);

  /// No description provided for @restOpenIfRemindersAreMissing.
  ///
  /// In vi, this message translates to:
  /// **'Mở khi chưa nhận được lời nhắc'**
  String get restOpenIfRemindersAreMissing;

  /// No description provided for @restDeleteAllConversations.
  ///
  /// In vi, this message translates to:
  /// **'Xóa tất cả hội thoại'**
  String get restDeleteAllConversations;

  /// No description provided for @restMicrophoneOff.
  ///
  /// In vi, this message translates to:
  /// **'Micro chưa bật'**
  String get restMicrophoneOff;

  /// No description provided for @restWaitingForSignUpdates.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ cập nhật ký hiệu'**
  String get restWaitingForSignUpdates;

  /// No description provided for @restTextSavedToConversationHistory.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu văn bản vào lịch sử hội thoại.'**
  String get restTextSavedToConversationHistory;

  /// No description provided for @restPasteFromClipboard.
  ///
  /// In vi, this message translates to:
  /// **'Dán từ bộ nhớ'**
  String get restPasteFromClipboard;

  /// No description provided for @restDeleteConversation.
  ///
  /// In vi, this message translates to:
  /// **'Xóa hội thoại'**
  String get restDeleteConversation;

  /// No description provided for @restYouCanDenyCameraMicrophoneAccessRevokeSign.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có thể từ chối quyền camera/microphone, thu hồi phiên đăng nhập, xóa lịch sử hội thoại hoặc yêu cầu xóa vĩnh viễn tài khoản. Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản và xác thực bằng mật khẩu hiện tại hoặc đăng nhập Google trong vòng 10 phút. Yêu cầu có 7 ngày chờ. Trong thời gian chờ tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu; các phiên khác bị thu hồi. Đăng nhập lại để xem ngày xóa và hủy. Thời hạn xóa bản sao lưu chưa được người vận hành xác nhận. Ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung và hạn dùng thử giữ mã băm thiết bị, thời điểm để bảo toàn tính toàn vẹn và chống lạm dụng; các mã không còn liên kết với hồ sơ đã xóa. Việc xóa tài khoản SignVoice không xóa tài khoản Google của bạn.'**
  String get restYouCanDenyCameraMicrophoneAccessRevokeSign;

  /// No description provided for @restChooseAStudyTimeToBuildADaily.
  ///
  /// In vi, this message translates to:
  /// **'Chọn giờ học để duy trì thói quen mỗi ngày.'**
  String get restChooseAStudyTimeToBuildADaily;

  /// No description provided for @restDeletedDataAndSupport.
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu bị xóa và hỗ trợ'**
  String get restDeletedDataAndSupport;

  /// No description provided for @restQRCodeOpensTheSharedCollection.
  ///
  /// In vi, this message translates to:
  /// **'Mã QR mở bộ sưu tập được chia sẻ'**
  String get restQRCodeOpensTheSharedCollection;

  /// No description provided for @restNothingCapturedYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa ghi nhận được'**
  String get restNothingCapturedYet;

  /// No description provided for @restYourStudySchedule.
  ///
  /// In vi, this message translates to:
  /// **'Lịch học của bạn'**
  String get restYourStudySchedule;

  /// No description provided for @restUnread.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đọc'**
  String get restUnread;

  /// No description provided for @restImagesShowBasicLettersToneMarksAreRetained.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh thể hiện chữ cái cơ bản; dấu thanh được giữ trong văn bản.'**
  String get restImagesShowBasicLettersToneMarksAreRetained;

  /// No description provided for @restYouMustSignInAgainWithin10Minutes.
  ///
  /// In vi, this message translates to:
  /// **'Bạn cần đăng nhập lại trong vòng 10 phút để xác thực quyền sở hữu tài khoản.'**
  String get restYouMustSignInAgainWithin10Minutes;

  /// No description provided for @restWatchMovement.
  ///
  /// In vi, this message translates to:
  /// **'Xem động tác'**
  String get restWatchMovement;

  /// No description provided for @restShowInPublicExplore.
  ///
  /// In vi, this message translates to:
  /// **'Hiện trong khám phá công khai'**
  String get restShowInPublicExplore;

  /// No description provided for @restManage.
  ///
  /// In vi, this message translates to:
  /// **'Quản lý'**
  String get restManage;

  /// No description provided for @restSwitchToLightMode.
  ///
  /// In vi, this message translates to:
  /// **'Chuyển sang giao diện sáng'**
  String get restSwitchToLightMode;

  /// No description provided for @restSignInSecurity.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập & bảo mật'**
  String get restSignInSecurity;

  /// No description provided for @restOpenProfile.
  ///
  /// In vi, this message translates to:
  /// **'Mở trang cá nhân'**
  String get restOpenProfile;

  /// No description provided for @restP0LetSLearnForAFewMinutes.
  ///
  /// In vi, this message translates to:
  /// **'{p0}. Cùng học vài phút nhé.'**
  String restP0LetSLearnForAFewMinutes(Object? p0);

  /// No description provided for @restPlay.
  ///
  /// In vi, this message translates to:
  /// **'Phát'**
  String get restPlay;

  /// No description provided for @restKeepPrivate.
  ///
  /// In vi, this message translates to:
  /// **'Để riêng tư'**
  String get restKeepPrivate;

  /// No description provided for @restSignVideoP0.
  ///
  /// In vi, this message translates to:
  /// **'Video ký hiệu {p0}'**
  String restSignVideoP0(Object? p0);

  /// No description provided for @restDataSignVoiceProcesses.
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu SignVoice xử lý'**
  String get restDataSignVoiceProcesses;

  /// No description provided for @restPersonal.
  ///
  /// In vi, this message translates to:
  /// **'Cá nhân'**
  String get restPersonal;

  /// No description provided for @restCreateACollectionToSaveThisSign.
  ///
  /// In vi, this message translates to:
  /// **'Tạo một bộ để lưu ký hiệu này.'**
  String get restCreateACollectionToSaveThisSign;

  /// No description provided for @restPasting.
  ///
  /// In vi, this message translates to:
  /// **'Đang dán…'**
  String get restPasting;

  /// No description provided for @restFirebaseAcceptedTheSendRequestCheckYourDevice.
  ///
  /// In vi, this message translates to:
  /// **'Firebase đã nhận yêu cầu gửi. Kiểm tra thông báo trên máy.'**
  String get restFirebaseAcceptedTheSendRequestCheckYourDevice;

  /// No description provided for @restBeyondAYearP0.
  ///
  /// In vi, this message translates to:
  /// **'Vượt mốc năm · {p0}'**
  String restBeyondAYearP0(Object? p0);

  /// No description provided for @restRefreshReviews.
  ///
  /// In vi, this message translates to:
  /// **'Cập nhật lịch ôn'**
  String get restRefreshReviews;

  /// No description provided for @restPhoneNotificationsAreNotAllowed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cho phép thông báo trên điện thoại.'**
  String get restPhoneNotificationsAreNotAllowed;

  /// No description provided for @restRefreshPublicCollections.
  ///
  /// In vi, this message translates to:
  /// **'Làm mới bộ công khai'**
  String get restRefreshPublicCollections;

  /// No description provided for @restYouReAllCaughtUp.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã ôn đủ lúc này!'**
  String get restYouReAllCaughtUp;

  /// No description provided for @restTextMustContain12000Characters.
  ///
  /// In vi, this message translates to:
  /// **'Văn bản phải có từ 1 đến 2.000 ký tự.'**
  String get restTextMustContain12000Characters;

  /// No description provided for @restIncreaseTextSize.
  ///
  /// In vi, this message translates to:
  /// **'Tăng cỡ chữ'**
  String get restIncreaseTextSize;

  /// No description provided for @restDeleteCollection.
  ///
  /// In vi, this message translates to:
  /// **'Xóa bộ'**
  String get restDeleteCollection;

  /// No description provided for @restViewInSequence.
  ///
  /// In vi, this message translates to:
  /// **'Xem lần lượt'**
  String get restViewInSequence;

  /// No description provided for @restSharedCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bộ được chia sẻ'**
  String get restSharedCollection;

  /// No description provided for @restPhoneNotificationsAreAvailableInTheAndroidApp.
  ///
  /// In vi, this message translates to:
  /// **'Thông báo trên màn hình điện thoại dùng trong ứng dụng Android. Bạn vẫn có thể xem thông báo tại đây.'**
  String get restPhoneNotificationsAreAvailableInTheAndroidApp;

  /// No description provided for @restNotificationSavedTheServerIsWaitingToRetry.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu thông báo; máy chủ đang chờ gửi lại.'**
  String get restNotificationSavedTheServerIsWaitingToRetry;

  /// No description provided for @restSignInSessions.
  ///
  /// In vi, this message translates to:
  /// **'Phiên đăng nhập'**
  String get restSignInSessions;

  /// No description provided for @restP0SignsP1Saves.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ký hiệu · {p1} lượt lưu'**
  String restP0SignsP1Saves(int p0, int p1);

  /// No description provided for @restDeleteNotification.
  ///
  /// In vi, this message translates to:
  /// **'Xóa thông báo'**
  String get restDeleteNotification;

  /// No description provided for @restSaveFavoriteSigns.
  ///
  /// In vi, this message translates to:
  /// **'Lưu ký hiệu yêu thích'**
  String get restSaveFavoriteSigns;

  /// No description provided for @restPurposeAndProcessors.
  ///
  /// In vi, this message translates to:
  /// **'Mục đích và bên xử lý'**
  String get restPurposeAndProcessors;

  /// No description provided for @restTranscriptReceived.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhận bản chép lời'**
  String get restTranscriptReceived;

  /// No description provided for @restCancelExport.
  ///
  /// In vi, this message translates to:
  /// **'Hủy xuất dữ liệu'**
  String get restCancelExport;

  /// No description provided for @restOtherSessionsAreRevokedDuringThe7Day.
  ///
  /// In vi, this message translates to:
  /// **'Các phiên khác bị thu hồi. Trong 7 ngày chờ, tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu trên thông báo ngày xóa. Đăng nhập lại và chọn Hủy yêu cầu trước khi hệ thống thực hiện xóa để mở khóa tài khoản. Sau ngày hẹn, tác vụ xóa chạy khi máy chủ khởi động và mỗi 6 giờ khi hoạt động; máy chủ ngủ hoặc lỗi có thể làm chậm việc xóa.'**
  String get restOtherSessionsAreRevokedDuringThe7Day;

  /// No description provided for @restAfter7DaysYourProfileSettingsSessionsLearning.
  ///
  /// In vi, this message translates to:
  /// **'Sau 7 ngày, hồ sơ, cài đặt, phiên đăng nhập, tiến độ và lịch sử học, hội thoại, yêu thích, từ và bộ sưu tập cá nhân, ghi chú, thông báo và phần thưởng sẽ bị xóa vĩnh viễn. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Không thể khôi phục sau khi đã xóa.'**
  String get restAfter7DaysYourProfileSettingsSessionsLearning;

  /// No description provided for @restOnlyYouCanSeeThisNoteEvenWhen.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ bạn nhìn thấy ghi chú này, kể cả khi chia sẻ bộ.'**
  String get restOnlyYouCanSeeThisNoteEvenWhen;

  /// No description provided for @restForExampleDoctorSVisitOrEverydayCommunication.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: “Đi khám bệnh” hoặc “Giao tiếp hằng ngày”. Bạn có thể chọn từ có sẵn trong từ điển.'**
  String get restForExampleDoctorSVisitOrEverydayCommunication;

  /// No description provided for @restPrivateNote.
  ///
  /// In vi, this message translates to:
  /// **'Ghi chú riêng'**
  String get restPrivateNote;

  /// No description provided for @restViewReward.
  ///
  /// In vi, this message translates to:
  /// **'Xem phần thưởng'**
  String get restViewReward;

  /// No description provided for @restTwoWayCommunicationInVietnameseSignLanguageFor.
  ///
  /// In vi, this message translates to:
  /// **'Hỗ trợ giao tiếp hai chiều bằng ngôn ngữ ký hiệu tiếng Việt giữa người điếc, khiếm thính và người nghe.'**
  String get restTwoWayCommunicationInVietnameseSignLanguageFor;

  /// No description provided for @restRevokeSession.
  ///
  /// In vi, this message translates to:
  /// **'Thu hồi phiên?'**
  String get restRevokeSession;

  /// No description provided for @restNoUngroupedPersonalWords.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ riêng chưa xếp bộ'**
  String get restNoUngroupedPersonalWords;

  /// No description provided for @rest1SignInToTheSignVoiceAccountYou.
  ///
  /// In vi, this message translates to:
  /// **'1. Đăng nhập tài khoản SignVoice cần xóa.\n2. Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản.\n3. Nhập mật khẩu hiện tại hoặc đăng nhập lại Google trong 10 phút, nhập XÓA và xác nhận yêu cầu xóa sau 7 ngày.'**
  String get rest1SignInToTheSignVoiceAccountYou;

  /// No description provided for @restShareLinkOrCode.
  ///
  /// In vi, this message translates to:
  /// **'Liên kết hoặc mã chia sẻ'**
  String get restShareLinkOrCode;

  /// No description provided for @restNotificationPermissionNeeded.
  ///
  /// In vi, this message translates to:
  /// **'Cần bật quyền thông báo'**
  String get restNotificationPermissionNeeded;

  /// No description provided for @restNoPublicCollectionsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có bộ công khai'**
  String get restNoPublicCollectionsYet;

  /// No description provided for @restCurrentPasswordToChangeEmail.
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu hiện tại để đổi email'**
  String get restCurrentPasswordToChangeEmail;

  /// No description provided for @restIncludesProgressAndSentenceExercisesLargeExportsMay.
  ///
  /// In vi, this message translates to:
  /// **'Gồm tiến độ và bài tập câu. Dữ liệu lớn có thể mất thời gian; hãy thử lại nếu bị gián đoạn.'**
  String get restIncludesProgressAndSentenceExercisesLargeExportsMay;

  /// No description provided for @restHideQRCode.
  ///
  /// In vi, this message translates to:
  /// **'Ẩn mã QR'**
  String get restHideQRCode;

  /// No description provided for @restNoSignsFound.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy ký hiệu'**
  String get restNoSignsFound;

  /// No description provided for @restIllustrativeSigns.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả ký hiệu minh họa'**
  String get restIllustrativeSigns;

  /// No description provided for @restCollectionCover.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh đại diện bộ'**
  String get restCollectionCover;

  /// No description provided for @restSignInToSaveCollection.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập để lưu bộ'**
  String get restSignInToSaveCollection;

  /// No description provided for @restUnableToLoadReviewsRetryWhenConnected.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được lịch ôn. Hãy thử lại khi có kết nối.'**
  String get restUnableToLoadReviewsRetryWhenConnected;

  /// No description provided for @restUnableToSaveNotificationSettingsPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được cài đặt thông báo. Hãy thử lại.'**
  String get restUnableToSaveNotificationSettingsPleaseRetry;

  /// No description provided for @restTheWordsMayHaveBeenRemovedFromThe.
  ///
  /// In vi, this message translates to:
  /// **'Các từ có thể đã được gỡ khỏi thư viện.'**
  String get restTheWordsMayHaveBeenRemovedFromThe;

  /// No description provided for @restViewDataDeletionInstructions.
  ///
  /// In vi, this message translates to:
  /// **'Xem hướng dẫn xóa dữ liệu'**
  String get restViewDataDeletionInstructions;

  /// No description provided for @restMultipleSignsHaveTheSameNameVariantsMust.
  ///
  /// In vi, this message translates to:
  /// **'Có nhiều mẫu cùng tên; cần duyệt biến thể trước khi hiển thị.'**
  String get restMultipleSignsHaveTheSameNameVariantsMust;

  /// No description provided for @restTryADifferentNameOrSpelling.
  ///
  /// In vi, this message translates to:
  /// **'Thử tên hoặc cách gọi khác.'**
  String get restTryADifferentNameOrSpelling;

  /// No description provided for @restGuestTrial.
  ///
  /// In vi, this message translates to:
  /// **'Phiên dùng thử của khách'**
  String get restGuestTrial;

  /// No description provided for @restUpdating.
  ///
  /// In vi, this message translates to:
  /// **'Đang cập nhật…'**
  String get restUpdating;

  /// No description provided for @restTranscript.
  ///
  /// In vi, this message translates to:
  /// **'Bản chép lời'**
  String get restTranscript;

  /// No description provided for @restThisCollectionIsBlockedOthersCannotOpenIts.
  ///
  /// In vi, this message translates to:
  /// **'Bộ đang bị chặn. Liên kết và QR không thể mở cho người khác. Hãy xem lý do ở trang bộ và gửi lại sau khi chỉnh sửa.'**
  String get restThisCollectionIsBlockedOthersCannotOpenIts;

  /// No description provided for @restThisDevice.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị hiện tại'**
  String get restThisDevice;

  /// No description provided for @restPublicCollections.
  ///
  /// In vi, this message translates to:
  /// **'Bộ sưu tập công khai'**
  String get restPublicCollections;

  /// No description provided for @restNoVideoForThisSegmentTapNextTo.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có video cho đoạn này. Bấm tiếp để xem đoạn sau.'**
  String get restNoVideoForThisSegmentTapNextTo;

  /// No description provided for @restMarkAsRead.
  ///
  /// In vi, this message translates to:
  /// **'Đánh dấu đã đọc'**
  String get restMarkAsRead;

  /// No description provided for @restStudyTime.
  ///
  /// In vi, this message translates to:
  /// **'Giờ học'**
  String get restStudyTime;

  /// No description provided for @restTestPushNotification.
  ///
  /// In vi, this message translates to:
  /// **'Thử thông báo đẩy'**
  String get restTestPushNotification;

  /// No description provided for @restLoadingNotifications.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải thông báo'**
  String get restLoadingNotifications;

  /// No description provided for @restReplay.
  ///
  /// In vi, this message translates to:
  /// **'Phát lại'**
  String get restReplay;

  /// No description provided for @restChecking.
  ///
  /// In vi, this message translates to:
  /// **'Đang kiểm tra…'**
  String get restChecking;

  /// No description provided for @restSignUp.
  ///
  /// In vi, this message translates to:
  /// **'Đăng ký'**
  String get restSignUp;

  /// No description provided for @restChooseAnExistingCollectionOrCreateOne.
  ///
  /// In vi, this message translates to:
  /// **'Chọn một bộ có sẵn hoặc tạo bộ mới.'**
  String get restChooseAnExistingCollectionOrCreateOne;

  /// No description provided for @restDiscardSelection.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ lựa chọn'**
  String get restDiscardSelection;

  /// No description provided for @restYourRightsAndDataDeletion.
  ///
  /// In vi, this message translates to:
  /// **'Quyền và xóa dữ liệu'**
  String get restYourRightsAndDataDeletion;

  /// No description provided for @restSpeechSign.
  ///
  /// In vi, this message translates to:
  /// **'Giọng nói → Ký hiệu'**
  String get restSpeechSign;

  /// No description provided for @restTodaySGoalP0P1P2.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiêu hôm nay: {p0}/{p1} {p2}'**
  String restTodaySGoalP0P1P2(Object? p0, Object? p1, Object? p2);

  /// No description provided for @restViewTheQuickGuide.
  ///
  /// In vi, this message translates to:
  /// **'Xem hướng dẫn nhanh'**
  String get restViewTheQuickGuide;

  /// No description provided for @restReceiveUpdates.
  ///
  /// In vi, this message translates to:
  /// **'Nhận cập nhật'**
  String get restReceiveUpdates;

  /// No description provided for @restLetPeopleFindThisCollectionInSignVoiceTurning.
  ///
  /// In vi, this message translates to:
  /// **'Để mọi người tìm bộ trong SignVoice. Tắt mục này vẫn giữ liên kết riêng.'**
  String get restLetPeopleFindThisCollectionInSignVoiceTurning;

  /// No description provided for @restNewWordsAndReviewRemindersWillAppearHere.
  ///
  /// In vi, this message translates to:
  /// **'Từ mới và lời nhắc ôn tập sẽ xuất hiện tại đây.'**
  String get restNewWordsAndReviewRemindersWillAppearHere;

  /// No description provided for @restRewardsAreTemporarilyDisabled.
  ///
  /// In vi, this message translates to:
  /// **'Phần thưởng đang tạm tắt.'**
  String get restRewardsAreTemporarilyDisabled;

  /// No description provided for @restNoSignVideoYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có video ký hiệu'**
  String get restNoSignVideoYet;

  /// No description provided for @restDataDeletedYouAreStillSignedIn.
  ///
  /// In vi, this message translates to:
  /// **'Đã xóa dữ liệu. Tài khoản vẫn đăng nhập.'**
  String get restDataDeletedYouAreStillSignedIn;

  /// No description provided for @restUnableToCompleteThisActionCheckNotificationPermissions.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thực hiện được. Hãy kiểm tra quyền thông báo và thử lại.'**
  String get restUnableToCompleteThisActionCheckNotificationPermissions;

  /// No description provided for @restAddAtLeastOneLibraryWordForOthers.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ít nhất một từ thư viện để người khác có nội dung xem. Từ riêng vẫn chỉ thuộc tài khoản của bạn.'**
  String get restAddAtLeastOneLibraryWordForOthers;

  /// No description provided for @restShareCollection.
  ///
  /// In vi, this message translates to:
  /// **'Chia sẻ bộ'**
  String get restShareCollection;

  /// No description provided for @restPreviousImage.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh trước'**
  String get restPreviousImage;

  /// No description provided for @restSpeakOrTypeVietnameseToSeeTheCorresponding.
  ///
  /// In vi, this message translates to:
  /// **'Nói hoặc nhập văn bản để xem ký hiệu tương ứng.'**
  String get restSpeakOrTypeVietnameseToSeeTheCorresponding;

  /// No description provided for @restAchievementP0.
  ///
  /// In vi, this message translates to:
  /// **'Chinh phục · {p0}'**
  String restAchievementP0(Object? p0);

  /// No description provided for @restSignsFollowWordsPhrasesInTheTextThis.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu theo từ/cụm từ trong văn bản. Chưa phải bản dịch ngữ pháp ngôn ngữ ký hiệu.'**
  String get restSignsFollowWordsPhrasesInTheTextThis;

  /// No description provided for @restRecentlyPublished.
  ///
  /// In vi, this message translates to:
  /// **'Mới xuất bản'**
  String get restRecentlyPublished;

  /// No description provided for @restUseNow.
  ///
  /// In vi, this message translates to:
  /// **'Dùng ngay'**
  String get restUseNow;

  /// No description provided for @restImageP0P1SwipeToFollowTheMovement.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh {p0}/{p1} · Vuốt để xem thứ tự động tác'**
  String restImageP0P1SwipeToFollowTheMovement(Object? p0, Object? p1);

  /// No description provided for @restRemoveSignFromCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ ký hiệu khỏi bộ?'**
  String get restRemoveSignFromCollection;

  /// No description provided for @restPrivacyPolicy.
  ///
  /// In vi, this message translates to:
  /// **'Chính sách quyền riêng tư'**
  String get restPrivacyPolicy;

  /// No description provided for @restCameraAndMicrophone.
  ///
  /// In vi, this message translates to:
  /// **'Camera và microphone'**
  String get restCameraAndMicrophone;

  /// No description provided for @restUnableToOpenNotificationPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được thông báo. Hãy thử lại.'**
  String get restUnableToOpenNotificationPleaseRetry;

  /// No description provided for @restDeletePersonalWord.
  ///
  /// In vi, this message translates to:
  /// **'Xóa từ riêng'**
  String get restDeletePersonalWord;

  /// No description provided for @restNextReminder.
  ///
  /// In vi, this message translates to:
  /// **'Lần nhắc tiếp theo'**
  String get restNextReminder;

  /// No description provided for @restDecreaseTextSize.
  ///
  /// In vi, this message translates to:
  /// **'Giảm cỡ chữ'**
  String get restDecreaseTextSize;

  /// No description provided for @restNameAZ.
  ///
  /// In vi, this message translates to:
  /// **'Tên: A–Z'**
  String get restNameAZ;

  /// No description provided for @restClaimViewRewards.
  ///
  /// In vi, this message translates to:
  /// **'Nhận / Xem phần thưởng'**
  String get restClaimViewRewards;

  /// No description provided for @restExactRemindersAreNotAllowedAndroidMayDelay.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cho phép nhắc đúng giờ. Android có thể trì hoãn lịch đã đặt.'**
  String get restExactRemindersAreNotAllowedAndroidMayDelay;

  /// No description provided for @restFindingSigns.
  ///
  /// In vi, this message translates to:
  /// **'Đang tìm ký hiệu…'**
  String get restFindingSigns;

  /// No description provided for @restFavorites.
  ///
  /// In vi, this message translates to:
  /// **'Yêu thích'**
  String get restFavorites;

  /// No description provided for @restPleaseSpeakClearlyInVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Hãy nói rõ ràng bằng tiếng Việt'**
  String get restPleaseSpeakClearlyInVietnamese;

  /// No description provided for @restExactReminderPermissionChecked.
  ///
  /// In vi, this message translates to:
  /// **'Đã kiểm tra quyền nhắc đúng giờ.'**
  String get restExactReminderPermissionChecked;

  /// No description provided for @restPreviewImagesWatchTheVideoToFollowThe.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh xem trước; xem video để theo dõi động tác.'**
  String get restPreviewImagesWatchTheVideoToFollowThe;

  /// No description provided for @restFingerspellP0.
  ///
  /// In vi, this message translates to:
  /// **'Đánh vần {p0}'**
  String restFingerspellP0(Object? p0);

  /// No description provided for @restDescriptionOptional.
  ///
  /// In vi, this message translates to:
  /// **'Mô tả (không bắt buộc)'**
  String get restDescriptionOptional;

  /// No description provided for @restLinkGoogle.
  ///
  /// In vi, this message translates to:
  /// **'Liên kết Google'**
  String get restLinkGoogle;

  /// No description provided for @restExplore.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá'**
  String get restExplore;

  /// No description provided for @restPreviouslyLoadedDataMayBeOutOfDate.
  ///
  /// In vi, this message translates to:
  /// **'Dữ liệu lần tải trước, có thể chưa cập nhật.'**
  String get restPreviouslyLoadedDataMayBeOutOfDate;

  /// No description provided for @restTapTranslateToSeeSigns.
  ///
  /// In vi, this message translates to:
  /// **'Nhấn “Dịch” để xem ký hiệu.'**
  String get restTapTranslateToSeeSigns;

  /// No description provided for @restSubmittedAwaitingReview.
  ///
  /// In vi, this message translates to:
  /// **'Đã gửi · Chờ kiểm tra'**
  String get restSubmittedAwaitingReview;

  /// No description provided for @restCollections.
  ///
  /// In vi, this message translates to:
  /// **'Bộ sưu tập'**
  String get restCollections;

  /// No description provided for @restCheckIfRemindersStopWhenTheScreenIs.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra nếu mất nhắc khi tắt màn hình'**
  String get restCheckIfRemindersStopWhenTheScreenIs;

  /// No description provided for @restSessionRevoked.
  ///
  /// In vi, this message translates to:
  /// **'Đã thu hồi phiên đăng nhập.'**
  String get restSessionRevoked;

  /// No description provided for @restP0P1Milestones.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} mốc'**
  String restP0P1Milestones(Object? p0, int p1);

  /// No description provided for @restP0P1P2Rewards.
  ///
  /// In vi, this message translates to:
  /// **'{p0}, {p1}, {p2} phần thưởng'**
  String restP0P1P2Rewards(Object? p0, Object? p1, int p2);

  /// No description provided for @restCodeCopied.
  ///
  /// In vi, this message translates to:
  /// **'Đã sao chép mã.'**
  String get restCodeCopied;

  /// No description provided for @restRevoke.
  ///
  /// In vi, this message translates to:
  /// **'Thu hồi'**
  String get restRevoke;

  /// No description provided for @restSaturday.
  ///
  /// In vi, this message translates to:
  /// **'Thứ Bảy'**
  String get restSaturday;

  /// No description provided for @restManageCollection.
  ///
  /// In vi, this message translates to:
  /// **'Quản lý bộ'**
  String get restManageCollection;

  /// No description provided for @restAddToCollection.
  ///
  /// In vi, this message translates to:
  /// **'Thêm vào bộ sưu tập'**
  String get restAddToCollection;

  /// No description provided for @restThisCollectionIsEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Bộ sưu tập đang trống'**
  String get restThisCollectionIsEmpty;

  /// No description provided for @restUndo.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn tác'**
  String get restUndo;

  /// No description provided for @restNotificationsAreNotAllowedEnableThemInApp.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có quyền thông báo. Hãy bật trong Cài đặt ứng dụng rồi thử lại.'**
  String get restNotificationsAreNotAllowedEnableThemInApp;

  /// No description provided for @restEnterAVietnameseWord.
  ///
  /// In vi, this message translates to:
  /// **'Nhập từ tiếng Việt'**
  String get restEnterAVietnameseWord;

  /// No description provided for @restScheduledStudyReminders.
  ///
  /// In vi, this message translates to:
  /// **'Nhắc học theo lịch'**
  String get restScheduledStudyReminders;

  /// No description provided for @restP0HoursAgo.
  ///
  /// In vi, this message translates to:
  /// **'{p0} giờ trước'**
  String restP0HoursAgo(int p0);

  /// No description provided for @restUnableToChooseAnImagePleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa chọn được ảnh. Hãy thử lại.'**
  String get restUnableToChooseAnImagePleaseRetry;

  /// No description provided for @restP0P1P2SignsP3.
  ///
  /// In vi, this message translates to:
  /// **'{p0}–{p1} / {p2} ký hiệu{p3}'**
  String restP0P1P2SignsP3(Object? p0, Object? p1, int p2, Object? p3);

  /// No description provided for @restDataDeletionInstructions.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn xóa dữ liệu'**
  String get restDataDeletionInstructions;

  /// No description provided for @restPublishCollectionInExplore.
  ///
  /// In vi, this message translates to:
  /// **'Đăng bộ lên khám phá?'**
  String get restPublishCollectionInExplore;

  /// No description provided for @restNoActiveSessions.
  ///
  /// In vi, this message translates to:
  /// **'Không có phiên hoạt động.'**
  String get restNoActiveSessions;

  /// No description provided for @restJustNow.
  ///
  /// In vi, this message translates to:
  /// **'Vừa xong'**
  String get restJustNow;

  /// No description provided for @restExploreANewTopic.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá chủ đề mới'**
  String get restExploreANewTopic;

  /// No description provided for @restUnableToSubmitReportPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa gửi được báo cáo. Hãy thử lại.'**
  String get restUnableToSubmitReportPleaseRetry;

  /// No description provided for @restConversationHistoryDeleted.
  ///
  /// In vi, this message translates to:
  /// **'Đã xóa lịch sử hội thoại.'**
  String get restConversationHistoryDeleted;

  /// No description provided for @restEveryLearningSessionIsAStepForward.
  ///
  /// In vi, this message translates to:
  /// **'Mỗi lần học đều là một bước tiến.'**
  String get restEveryLearningSessionIsAStepForward;

  /// No description provided for @restTodaySReminderTimeHasPassedTheApp.
  ///
  /// In vi, this message translates to:
  /// **'Giờ nhắc hôm nay đã qua. Ứng dụng sẽ nhắc vào ngày kế tiếp trong lịch.'**
  String get restTodaySReminderTimeHasPassedTheApp;

  /// No description provided for @restKeepEditing.
  ///
  /// In vi, this message translates to:
  /// **'Chỉnh sửa tiếp'**
  String get restKeepEditing;

  /// No description provided for @restYourNote.
  ///
  /// In vi, this message translates to:
  /// **'Ghi chú của bạn'**
  String get restYourNote;

  /// No description provided for @restNoNotificationsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có thông báo'**
  String get restNoNotificationsYet;

  /// No description provided for @restAddNote.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ghi chú'**
  String get restAddNote;

  /// No description provided for @restThursday.
  ///
  /// In vi, this message translates to:
  /// **'Thứ Năm'**
  String get restThursday;

  /// No description provided for @restDuringThe7DayWaitingPeriodOtherSessions.
  ///
  /// In vi, this message translates to:
  /// **'Trong 7 ngày chờ, các phiên khác bị thu hồi. Tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu. Đăng nhập lại để hủy trước khi hệ thống thực hiện xóa.'**
  String get restDuringThe7DayWaitingPeriodOtherSessions;

  /// No description provided for @restDeleteData.
  ///
  /// In vi, this message translates to:
  /// **'Xóa dữ liệu'**
  String get restDeleteData;

  /// No description provided for @restTranslate.
  ///
  /// In vi, this message translates to:
  /// **'Dịch'**
  String get restTranslate;

  /// No description provided for @restReviewThisCollection.
  ///
  /// In vi, this message translates to:
  /// **'Ôn bộ này'**
  String get restReviewThisCollection;

  /// No description provided for @restIssueToReport.
  ///
  /// In vi, this message translates to:
  /// **'Vấn đề cần báo cáo'**
  String get restIssueToReport;

  /// No description provided for @restAllowSignVoiceToRunInTheBackgroundIn.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép SignVoice hoạt động nền trong cài đặt pin.'**
  String get restAllowSignVoiceToRunInTheBackgroundIn;

  /// No description provided for @restSignCollections.
  ///
  /// In vi, this message translates to:
  /// **'Bộ sưu tập ký hiệu'**
  String get restSignCollections;

  /// No description provided for @restWednesday.
  ///
  /// In vi, this message translates to:
  /// **'Thứ Tư'**
  String get restWednesday;

  /// No description provided for @restDisableShareCode.
  ///
  /// In vi, this message translates to:
  /// **'Tắt mã chia sẻ'**
  String get restDisableShareCode;

  /// No description provided for @restSendTheCurrentNameCoverImageDescriptionAnd.
  ///
  /// In vi, this message translates to:
  /// **'Gửi tên, ảnh đại diện, mô tả và các từ thư viện hiện tại cho quản trị. Từ riêng, ghi chú và tiến độ không được gửi. Bộ vẫn giữ trạng thái hiện tại trong lúc chờ.'**
  String get restSendTheCurrentNameCoverImageDescriptionAnd;

  /// No description provided for @restNoAchievementsOfThisTypeYetKeepLearning.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có thành tựu loại này. Tiếp tục học để mở khóa.'**
  String get restNoAchievementsOfThisTypeYetKeepLearning;

  /// No description provided for @restStudyScheduleSaved.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu lịch học.'**
  String get restStudyScheduleSaved;

  /// No description provided for @restProfileSavedToTheServer.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu hồ sơ trên máy chủ.'**
  String get restProfileSavedToTheServer;

  /// No description provided for @restHowWouldYouLikeToCommunicate.
  ///
  /// In vi, this message translates to:
  /// **'Bạn muốn giao tiếp theo cách nào?'**
  String get restHowWouldYouLikeToCommunicate;

  /// No description provided for @restPreviewVideoP0.
  ///
  /// In vi, this message translates to:
  /// **'Xem trước video {p0}'**
  String restPreviewVideoP0(Object? p0);

  /// No description provided for @restNoDetailedInstructionsForThisSignYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có hướng dẫn chi tiết cho ký hiệu này.'**
  String get restNoDetailedInstructionsForThisSignYet;

  /// No description provided for @restTestReminderIn1Minute.
  ///
  /// In vi, this message translates to:
  /// **'Thử nhắc sau 1 phút'**
  String get restTestReminderIn1Minute;

  /// No description provided for @restReason.
  ///
  /// In vi, this message translates to:
  /// **'Lý do'**
  String get restReason;

  /// No description provided for @restDescribeTheIssueUsingAtLeast5Characters.
  ///
  /// In vi, this message translates to:
  /// **'Mô tả vấn đề bằng ít nhất 5 ký tự.'**
  String get restDescribeTheIssueUsingAtLeast5Characters;

  /// No description provided for @restCreatePersonalWord.
  ///
  /// In vi, this message translates to:
  /// **'Tạo từ riêng'**
  String get restCreatePersonalWord;

  /// No description provided for @restEditCollection.
  ///
  /// In vi, this message translates to:
  /// **'Chỉnh sửa bộ'**
  String get restEditCollection;

  /// No description provided for @restPopular.
  ///
  /// In vi, this message translates to:
  /// **'Phổ biến'**
  String get restPopular;

  /// No description provided for @restTermsOfUse.
  ///
  /// In vi, this message translates to:
  /// **'Điều khoản sử dụng'**
  String get restTermsOfUse;

  /// No description provided for @restUnableToMarkNotificationPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đánh dấu được thông báo. Hãy thử lại.'**
  String get restUnableToMarkNotificationPleaseRetry;

  /// No description provided for @restUnableToSavePleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được. Hãy thử lại.'**
  String get restUnableToSavePleaseRetry;

  /// No description provided for @restYourSpeechOrTextAppearsHere.
  ///
  /// In vi, this message translates to:
  /// **'Lời nói hoặc văn bản của bạn hiện ở đây.'**
  String get restYourSpeechOrTextAppearsHere;

  /// No description provided for @restRemoveFromCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ khỏi bộ'**
  String get restRemoveFromCollection;

  /// No description provided for @restDictionaryWordsNotesAndProgressAreKeptPersonal.
  ///
  /// In vi, this message translates to:
  /// **'Các từ trong từ điển, ghi chú và tiến độ vẫn được giữ. Từ riêng sẽ được giữ trong danh sách chưa xếp bộ để bạn thêm lại vào bộ khác.'**
  String get restDictionaryWordsNotesAndProgressAreKeptPersonal;

  /// No description provided for @restDeselect.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ chọn'**
  String get restDeselect;

  /// No description provided for @restSignP0TopicP1.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu: {p0}, chủ đề {p1}'**
  String restSignP0TopicP1(Object? p0, Object? p1);

  /// No description provided for @restSignDetails.
  ///
  /// In vi, this message translates to:
  /// **'Chi tiết ký hiệu'**
  String get restSignDetails;

  /// No description provided for @restP0PublicSigns.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ký hiệu công khai'**
  String restP0PublicSigns(int p0);

  /// No description provided for @restOpenSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Mở video ký hiệu'**
  String get restOpenSignVideo;

  /// No description provided for @restThisDeletesAllP0ConversationsInYourAccount.
  ///
  /// In vi, this message translates to:
  /// **'Thao tác này xóa tất cả {p0} hội thoại trong tài khoản, kể cả các trang khác. Không thể hoàn tác.'**
  String restThisDeletesAllP0ConversationsInYourAccount(int p0);

  /// No description provided for @restReturnToTheAppAfterCheckingSettings.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại ứng dụng sau khi kiểm tra cài đặt.'**
  String get restReturnToTheAppAfterCheckingSettings;

  /// No description provided for @restNoWordsToLookUp.
  ///
  /// In vi, this message translates to:
  /// **'Không có từ để tra ký hiệu.'**
  String get restNoWordsToLookUp;

  /// No description provided for @restAboutTheApp.
  ///
  /// In vi, this message translates to:
  /// **'Thông tin ứng dụng'**
  String get restAboutTheApp;

  /// No description provided for @restTodaySReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn tập hôm nay'**
  String get restTodaySReview;

  /// No description provided for @restKeepChoosing.
  ///
  /// In vi, this message translates to:
  /// **'Chọn tiếp'**
  String get restKeepChoosing;

  /// No description provided for @restGoodMorning.
  ///
  /// In vi, this message translates to:
  /// **'Chào buổi sáng,'**
  String get restGoodMorning;

  /// No description provided for @restOpenWebsite.
  ///
  /// In vi, this message translates to:
  /// **'Mở bản web'**
  String get restOpenWebsite;

  /// No description provided for @restAbout.
  ///
  /// In vi, this message translates to:
  /// **'Trang giới thiệu'**
  String get restAbout;

  /// No description provided for @restReportContent.
  ///
  /// In vi, this message translates to:
  /// **'Báo cáo nội dung'**
  String get restReportContent;

  /// No description provided for @restUnableToRevealCodePleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được mã. Hãy thử lại.'**
  String get restUnableToRevealCodePleaseRetry;

  /// No description provided for @restTopics.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề'**
  String get restTopics;

  /// No description provided for @restManageConversations.
  ///
  /// In vi, this message translates to:
  /// **'Quản lý hội thoại'**
  String get restManageConversations;

  /// No description provided for @restUseDefaultAvatarColor.
  ///
  /// In vi, this message translates to:
  /// **'Dùng màu đại diện mặc định'**
  String get restUseDefaultAvatarColor;

  /// No description provided for @restP0ReachedP1OfP2Milestones.
  ///
  /// In vi, this message translates to:
  /// **'{p0}, đã đạt {p1} trên {p2} mốc'**
  String restP0ReachedP1OfP2Milestones(Object? p0, Object? p1, int p2);

  /// No description provided for @restPermissionsHelp.
  ///
  /// In vi, this message translates to:
  /// **'Quyền & hỗ trợ'**
  String get restPermissionsHelp;

  /// No description provided for @restYouHaveUnsavedChangesTapSaveSettingsTo.
  ///
  /// In vi, this message translates to:
  /// **'Bạn có thay đổi chưa lưu. Bấm “Lưu cài đặt” để áp dụng lịch mới.'**
  String get restYouHaveUnsavedChangesTapSaveSettingsTo;

  /// No description provided for @restDeleting.
  ///
  /// In vi, this message translates to:
  /// **'Đang xóa…'**
  String get restDeleting;

  /// No description provided for @restEditPersonalWord.
  ///
  /// In vi, this message translates to:
  /// **'Chỉnh sửa từ riêng'**
  String get restEditPersonalWord;

  /// No description provided for @restYouCanStillFindThisSignInThe.
  ///
  /// In vi, this message translates to:
  /// **'Bạn vẫn tìm được ký hiệu này trong từ điển.'**
  String get restYouCanStillFindThisSignInThe;

  /// No description provided for @restSpeakAloud.
  ///
  /// In vi, this message translates to:
  /// **'Phát giọng nói'**
  String get restSpeakAloud;

  /// No description provided for @restStartWithAFewFamiliarSigns.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu với vài ký hiệu quen thuộc.'**
  String get restStartWithAFewFamiliarSigns;

  /// No description provided for @restPressToSearch.
  ///
  /// In vi, this message translates to:
  /// **'Phím / để tìm kiếm'**
  String get restPressToSearch;

  /// No description provided for @restP0ItemsPageP1P2.
  ///
  /// In vi, this message translates to:
  /// **'{p0} mục · Trang {p1}/{p2}'**
  String restP0ItemsPageP1P2(int p0, Object? p1, Object? p2);

  /// No description provided for @restContinueP0.
  ///
  /// In vi, this message translates to:
  /// **'Học tiếp: {p0}'**
  String restContinueP0(Object? p0);

  /// No description provided for @restP0PersonalWordsOnlyYouCanSeeThem.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ riêng · chỉ bạn nhìn thấy'**
  String restP0PersonalWordsOnlyYouCanSeeThem(int p0);

  /// No description provided for @restP0FingerspellP1.
  ///
  /// In vi, this message translates to:
  /// **'{p0} · đánh vần “{p1}”'**
  String restP0FingerspellP1(Object? p0, Object? p1);

  /// No description provided for @restAddYourFirstSign.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ký hiệu đầu tiên'**
  String get restAddYourFirstSign;

  /// No description provided for @restPersonalWordOnlyYouCanSeeIt.
  ///
  /// In vi, this message translates to:
  /// **'Từ riêng · chỉ bạn thấy'**
  String get restPersonalWordOnlyYouCanSeeIt;

  /// No description provided for @restAdditionalDetails.
  ///
  /// In vi, this message translates to:
  /// **'Mô tả thêm'**
  String get restAdditionalDetails;

  /// No description provided for @restLater.
  ///
  /// In vi, this message translates to:
  /// **'Để sau'**
  String get restLater;

  /// No description provided for @restLoadingReviews.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải lịch ôn…'**
  String get restLoadingReviews;

  /// No description provided for @restThisConversationWillBeRemovedFromHistory.
  ///
  /// In vi, this message translates to:
  /// **'Hội thoại này sẽ được xóa khỏi lịch sử.'**
  String get restThisConversationWillBeRemovedFromHistory;

  /// No description provided for @restExploreLessons.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá bài học'**
  String get restExploreLessons;

  /// No description provided for @restAllConversationsForThisAccountWillBeDeleted.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ toàn bộ hội thoại của tài khoản này bị xóa trên máy chủ; các dữ liệu khác được giữ nguyên.'**
  String get restAllConversationsForThisAccountWillBeDeleted;

  /// No description provided for @restP0P1Days.
  ///
  /// In vi, this message translates to:
  /// **'{p0}–{p1} ngày'**
  String restP0P1Days(Object? p0, int p1);

  /// No description provided for @restConversationCopied.
  ///
  /// In vi, this message translates to:
  /// **'Đã sao chép hội thoại.'**
  String get restConversationCopied;

  /// No description provided for @restReload.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại'**
  String get restReload;

  /// No description provided for @restNoDictionaryEntrySelected.
  ///
  /// In vi, this message translates to:
  /// **'Chưa chọn mục từ điển.'**
  String get restNoDictionaryEntrySelected;

  /// No description provided for @restClearFiltersToDeleteAll.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ bộ lọc để xóa tất cả'**
  String get restClearFiltersToDeleteAll;

  /// No description provided for @restTestNotificationSentToYourPhone.
  ///
  /// In vi, this message translates to:
  /// **'Đã gửi thông báo thử trên điện thoại.'**
  String get restTestNotificationSentToYourPhone;

  /// No description provided for @restIPP0.
  ///
  /// In vi, this message translates to:
  /// **'IP: {p0}'**
  String restIPP0(Object? p0);

  /// No description provided for @restEnabling.
  ///
  /// In vi, this message translates to:
  /// **'Đang bật…'**
  String get restEnabling;

  /// No description provided for @learnNoHandsRetry.
  ///
  /// In vi, this message translates to:
  /// **'Không thấy tay. Hãy thử lại.'**
  String get learnNoHandsRetry;

  /// No description provided for @restSaveSettings.
  ///
  /// In vi, this message translates to:
  /// **'Lưu cài đặt'**
  String get restSaveSettings;

  /// No description provided for @restTryAShorterNameOrADifferentSpelling.
  ///
  /// In vi, this message translates to:
  /// **'Thử tên ngắn hơn hoặc cách gọi khác.'**
  String get restTryAShorterNameOrADifferentSpelling;

  /// No description provided for @restP0P1YouRetainAllYourDataAnd.
  ///
  /// In vi, this message translates to:
  /// **'{p0}. {p1} Bạn vẫn giữ toàn bộ dữ liệu và có thể chỉnh sửa bộ.'**
  String restP0P1YouRetainAllYourDataAnd(Object? p0, Object? p1);

  /// No description provided for @restThisEntryHasNoUsableImagesOrVideo.
  ///
  /// In vi, this message translates to:
  /// **'Mục từ chưa có ảnh/video dùng được.'**
  String get restThisEntryHasNoUsableImagesOrVideo;

  /// No description provided for @restCurrent.
  ///
  /// In vi, this message translates to:
  /// **'Hiện tại'**
  String get restCurrent;

  /// No description provided for @restDeleteFavoritesConversationsLookupHistoryLearningProgressNotes.
  ///
  /// In vi, this message translates to:
  /// **'Xóa yêu thích, hội thoại, lịch sử tra cứu, tiến độ học, ghi chú, bộ sưu tập, thông báo và cài đặt. Không thể hoàn tác. Tài khoản và đăng nhập được giữ; phần thưởng trọn đời được giữ để tránh cấp trùng.'**
  String get restDeleteFavoritesConversationsLookupHistoryLearningProgressNotes;

  /// No description provided for @restCommunityCollectionsWillAppearHereExploreThePublic.
  ///
  /// In vi, this message translates to:
  /// **'Các bộ được cộng đồng chia sẻ sẽ xuất hiện tại đây. Bạn có thể khám phá từ điển công khai trong lúc chờ bộ mới.'**
  String get restCommunityCollectionsWillAppearHereExploreThePublic;

  /// No description provided for @restChooseFromLibrary.
  ///
  /// In vi, this message translates to:
  /// **'Chọn từ thư viện'**
  String get restChooseFromLibrary;

  /// No description provided for @restExportPersonalData.
  ///
  /// In vi, this message translates to:
  /// **'Xuất dữ liệu cá nhân'**
  String get restExportPersonalData;

  /// No description provided for @restUnableToDeleteNotificationPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa xóa được thông báo. Hãy thử lại.'**
  String get restUnableToDeleteNotificationPleaseRetry;

  /// No description provided for @restTheseWordsHaveNotBeenAddedToThe.
  ///
  /// In vi, this message translates to:
  /// **'Các từ này chưa được thêm vào bộ.'**
  String get restTheseWordsHaveNotBeenAddedToThe;

  /// No description provided for @restCloseNotification.
  ///
  /// In vi, this message translates to:
  /// **'Đóng thông báo'**
  String get restCloseNotification;

  /// No description provided for @restTestReminderScheduledFor1MinuteFromNow.
  ///
  /// In vi, this message translates to:
  /// **'Đã hẹn nhắc thử sau 1 phút. Bạn có thể tắt màn hình để kiểm tra.'**
  String get restTestReminderScheduledFor1MinuteFromNow;

  /// No description provided for @restUnableToOpenSharingUseCopyLinkAnd.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được trình chia sẻ. Dùng “Sao chép liên kết” rồi dán vào Zalo hoặc tin nhắn.'**
  String get restUnableToOpenSharingUseCopyLinkAnd;

  /// No description provided for @restUnableToReadTheClipboardPressAndHold.
  ///
  /// In vi, this message translates to:
  /// **'Không đọc được bộ nhớ sao chép. Nhấn giữ trong ô để dán.'**
  String get restUnableToReadTheClipboardPressAndHold;

  /// No description provided for @restChooseLibraryWordsImagesAndVideosAreShared.
  ///
  /// In vi, this message translates to:
  /// **'Chọn từ từ thư viện. Ảnh và video được dùng chung, không cần tải lên lại.'**
  String get restChooseLibraryWordsImagesAndVideosAreShared;

  /// No description provided for @restDeleteAllP0Conversations.
  ///
  /// In vi, this message translates to:
  /// **'Xóa toàn bộ {p0} hội thoại?'**
  String restDeleteAllP0Conversations(int p0);

  /// No description provided for @restWaiting.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ'**
  String get restWaiting;

  /// No description provided for @restEditNote.
  ///
  /// In vi, this message translates to:
  /// **'Sửa ghi chú'**
  String get restEditNote;

  /// No description provided for @restCreateCollection.
  ///
  /// In vi, this message translates to:
  /// **'Tạo bộ sưu tập'**
  String get restCreateCollection;

  /// No description provided for @restLinkCopied.
  ///
  /// In vi, this message translates to:
  /// **'Đã sao chép liên kết.'**
  String get restLinkCopied;

  /// No description provided for @restSaveToTheAppSDocumentsFolderOn.
  ///
  /// In vi, this message translates to:
  /// **'Lưu vào Documents của ứng dụng trên thiết bị'**
  String get restSaveToTheAppSDocumentsFolderOn;

  /// No description provided for @restRequestDeletionAfter7Days.
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu xóa sau 7 ngày'**
  String get restRequestDeletionAfter7Days;

  /// No description provided for @restTranslating.
  ///
  /// In vi, this message translates to:
  /// **'Đang dịch…'**
  String get restTranslating;

  /// No description provided for @restCopyCode.
  ///
  /// In vi, this message translates to:
  /// **'Sao chép mã'**
  String get restCopyCode;

  /// No description provided for @restNameZA.
  ///
  /// In vi, this message translates to:
  /// **'Tên: Z–A'**
  String get restNameZA;

  /// No description provided for @restUnableToChangeAvatarPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đổi được ảnh. Hãy thử lại.'**
  String get restUnableToChangeAvatarPleaseRetry;

  /// No description provided for @restShowQRCode.
  ///
  /// In vi, this message translates to:
  /// **'Hiện mã QR'**
  String get restShowQRCode;

  /// No description provided for @restConversationActions.
  ///
  /// In vi, this message translates to:
  /// **'Thao tác hội thoại'**
  String get restConversationActions;

  /// No description provided for @restSaveThisConversation.
  ///
  /// In vi, this message translates to:
  /// **'Lưu hội thoại này'**
  String get restSaveThisConversation;

  /// No description provided for @restNoFavoriteSignsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có ký hiệu yêu thích'**
  String get restNoFavoriteSignsYet;

  /// No description provided for @restStatsGoals.
  ///
  /// In vi, this message translates to:
  /// **'Thống kê & mục tiêu'**
  String get restStatsGoals;

  /// No description provided for @restSpeakAgain.
  ///
  /// In vi, this message translates to:
  /// **'Nói lại'**
  String get restSpeakAgain;

  /// No description provided for @restLoadMoreConversations.
  ///
  /// In vi, this message translates to:
  /// **'Tải thêm hội thoại'**
  String get restLoadMoreConversations;

  /// No description provided for @restUseTheCameraToRecognizeSignsAndTurn.
  ///
  /// In vi, this message translates to:
  /// **'Dùng camera nhận diện ký hiệu và chuyển thành lời nói.'**
  String get restUseTheCameraToRecognizeSignsAndTurn;

  /// No description provided for @restOnlyYouCanSeePersonalWordsPreviouslyCreated.
  ///
  /// In vi, this message translates to:
  /// **'Từ riêng chỉ bạn nhìn thấy. Các từ đã tạo trước đây vẫn nằm trong “Thêm từ riêng đã có”.'**
  String get restOnlyYouCanSeePersonalWordsPreviouslyCreated;

  /// No description provided for @restSaveCollection.
  ///
  /// In vi, this message translates to:
  /// **'Lưu bộ'**
  String get restSaveCollection;

  /// No description provided for @restP0P1WordsRemembered.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhớ {p0}/{p1} từ'**
  String restP0P1WordsRemembered(Object? p0, int p1);

  /// No description provided for @restNameMustBe250Characters.
  ///
  /// In vi, this message translates to:
  /// **'Tên cần từ 2 đến 50 ký tự.'**
  String get restNameMustBe250Characters;

  /// No description provided for @restSearchSigns.
  ///
  /// In vi, this message translates to:
  /// **'Tìm kiếm ký hiệu'**
  String get restSearchSigns;

  /// No description provided for @restChooseAnIssueReportsAreReviewedAndDo.
  ///
  /// In vi, this message translates to:
  /// **'Chọn vấn đề bạn gặp. Báo cáo được gửi để kiểm tra, không tự động chặn bộ. Danh tính của bạn không hiện cho nhân viên.'**
  String get restChooseAnIssueReportsAreReviewedAndDo;

  /// No description provided for @restChooseAStudyTimeBetween0800And.
  ///
  /// In vi, this message translates to:
  /// **'Chọn giờ học trong khoảng 08:00–21:59.'**
  String get restChooseAStudyTimeBetween0800And;

  /// No description provided for @restPerseveranceP0.
  ///
  /// In vi, this message translates to:
  /// **'Bền bỉ · {p0}'**
  String restPerseveranceP0(Object? p0);

  /// No description provided for @restRemoveAvatar.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ ảnh đại diện'**
  String get restRemoveAvatar;

  /// No description provided for @restOpeningReview.
  ///
  /// In vi, this message translates to:
  /// **'Đang mở bài ôn…'**
  String get restOpeningReview;

  /// No description provided for @restShareViaApp.
  ///
  /// In vi, this message translates to:
  /// **'Chia sẻ qua ứng dụng'**
  String get restShareViaApp;

  /// No description provided for @restAchieved.
  ///
  /// In vi, this message translates to:
  /// **'đã đạt'**
  String get restAchieved;

  /// No description provided for @restYouEarnedP0Rewards.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã nhận {p0} phần thưởng!'**
  String restYouEarnedP0Rewards(int p0);

  /// No description provided for @restTapTheHeartToSaveSignsHere.
  ///
  /// In vi, this message translates to:
  /// **'Nhấn vào trái tim để lưu ký hiệu tại đây.'**
  String get restTapTheHeartToSaveSignsHere;

  /// No description provided for @restDeleteLearningAndPersonalData.
  ///
  /// In vi, this message translates to:
  /// **'Xóa dữ liệu học tập và cá nhân'**
  String get restDeleteLearningAndPersonalData;

  /// No description provided for @restDataActionsRequireAServerConnection.
  ///
  /// In vi, this message translates to:
  /// **'Các thao tác dữ liệu cần kết nối backend.'**
  String get restDataActionsRequireAServerConnection;

  /// No description provided for @restRewardIllustrationP0.
  ///
  /// In vi, this message translates to:
  /// **'Minh họa phần thưởng {p0}'**
  String restRewardIllustrationP0(Object? p0);

  /// No description provided for @restCompletedP0P1Milestones.
  ///
  /// In vi, this message translates to:
  /// **'Đã hoàn thành {p0}/{p1} mốc'**
  String restCompletedP0P1Milestones(Object? p0, int p1);

  /// No description provided for @rest1Year365Days.
  ///
  /// In vi, this message translates to:
  /// **'1 năm · 365 ngày'**
  String get rest1Year365Days;

  /// No description provided for @restSunday.
  ///
  /// In vi, this message translates to:
  /// **'Chủ nhật'**
  String get restSunday;

  /// No description provided for @restSigns.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu'**
  String get restSigns;

  /// No description provided for @restTuesday.
  ///
  /// In vi, this message translates to:
  /// **'Thứ Ba'**
  String get restTuesday;

  /// No description provided for @restTestScheduledAndroidMayDelayItBecauseExact.
  ///
  /// In vi, this message translates to:
  /// **'Đã hẹn thử. Android có thể nhắc trễ vì chưa cho phép nhắc đúng giờ.'**
  String get restTestScheduledAndroidMayDelayItBecauseExact;

  /// No description provided for @restStudyReminderAtP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Nhắc học lúc {p0}:{p1}'**
  String restStudyReminderAtP0P1(Object? p0, Object? p1);

  /// No description provided for @restDeviceScheduleCheckedAgain.
  ///
  /// In vi, this message translates to:
  /// **'Đã kiểm tra lại lịch trên điện thoại.'**
  String get restDeviceScheduleCheckedAgain;

  /// No description provided for @restCheckWhetherYourPhoneDisplaysNotifications.
  ///
  /// In vi, this message translates to:
  /// **'Kiểm tra điện thoại có hiển thị thông báo'**
  String get restCheckWhetherYourPhoneDisplaysNotifications;

  /// No description provided for @restPleaseEnterYourCurrentPassword.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập mật khẩu hiện tại.'**
  String get restPleaseEnterYourCurrentPassword;

  /// No description provided for @restPublicNavigation.
  ///
  /// In vi, this message translates to:
  /// **'Điều hướng công khai'**
  String get restPublicNavigation;

  /// No description provided for @restRepeatOn.
  ///
  /// In vi, this message translates to:
  /// **'Lặp lại vào'**
  String get restRepeatOn;

  /// No description provided for @restReturnToTheCollectionAndChooseAddWords.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại bộ và chọn Thêm từ → Tạo từ riêng.'**
  String get restReturnToTheCollectionAndChooseAddWords;

  /// No description provided for @restFindCollectionsPeopleHaveChosenToSharePopularity.
  ///
  /// In vi, this message translates to:
  /// **'Tìm bộ được mọi người chủ động chia sẻ. Phổ biến dựa trên lượt lưu trong 30 ngày qua. Xem trước và lưu một bản riêng để học theo cách của bạn.'**
  String get restFindCollectionsPeopleHaveChosenToSharePopularity;

  /// No description provided for @restStartRecognition.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu nhận diện'**
  String get restStartRecognition;

  /// No description provided for @restRemoveFavoriteP0.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ yêu thích {p0}'**
  String restRemoveFavoriteP0(Object? p0);

  /// No description provided for @restLinkingGoogle.
  ///
  /// In vi, this message translates to:
  /// **'Đang liên kết Google…'**
  String get restLinkingGoogle;

  /// No description provided for @restReloadNote.
  ///
  /// In vi, this message translates to:
  /// **'Tải lại ghi chú'**
  String get restReloadNote;

  /// No description provided for @restCancelRequest.
  ///
  /// In vi, this message translates to:
  /// **'Hủy yêu cầu'**
  String get restCancelRequest;

  /// No description provided for @restDeleteHistory.
  ///
  /// In vi, this message translates to:
  /// **'Xóa lịch sử?'**
  String get restDeleteHistory;

  /// No description provided for @restTestNotificationNow.
  ///
  /// In vi, this message translates to:
  /// **'Thử thông báo ngay'**
  String get restTestNotificationNow;

  /// No description provided for @restLearnNowP0P1Words.
  ///
  /// In vi, this message translates to:
  /// **'Học ngay: {p0} ({p1} từ)'**
  String restLearnNowP0P1Words(Object? p0, int p1);

  /// No description provided for @restUnableToCopySelectAndCopyTheCode.
  ///
  /// In vi, this message translates to:
  /// **'Không sao chép được. Bạn có thể chọn và sao chép mã bên dưới.'**
  String get restUnableToCopySelectAndCopyTheCode;

  /// No description provided for @restLoadingSignExample.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải mẫu ký hiệu'**
  String get restLoadingSignExample;

  /// No description provided for @restExampleXinChOCMNVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: Xin chào, cảm ơn'**
  String get restExampleXinChOCMNVietnamese;

  /// No description provided for @restTurnOnMicrophone.
  ///
  /// In vi, this message translates to:
  /// **'Bật micro'**
  String get restTurnOnMicrophone;

  /// No description provided for @restThePersonalWordAndItsImagesWillBe.
  ///
  /// In vi, this message translates to:
  /// **'Từ riêng và ảnh của từ sẽ bị xóa khỏi tài khoản. Thao tác này không thể hoàn tác.'**
  String get restThePersonalWordAndItsImagesWillBe;

  /// No description provided for @restLoadPrivateImage.
  ///
  /// In vi, this message translates to:
  /// **'Tải ảnh riêng'**
  String get restLoadPrivateImage;

  /// No description provided for @restShareCode.
  ///
  /// In vi, this message translates to:
  /// **'Mã chia sẻ'**
  String get restShareCode;

  /// No description provided for @restChoosingImage.
  ///
  /// In vi, this message translates to:
  /// **'Đang chọn ảnh...'**
  String get restChoosingImage;

  /// No description provided for @restProgress.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ'**
  String get restProgress;

  /// No description provided for @restThisRecordWillBeDeletedFromTheServer.
  ///
  /// In vi, this message translates to:
  /// **'Bản ghi này sẽ được xóa trên máy chủ.'**
  String get restThisRecordWillBeDeletedFromTheServer;

  /// No description provided for @restEnterACollectionName.
  ///
  /// In vi, this message translates to:
  /// **'Nhập tên bộ sưu tập.'**
  String get restEnterACollectionName;

  /// No description provided for @restOpeningLibrary.
  ///
  /// In vi, this message translates to:
  /// **'Đang mở thư viện…'**
  String get restOpeningLibrary;

  /// No description provided for @restChooseAStudyTimeAndDaysThatSuit.
  ///
  /// In vi, this message translates to:
  /// **'Chọn giờ và ngày học phù hợp với bạn.'**
  String get restChooseAStudyTimeAndDaysThatSuit;

  /// No description provided for @restCommunicate.
  ///
  /// In vi, this message translates to:
  /// **'Giao tiếp'**
  String get restCommunicate;

  /// No description provided for @restYouHaveNoCollectionsYet.
  ///
  /// In vi, this message translates to:
  /// **'Bạn chưa có bộ sưu tập'**
  String get restYouHaveNoCollectionsYet;

  /// No description provided for @restBatteryAndBackgroundActivity.
  ///
  /// In vi, this message translates to:
  /// **'Pin và hoạt động nền'**
  String get restBatteryAndBackgroundActivity;

  /// No description provided for @restSubmitForReview.
  ///
  /// In vi, this message translates to:
  /// **'Gửi kiểm tra'**
  String get restSubmitForReview;

  /// No description provided for @restAllowed.
  ///
  /// In vi, this message translates to:
  /// **'Đã cho phép'**
  String get restAllowed;

  /// No description provided for @restAddP0Signs.
  ///
  /// In vi, this message translates to:
  /// **'Thêm {p0} ký hiệu'**
  String restAddP0Signs(int p0);

  /// No description provided for @restIHaveACodeOrLink.
  ///
  /// In vi, this message translates to:
  /// **'Tôi có mã hoặc liên kết'**
  String get restIHaveACodeOrLink;

  /// No description provided for @restNoPublishedSignsForThisSegmentYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có ký hiệu đã xuất bản cho đoạn này.'**
  String get restNoPublishedSignsForThisSegmentYet;

  /// No description provided for @restViewSigns.
  ///
  /// In vi, this message translates to:
  /// **'Xem ký hiệu'**
  String get restViewSigns;

  /// No description provided for @restP0SignsP1DueForReview.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ký hiệu · {p1} cần ôn'**
  String restP0SignsP1DueForReview(int p0, Object? p1);

  /// No description provided for @restThisDeviceWillNeedToSignInAgain.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị này sẽ phải đăng nhập lại.'**
  String get restThisDeviceWillNeedToSignInAgain;

  /// No description provided for @restUnableToSendPushCheckYourConnectionAnd.
  ///
  /// In vi, this message translates to:
  /// **'Chưa gửi được push. Hãy kiểm tra mạng và đăng ký thiết bị.'**
  String get restUnableToSendPushCheckYourConnectionAnd;

  /// No description provided for @restNotificationDeleted.
  ///
  /// In vi, this message translates to:
  /// **'Đã xóa thông báo'**
  String get restNotificationDeleted;

  /// No description provided for @restRequestPermanentDeletionInSignVoice.
  ///
  /// In vi, this message translates to:
  /// **'Yêu cầu xóa vĩnh viễn trong SignVoice'**
  String get restRequestPermanentDeletionInSignVoice;

  /// No description provided for @restStartWithASmallCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu với một bộ nhỏ'**
  String get restStartWithASmallCollection;

  /// No description provided for @restUnableToLoadRewardsPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được phần thưởng. Hãy thử lại.'**
  String get restUnableToLoadRewardsPleaseRetry;

  /// No description provided for @restP0Earned.
  ///
  /// In vi, this message translates to:
  /// **'{p0} đã nhận'**
  String restP0Earned(Object? p0);

  /// No description provided for @restHelloWelcomeToSignVoice.
  ///
  /// In vi, this message translates to:
  /// **'Xin chào, chào mừng bạn đến với SignVoice'**
  String get restHelloWelcomeToSignVoice;

  /// No description provided for @restImportCollection.
  ///
  /// In vi, this message translates to:
  /// **'Nhận bộ sưu tập'**
  String get restImportCollection;

  /// No description provided for @restFullScreen.
  ///
  /// In vi, this message translates to:
  /// **'Toàn màn hình'**
  String get restFullScreen;

  /// No description provided for @restSearchConversations.
  ///
  /// In vi, this message translates to:
  /// **'Tìm kiếm hội thoại...'**
  String get restSearchConversations;

  /// No description provided for @restViewAll.
  ///
  /// In vi, this message translates to:
  /// **'Xem tất cả'**
  String get restViewAll;

  /// No description provided for @restNoPublishedSignsYet.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có ký hiệu được xuất bản.'**
  String get restNoPublishedSignsYet;

  /// No description provided for @restMonday.
  ///
  /// In vi, this message translates to:
  /// **'Thứ Hai'**
  String get restMonday;

  /// No description provided for @restResubmitForReview.
  ///
  /// In vi, this message translates to:
  /// **'Gửi lại để kiểm tra'**
  String get restResubmitForReview;

  /// No description provided for @restSeeMovementsClearlyAndExploreWordsByTopic.
  ///
  /// In vi, this message translates to:
  /// **'Xem rõ động tác, khám phá từ theo chủ đề.'**
  String get restSeeMovementsClearlyAndExploreWordsByTopic;

  /// No description provided for @restCreateSignInPassword.
  ///
  /// In vi, this message translates to:
  /// **'Tạo mật khẩu đăng nhập'**
  String get restCreateSignInPassword;

  /// No description provided for @restToday.
  ///
  /// In vi, this message translates to:
  /// **'Hôm nay'**
  String get restToday;

  /// No description provided for @restLearningSpace.
  ///
  /// In vi, this message translates to:
  /// **'Không gian học'**
  String get restLearningSpace;

  /// No description provided for @restSignSpeech.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu → Giọng nói'**
  String get restSignSpeech;

  /// No description provided for @restNoCodeOrLinkInTheClipboard.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có mã hoặc liên kết trong bộ nhớ sao chép.'**
  String get restNoCodeOrLinkInTheClipboard;

  /// No description provided for @restUnableToLoadSignsYourTextHasBeen.
  ///
  /// In vi, this message translates to:
  /// **'Không tải được ký hiệu. Văn bản của bạn vẫn được giữ nguyên.'**
  String get restUnableToLoadSignsYourTextHasBeen;

  /// No description provided for @restListening.
  ///
  /// In vi, this message translates to:
  /// **'Đang nghe giọng nói…'**
  String get restListening;

  /// No description provided for @restExample.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ'**
  String get restExample;

  /// No description provided for @restFingerspellingFallback.
  ///
  /// In vi, this message translates to:
  /// **'Đánh vần thay thế'**
  String get restFingerspellingFallback;

  /// No description provided for @restScanWithAnotherPhoneSCameraToOpen.
  ///
  /// In vi, this message translates to:
  /// **'Dùng camera điện thoại khác quét mã để mở bộ.'**
  String get restScanWithAnotherPhoneSCameraToOpen;

  /// No description provided for @restEnlargeP0ImageP1.
  ///
  /// In vi, this message translates to:
  /// **'Phóng to {p0}, ảnh {p1}'**
  String restEnlargeP0ImageP1(Object? p0, Object? p1);

  /// No description provided for @restSearchSignsInCollection.
  ///
  /// In vi, this message translates to:
  /// **'Tìm ký hiệu trong bộ'**
  String get restSearchSignsInCollection;

  /// No description provided for @restSaveNote.
  ///
  /// In vi, this message translates to:
  /// **'Lưu ghi chú'**
  String get restSaveNote;

  /// No description provided for @restYouReceiveAnIndependentCopyOfTheLibrary.
  ///
  /// In vi, this message translates to:
  /// **'Bạn nhận một bản độc lập gồm các từ thư viện. Từ riêng, ghi chú và tiến độ của người chia sẻ không được sao chép.'**
  String get restYouReceiveAnIndependentCopyOfTheLibrary;

  /// No description provided for @restNoMatchingCollections.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tìm thấy bộ phù hợp'**
  String get restNoMatchingCollections;

  /// No description provided for @restSomeReviewsCouldNotBeLoaded.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải đủ lịch ôn tập.'**
  String get restSomeReviewsCouldNotBeLoaded;

  /// No description provided for @restSpeakOrType.
  ///
  /// In vi, this message translates to:
  /// **'Nói hoặc nhập văn bản'**
  String get restSpeakOrType;

  /// No description provided for @restYourProfileSettingsSessionsConversationsFavoritesLookupHistory.
  ///
  /// In vi, this message translates to:
  /// **'Hồ sơ, cài đặt, phiên đăng nhập, hội thoại, yêu thích, lịch sử tra cứu, tiến độ và lịch sử học, từ và bộ sưu tập cá nhân, ghi chú, thông báo, phần thưởng và snapshot khôi phục sẽ bị xóa vĩnh viễn. Chỉ giữ dấu vết kiểm toán đã ẩn danh. Nếu không đăng nhập được, xem email hỗ trợ trên trang web /data-deletion qua nút Mở bản web bên dưới. Cung cấp tên tài khoản và phương thức đăng nhập để người vận hành xác minh quyền sở hữu và xác nhận phạm vi xử lý trước khi thực hiện. Không gửi mật khẩu, mã OTP hoặc mã truy cập. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung; hạn dùng thử độc lập giữ mã băm thiết bị và thời điểm để bảo toàn tính toàn vẹn và chống lạm dụng. Các mã không còn liên kết với hồ sơ đã xóa. Nhật ký vận hành dạng file và bản sao lưu cần được người vận hành xác nhận cách xử lý riêng.'**
  String get restYourProfileSettingsSessionsConversationsFavoritesLookupHistory;

  /// No description provided for @restReportReceivedStaffWillReviewTheContent.
  ///
  /// In vi, this message translates to:
  /// **'Đã ghi nhận báo cáo. Nhân viên sẽ kiểm tra nội dung.'**
  String get restReportReceivedStaffWillReviewTheContent;

  /// No description provided for @restMilestoneProgressP0.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ mốc {p0}'**
  String restMilestoneProgressP0(Object? p0);

  /// No description provided for @restCategory.
  ///
  /// In vi, this message translates to:
  /// **'Danh mục'**
  String get restCategory;

  /// No description provided for @restTheScheduledDate.
  ///
  /// In vi, this message translates to:
  /// **'ngày đã hẹn'**
  String get restTheScheduledDate;

  /// No description provided for @restGroupSignsBySituationAndReviewYourWay.
  ///
  /// In vi, this message translates to:
  /// **'Gom ký hiệu theo tình huống và ôn theo cách của bạn.'**
  String get restGroupSignsBySituationAndReviewYourWay;

  /// No description provided for @restCloseImportDialog.
  ///
  /// In vi, this message translates to:
  /// **'Đóng hộp nhận bộ'**
  String get restCloseImportDialog;

  /// No description provided for @restPasteHere.
  ///
  /// In vi, this message translates to:
  /// **'Dán vào đây'**
  String get restPasteHere;

  /// No description provided for @restSelectAtLeastOneStudyDay.
  ///
  /// In vi, this message translates to:
  /// **'Chọn ít nhất một ngày học.'**
  String get restSelectAtLeastOneStudyDay;

  /// No description provided for @restAMilestoneToBeProudOf.
  ///
  /// In vi, this message translates to:
  /// **'Một dấu mốc đáng tự hào'**
  String get restAMilestoneToBeProudOf;

  /// No description provided for @restShareTheCoverImageAndLibraryWordsYour.
  ///
  /// In vi, this message translates to:
  /// **'Chia sẻ ảnh đại diện và các từ thư viện trong bộ. Từ riêng, ghi chú và tiến độ của bạn không được chia sẻ.'**
  String get restShareTheCoverImageAndLibraryWordsYour;

  /// No description provided for @restPleaseEnterADescription.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập mô tả.'**
  String get restPleaseEnterADescription;

  /// No description provided for @restReviewP0Sentences.
  ///
  /// In vi, this message translates to:
  /// **'Ôn {p0} câu'**
  String restReviewP0Sentences(int p0);

  /// No description provided for @restSignDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Từ điển ký hiệu'**
  String get restSignDictionary;

  /// No description provided for @restSpeech.
  ///
  /// In vi, this message translates to:
  /// **'Giọng nói'**
  String get restSpeech;

  /// No description provided for @restEveryoneCanFindTheNameCoverImageDescription.
  ///
  /// In vi, this message translates to:
  /// **'Mọi người sẽ tìm được tên, ảnh đại diện, mô tả và các từ thư viện trong bộ. Từ riêng, ghi chú và tiến độ không được chia sẻ. Bạn có thể gỡ bộ bất cứ lúc nào.'**
  String get restEveryoneCanFindTheNameCoverImageDescription;

  /// No description provided for @restP0DaysToGo.
  ///
  /// In vi, this message translates to:
  /// **'Còn {p0} ngày'**
  String restP0DaysToGo(int p0);

  /// No description provided for @restGoToPage.
  ///
  /// In vi, this message translates to:
  /// **'Đến trang'**
  String get restGoToPage;

  /// No description provided for @restSignVoiceSupportsCommunicationAndSignLanguageReferenceCheck.
  ///
  /// In vi, this message translates to:
  /// **'SignVoice hỗ trợ giao tiếp và tham khảo ngôn ngữ ký hiệu. Hãy kiểm tra lại kết quả nhận diện trước khi sử dụng trong giao tiếp quan trọng.'**
  String get restSignVoiceSupportsCommunicationAndSignLanguageReferenceCheck;

  /// No description provided for @restTheAppRequestsPermissionOnlyWhenYouUse.
  ///
  /// In vi, this message translates to:
  /// **'Ứng dụng chỉ yêu cầu quyền khi bạn sử dụng chức năng tương ứng. Khung hình camera được gửi tới dịch vụ AI của SignVoice để nhận diện và không chủ động lưu video. Giọng nói được xử lý qua dịch vụ nhận dạng của thiết bị hoặc trình duyệt; văn bản bạn chọn lưu có thể được giữ trong lịch sử hội thoại.'**
  String get restTheAppRequestsPermissionOnlyWhenYouUse;

  /// No description provided for @restGoogleLinked.
  ///
  /// In vi, this message translates to:
  /// **'Đã liên kết Google'**
  String get restGoogleLinked;

  /// No description provided for @restYourAccountWillBePermanentlyDeletedOnP0.
  ///
  /// In vi, this message translates to:
  /// **'Tài khoản sẽ bị xóa vĩnh viễn vào {p0} (còn {p1} ngày). Tài khoản chỉ có thể xem dữ liệu hoặc hủy yêu cầu.'**
  String restYourAccountWillBePermanentlyDeletedOnP0(Object? p0, int p1);

  /// No description provided for @restStopPreviewP0.
  ///
  /// In vi, this message translates to:
  /// **'Dừng xem trước {p0}'**
  String restStopPreviewP0(Object? p0);

  /// No description provided for @restCloseThisWindowAndOpenTheSignAgain.
  ///
  /// In vi, this message translates to:
  /// **'Đóng cửa sổ này và mở lại mẫu để xem phiên bản mới.'**
  String get restCloseThisWindowAndOpenTheSignAgain;

  /// No description provided for @restRepeatOnSelectedDays.
  ///
  /// In vi, this message translates to:
  /// **'Lặp lại vào các ngày đã chọn.'**
  String get restRepeatOnSelectedDays;

  /// No description provided for @restSaveJSONFile.
  ///
  /// In vi, this message translates to:
  /// **'Lưu tệp JSON'**
  String get restSaveJSONFile;

  /// No description provided for @restSaveContentFromACommunicationSessionToView.
  ///
  /// In vi, this message translates to:
  /// **'Lưu nội dung từ một phiên giao tiếp để xem lại tại đây.'**
  String get restSaveContentFromACommunicationSessionToView;

  /// No description provided for @restDeleteAll.
  ///
  /// In vi, this message translates to:
  /// **'Xóa tất cả'**
  String get restDeleteAll;

  /// No description provided for @restSearchCollections.
  ///
  /// In vi, this message translates to:
  /// **'Tìm bộ sưu tập'**
  String get restSearchCollections;

  /// No description provided for @restDiscardSelectedWords.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ các từ đang chọn?'**
  String get restDiscardSelectedWords;

  /// No description provided for @restCollectionResubmittedForReview.
  ///
  /// In vi, this message translates to:
  /// **'Đã gửi lại bộ để kiểm tra.'**
  String get restCollectionResubmittedForReview;

  /// No description provided for @restSignsYouHaveSaved.
  ///
  /// In vi, this message translates to:
  /// **'Các mẫu ký hiệu bạn đã lưu.'**
  String get restSignsYouHaveSaved;

  /// No description provided for @restChooseAnIssueToReview.
  ///
  /// In vi, this message translates to:
  /// **'Chọn vấn đề cần kiểm tra.'**
  String get restChooseAnIssueToReview;

  /// No description provided for @restP0WordsInProgress.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ đang học'**
  String restP0WordsInProgress(int p0);

  /// No description provided for @restFavoriteP0.
  ///
  /// In vi, this message translates to:
  /// **'Yêu thích {p0}'**
  String restFavoriteP0(Object? p0);

  /// No description provided for @restUseACollectionLinkOrA32Character.
  ///
  /// In vi, this message translates to:
  /// **'Dùng liên kết bộ sưu tập hoặc mã chia sẻ gồm 32 ký tự.'**
  String get restUseACollectionLinkOrA32Character;

  /// No description provided for @restOptionsForSignP0.
  ///
  /// In vi, this message translates to:
  /// **'Tùy chọn ký hiệu {p0}'**
  String restOptionsForSignP0(Object? p0);

  /// No description provided for @restExploreTheDictionary.
  ///
  /// In vi, this message translates to:
  /// **'Khám phá từ điển'**
  String get restExploreTheDictionary;

  /// No description provided for @restAdding.
  ///
  /// In vi, this message translates to:
  /// **'Đang thêm…'**
  String get restAdding;

  /// No description provided for @restStop.
  ///
  /// In vi, this message translates to:
  /// **'Dừng'**
  String get restStop;

  /// No description provided for @restLoadingVideo.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải video…'**
  String get restLoadingVideo;

  /// No description provided for @restOpenNavigation.
  ///
  /// In vi, this message translates to:
  /// **'Mở điều hướng'**
  String get restOpenNavigation;

  /// No description provided for @restAddFavorite.
  ///
  /// In vi, this message translates to:
  /// **'Thêm yêu thích'**
  String get restAddFavorite;

  /// No description provided for @restRefreshCollection.
  ///
  /// In vi, this message translates to:
  /// **'Làm mới bộ'**
  String get restRefreshCollection;

  /// No description provided for @restSetStudySchedule.
  ///
  /// In vi, this message translates to:
  /// **'Đặt lịch học'**
  String get restSetStudySchedule;

  /// No description provided for @restPasteALinkOrCodeYouReceivedTo.
  ///
  /// In vi, this message translates to:
  /// **'Dán liên kết hoặc mã bạn nhận để xem trước bộ của người khác.'**
  String get restPasteALinkOrCodeYouReceivedTo;

  /// No description provided for @restWordSentenceReviews.
  ///
  /// In vi, this message translates to:
  /// **'lượt ôn từ/câu'**
  String get restWordSentenceReviews;

  /// No description provided for @restInUse.
  ///
  /// In vi, this message translates to:
  /// **'Đang dùng'**
  String get restInUse;

  /// No description provided for @restSubmitting.
  ///
  /// In vi, this message translates to:
  /// **'Đang gửi…'**
  String get restSubmitting;

  /// No description provided for @restChooseUngroupedPersonalWordsIncludingWordsYouCreated.
  ///
  /// In vi, this message translates to:
  /// **'Chọn từ riêng chưa xếp bộ, bao gồm những từ bạn đã tạo trước đây. Ảnh và nội dung được giữ nguyên.'**
  String get restChooseUngroupedPersonalWordsIncludingWordsYouCreated;

  /// No description provided for @restClaim.
  ///
  /// In vi, this message translates to:
  /// **'Nhận'**
  String get restClaim;

  /// No description provided for @restLastActiveP0.
  ///
  /// In vi, this message translates to:
  /// **'Hoạt động gần nhất: {p0}'**
  String restLastActiveP0(Object? p0);

  /// No description provided for @restP0P1.
  ///
  /// In vi, this message translates to:
  /// **'{p0}, {p1}'**
  String restP0P1(Object? p0, Object? p1);

  /// No description provided for @restSignInToEarnLearningRewards.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập để nhận phần thưởng học tập.'**
  String get restSignInToEarnLearningRewards;

  /// No description provided for @restDeleteP0Conversations.
  ///
  /// In vi, this message translates to:
  /// **'Xóa {p0} hội thoại'**
  String restDeleteP0Conversations(int p0);

  /// No description provided for @restGoogleLinkedYouCanUseGoogleToSign.
  ///
  /// In vi, this message translates to:
  /// **'Đã liên kết Google. Bạn có thể đăng nhập bằng Google từ lần sau.'**
  String get restGoogleLinkedYouCanUseGoogleToSign;

  /// No description provided for @restEnterVietnameseTextToTranslateIntoSigns.
  ///
  /// In vi, this message translates to:
  /// **'Nhập văn bản để dịch sang ký hiệu'**
  String get restEnterVietnameseTextToTranslateIntoSigns;

  /// No description provided for @restCollectionName.
  ///
  /// In vi, this message translates to:
  /// **'Tên bộ'**
  String get restCollectionName;

  /// No description provided for @restShareASignVoiceCollection.
  ///
  /// In vi, this message translates to:
  /// **'Chia sẻ bộ sưu tập SignVoice'**
  String get restShareASignVoiceCollection;

  /// No description provided for @restRead.
  ///
  /// In vi, this message translates to:
  /// **'Đã đọc'**
  String get restRead;

  /// No description provided for @restPleaseEnterVietnameseTextItCannotBeEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập văn bản tiếng Việt (không để trống).'**
  String get restPleaseEnterVietnameseTextItCannotBeEmpty;

  /// No description provided for @restVersion.
  ///
  /// In vi, this message translates to:
  /// **'Phiên bản {version}'**
  String restVersion(String version);

  /// No description provided for @restSignInToSaveFavoriteSignsAndView.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập để lưu ký hiệu yêu thích và xem lại trên các thiết bị của bạn.'**
  String get restSignInToSaveFavoriteSignsAndView;

  /// No description provided for @restSavingCollection.
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu bộ…'**
  String get restSavingCollection;

  /// No description provided for @restCopyLink.
  ///
  /// In vi, this message translates to:
  /// **'Sao chép liên kết'**
  String get restCopyLink;

  /// No description provided for @restDeleteConversationHistory.
  ///
  /// In vi, this message translates to:
  /// **'Xóa lịch sử hội thoại'**
  String get restDeleteConversationHistory;

  /// No description provided for @restYouEarnedANewReward.
  ///
  /// In vi, this message translates to:
  /// **'Bạn nhận được phần thưởng mới'**
  String get restYouEarnedANewReward;

  /// No description provided for @restGuestsCanBrowseThePublicCatalogAndTry.
  ///
  /// In vi, this message translates to:
  /// **'Khách được xem kho công khai và dùng thử phiên dịch trong thời hạn quy định. Bản ghi hạn dùng không chứa ảnh camera, âm thanh, hội thoại hay email. Tạo tài khoản để lưu hội thoại, yêu thích và đồng bộ dữ liệu.'**
  String get restGuestsCanBrowseThePublicCatalogAndTry;

  /// No description provided for @restTurnHandSignsIntoTextAndSpeech.
  ///
  /// In vi, this message translates to:
  /// **'Chuyển ký hiệu tay thành văn bản và lời nói.'**
  String get restTurnHandSignsIntoTextAndSpeech;

  /// No description provided for @restGoodEvening.
  ///
  /// In vi, this message translates to:
  /// **'Chào buổi tối,'**
  String get restGoodEvening;

  /// No description provided for @restNewSignsAndReviewSuggestionsStudySchedulesAre.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu mới và gợi ý ôn tập. Lịch học được đặt riêng.'**
  String get restNewSignsAndReviewSuggestionsStudySchedulesAre;

  /// No description provided for @restReportCollection.
  ///
  /// In vi, this message translates to:
  /// **'Báo cáo bộ sưu tập'**
  String get restReportCollection;

  /// No description provided for @restWatchTheVideoAndChooseTheCorrectMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Xem video và chọn nghĩa đúng.'**
  String get restWatchTheVideoAndChooseTheCorrectMeaning;

  /// No description provided for @restViewSignExample.
  ///
  /// In vi, this message translates to:
  /// **'Xem mẫu ký hiệu'**
  String get restViewSignExample;

  /// No description provided for @restUnableToPlayVideoYouCanStillView.
  ///
  /// In vi, this message translates to:
  /// **'Chưa phát được video. Bạn vẫn xem được ảnh ký hiệu.'**
  String get restUnableToPlayVideoYouCanStillView;

  /// No description provided for @rest7DayWaitingPeriodAndCancellation.
  ///
  /// In vi, this message translates to:
  /// **'7 ngày chờ và cách hủy'**
  String get rest7DayWaitingPeriodAndCancellation;

  /// No description provided for @restMemoryTipsContextOrConfusingWords.
  ///
  /// In vi, this message translates to:
  /// **'Cách nhớ, ngữ cảnh hoặc từ hay nhầm'**
  String get restMemoryTipsContextOrConfusingWords;

  /// No description provided for @restPublish.
  ///
  /// In vi, this message translates to:
  /// **'Đăng công khai'**
  String get restPublish;

  /// No description provided for @restChooseYourFirstLesson.
  ///
  /// In vi, this message translates to:
  /// **'Chọn bài học đầu tiên'**
  String get restChooseYourFirstLesson;

  /// No description provided for @restUnableToUpdateYourGoalsAndLearningStreak.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cập nhật được mục tiêu và chuỗi ngày học.'**
  String get restUnableToUpdateYourGoalsAndLearningStreak;

  /// No description provided for @restP0CollectionsLoaded.
  ///
  /// In vi, this message translates to:
  /// **'Đã tải {p0} bộ'**
  String restP0CollectionsLoaded(int p0);

  /// No description provided for @restFriday.
  ///
  /// In vi, this message translates to:
  /// **'Thứ Sáu'**
  String get restFriday;

  /// No description provided for @restThisSignWasJustUpdated.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu vừa được cập nhật'**
  String get restThisSignWasJustUpdated;

  /// No description provided for @restCopied.
  ///
  /// In vi, this message translates to:
  /// **'Đã sao chép.'**
  String get restCopied;

  /// No description provided for @restSpeakOrTypeVietnameseToSeeSignImages.
  ///
  /// In vi, this message translates to:
  /// **'Nói hoặc nhập văn bản để xem ảnh và video ký hiệu.'**
  String get restSpeakOrTypeVietnameseToSeeSignImages;

  /// No description provided for @restGoodAfternoon.
  ///
  /// In vi, this message translates to:
  /// **'Chào buổi chiều,'**
  String get restGoodAfternoon;

  /// No description provided for @restIncludesP0OfYourPersonalWords.
  ///
  /// In vi, this message translates to:
  /// **'Gồm {p0} từ riêng của bạn'**
  String restIncludesP0OfYourPersonalWords(int p0);

  /// No description provided for @restYourAchievements.
  ///
  /// In vi, this message translates to:
  /// **'Thành tựu của bạn'**
  String get restYourAchievements;

  /// No description provided for @restSaveChanges.
  ///
  /// In vi, this message translates to:
  /// **'Lưu thay đổi'**
  String get restSaveChanges;

  /// No description provided for @restEarnedAvatars.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh đại diện đã nhận'**
  String get restEarnedAvatars;

  /// No description provided for @restExactReminders.
  ///
  /// In vi, this message translates to:
  /// **'Nhắc đúng giờ'**
  String get restExactReminders;

  /// No description provided for @restNoAvailableWordsInThisCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bộ chưa có từ khả dụng'**
  String get restNoAvailableWordsInThisCollection;

  /// No description provided for @restUnableToSaveRewardPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được phần thưởng. Hãy thử lại.'**
  String get restUnableToSaveRewardPleaseRetry;

  /// No description provided for @restAlreadyInCollection.
  ///
  /// In vi, this message translates to:
  /// **'Đã có trong bộ'**
  String get restAlreadyInCollection;

  /// No description provided for @restSignInWithAPermanentAccountToSubmit.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập tài khoản chính thức để gửi báo cáo.'**
  String get restSignInWithAPermanentAccountToSubmit;

  /// No description provided for @restTypeXAToConfirm.
  ///
  /// In vi, this message translates to:
  /// **'Nhập XÓA để xác nhận'**
  String get restTypeXAToConfirm;

  /// No description provided for @restSharedByLink.
  ///
  /// In vi, this message translates to:
  /// **'Chia sẻ bằng liên kết'**
  String get restSharedByLink;

  /// No description provided for @restAddExistingPersonalWord.
  ///
  /// In vi, this message translates to:
  /// **'Thêm từ riêng đã có'**
  String get restAddExistingPersonalWord;

  /// No description provided for @restAddWords.
  ///
  /// In vi, this message translates to:
  /// **'Thêm từ'**
  String get restAddWords;

  /// No description provided for @restAddCoverImage.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ảnh đại diện'**
  String get restAddCoverImage;

  /// No description provided for @restSubmitReport.
  ///
  /// In vi, this message translates to:
  /// **'Gửi báo cáo'**
  String get restSubmitReport;

  /// No description provided for @restChooseAPublishedTopicToWatchExampleVideos.
  ///
  /// In vi, this message translates to:
  /// **'Chọn một chủ đề đang xuất bản để xem video mẫu — có thể học không cần camera.'**
  String get restChooseAPublishedTopicToWatchExampleVideos;

  /// No description provided for @restTryADifferentKeywordOrTopic.
  ///
  /// In vi, this message translates to:
  /// **'Thử từ khóa hoặc chủ đề khác.'**
  String get restTryADifferentKeywordOrTopic;

  /// No description provided for @restYouSkippedTheTourYouCanStillStart.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đã bỏ qua hướng dẫn — vẫn có thể bắt đầu bài học đầu tiên ngay mà không cần camera.'**
  String get restYouSkippedTheTourYouCanStillStart;

  /// No description provided for @restSelectTheCodeToCopyItManually.
  ///
  /// In vi, this message translates to:
  /// **'Chọn mã để sao chép thủ công.'**
  String get restSelectTheCodeToCopyItManually;

  /// No description provided for @restLearnTheP0CollectionOnSignVoiceP1.
  ///
  /// In vi, this message translates to:
  /// **'Cùng học bộ “{p0}” trên SignVoice:\n{p1}'**
  String restLearnTheP0CollectionOnSignVoiceP1(Object? p0, Object? p1);

  /// No description provided for @restClear.
  ///
  /// In vi, this message translates to:
  /// **'Nhập lại'**
  String get restClear;

  /// No description provided for @restTryAShorterNameOrDifferentKeyword.
  ///
  /// In vi, this message translates to:
  /// **'Thử tên ngắn hơn hoặc từ khóa khác.'**
  String get restTryAShorterNameOrDifferentKeyword;

  /// No description provided for @restPermanentlyDeleteAccount.
  ///
  /// In vi, this message translates to:
  /// **'Xóa vĩnh viễn tài khoản'**
  String get restPermanentlyDeleteAccount;

  /// No description provided for @restAvatarColorP0.
  ///
  /// In vi, this message translates to:
  /// **'Màu đại diện {p0}'**
  String restAvatarColorP0(Object? p0);

  /// No description provided for @restNewest.
  ///
  /// In vi, this message translates to:
  /// **'Mới nhất'**
  String get restNewest;

  /// No description provided for @restSavedRemindersMayBeDelayedBecauseExactAlarms.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu. Hệ thống có thể nhắc trễ vì chưa cho phép báo thức chính xác.'**
  String get restSavedRemindersMayBeDelayedBecauseExactAlarms;

  /// No description provided for @restTapAddWordsToChooseLibrarySignsOr.
  ///
  /// In vi, this message translates to:
  /// **'Bấm Thêm từ để chọn ký hiệu thư viện hoặc tạo từ riêng có ảnh, video và ví dụ của bạn.'**
  String get restTapAddWordsToChooseLibrarySignsOr;

  /// No description provided for @restHowToSign.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn thực hiện'**
  String get restHowToSign;

  /// No description provided for @restNotAllowedRemindersMayBeDelayed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa cho phép · có thể nhắc trễ'**
  String get restNotAllowedRemindersMayBeDelayed;

  /// No description provided for @restNoMatchingConversations.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có hội thoại phù hợp'**
  String get restNoMatchingConversations;

  /// No description provided for @restEquip.
  ///
  /// In vi, this message translates to:
  /// **'Trang bị'**
  String get restEquip;

  /// No description provided for @restCopy.
  ///
  /// In vi, this message translates to:
  /// **'Sao chép'**
  String get restCopy;

  /// No description provided for @restTapToRemove.
  ///
  /// In vi, this message translates to:
  /// **'Nhấn để tháo'**
  String get restTapToRemove;

  /// No description provided for @restCompleteALessonTodayToStartANew.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành 1 bài học hôm nay để bắt đầu chuỗi mới.'**
  String get restCompleteALessonTodayToStartANew;

  /// No description provided for @restCompleteALessonTodayToLightUpYour.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành 1 bài học hôm nay để thắp sáng chuỗi đầu tiên.'**
  String get restCompleteALessonTodayToLightUpYour;

  /// No description provided for @restRevealVoucher.
  ///
  /// In vi, this message translates to:
  /// **'Xem mã ưu đãi'**
  String get restRevealVoucher;

  /// No description provided for @restP0MoreDaysToEarnP1.
  ///
  /// In vi, this message translates to:
  /// **'Còn {p0} ngày để nhận {p1}'**
  String restP0MoreDaysToEarnP1(int p0, Object? p1);

  /// No description provided for @restProgressP0.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ {p0}'**
  String restProgressP0(Object? p0);

  /// No description provided for @restUsingP0TapToRemove.
  ///
  /// In vi, this message translates to:
  /// **'Đang dùng {p0}, nhấn để tháo'**
  String restUsingP0TapToRemove(Object? p0);

  /// No description provided for @restLearningStreak.
  ///
  /// In vi, this message translates to:
  /// **'Chuỗi học'**
  String get restLearningStreak;

  /// No description provided for @restEquipP0.
  ///
  /// In vi, this message translates to:
  /// **'Trang bị {p0}'**
  String restEquipP0(Object? p0);

  /// No description provided for @restDays.
  ///
  /// In vi, this message translates to:
  /// **'ngày'**
  String get restDays;

  /// No description provided for @restWonderfulYouReBuildingASteadyLearningHabit.
  ///
  /// In vi, this message translates to:
  /// **'Tuyệt vời, bạn đang duy trì thói quen học rất đều!'**
  String get restWonderfulYouReBuildingASteadyLearningHabit;

  /// No description provided for @restEarnedP0.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhận {p0}'**
  String restEarnedP0(Object? p0);

  /// No description provided for @restRare.
  ///
  /// In vi, this message translates to:
  /// **'Hiếm'**
  String get restRare;

  /// No description provided for @restEpic.
  ///
  /// In vi, this message translates to:
  /// **'Sử thi'**
  String get restEpic;

  /// No description provided for @restLegendary.
  ///
  /// In vi, this message translates to:
  /// **'Huyền thoại'**
  String get restLegendary;

  /// No description provided for @restCommon.
  ///
  /// In vi, this message translates to:
  /// **'Thường'**
  String get restCommon;

  /// No description provided for @restBadges.
  ///
  /// In vi, this message translates to:
  /// **'Huy hiệu'**
  String get restBadges;

  /// No description provided for @restTitles.
  ///
  /// In vi, this message translates to:
  /// **'Danh hiệu'**
  String get restTitles;

  /// No description provided for @restPictures.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh'**
  String get restPictures;

  /// No description provided for @restInappropriateContent.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung không phù hợp'**
  String get restInappropriateContent;

  /// No description provided for @restIncorrectOrMisleadingContent.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung sai hoặc gây hiểu nhầm'**
  String get restIncorrectOrMisleadingContent;

  /// No description provided for @restAdvertisingOrSpam.
  ///
  /// In vi, this message translates to:
  /// **'Quảng cáo, spam'**
  String get restAdvertisingOrSpam;

  /// No description provided for @restCopyrightViolation.
  ///
  /// In vi, this message translates to:
  /// **'Vi phạm bản quyền'**
  String get restCopyrightViolation;

  /// No description provided for @restOtherIssue.
  ///
  /// In vi, this message translates to:
  /// **'Vấn đề khác'**
  String get restOtherIssue;

  /// No description provided for @restIncorrectContent.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung chưa chính xác'**
  String get restIncorrectContent;

  /// No description provided for @restIncorrectSignVideo.
  ///
  /// In vi, this message translates to:
  /// **'Video ký hiệu chưa chính xác'**
  String get restIncorrectSignVideo;

  /// No description provided for @restOtherReason.
  ///
  /// In vi, this message translates to:
  /// **'Lý do khác'**
  String get restOtherReason;

  /// No description provided for @restUnableToAccessTheMicrophoneOpenAndroidSettings.
  ///
  /// In vi, this message translates to:
  /// **'Chưa truy cập được microphone. Mở Cài đặt Android → Ứng dụng → SignVoice → Thông tin ứng dụng → Quyền → Microphone, chọn Cho phép rồi thử lại.'**
  String get restUnableToAccessTheMicrophoneOpenAndroidSettings;

  /// No description provided for @restUnableToSaveProfile.
  ///
  /// In vi, this message translates to:
  /// **'Không lưu được hồ sơ.'**
  String get restUnableToSaveProfile;

  /// No description provided for @restUnableToDeleteData.
  ///
  /// In vi, this message translates to:
  /// **'Không xóa được dữ liệu.'**
  String get restUnableToDeleteData;

  /// No description provided for @restUnableToDeleteHistory.
  ///
  /// In vi, this message translates to:
  /// **'Chưa xóa được lịch sử.'**
  String get restUnableToDeleteHistory;

  /// No description provided for @restAvatarFrames.
  ///
  /// In vi, this message translates to:
  /// **'Khung'**
  String get restAvatarFrames;

  /// No description provided for @restCachedData.
  ///
  /// In vi, this message translates to:
  /// **'Đang hiển thị dữ liệu đã lưu'**
  String get restCachedData;

  /// No description provided for @restUnknown.
  ///
  /// In vi, this message translates to:
  /// **'Không xác định'**
  String get restUnknown;

  /// No description provided for @restKeepLearningToUnlock.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục học để mở khóa'**
  String get restKeepLearningToUnlock;

  /// No description provided for @restCongratulationsOnYourNewReward.
  ///
  /// In vi, this message translates to:
  /// **'Chúc mừng bạn đã nhận phần thưởng mới!'**
  String get restCongratulationsOnYourNewReward;

  /// No description provided for @restLocked.
  ///
  /// In vi, this message translates to:
  /// **'chưa mở khóa'**
  String get restLocked;

  /// No description provided for @restPreview.
  ///
  /// In vi, this message translates to:
  /// **'Xem trước'**
  String get restPreview;

  /// No description provided for @restUnableToLinkGoogle.
  ///
  /// In vi, this message translates to:
  /// **'Không liên kết được Google.'**
  String get restUnableToLinkGoogle;

  /// No description provided for @restUnableToSaveChanges.
  ///
  /// In vi, this message translates to:
  /// **'Không lưu được thay đổi.'**
  String get restUnableToSaveChanges;

  /// No description provided for @restThisRecordDoesNotExistOrHasBeen.
  ///
  /// In vi, this message translates to:
  /// **'Bản ghi không tồn tại hoặc đã bị xóa.'**
  String get restThisRecordDoesNotExistOrHasBeen;

  /// No description provided for @restUnableToSave.
  ///
  /// In vi, this message translates to:
  /// **'Không lưu được.'**
  String get restUnableToSave;

  /// No description provided for @restUnableToDelete.
  ///
  /// In vi, this message translates to:
  /// **'Không xóa được.'**
  String get restUnableToDelete;

  /// No description provided for @restUnableToSaveFavorite.
  ///
  /// In vi, this message translates to:
  /// **'Không lưu được yêu thích.'**
  String get restUnableToSaveFavorite;

  /// No description provided for @restThisEntryWasDeletedOrIsNoLonger.
  ///
  /// In vi, this message translates to:
  /// **'Mục từ đã bị xóa hoặc không còn được xuất bản.'**
  String get restThisEntryWasDeletedOrIsNoLonger;

  /// No description provided for @restUnableToSaveStudySchedule.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được lịch học.'**
  String get restUnableToSaveStudySchedule;

  /// No description provided for @restUnableToSaveConversation.
  ///
  /// In vi, this message translates to:
  /// **'Không lưu được hội thoại.'**
  String get restUnableToSaveConversation;

  /// No description provided for @restSharingIsBlockedForThisCollection.
  ///
  /// In vi, this message translates to:
  /// **'Bộ đang bị chặn chia sẻ'**
  String get restSharingIsBlockedForThisCollection;

  /// No description provided for @restThisCollectionIsHiddenFromExplore.
  ///
  /// In vi, this message translates to:
  /// **'Bộ đang ẩn khỏi khám phá'**
  String get restThisCollectionIsHiddenFromExplore;

  /// No description provided for @restNextMilestoneInP0Days.
  ///
  /// In vi, this message translates to:
  /// **'mốc tiếp theo, còn {p0} ngày'**
  String restNextMilestoneInP0Days(int p0);

  /// No description provided for @restImageP0.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh {p0}'**
  String restImageP0(Object? p0);

  /// No description provided for @restJsonFileSavedP0.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu tệp JSON: {p0}'**
  String restJsonFileSavedP0(Object? p0);

  /// No description provided for @restJsonSharingOpenedChooseAnAppToShare.
  ///
  /// In vi, this message translates to:
  /// **'Đã mở bảng chia sẻ file JSON. Chọn ứng dụng để chia sẻ hoặc lưu dữ liệu.'**
  String get restJsonSharingOpenedChooseAnAppToShare;

  /// No description provided for @restDiscardUnsavedChanges.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ thay đổi chưa lưu?'**
  String get restDiscardUnsavedChanges;

  /// No description provided for @restYourPersonalWordHasUnsavedChanges.
  ///
  /// In vi, this message translates to:
  /// **'Nội dung đang nhập cho từ riêng chưa được lưu.'**
  String get restYourPersonalWordHasUnsavedChanges;

  /// No description provided for @restKeepWriting.
  ///
  /// In vi, this message translates to:
  /// **'Viết tiếp'**
  String get restKeepWriting;

  /// No description provided for @restDiscardChanges.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ thay đổi'**
  String get restDiscardChanges;

  /// No description provided for @restImageMustBeSmallerThan1MbChoose.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh cần nhỏ hơn 1 MB. Hãy chọn ảnh nhỏ hơn.'**
  String get restImageMustBeSmallerThan1MbChoose;

  /// No description provided for @restChooseAJpgPngOrWebpImage.
  ///
  /// In vi, this message translates to:
  /// **'Hãy chọn ảnh JPG, PNG hoặc WebP.'**
  String get restChooseAJpgPngOrWebpImage;

  /// No description provided for @restUnableToSaveWordPleaseRetry.
  ///
  /// In vi, this message translates to:
  /// **'Chưa lưu được từ. Vui lòng thử lại.'**
  String get restUnableToSaveWordPleaseRetry;

  /// No description provided for @restCreatePersonalWordInCollection.
  ///
  /// In vi, this message translates to:
  /// **'Tạo từ riêng trong bộ'**
  String get restCreatePersonalWordInCollection;

  /// No description provided for @restCreateYourOwnLearningCardsOnlyYourAccount.
  ///
  /// In vi, this message translates to:
  /// **'Tạo thẻ học theo cách của bạn. Chỉ tài khoản của bạn nhìn thấy những từ này.'**
  String get restCreateYourOwnLearningCardsOnlyYourAccount;

  /// No description provided for @restWordOrPhrase.
  ///
  /// In vi, this message translates to:
  /// **'Từ hoặc cụm từ *'**
  String get restWordOrPhrase;

  /// No description provided for @restExampleXinChOVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: Xin chào'**
  String get restExampleXinChOVietnamese;

  /// No description provided for @restEnterAWordYouWantToLearn.
  ///
  /// In vi, this message translates to:
  /// **'Nhập từ bạn muốn học.'**
  String get restEnterAWordYouWantToLearn;

  /// No description provided for @restMeaning.
  ///
  /// In vi, this message translates to:
  /// **'Ý nghĩa *'**
  String get restMeaning;

  /// No description provided for @restAddAMeaningToHelpWithReview.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ý nghĩa để dễ ôn tập.'**
  String get restAddAMeaningToHelpWithReview;

  /// No description provided for @restRemoveImage.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ ảnh'**
  String get restRemoveImage;

  /// No description provided for @restAddSignImage.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ảnh ký hiệu'**
  String get restAddSignImage;

  /// No description provided for @restChangeImage.
  ///
  /// In vi, this message translates to:
  /// **'Đổi ảnh'**
  String get restChangeImage;

  /// No description provided for @restExampleSentenceOptional.
  ///
  /// In vi, this message translates to:
  /// **'Câu ví dụ (không bắt buộc)'**
  String get restExampleSentenceOptional;

  /// No description provided for @restHttpsVideoLinkOptional.
  ///
  /// In vi, this message translates to:
  /// **'Link video HTTPS (không bắt buộc)'**
  String get restHttpsVideoLinkOptional;

  /// No description provided for @restEnterALinkStartingWithHttps.
  ///
  /// In vi, this message translates to:
  /// **'Nhập link bắt đầu bằng https://'**
  String get restEnterALinkStartingWithHttps;

  /// No description provided for @restMemoryTipsReferenceSource.
  ///
  /// In vi, this message translates to:
  /// **'Mẹo ghi nhớ / nguồn tham khảo'**
  String get restMemoryTipsReferenceSource;

  /// No description provided for @restSaveWord.
  ///
  /// In vi, this message translates to:
  /// **'Lưu từ'**
  String get restSaveWord;

  /// No description provided for @restProfileHistoryDeleteError.
  ///
  /// In vi, this message translates to:
  /// **'Không xóa được lịch sử.'**
  String get restProfileHistoryDeleteError;

  /// No description provided for @restProfileImageError.
  ///
  /// In vi, this message translates to:
  /// **'Không chọn được ảnh. Hãy thử lại.'**
  String get restProfileImageError;

  /// No description provided for @restSearchCollectionSigns.
  ///
  /// In vi, this message translates to:
  /// **'Tìm ký hiệu'**
  String get restSearchCollectionSigns;

  /// No description provided for @restAddToCollectionShort.
  ///
  /// In vi, this message translates to:
  /// **'Thêm vào bộ'**
  String get restAddToCollectionShort;

  /// No description provided for @restPreviewReceivedCollection.
  ///
  /// In vi, this message translates to:
  /// **'Xem trước bộ sưu tập'**
  String get restPreviewReceivedCollection;

  /// No description provided for @restShareCollectionDialog.
  ///
  /// In vi, this message translates to:
  /// **'Chia sẻ bộ sưu tập'**
  String get restShareCollectionDialog;

  /// No description provided for @restRewardAvatarPicture.
  ///
  /// In vi, this message translates to:
  /// **'Ảnh đại diện'**
  String get restRewardAvatarPicture;

  /// No description provided for @restRewardVoucher.
  ///
  /// In vi, this message translates to:
  /// **'Mã ưu đãi'**
  String get restRewardVoucher;

  /// No description provided for @restConfirmDeleteLearningAndPersonalData.
  ///
  /// In vi, this message translates to:
  /// **'Xóa dữ liệu học tập và cá nhân?'**
  String get restConfirmDeleteLearningAndPersonalData;

  /// No description provided for @restStreakProgressDays.
  ///
  /// In vi, this message translates to:
  /// **'{p0}/{p1} ngày'**
  String restStreakProgressDays(Object? p0, int p1);

  /// No description provided for @restConfirmDeleteConversation.
  ///
  /// In vi, this message translates to:
  /// **'Xóa hội thoại?'**
  String get restConfirmDeleteConversation;

  /// No description provided for @restConfirmDeleteCollection.
  ///
  /// In vi, this message translates to:
  /// **'Xóa bộ sưu tập?'**
  String get restConfirmDeleteCollection;

  /// No description provided for @restConfirmDeletePersonalWord.
  ///
  /// In vi, this message translates to:
  /// **'Xóa từ riêng?'**
  String get restConfirmDeletePersonalWord;

  /// No description provided for @restRewardAvatarFrame.
  ///
  /// In vi, this message translates to:
  /// **'Khung avatar'**
  String get restRewardAvatarFrame;

  /// No description provided for @restMicrophonePermissionRecovery.
  ///
  /// In vi, this message translates to:
  /// **'Chưa truy cập được microphone. Hãy cho phép microphone trong cài đặt trình duyệt hoặc thiết bị rồi thử lại.'**
  String get restMicrophonePermissionRecovery;

  /// No description provided for @restStreakDayUnit.
  ///
  /// In vi, this message translates to:
  /// **'{count, plural, other{ngày}}'**
  String restStreakDayUnit(int count);

  /// No description provided for @restChooseImageSmallerThanKb.
  ///
  /// In vi, this message translates to:
  /// **'Chọn ảnh nhỏ hơn {size} KB.'**
  String restChooseImageSmallerThanKb(int size);

  /// No description provided for @restSpeechNetworkError.
  ///
  /// In vi, this message translates to:
  /// **'Không kết nối được dịch vụ nhận dạng giọng nói. Kiểm tra Internet rồi thử lại.'**
  String get restSpeechNetworkError;

  /// No description provided for @restSpeechNoSpeechError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa nghe rõ lời nói. Bấm microphone để thử lại.'**
  String get restSpeechNoSpeechError;

  /// No description provided for @restSpeechNotAvailableError.
  ///
  /// In vi, this message translates to:
  /// **'Nhận dạng giọng nói chưa được hỗ trợ. Kiểm tra thiết bị rồi thử lại.'**
  String get restSpeechNotAvailableError;

  /// No description provided for @restSpeechRecognitionError.
  ///
  /// In vi, this message translates to:
  /// **'Chưa nhận dạng được giọng nói. Kiểm tra microphone và thử lại.'**
  String get restSpeechRecognitionError;

  /// No description provided for @learnTipKeepSigningHandInView.
  ///
  /// In vi, this message translates to:
  /// **'Giữ tay ký hiệu trong khung suốt động tác. Dùng tay nào cũng được, tay còn lại không cần vào khung.'**
  String get learnTipKeepSigningHandInView;

  /// No description provided for @learnKeepYourFaceShouldersAndSigningHand.
  ///
  /// In vi, this message translates to:
  /// **'Giữ mặt, vai và tay ký hiệu trong khung rồi bắt đầu.'**
  String get learnKeepYourFaceShouldersAndSigningHand;

  /// No description provided for @learnKeepYourFaceShouldersAndHands.
  ///
  /// In vi, this message translates to:
  /// **'Giữ mặt, vai và tay trong khung rồi bắt đầu.'**
  String get learnKeepYourFaceShouldersAndHands;

  /// No description provided for @learnLiveHandNone.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy tay'**
  String get learnLiveHandNone;

  /// No description provided for @learnLiveHandSecond.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy tay thứ hai'**
  String get learnLiveHandSecond;

  /// No description provided for @learnLiveEdgeWarn.
  ///
  /// In vi, this message translates to:
  /// **'Tay sát mép khung: đưa vào trong'**
  String get learnLiveEdgeWarn;

  /// No description provided for @learnLiveShouldersWarn.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy hai vai: ngồi lùi ra'**
  String get learnLiveShouldersWarn;

  /// No description provided for @learnSelectMistakeWord.
  ///
  /// In vi, this message translates to:
  /// **'Chọn {word} để luyện'**
  String learnSelectMistakeWord(String word);

  /// No description provided for @learnChooseMistakeWords.
  ///
  /// In vi, this message translates to:
  /// **'Chọn từ muốn luyện. Nếu không chọn, bạn sẽ luyện tất cả từ đang hiển thị.'**
  String get learnChooseMistakeWords;

  /// No description provided for @learnSelectedMistakeWords.
  ///
  /// In vi, this message translates to:
  /// **'Đã chọn {count} từ'**
  String learnSelectedMistakeWords(int count);

  /// No description provided for @learnPractiseSelectedMistakeWords.
  ///
  /// In vi, this message translates to:
  /// **'Luyện các từ đã chọn'**
  String get learnPractiseSelectedMistakeWords;

  /// No description provided for @learnOfflineLearningOptionDesc.
  ///
  /// In vi, this message translates to:
  /// **'Tải chủ đề về máy để xem và ôn từ khi không có mạng.'**
  String get learnOfflineLearningOptionDesc;

  /// No description provided for @learnLearningHistoryOptionDesc.
  ///
  /// In vi, this message translates to:
  /// **'Xem lại các từ đã học và kết quả luyện tập gần đây.'**
  String get learnLearningHistoryOptionDesc;

  /// No description provided for @learnStatisticsGoalsOptionDesc.
  ///
  /// In vi, this message translates to:
  /// **'Theo dõi tiến độ, chuỗi ngày và mục tiêu hằng ngày.'**
  String get learnStatisticsGoalsOptionDesc;

  /// No description provided for @homeSignSpeechShortDesc.
  ///
  /// In vi, this message translates to:
  /// **'Dịch ký hiệu tay sang lời nói.'**
  String get homeSignSpeechShortDesc;

  /// No description provided for @homeSpeechImagesShortDesc.
  ///
  /// In vi, this message translates to:
  /// **'Nói hoặc gõ để xem ký hiệu.'**
  String get homeSpeechImagesShortDesc;

  /// No description provided for @restAllowCameraTitle.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép sử dụng camera'**
  String get restAllowCameraTitle;

  /// No description provided for @restAllowCameraHint.
  ///
  /// In vi, this message translates to:
  /// **'Đặt bàn tay và phần thân trên vào giữa khung hình để bắt đầu nhận diện.'**
  String get restAllowCameraHint;

  /// No description provided for @restAllowCameraButton.
  ///
  /// In vi, this message translates to:
  /// **'Cho phép camera'**
  String get restAllowCameraButton;

  /// No description provided for @restStopCamera.
  ///
  /// In vi, this message translates to:
  /// **'Dừng camera'**
  String get restStopCamera;

  /// No description provided for @restModePrefix.
  ///
  /// In vi, this message translates to:
  /// **'Chế độ: '**
  String get restModePrefix;

  /// No description provided for @restModeWords.
  ///
  /// In vi, this message translates to:
  /// **'Từ/cụm từ'**
  String get restModeWords;

  /// No description provided for @restModeLetters.
  ///
  /// In vi, this message translates to:
  /// **'Chữ cái'**
  String get restModeLetters;

  /// No description provided for @restModeDigits.
  ///
  /// In vi, this message translates to:
  /// **'Chữ số'**
  String get restModeDigits;

  /// No description provided for @restModeAll.
  ///
  /// In vi, this message translates to:
  /// **'Chữ và số'**
  String get restModeAll;

  /// No description provided for @restResultsAndSentence.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả & Tạo câu'**
  String get restResultsAndSentence;

  /// No description provided for @restRecognizedSign.
  ///
  /// In vi, this message translates to:
  /// **'Ký hiệu vừa nhận diện'**
  String get restRecognizedSign;

  /// No description provided for @restWaitingResult.
  ///
  /// In vi, this message translates to:
  /// **'Chờ kết quả'**
  String get restWaitingResult;

  /// No description provided for @restRecognized.
  ///
  /// In vi, this message translates to:
  /// **'Đã nhận diện'**
  String get restRecognized;

  /// No description provided for @restUnclearRecognition.
  ///
  /// In vi, this message translates to:
  /// **'Chưa nhận diện rõ'**
  String get restUnclearRecognition;

  /// No description provided for @restCameraNotOpened.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được camera'**
  String get restCameraNotOpened;

  /// No description provided for @restAiNotConnected.
  ///
  /// In vi, this message translates to:
  /// **'Chưa kết nối AI'**
  String get restAiNotConnected;

  /// No description provided for @restAddToSentence.
  ///
  /// In vi, this message translates to:
  /// **'Thêm vào câu'**
  String get restAddToSentence;

  /// No description provided for @restSentenceDraftCount.
  ///
  /// In vi, this message translates to:
  /// **'Câu đang ghép ({count} cụm)'**
  String restSentenceDraftCount(int count);

  /// No description provided for @restSentenceEmptyHint.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có từ nào. Nhấn “Thêm vào câu” để ghép câu hoàn chỉnh.'**
  String get restSentenceEmptyHint;

  /// No description provided for @restClearSentence.
  ///
  /// In vi, this message translates to:
  /// **'Xóa câu'**
  String get restClearSentence;

  /// No description provided for @restSaveConversation.
  ///
  /// In vi, this message translates to:
  /// **'Lưu hội thoại'**
  String get restSaveConversation;

  /// No description provided for @restSavingConversation.
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu…'**
  String get restSavingConversation;

  /// No description provided for @restRecognitionSettings.
  ///
  /// In vi, this message translates to:
  /// **'Cài đặt nhận diện'**
  String get restRecognitionSettings;

  /// No description provided for @collectionPublishModerationBlocked.
  ///
  /// In vi, this message translates to:
  /// **'Bộ đang được kiểm duyệt. Hãy chỉnh sửa và gửi lại để kiểm tra.'**
  String get collectionPublishModerationBlocked;

  /// No description provided for @collectionPublishEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Thêm ít nhất một ký hiệu công khai trước khi đăng bộ.'**
  String get collectionPublishEmpty;

  /// No description provided for @commMode.
  ///
  /// In vi, this message translates to:
  /// **'Chế độ'**
  String get commMode;

  /// No description provided for @commAutoSpeak.
  ///
  /// In vi, this message translates to:
  /// **'Tự đọc kết quả'**
  String get commAutoSpeak;

  /// No description provided for @commTranslationLanguage.
  ///
  /// In vi, this message translates to:
  /// **'Ngôn ngữ dịch câu'**
  String get commTranslationLanguage;

  /// No description provided for @commSignLanguage.
  ///
  /// In vi, this message translates to:
  /// **'Ngôn ngữ ký hiệu'**
  String get commSignLanguage;

  /// No description provided for @commVoiceLanguage.
  ///
  /// In vi, this message translates to:
  /// **'Giọng đọc'**
  String get commVoiceLanguage;

  /// No description provided for @commVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Tiếng Việt'**
  String get commVietnamese;

  /// No description provided for @commCloseSettings.
  ///
  /// In vi, this message translates to:
  /// **'Đóng cài đặt'**
  String get commCloseSettings;

  /// No description provided for @commSaveSettings.
  ///
  /// In vi, this message translates to:
  /// **'Lưu'**
  String get commSaveSettings;

  /// No description provided for @commNextWordSuggestions.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý từ tiếp theo'**
  String get commNextWordSuggestions;

  /// No description provided for @commTranslateSentence.
  ///
  /// In vi, this message translates to:
  /// **'Dịch câu'**
  String get commTranslateSentence;

  /// No description provided for @commTranslating.
  ///
  /// In vi, this message translates to:
  /// **'Đang dịch…'**
  String get commTranslating;

  /// No description provided for @commVoiceUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Chưa phát được giọng đọc trên thiết bị này.'**
  String get commVoiceUnavailable;

  /// No description provided for @commUsingEnglishVoice.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị thiếu giọng Tiếng Việt. Đang dùng giọng English.'**
  String get commUsingEnglishVoice;

  /// No description provided for @commUsingVietnameseVoice.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị thiếu giọng English. Đang dùng giọng Tiếng Việt.'**
  String get commUsingVietnameseVoice;

  /// No description provided for @commSettingsRecognitionGroup.
  ///
  /// In vi, this message translates to:
  /// **'Nhận diện'**
  String get commSettingsRecognitionGroup;

  /// No description provided for @commSettingsSpeechGroup.
  ///
  /// In vi, this message translates to:
  /// **'Dịch & giọng đọc'**
  String get commSettingsSpeechGroup;

  /// No description provided for @commReadVietnamese.
  ///
  /// In vi, this message translates to:
  /// **'Đọc tiếng Việt'**
  String get commReadVietnamese;

  /// No description provided for @commReadEnglish.
  ///
  /// In vi, this message translates to:
  /// **'Đọc tiếng Anh'**
  String get commReadEnglish;

  /// No description provided for @learnDueSummaryZero.
  ///
  /// In vi, this message translates to:
  /// **'0 đến hạn'**
  String get learnDueSummaryZero;

  /// No description provided for @learnDueCountChip.
  ///
  /// In vi, this message translates to:
  /// **'{p0} đến hạn'**
  String learnDueCountChip(int p0);

  /// No description provided for @learnDueDailyLimitChip.
  ///
  /// In vi, this message translates to:
  /// **'{p0} đến hạn · Đạt mục tiêu'**
  String learnDueDailyLimitChip(int p0);

  /// No description provided for @learnDueSummaryChip.
  ///
  /// In vi, this message translates to:
  /// **'{p0} đến hạn · ~{p1} phút'**
  String learnDueSummaryChip(int p0, int p1);

  /// No description provided for @learnDueWordsChip.
  ///
  /// In vi, this message translates to:
  /// **'{p0} từ đến hạn'**
  String learnDueWordsChip(int p0);

  /// No description provided for @learnReadyForTodayReview.
  ///
  /// In vi, this message translates to:
  /// **'Sẵn sàng ôn tập hôm nay.'**
  String get learnReadyForTodayReview;

  /// No description provided for @learnMistakesOptionDesc.
  ///
  /// In vi, this message translates to:
  /// **'Ôn lại các từ và câu đã trả lời sai.'**
  String get learnMistakesOptionDesc;

  /// No description provided for @learnLastP0Days.
  ///
  /// In vi, this message translates to:
  /// **'{p0} ngày'**
  String learnLastP0Days(int p0);

  /// No description provided for @learnP0UnresolvedChip.
  ///
  /// In vi, this message translates to:
  /// **'{p0} chưa khắc phục'**
  String learnP0UnresolvedChip(int p0);

  /// No description provided for @learnSentenceMistakesShortNote.
  ///
  /// In vi, this message translates to:
  /// **'Lượt chấm gần nhất trong 7 ngày, tự động hết hạn.'**
  String get learnSentenceMistakesShortNote;

  /// No description provided for @learnTopicGroupCompactStats.
  ///
  /// In vi, this message translates to:
  /// **'{p0} chủ đề · {p1} ký hiệu · {p2}/{p0} xong'**
  String learnTopicGroupCompactStats(int p0, int p1, int p2);

  /// No description provided for @learnDecreaseRecordingDuration.
  ///
  /// In vi, this message translates to:
  /// **'Giảm thời lượng ghi hình'**
  String get learnDecreaseRecordingDuration;

  /// No description provided for @learnIncreaseRecordingDuration.
  ///
  /// In vi, this message translates to:
  /// **'Tăng thời lượng ghi hình'**
  String get learnIncreaseRecordingDuration;

  /// No description provided for @learnRecordingDurationRangeLabel.
  ///
  /// In vi, this message translates to:
  /// **'Thời lượng ghi hình (2–8 giây)'**
  String get learnRecordingDurationRangeLabel;

  /// No description provided for @learnEndTopicSentenceReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn theo câu'**
  String get learnEndTopicSentenceReview;

  /// No description provided for @learnEndTopicSentenceReviewHint.
  ///
  /// In vi, this message translates to:
  /// **'Ký lần lượt từng từ trong câu bằng camera.'**
  String get learnEndTopicSentenceReviewHint;

  /// No description provided for @learnCombinedReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn kết hợp'**
  String get learnCombinedReview;

  /// No description provided for @learnCombinedReviewDesc.
  ///
  /// In vi, this message translates to:
  /// **'Xen kẽ ôn từ và ôn câu bằng camera.'**
  String get learnCombinedReviewDesc;

  /// No description provided for @learnWordCameraReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn từ bằng camera'**
  String get learnWordCameraReview;

  /// No description provided for @learnSentenceCameraReview.
  ///
  /// In vi, this message translates to:
  /// **'Ôn câu bằng camera'**
  String get learnSentenceCameraReview;

  /// No description provided for @learnReviewWithCamera.
  ///
  /// In vi, this message translates to:
  /// **'Ôn bằng camera'**
  String get learnReviewWithCamera;

  /// No description provided for @learnStartCombinedReview.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu ôn kết hợp'**
  String get learnStartCombinedReview;

  /// No description provided for @learnTurnOnCamera.
  ///
  /// In vi, this message translates to:
  /// **'Bật camera'**
  String get learnTurnOnCamera;

  /// No description provided for @learnCameraPrivacyNote.
  ///
  /// In vi, this message translates to:
  /// **'Camera chỉ bật khi bạn bấm “Bật camera”. Hình ảnh được xử lý trực tiếp trên thiết bị, không tải lên máy chủ.'**
  String get learnCameraPrivacyNote;

  /// No description provided for @learnStagePrepare.
  ///
  /// In vi, this message translates to:
  /// **'Chuẩn bị'**
  String get learnStagePrepare;

  /// No description provided for @learnStageSign.
  ///
  /// In vi, this message translates to:
  /// **'Ký'**
  String get learnStageSign;

  /// No description provided for @learnStageResult.
  ///
  /// In vi, this message translates to:
  /// **'Kết quả'**
  String get learnStageResult;

  /// No description provided for @learnHandFrameGuide.
  ///
  /// In vi, this message translates to:
  /// **'Đặt khuôn mặt, vai và hai tay gọn trong khung hình'**
  String get learnHandFrameGuide;

  /// No description provided for @learnSignWordInOrder.
  ///
  /// In vi, this message translates to:
  /// **'Ký từ {p0}/{p1}: {p2}'**
  String learnSignWordInOrder(int p0, int p1, String p2);

  /// No description provided for @learnSentenceProgressCounter.
  ///
  /// In vi, this message translates to:
  /// **'Câu {p0}/{p1}'**
  String learnSentenceProgressCounter(int p0, int p1);

  /// No description provided for @learnCombinedItemCounter.
  ///
  /// In vi, this message translates to:
  /// **'Mục {p0}/{p1}'**
  String learnCombinedItemCounter(int p0, int p1);

  /// No description provided for @learnSelfCheckMode.
  ///
  /// In vi, this message translates to:
  /// **'Tự kiểm tra'**
  String get learnSelfCheckMode;

  /// No description provided for @learnSelfCheckNoTemplateNote.
  ///
  /// In vi, this message translates to:
  /// **'Từ này chưa có mẫu camera — chuyển sang tự kiểm tra với video mẫu.'**
  String get learnSelfCheckNoTemplateNote;

  /// No description provided for @learnSelfCheckNoCameraNote.
  ///
  /// In vi, this message translates to:
  /// **'Không có camera hoặc chưa cấp quyền — chuyển sang tự kiểm tra với video mẫu.'**
  String get learnSelfCheckNoCameraNote;

  /// No description provided for @learnProvisionalOrderSelfCheckNote.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách từ thành phần tạm thời (thứ tự ký hiệu chưa được duyệt chính thức) — dùng tự kiểm tra cho câu này.'**
  String get learnProvisionalOrderSelfCheckNote;

  /// No description provided for @learnSelfCheckSwitchBtn.
  ///
  /// In vi, this message translates to:
  /// **'Tự kiểm tra không cần camera'**
  String get learnSelfCheckSwitchBtn;

  /// No description provided for @learnSelfCheckPrompt.
  ///
  /// In vi, this message translates to:
  /// **'Hãy tự nhớ và thực hiện ký hiệu, sau đó mở video mẫu để đối chiếu.'**
  String get learnSelfCheckPrompt;

  /// No description provided for @learnSelfCheckRevealVideo.
  ///
  /// In vi, this message translates to:
  /// **'Xem video mẫu & đối chiếu'**
  String get learnSelfCheckRevealVideo;

  /// No description provided for @learnSelfCheckQuestion.
  ///
  /// In vi, this message translates to:
  /// **'So sánh với video mẫu — bạn đã ký đúng chưa?'**
  String get learnSelfCheckQuestion;

  /// No description provided for @learnSelfCheckCorrect.
  ///
  /// In vi, this message translates to:
  /// **'Đúng'**
  String get learnSelfCheckCorrect;

  /// No description provided for @learnSelfCheckIncorrect.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đúng'**
  String get learnSelfCheckIncorrect;

  /// No description provided for @learnReferenceVideoCompare.
  ///
  /// In vi, this message translates to:
  /// **'Video mẫu để đối chiếu'**
  String get learnReferenceVideoCompare;

  /// No description provided for @learnCameraMatchPassedP0.
  ///
  /// In vi, this message translates to:
  /// **'Đạt · {p0}%'**
  String learnCameraMatchPassedP0(int p0);

  /// No description provided for @learnCameraMatchRetryP0.
  ///
  /// In vi, this message translates to:
  /// **'Chưa đạt · {p0}%'**
  String learnCameraMatchRetryP0(int p0);

  /// No description provided for @learnSignAgain.
  ///
  /// In vi, this message translates to:
  /// **'Ký lại'**
  String get learnSignAgain;

  /// No description provided for @learnNextItem.
  ///
  /// In vi, this message translates to:
  /// **'Mục tiếp theo'**
  String get learnNextItem;

  /// No description provided for @learnSummaryWordsToRetry.
  ///
  /// In vi, this message translates to:
  /// **'Các từ cần luyện lại'**
  String get learnSummaryWordsToRetry;

  /// No description provided for @learnRetryMissedWords.
  ///
  /// In vi, this message translates to:
  /// **'Luyện lại các từ chưa đạt'**
  String get learnRetryMissedWords;

  /// No description provided for @learnAllWordsPassedSummary.
  ///
  /// In vi, this message translates to:
  /// **'Tuyệt vời! Bạn đã hoàn thành tất cả ký hiệu trong phiên này.'**
  String get learnAllWordsPassedSummary;

  /// No description provided for @learnSummaryPassedCountP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Đã đạt {p0}/{p1} từ'**
  String learnSummaryPassedCountP0P1(int p0, int p1);

  /// No description provided for @learnFallbackWordRecallNote.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề chưa có bài câu mở khóa — chuyển sang ôn từng từ bằng camera.'**
  String get learnFallbackWordRecallNote;

  /// No description provided for @learnCombinedPlanDetailP0P1.
  ///
  /// In vi, this message translates to:
  /// **'Phiên ôn kết hợp gồm khoảng {p0} từ và {p1} câu đến hạn (bằng camera hoặc tự kiểm tra).'**
  String learnCombinedPlanDetailP0P1(int p0, int p1);

  /// No description provided for @learnCameraDefaultCombinedNote.
  ///
  /// In vi, this message translates to:
  /// **'Mặc định là Ôn kết hợp (từ + câu bằng camera). Nếu chưa có camera hoặc mẫu, ứng dụng tự chuyển sang tự kiểm tra.'**
  String get learnCameraDefaultCombinedNote;

  /// No description provided for @learnFinishAndBack.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn tất'**
  String get learnFinishAndBack;

  /// No description provided for @hwStudentSection.
  ///
  /// In vi, this message translates to:
  /// **'Bài tập'**
  String get hwStudentSection;

  /// No description provided for @hwStudentTodo.
  ///
  /// In vi, this message translates to:
  /// **'Cần làm'**
  String get hwStudentTodo;

  /// No description provided for @hwStudentOverdue.
  ///
  /// In vi, this message translates to:
  /// **'Trễ hạn'**
  String get hwStudentOverdue;

  /// No description provided for @hwStudentDone.
  ///
  /// In vi, this message translates to:
  /// **'Đã xong'**
  String get hwStudentDone;

  /// No description provided for @hwStudentEmpty.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có bài tập nào trong mục này.'**
  String get hwStudentEmpty;

  /// No description provided for @hwStudentContinue.
  ///
  /// In vi, this message translates to:
  /// **'Làm tiếp'**
  String get hwStudentContinue;

  /// No description provided for @hwStudentDoHomework.
  ///
  /// In vi, this message translates to:
  /// **'Làm bài'**
  String get hwStudentDoHomework;

  /// No description provided for @hwStudentViewDetail.
  ///
  /// In vi, this message translates to:
  /// **'Chi tiết bài tập'**
  String get hwStudentViewDetail;

  /// No description provided for @hwStudentItemsTitle.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách mục bài tập'**
  String get hwStudentItemsTitle;

  /// No description provided for @hwStudentItemTodo.
  ///
  /// In vi, this message translates to:
  /// **'Chưa làm'**
  String get hwStudentItemTodo;

  /// No description provided for @hwStudentItemReview.
  ///
  /// In vi, this message translates to:
  /// **'Cần ôn lại'**
  String get hwStudentItemReview;

  /// No description provided for @hwStudentItemDone.
  ///
  /// In vi, this message translates to:
  /// **'Đã xong'**
  String get hwStudentItemDone;

  /// No description provided for @hwStudentItemUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Không khả dụng'**
  String get hwStudentItemUnavailable;

  /// No description provided for @hwStatusNotStarted.
  ///
  /// In vi, this message translates to:
  /// **'Chưa làm'**
  String get hwStatusNotStarted;

  /// No description provided for @hwStatusInProgress.
  ///
  /// In vi, this message translates to:
  /// **'Đang làm'**
  String get hwStatusInProgress;

  /// No description provided for @hwStatusDone.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành'**
  String get hwStatusDone;

  /// No description provided for @hwStatusDoneLate.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn thành trễ'**
  String get hwStatusDoneLate;

  /// No description provided for @hwStatusLate.
  ///
  /// In vi, this message translates to:
  /// **'Trễ hạn'**
  String get hwStatusLate;

  /// No description provided for @hwDueAt.
  ///
  /// In vi, this message translates to:
  /// **'Hạn nộp: {date}'**
  String hwDueAt(String date);

  /// No description provided for @hwActiveTimeEstimate.
  ///
  /// In vi, this message translates to:
  /// **'Thời gian (ước tính): {duration}'**
  String hwActiveTimeEstimate(String duration);

  /// No description provided for @hwMinShort.
  ///
  /// In vi, this message translates to:
  /// **'p'**
  String get hwMinShort;

  /// No description provided for @hwSecShort.
  ///
  /// In vi, this message translates to:
  /// **'s'**
  String get hwSecShort;

  /// No description provided for @hwLoading.
  ///
  /// In vi, this message translates to:
  /// **'Đang tải bài tập…'**
  String get hwLoading;

  /// No description provided for @hwLoadMore.
  ///
  /// In vi, this message translates to:
  /// **'Tải thêm'**
  String get hwLoadMore;

  /// No description provided for @hwMorePagesHint.
  ///
  /// In vi, this message translates to:
  /// **'Chưa thấy bài tập khớp trong các trang đã tải. Chọn \"Tải thêm\" để xem tiếp.'**
  String get hwMorePagesHint;

  /// No description provided for @hwLoadFailed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa tải được danh sách bài tập.'**
  String get hwLoadFailed;

  /// No description provided for @hwNotReady.
  ///
  /// In vi, this message translates to:
  /// **'Tính năng bài tập chưa sẵn sàng'**
  String get hwNotReady;

  /// No description provided for @hwUnavailable.
  ///
  /// In vi, this message translates to:
  /// **'Bài tập không còn khả dụng hoặc bạn chưa đồng ý điều khoản mới.'**
  String get hwUnavailable;

  /// No description provided for @hwOpenItemFailed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được mục bài tập này. Vui lòng thử lại.'**
  String get hwOpenItemFailed;

  /// No description provided for @hwConsent2026Banner.
  ///
  /// In vi, this message translates to:
  /// **'Điều khoản lớp học cập nhật lên phiên bản 2026-12-16: bổ sung thời điểm bắt đầu/hoàn thành, thời gian học ước tính và độ chính xác chỉ trong bài giao. Email, video camera, hoạt động ngoài bài giao và lớp khác luôn riêng tư.'**
  String get hwConsent2026Banner;

  /// No description provided for @hwConsent2026Detail.
  ///
  /// In vi, this message translates to:
  /// **'Phiên bản 2026-12-16: Giáo viên thấy bí danh, tiến độ bài giao, thời điểm bắt đầu/hoàn thành, thời gian học ước tính và độ chính xác trong bài giao. Không bao giờ chia sẻ email, video camera, hoạt động ngoài bài giao hay lớp khác.'**
  String get hwConsent2026Detail;

  /// No description provided for @hwMarkRemembered.
  ///
  /// In vi, this message translates to:
  /// **'Đánh dấu đã nhớ'**
  String get hwMarkRemembered;

  /// No description provided for @hwReviewItem.
  ///
  /// In vi, this message translates to:
  /// **'Ôn lại từ này'**
  String get hwReviewItem;

  /// No description provided for @hwAssignmentContextBanner.
  ///
  /// In vi, this message translates to:
  /// **'Đang làm trong ngữ cảnh bài tập · Camera tắt mặc định'**
  String get hwAssignmentContextBanner;

  /// No description provided for @themePickerTitle.
  ///
  /// In vi, this message translates to:
  /// **'Chọn giao diện'**
  String get themePickerTitle;

  /// No description provided for @themePickerSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Chọn sắc màu và họa tiết cho không gian SignVoice của bạn.'**
  String get themePickerSubtitle;

  /// No description provided for @themeSectionLabel.
  ///
  /// In vi, this message translates to:
  /// **'Giao diện chủ đề'**
  String get themeSectionLabel;

  /// No description provided for @themeChangeAction.
  ///
  /// In vi, this message translates to:
  /// **'Đổi giao diện'**
  String get themeChangeAction;

  /// No description provided for @themeSeasonalTitle.
  ///
  /// In vi, this message translates to:
  /// **'Theo mùa'**
  String get themeSeasonalTitle;

  /// No description provided for @themeSeasonalWithName.
  ///
  /// In vi, this message translates to:
  /// **'Theo mùa · {season}'**
  String themeSeasonalWithName(String season);

  /// No description provided for @themeSeasonalSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Tự động theo giao diện mùa đang áp dụng.'**
  String get themeSeasonalSubtitle;

  /// No description provided for @themeSeasonalDisabled.
  ///
  /// In vi, this message translates to:
  /// **'Giao diện theo mùa hiện đang tắt.'**
  String get themeSeasonalDisabled;

  /// No description provided for @themeDefaultTitle.
  ///
  /// In vi, this message translates to:
  /// **'Mặc định'**
  String get themeDefaultTitle;

  /// No description provided for @themeDefaultSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Bảng màu xanh dương chuẩn SignVoice'**
  String get themeDefaultSubtitle;

  /// No description provided for @themeDisplayMode.
  ///
  /// In vi, this message translates to:
  /// **'Chế độ hiển thị'**
  String get themeDisplayMode;

  /// No description provided for @themeModeSystemLong.
  ///
  /// In vi, this message translates to:
  /// **'Theo hệ thống'**
  String get themeModeSystemLong;

  /// No description provided for @themeBackgroundMotion.
  ///
  /// In vi, this message translates to:
  /// **'Chuyển động nền'**
  String get themeBackgroundMotion;

  /// No description provided for @themeBackgroundMotionSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Họa tiết nền chuyển động nhẹ theo chủ đề.'**
  String get themeBackgroundMotionSubtitle;

  /// No description provided for @themeMotionReducedBySystem.
  ///
  /// In vi, this message translates to:
  /// **'Đang tắt theo cài đặt giảm chuyển động của thiết bị.'**
  String get themeMotionReducedBySystem;

  /// No description provided for @themeSelectedSummary.
  ///
  /// In vi, this message translates to:
  /// **'Đang chọn: {name}'**
  String themeSelectedSummary(String name);

  /// No description provided for @themeSavedDeviceNote.
  ///
  /// In vi, this message translates to:
  /// **'Lưu trên thiết bị này'**
  String get themeSavedDeviceNote;

  /// No description provided for @themeSavedAccountNote.
  ///
  /// In vi, this message translates to:
  /// **'Đồng bộ theo tài khoản'**
  String get themeSavedAccountNote;

  /// No description provided for @themeDone.
  ///
  /// In vi, this message translates to:
  /// **'Hoàn tất'**
  String get themeDone;

  /// No description provided for @themeHighContrastActive.
  ///
  /// In vi, this message translates to:
  /// **'Chế độ tương phản cao của thiết bị đang ưu tiên bảng màu chuẩn.'**
  String get themeHighContrastActive;

  /// No description provided for @adminThemesNavTitle.
  ///
  /// In vi, this message translates to:
  /// **'Giao diện'**
  String get adminThemesNavTitle;

  /// No description provided for @adminThemesNavDescription.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề, bảng màu và lịch theo mùa'**
  String get adminThemesNavDescription;

  /// No description provided for @adminThemesTitle.
  ///
  /// In vi, this message translates to:
  /// **'Quản lý giao diện'**
  String get adminThemesTitle;

  /// No description provided for @adminThemesAddTooltip.
  ///
  /// In vi, this message translates to:
  /// **'Thêm chủ đề'**
  String get adminThemesAddTooltip;

  /// No description provided for @adminThemesSeasonalHeading.
  ///
  /// In vi, this message translates to:
  /// **'Giao diện theo mùa'**
  String get adminThemesSeasonalHeading;

  /// No description provided for @adminThemesSeasonalPreview.
  ///
  /// In vi, this message translates to:
  /// **'Người dùng chọn \"Theo mùa\" hiện thấy: {name}'**
  String adminThemesSeasonalPreview(String name);

  /// No description provided for @adminThemesEnableSeasonal.
  ///
  /// In vi, this message translates to:
  /// **'Bật giao diện theo mùa'**
  String get adminThemesEnableSeasonal;

  /// No description provided for @adminThemesSeasonalOverrideLabel.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề mùa áp dụng'**
  String get adminThemesSeasonalOverrideLabel;

  /// No description provided for @adminThemesSeasonalAuto.
  ///
  /// In vi, this message translates to:
  /// **'Tự động theo tháng (VN)'**
  String get adminThemesSeasonalAuto;

  /// No description provided for @adminThemesSaveSeasonal.
  ///
  /// In vi, this message translates to:
  /// **'Lưu cài đặt theo mùa'**
  String get adminThemesSaveSeasonal;

  /// No description provided for @adminThemesSavedSeasonal.
  ///
  /// In vi, this message translates to:
  /// **'Đã lưu cài đặt giao diện theo mùa.'**
  String get adminThemesSavedSeasonal;

  /// No description provided for @adminThemesListHeading.
  ///
  /// In vi, this message translates to:
  /// **'Danh sách chủ đề ({count})'**
  String adminThemesListHeading(int count);

  /// No description provided for @adminThemesMoveUp.
  ///
  /// In vi, this message translates to:
  /// **'Lên trên'**
  String get adminThemesMoveUp;

  /// No description provided for @adminThemesMoveDown.
  ///
  /// In vi, this message translates to:
  /// **'Xuống dưới'**
  String get adminThemesMoveDown;

  /// No description provided for @adminThemesEditAction.
  ///
  /// In vi, this message translates to:
  /// **'Sửa'**
  String get adminThemesEditAction;

  /// No description provided for @adminThemesDeleteAction.
  ///
  /// In vi, this message translates to:
  /// **'Xóa'**
  String get adminThemesDeleteAction;

  /// No description provided for @adminThemesDeleteTitle.
  ///
  /// In vi, this message translates to:
  /// **'Xóa chủ đề giao diện?'**
  String get adminThemesDeleteTitle;

  /// No description provided for @adminThemesDeleteMessage.
  ///
  /// In vi, this message translates to:
  /// **'Chủ đề \"{name}\" sẽ bị vô hiệu hóa. Người dùng đang chọn chủ đề này sẽ tự chuyển sang theo mùa hoặc mặc định.'**
  String adminThemesDeleteMessage(String name);

  /// No description provided for @adminThemesEnabledToast.
  ///
  /// In vi, this message translates to:
  /// **'Đã bật chủ đề {name}.'**
  String adminThemesEnabledToast(String name);

  /// No description provided for @adminThemesDisabledToast.
  ///
  /// In vi, this message translates to:
  /// **'Đã tắt chủ đề {name}.'**
  String adminThemesDisabledToast(String name);

  /// No description provided for @adminThemesReorderedToast.
  ///
  /// In vi, this message translates to:
  /// **'Đã cập nhật thứ tự giao diện.'**
  String get adminThemesReorderedToast;

  /// No description provided for @adminThemesDeletedToast.
  ///
  /// In vi, this message translates to:
  /// **'Đã xóa chủ đề {name}.'**
  String adminThemesDeletedToast(String name);

  /// No description provided for @adminThemesCreatedToast.
  ///
  /// In vi, this message translates to:
  /// **'Đã tạo chủ đề giao diện.'**
  String get adminThemesCreatedToast;

  /// No description provided for @adminThemesUpdatedToast.
  ///
  /// In vi, this message translates to:
  /// **'Đã cập nhật chủ đề {name}.'**
  String adminThemesUpdatedToast(String name);

  /// No description provided for @adminThemesCreateTitle.
  ///
  /// In vi, this message translates to:
  /// **'Thêm chủ đề giao diện'**
  String get adminThemesCreateTitle;

  /// No description provided for @adminThemesEditTitle.
  ///
  /// In vi, this message translates to:
  /// **'Sửa chủ đề: {name}'**
  String adminThemesEditTitle(String name);

  /// No description provided for @adminThemesSlugLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mã chủ đề (slug)'**
  String get adminThemesSlugLabel;

  /// No description provided for @adminThemesSlugHint.
  ///
  /// In vi, this message translates to:
  /// **'vd: mua-hoa-phuong'**
  String get adminThemesSlugHint;

  /// No description provided for @adminThemesSlugError.
  ///
  /// In vi, this message translates to:
  /// **'Dùng 2–40 ký tự chữ thường, số và dấu - (không dùng seasonal)'**
  String get adminThemesSlugError;

  /// No description provided for @adminThemesNameLabel.
  ///
  /// In vi, this message translates to:
  /// **'Tên chủ đề'**
  String get adminThemesNameLabel;

  /// No description provided for @adminThemesNameError.
  ///
  /// In vi, this message translates to:
  /// **'Nhập tên chủ đề'**
  String get adminThemesNameError;

  /// No description provided for @adminThemesTaglineLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mô tả ngắn'**
  String get adminThemesTaglineLabel;

  /// No description provided for @adminThemesKindLabel.
  ///
  /// In vi, this message translates to:
  /// **'Loại chủ đề'**
  String get adminThemesKindLabel;

  /// No description provided for @adminThemesKindStandard.
  ///
  /// In vi, this message translates to:
  /// **'Tiêu chuẩn'**
  String get adminThemesKindStandard;

  /// No description provided for @adminThemesSeasonLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mùa'**
  String get adminThemesSeasonLabel;

  /// No description provided for @adminThemesSeasonSpring.
  ///
  /// In vi, this message translates to:
  /// **'Xuân'**
  String get adminThemesSeasonSpring;

  /// No description provided for @adminThemesSeasonSummer.
  ///
  /// In vi, this message translates to:
  /// **'Hạ'**
  String get adminThemesSeasonSummer;

  /// No description provided for @adminThemesSeasonAutumn.
  ///
  /// In vi, this message translates to:
  /// **'Thu'**
  String get adminThemesSeasonAutumn;

  /// No description provided for @adminThemesSeasonWinter.
  ///
  /// In vi, this message translates to:
  /// **'Đông'**
  String get adminThemesSeasonWinter;

  /// No description provided for @adminThemesArtworkLabel.
  ///
  /// In vi, this message translates to:
  /// **'Hình minh họa'**
  String get adminThemesArtworkLabel;

  /// No description provided for @adminThemesMotifLabel.
  ///
  /// In vi, this message translates to:
  /// **'Họa tiết nền'**
  String get adminThemesMotifLabel;

  /// No description provided for @adminThemesLightPaletteHeading.
  ///
  /// In vi, this message translates to:
  /// **'Bảng màu Sáng (Hex)'**
  String get adminThemesLightPaletteHeading;

  /// No description provided for @adminThemesDarkPaletteHeading.
  ///
  /// In vi, this message translates to:
  /// **'Bảng màu Tối (Hex)'**
  String get adminThemesDarkPaletteHeading;

  /// No description provided for @adminThemesBackgroundColorLabel.
  ///
  /// In vi, this message translates to:
  /// **'Nền'**
  String get adminThemesBackgroundColorLabel;

  /// No description provided for @adminThemesHexError.
  ///
  /// In vi, this message translates to:
  /// **'Dùng mã hex #RRGGBB'**
  String get adminThemesHexError;

  /// No description provided for @adminThemesContrastWarning.
  ///
  /// In vi, this message translates to:
  /// **'Cảnh báo: một số cặp màu chưa đạt độ tương phản WCAG AA (>= 4.5:1).'**
  String get adminThemesContrastWarning;

  /// No description provided for @learnMissingLeftHandCorrection.
  ///
  /// In vi, this message translates to:
  /// **'Tay trái chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay.'**
  String get learnMissingLeftHandCorrection;

  /// No description provided for @learnMissingRightHandCorrection.
  ///
  /// In vi, this message translates to:
  /// **'Tay phải chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay.'**
  String get learnMissingRightHandCorrection;

  /// No description provided for @signGuideDialogHeader.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu cùng SignVoice'**
  String get signGuideDialogHeader;

  /// No description provided for @signGuideStepShortLabel.
  ///
  /// In vi, this message translates to:
  /// **'Nhận diện'**
  String get signGuideStepShortLabel;

  /// No description provided for @signGuideStepTitle.
  ///
  /// In vi, this message translates to:
  /// **'Nhận diện ký hiệu'**
  String get signGuideStepTitle;

  /// No description provided for @signGuideStepSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn chi tiết cách đặt máy, thực hiện ký hiệu, chọn kết quả và ghép câu.'**
  String get signGuideStepSubtitle;

  /// No description provided for @signGuideButtonLabel.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn'**
  String get signGuideButtonLabel;

  /// No description provided for @signGuideButtonTooltip.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn nhận diện ký hiệu'**
  String get signGuideButtonTooltip;

  /// No description provided for @signGuideClose.
  ///
  /// In vi, this message translates to:
  /// **'Đóng'**
  String get signGuideClose;

  /// No description provided for @signGuidePrepareTitle.
  ///
  /// In vi, this message translates to:
  /// **'Chuẩn bị'**
  String get signGuidePrepareTitle;

  /// No description provided for @signGuidePrepareBody.
  ///
  /// In vi, this message translates to:
  /// **'Đặt máy ngang ngực, cách ~0,8–1,2 m; khung hình thấy từ đầu đến bụng và cả hai tay; ánh sáng chiếu từ phía trước, tránh ngồi ngược sáng; nền càng gọn càng tốt; tay áo không che cổ tay.'**
  String get signGuidePrepareBody;

  /// No description provided for @signGuideCameraTitle.
  ///
  /// In vi, this message translates to:
  /// **'Bật camera'**
  String get signGuideCameraTitle;

  /// No description provided for @signGuideCameraBody.
  ///
  /// In vi, this message translates to:
  /// **'Bấm “Cho phép camera”, thiết bị hỏi quyền thì chọn Cho phép. Khi hình camera hiện lên là sẵn sàng (trên điện thoại hỗ trợ và khi bật hiển thị khung xương, khung xương tay sẽ hiện trên tay).'**
  String get signGuideCameraBody;

  /// No description provided for @signGuideRoundTitle.
  ///
  /// In vi, this message translates to:
  /// **'Một lượt nhận diện'**
  String get signGuideRoundTitle;

  /// No description provided for @signGuideRoundBody.
  ///
  /// In vi, this message translates to:
  /// **'Đếm 3‑2‑1 → máy ghi trong khoảng 3 giây: làm trọn MỘT ký hiệu với tốc độ bình thường, bắt đầu và kết thúc với tay ở tư thế nghỉ.'**
  String get signGuideRoundBody;

  /// No description provided for @signGuideSelectTitle.
  ///
  /// In vi, this message translates to:
  /// **'Chọn kết quả'**
  String get signGuideSelectTitle;

  /// No description provided for @signGuideSelectBody.
  ///
  /// In vi, this message translates to:
  /// **'Hiện tối đa 3 kết quả. Chạm vào kết quả để chọn ngay. Trên điện thoại hỗ trợ, bạn có thể giơ 1 / 2 / 3 ngón (chỉ để một tay trong khung, hướng lòng bàn tay về camera: 1 = ngón trỏ, 2 = trỏ + giữa, 3 = trỏ + giữa + áp út) và giữ khoảng 1 giây đến khi vòng tròn quanh số đầy; nếu không, chạm vào kết quả. Không đúng kết quả nào thì bấm “Thử lại”.'**
  String get signGuideSelectBody;

  /// No description provided for @signGuideSentenceTitle.
  ///
  /// In vi, this message translates to:
  /// **'Ghép câu & tạm dừng'**
  String get signGuideSentenceTitle;

  /// No description provided for @signGuideSentenceBody.
  ///
  /// In vi, this message translates to:
  /// **'Từ được chọn vào câu và máy tự sang lượt tiếp; chạm vào màn camera lúc đang đếm để tạm dừng, chạm lần nữa để tiếp tục. Xong thì bấm “Phát giọng nói” (hoặc Lưu hội thoại / Dịch câu).'**
  String get signGuideSentenceBody;

  /// No description provided for @signGuideTroubleshootTitle.
  ///
  /// In vi, this message translates to:
  /// **'Khi máy chưa nhận ra'**
  String get signGuideTroubleshootTitle;

  /// No description provided for @signGuideTroubleshootBody.
  ///
  /// In vi, this message translates to:
  /// **'Đảm bảo cả hai tay nằm gọn trong khung hình (và khung xương hiện trên cả hai tay nếu điện thoại hỗ trợ); lùi xa hoặc thêm sáng; làm chậm và rõ hơn một chút; xem lại video mẫu trong Từ điển.'**
  String get signGuideTroubleshootBody;

  /// No description provided for @signGuidePrivacyLine.
  ///
  /// In vi, this message translates to:
  /// **'Quyền riêng tư: để nhận diện, điểm bàn tay — và khi thiết bị không dò tay cục bộ hoặc dịch vụ cần ảnh cho chế độ nhận diện, khung hình từ camera — được gửi tới dịch vụ AI đã cấu hình của SignVoice; mặc định không lưu lại.'**
  String get signGuidePrivacyLine;

  /// No description provided for @signGuideRecordBarLabel.
  ///
  /// In vi, this message translates to:
  /// **'Đang ghi ký hiệu'**
  String get signGuideRecordBarLabel;

  /// No description provided for @signGuideFinger1.
  ///
  /// In vi, this message translates to:
  /// **'Ngón trỏ'**
  String get signGuideFinger1;

  /// No description provided for @signGuideFinger2.
  ///
  /// In vi, this message translates to:
  /// **'Trỏ + giữa'**
  String get signGuideFinger2;

  /// No description provided for @signGuideFinger3.
  ///
  /// In vi, this message translates to:
  /// **'Trỏ + giữa + áp út'**
  String get signGuideFinger3;

  /// No description provided for @firstRunStepPill.
  ///
  /// In vi, this message translates to:
  /// **'Bước {current}/{total}'**
  String firstRunStepPill(int current, int total);

  /// No description provided for @firstRunProgressSemantics.
  ///
  /// In vi, this message translates to:
  /// **'Tiến độ hướng dẫn bắt đầu: bước {current} trên {total}'**
  String firstRunProgressSemantics(int current, int total);

  /// No description provided for @firstRunSkipTour.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua hướng dẫn'**
  String get firstRunSkipTour;

  /// No description provided for @firstRunSkipStep.
  ///
  /// In vi, this message translates to:
  /// **'Bỏ qua bước này'**
  String get firstRunSkipStep;

  /// No description provided for @firstRunBack.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại'**
  String get firstRunBack;

  /// No description provided for @firstRunContinue.
  ///
  /// In vi, this message translates to:
  /// **'Tiếp tục'**
  String get firstRunContinue;

  /// No description provided for @firstRunSaveAndContinue.
  ///
  /// In vi, this message translates to:
  /// **'Lưu và tiếp tục'**
  String get firstRunSaveAndContinue;

  /// No description provided for @firstRunSaving.
  ///
  /// In vi, this message translates to:
  /// **'Đang lưu…'**
  String get firstRunSaving;

  /// No description provided for @firstRunStartLearning.
  ///
  /// In vi, this message translates to:
  /// **'Bắt đầu học'**
  String get firstRunStartLearning;

  /// No description provided for @cameraPermissionGuideTitle.
  ///
  /// In vi, this message translates to:
  /// **'Hướng dẫn cấp quyền'**
  String get cameraPermissionGuideTitle;

  /// No description provided for @cameraPermissionGuideNative.
  ///
  /// In vi, this message translates to:
  /// **'Bật quyền Camera trong Cài đặt rồi quay lại bấm Thử lại.'**
  String get cameraPermissionGuideNative;

  /// No description provided for @cameraPermissionGuideWeb.
  ///
  /// In vi, this message translates to:
  /// **'1. Bấm Cho phép camera rồi chọn Cho phép khi thiết bị hỏi.\n2. Nếu đã chặn: mở Cài đặt trang web → Camera → Cho phép rồi thử lại.'**
  String get cameraPermissionGuideWeb;

  /// No description provided for @cameraOpenSettings.
  ///
  /// In vi, this message translates to:
  /// **'Mở Cài đặt'**
  String get cameraOpenSettings;

  /// No description provided for @cameraOpenSettingsFailed.
  ///
  /// In vi, this message translates to:
  /// **'Chưa mở được Cài đặt. Hãy mở Cài đặt của thiết bị.'**
  String get cameraOpenSettingsFailed;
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
