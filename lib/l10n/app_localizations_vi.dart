// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Vietnamese (`vi`).
class AppLocalizationsVi extends AppLocalizations {
  AppLocalizationsVi([String locale = 'vi']) : super(locale);

  @override
  String get classScanQr => 'Quét mã QR';

  @override
  String get classQrInvalid => 'Mã QR không hợp lệ. Hãy quét mã lớp SignVoice.';

  @override
  String get classQrPermission => 'Cho phép dùng camera để quét mã lớp.';

  @override
  String get classQrUnavailable => 'Không mở được camera. Vui lòng thử lại.';

  @override
  String get classQrOpenSettings => 'Mở cài đặt';

  @override
  String get classQrSettingsFailed =>
      'Không mở được cài đặt. Hãy cấp quyền camera trong cài đặt ứng dụng.';

  @override
  String get classCodeShortHint => 'Chỉ xem trước, chưa tham gia ngay.';

  @override
  String get classAliasShort => 'Tên trong lớp';

  @override
  String get classQrHint => 'Đưa mã QR lớp vào khung';

  @override
  String get classQrTorchOn => 'Bật đèn pin';

  @override
  String get classQrTorchOff => 'Tắt đèn pin';

  @override
  String get learnCameraDiagnosticCode => 'Mã lỗi';

  @override
  String get aiServiceUnavailable =>
      'Dịch vụ nhận diện AI hiện chưa sẵn sàng. Hãy thử lại sau.';

  @override
  String get aiServiceSlow =>
      'Dịch vụ nhận diện AI phản hồi quá chậm. Hãy thử lại sau.';

  @override
  String get aiServiceConnectionFailed =>
      'Chưa kết nối được dịch vụ nhận diện AI. Hãy thử lại.';

  @override
  String get collectionPublishTitle => 'Đăng bộ lên khám phá?';

  @override
  String get collectionAllowLearn => 'Cho phép lưu về để học';

  @override
  String get collectionAllowLearnHelp =>
      'Khi tắt, người học cần xin phép bạn trước khi lưu bản sao.';

  @override
  String get collectionAllowTeach => 'Cho phép dùng để dạy';

  @override
  String get collectionAllowTeachHelp =>
      'Khi tắt, giáo viên cần xin phép bạn trước khi dùng bộ để dạy.';

  @override
  String get collectionPermissionsChanged =>
      'Quyền đã thay đổi ở nơi khác. Đã tải lại giá trị mới; hãy kiểm tra rồi đăng lại.';

  @override
  String get collectionPermissionConflict =>
      'Yêu cầu đã thay đổi hoặc chưa thể gửi lại. Hãy tải lại và kiểm tra trạng thái.';

  @override
  String get collectionRequestLearn => 'Xin lưu về để học';

  @override
  String get collectionRequestLearnHelp =>
      'Gửi yêu cầu tới chủ bộ. Khi được đồng ý, bạn có thể lưu một bản sao để học.';

  @override
  String get collectionRequestMessage => 'Lời nhắn (không bắt buộc)';

  @override
  String get collectionRequestSend => 'Gửi yêu cầu';

  @override
  String get collectionRequestPending => 'Đang chờ chủ bộ duyệt';

  @override
  String get collectionRequestApproved => 'Yêu cầu đã được đồng ý';

  @override
  String get collectionRequestRejected => 'Yêu cầu đã bị từ chối';

  @override
  String get collectionRequestRevoked => 'Quyền đã bị thu hồi';

  @override
  String get collectionRequestCooldown =>
      'Bạn có thể gửi lại sau 24 giờ kể từ khi bị từ chối hoặc thu hồi quyền.';

  @override
  String get collectionRequestsTitle => 'Yêu cầu quyền dùng bộ';

  @override
  String get collectionRequestsEmpty => 'Chưa có yêu cầu nào.';

  @override
  String get collectionRequestKindLearn => 'Lưu về để học';

  @override
  String get collectionRequestKindTeach => 'Dùng để dạy';

  @override
  String get collectionRequestApprove => 'Đồng ý';

  @override
  String get collectionRequestDecline => 'Từ chối';

  @override
  String get collectionRequestConfirm => 'Xác nhận';

  @override
  String get classMyTitle => 'Lớp của tôi';

  @override
  String get classMyIntro =>
      'Tham gia lớp, xem lời mời và tự quản lý sự đồng ý.';

  @override
  String get classRefresh => 'Tải lại danh sách lớp';

  @override
  String get classJoinTitle => 'Tham gia lớp';

  @override
  String get classCode => 'Mã lớp hoặc liên kết';

  @override
  String get classCodeHelp =>
      'Dán mã lớp hoặc liên kết từ mã QR. Mở liên kết chỉ xem trước, chưa tham gia lớp.';

  @override
  String get classPreview => 'Xem lớp';

  @override
  String get classInvitations => 'Lời mời dành cho bạn';

  @override
  String get classTeacher => 'Giáo viên';

  @override
  String get classReview => 'Xem và đồng ý';

  @override
  String get classDecline => 'Từ chối lời mời';

  @override
  String get classMyEmpty =>
      'Bạn chưa tham gia lớp nào. Nhập mã hoặc mở lời mời từ giáo viên để bắt đầu.';

  @override
  String get classArchived => 'Đã lưu trữ';

  @override
  String get classPending => 'Chờ duyệt';

  @override
  String get classActive => 'Đang tham gia';

  @override
  String get classSuspended => 'Lớp đang tạm dừng.';

  @override
  String get classWaiting =>
      'Đang chờ giáo viên duyệt. Bạn có thể hủy yêu cầu bất cứ lúc nào.';

  @override
  String get classRenewHelp =>
      'Nội dung đồng ý đã thay đổi. Giáo viên chưa thấy thông tin của bạn cho tới khi bạn đồng ý lại.';

  @override
  String get classRenew => 'Xem lại và đồng ý';

  @override
  String get classLeave => 'Rời lớp';

  @override
  String get classLeaveConfirm =>
      'Rời lớp và rút đồng ý chia sẻ? Thông tin ngừng hiển thị ngay, dữ liệu học cá nhân vẫn được giữ.';

  @override
  String get classPrevious => 'Trang trước';

  @override
  String get classNext => 'Trang tiếp';

  @override
  String get classLoading => 'Đang tải lớp học…';

  @override
  String get classConsentTitle => 'Trước khi tham gia lớp';

  @override
  String get classUnverified => 'Lớp nháp · giáo viên đang chờ duyệt';

  @override
  String get classConsentSummary =>
      'Bạn đồng ý chia sẻ tên và tiến độ bài giao, kể cả đã học trước, cho giáo viên; không chia sẻ email, video hay hoạt động riêng. Bạn có thể rời lớp để dừng chia sẻ; CSV giáo viên đã tải không thể thu hồi.';

  @override
  String get classConsentPhase =>
      'Hiện tại lớp chỉ quản lý thành viên; bài giao và bảng tiến độ sẽ được bổ sung sau.';

  @override
  String get classConsentLeave =>
      'Bạn có thể rút đồng ý bằng cách rời lớp bất cứ lúc nào. Thông tin ngừng hiển thị ngay; dữ liệu học cá nhân vẫn được giữ.';

  @override
  String get classAlias => 'Tên bạn muốn dùng trong lớp';

  @override
  String get classAliasHelp =>
      'Điền sẵn tên tài khoản nếu có. Bạn có thể sửa tên này, tối đa 40 ký tự; không dùng email hoặc đường dẫn.';

  @override
  String get classAliasInvalid =>
      'Vui lòng dùng 1–40 ký tự, không nhập email, đường dẫn hoặc ký tự điều khiển.';

  @override
  String get classEligibility =>
      'Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.';

  @override
  String get classAccept => 'Đồng ý và tham gia';

  @override
  String get classOpen => 'Tự vào sau khi đồng ý';

  @override
  String get classApprove => 'Chờ giáo viên duyệt';

  @override
  String get classAliasEdit => 'Đổi tên trong lớp';

  @override
  String get classAliasClear => 'Dùng tên ngẫu nhiên an toàn';

  @override
  String get classCodeInvalid => 'Mã lớp không hợp lệ hoặc đã hết hạn.';

  @override
  String get classFull =>
      'Lớp hoặc danh sách chờ đã đầy. Vui lòng liên hệ giáo viên.';

  @override
  String get classConsentChanged =>
      'Nội dung đồng ý đã thay đổi. Vui lòng xem lại lớp trước khi tham gia.';

  @override
  String get classRemovedError =>
      'Bạn đã được gỡ khỏi lớp. Hãy liên hệ giáo viên để được phép tham gia lại.';

  @override
  String get classActionFailed =>
      'Chưa thực hiện được. Vui lòng tải lại và thử lại.';

  @override
  String get learnCameraNoCameraCount => 'Không áp dụng: không có camera';

  @override
  String get learnCameraPermissionDeniedCount =>
      'Không áp dụng: chưa cấp quyền camera';

  @override
  String get learnContinueWithoutCamera => 'Tiếp tục không dùng camera';

  @override
  String get learnCameraNotApplicable => 'Camera: không áp dụng';

  @override
  String get noticeReminderTitle => 'Đến giờ học ký hiệu';

  @override
  String get noticeReminderBody =>
      'Dành vài phút học và ôn lại ký hiệu cùng SignVoice nhé.';

  @override
  String get noticeStudyChannel => 'Nhắc học';

  @override
  String get noticeStudyChannelDescription => 'Lịch học do bạn lựa chọn';

  @override
  String get noticeUpdatesChannel => 'Thông báo SignVoice';

  @override
  String get noticeUpdatesDescription => 'Từ mới và ôn tập ký hiệu';

  @override
  String get noticeTestTitle => 'Nhắc học SignVoice';

  @override
  String get noticeTestBody =>
      'Thông báo trên thiết bị đã hoạt động. Cùng học ký hiệu nhé!';

  @override
  String get noticeScheduleTestTitle => 'Thử lịch nhắc học SignVoice';

  @override
  String get noticeScheduleTestBody =>
      'Lịch nhắc trên điện thoại đã hoạt động.';

  @override
  String get noticePermissionRequired =>
      'Hãy cho phép thông báo trong Cài đặt ứng dụng.';

  @override
  String get noticePermissionExplanation =>
      'Cho phép SignVoice gửi thông báo để nhận nhắc học và cập nhật trên thanh thông báo, kể cả khi đóng ứng dụng. Biểu tượng ứng dụng hiển thị số chưa đọc hoặc dấu chấm tùy trình khởi chạy. Bạn có thể tắt quyền này trong Cài đặt điện thoại.';

  @override
  String get noticeInboxError => 'Chưa tải được thông báo. Hãy thử lại.';

  @override
  String get noticePushRegisterError =>
      'Chưa đăng ký được push. Nhắc học trên máy vẫn hoạt động độc lập.';

  @override
  String get noticePushRetryError =>
      'Chưa đăng ký được push. Hãy thử lại khi có mạng.';

  @override
  String get noticeDisplayError =>
      'Chưa hiện được thông báo. Kiểm tra quyền của ứng dụng.';

  @override
  String get noticePushInitializeError =>
      'Chưa khởi tạo được push Firebase. Nhắc học trên máy vẫn dùng được.';

  @override
  String get noticeUpdateError => 'Chưa cập nhật được thông báo trên thiết bị.';

  @override
  String get noticeScheduleMissing => 'Lịch chưa được cài trên máy.';

  @override
  String get noticeScheduleError =>
      'Chưa cài được lịch nhắc trên điện thoại. Hãy kiểm tra quyền và thử lại.';

  @override
  String get noticeInitializeError =>
      'Chưa khởi tạo được thông báo trên máy này.';

  @override
  String get noticeTestScheduleMissing => 'Chưa cài được lịch thử.';

  @override
  String get back => 'Quay lại';

  @override
  String get cancel => 'Hủy';

  @override
  String get save => 'Lưu';

  @override
  String get confirm => 'Xác nhận';

  @override
  String get retry => 'Thử lại';

  @override
  String get refresh => 'Làm mới';

  @override
  String get home => 'Trang chủ';

  @override
  String get learning => 'Học tập';

  @override
  String get classesTab => 'Lớp học';

  @override
  String get history => 'Lịch sử';

  @override
  String get profile => 'Cá nhân';

  @override
  String get profilePage => 'Hồ sơ';

  @override
  String get admin => 'Quản trị';

  @override
  String get communication => 'Giao tiếp';

  @override
  String get conversations => 'Hội thoại';

  @override
  String get overview => 'Tổng quan';

  @override
  String get logout => 'Đăng xuất';

  @override
  String get account => 'Tài khoản';

  @override
  String get guest => 'Khách';

  @override
  String get accountData => 'Dữ liệu tài khoản';

  @override
  String get loadFailed => 'Không tải được dữ liệu.';

  @override
  String get access => 'Quyền truy cập';

  @override
  String get forbidden => 'Bạn không có quyền truy cập trang này.';

  @override
  String get notFound => 'Không tìm thấy trang';

  @override
  String get invalidLink => 'Liên kết không hợp lệ';

  @override
  String get missingPage =>
      'Trang này không tồn tại hoặc liên kết đã thay đổi.';

  @override
  String get accountClosed => 'Tài khoản đã được đóng. Dữ liệu vẫn được giữ.';

  @override
  String get tagline => 'Kết nối giao tiếp, xóa nhòa khoảng cách';

  @override
  String get onboardingSign => 'Biến ký hiệu thành lời nói';

  @override
  String get onboardingSpeech => 'Lắng nghe bằng văn bản';

  @override
  String get onboardingDictionary => 'Khám phá ngôn ngữ ký hiệu';

  @override
  String get onboardingSignDescription =>
      'Dùng camera để nhận diện ký hiệu tay và chuyển thành văn bản hoặc giọng nói.';

  @override
  String get onboardingSpeechDescription =>
      'Chuyển giọng nói tiếng Việt thành văn bản lớn, dễ đọc — giúp người khiếm thính tham gia hội thoại.';

  @override
  String get onboardingDictionaryDescription =>
      'Từ điển tương tác với hướng dẫn từng ký hiệu giao tiếp cơ bản hàng ngày.';

  @override
  String get skip => 'Bỏ qua';

  @override
  String get start => 'Bắt đầu';

  @override
  String get continueLabel => 'Tiếp tục';

  @override
  String get emailRequired => 'Vui lòng nhập email.';

  @override
  String get emailInvalid => 'Email không đúng định dạng.';

  @override
  String get passwordShort => 'Mật khẩu cần ít nhất 8 ký tự.';

  @override
  String get oauthUnavailable =>
      'Không tải được trạng thái Google. Đăng nhập email vẫn khả dụng.';

  @override
  String get termsRequired => 'Vui lòng đồng ý với điều khoản để tiếp tục.';

  @override
  String get googleFailed => 'Không đăng nhập được Google.';

  @override
  String get authMethods =>
      'Ứng dụng hiện hỗ trợ đăng nhập Google và email. Vui lòng chọn một trong hai.';

  @override
  String get registered =>
      'Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.';

  @override
  String get loginFailed => 'Không thể đăng nhập. Vui lòng thử lại.';

  @override
  String get loginHeading => 'Đăng nhập SignVoice';

  @override
  String get loginDescription => 'Tiếp tục kết nối cùng SignVoice.';

  @override
  String get fullName => 'Họ và tên';

  @override
  String get nameExample => 'Nguyễn Văn A';

  @override
  String get nameRequired => 'Vui lòng nhập họ và tên.';

  @override
  String get password => 'Mật khẩu';

  @override
  String get passwordHint => 'Tối thiểu 8 ký tự';

  @override
  String get showPassword => 'Hiện mật khẩu';

  @override
  String get hidePassword => 'Ẩn mật khẩu';

  @override
  String get passwordLettersDigits => 'Mật khẩu cần có chữ cái và số.';

  @override
  String get confirmPassword => 'Xác nhận mật khẩu';

  @override
  String get repeatPassword => 'Nhập lại mật khẩu';

  @override
  String get showConfirmation => 'Hiện mật khẩu xác nhận';

  @override
  String get hideConfirmation => 'Ẩn mật khẩu xác nhận';

  @override
  String get confirmationMismatch => 'Mật khẩu xác nhận không khớp.';

  @override
  String get acceptTerms =>
      'Tôi đồng ý với Điều khoản dịch vụ và Chính sách quyền riêng tư.';

  @override
  String get forgotPasswordLink => 'Quên mật khẩu?';

  @override
  String get createAccount => 'Tạo tài khoản';

  @override
  String get signIn => 'Đăng nhập';

  @override
  String get retryAuthMethods => 'Thử tải lại phương thức đăng nhập';

  @override
  String get or => 'hoặc';

  @override
  String get googleContinue => 'Tiếp tục với Google';

  @override
  String get registerLink => 'Chưa có tài khoản? Đăng ký';

  @override
  String get requestFailed => 'Không thể gửi yêu cầu. Vui lòng thử lại.';

  @override
  String get forgotPassword => 'Quên mật khẩu';

  @override
  String get checkEmail => 'Kiểm tra email của bạn';

  @override
  String get recoverAccount => 'Khôi phục tài khoản';

  @override
  String get resetEmailSent =>
      'Nếu email này có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu. Kiểm tra cả thư rác. Liên kết hết hạn sau 15 phút.';

  @override
  String get resetEmailPrompt =>
      'Nhập email của bạn để yêu cầu liên kết đặt lại mật khẩu.';

  @override
  String get sending => 'Đang gửi...';

  @override
  String get sendRequest => 'Gửi yêu cầu';

  @override
  String get backToSignIn => 'Quay lại đăng nhập';

  @override
  String get passwordChangeFailed =>
      'Không thể đổi mật khẩu. Vui lòng thử lại.';

  @override
  String get resetPassword => 'Đặt lại mật khẩu';

  @override
  String get passwordChanged => 'Đã đổi mật khẩu';

  @override
  String get createNewPassword => 'Tạo mật khẩu mới';

  @override
  String get sessionsRevoked =>
      'Các phiên đăng nhập cũ đã được thu hồi. Hãy đăng nhập bằng mật khẩu mới.';

  @override
  String get resetInvalid =>
      'Liên kết không hợp lệ. Vui lòng yêu cầu liên kết mới.';

  @override
  String get newLink => 'Yêu cầu liên kết mới';

  @override
  String get passwordRules =>
      'Mật khẩu cần 8–128 ký tự, có ít nhất một chữ cái và một chữ số.';

  @override
  String get newPassword => 'Mật khẩu mới';

  @override
  String get passwordLong => 'Mật khẩu tối đa 128 ký tự.';

  @override
  String get passwordLetterNumber => 'Mật khẩu cần có chữ cái và chữ số.';

  @override
  String get repeatNewPassword => 'Nhập lại mật khẩu mới';

  @override
  String get repeatMismatch => 'Mật khẩu nhập lại không khớp.';

  @override
  String get saving => 'Đang lưu...';

  @override
  String get saveNewPassword => 'Lưu mật khẩu mới';

  @override
  String get createSignInPassword => 'Tạo mật khẩu đăng nhập';

  @override
  String get changePassword => 'Đổi mật khẩu';

  @override
  String get passwordCreatedNotice =>
      'Đã tạo mật khẩu. Bạn có thể đăng nhập bằng Google hoặc email và mật khẩu mới.';

  @override
  String get passwordChangedNotice =>
      'Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.';

  @override
  String get passwordSaveFailed => 'Chưa đổi được mật khẩu. Hãy thử lại.';

  @override
  String get externalPasswordNotice =>
      'Tài khoản Google quản lý mật khẩu tại Google. Nếu trước đây chỉ dùng Facebook, xem trang Quyền riêng tư để liên hệ hỗ trợ xác minh quyền sở hữu. Tài khoản dùng thử cần tạo tài khoản email trước.';

  @override
  String get googlePasswordNotice =>
      'Tạo mật khẩu cho email Google hiện tại. Google và email/mật khẩu sẽ dùng chung tài khoản và tiến trình học. Bạn cần vừa đăng nhập Google trong vòng 10 phút. Sau khi tạo thành công, hãy đăng nhập lại.';

  @override
  String get changePasswordNotice =>
      'Nhập mật khẩu hiện tại và nhập mật khẩu mới hai lần. Sau khi đổi thành công, bạn cần đăng nhập lại trên các thiết bị.';

  @override
  String get currentPassword => 'Mật khẩu hiện tại';

  @override
  String get currentPasswordHint => 'Nhập mật khẩu đang dùng';

  @override
  String get currentPasswordRequired => 'Vui lòng nhập mật khẩu hiện tại.';

  @override
  String get newPasswordHint => 'Nhập mật khẩu mới';

  @override
  String get newPasswordRules =>
      'Dùng 8–128 ký tự, gồm chữ cái và số; khác mật khẩu hiện tại.';

  @override
  String get passwordDifferent => 'Mật khẩu mới phải khác mật khẩu hiện tại.';

  @override
  String get repeatNewPasswordHint => 'Nhập lại chính xác mật khẩu mới';

  @override
  String get repeatNewPasswordRequired => 'Vui lòng nhập lại mật khẩu mới.';

  @override
  String get repeatNotMatching => 'Mật khẩu nhập lại chưa khớp.';

  @override
  String get newPasswordValidation => 'Dùng 8–128 ký tự, gồm chữ cái và số.';

  @override
  String get voiceSettings => 'Cài đặt giọng nói';

  @override
  String get appearance => 'Giao diện & Trợ năng';

  @override
  String get settingsFailed => 'Không lưu được cài đặt.';

  @override
  String get guestChoices =>
      'Bạn đang dùng thử. Các lựa chọn này sẽ được giữ và lưu vào tài khoản khi đăng nhập.';

  @override
  String get speechSpeed => 'Tốc độ đọc';

  @override
  String get speechPitch => 'Cao độ';

  @override
  String get autoPlay => 'Tự động phát';

  @override
  String get autoSpeakDescription => 'Tự đọc khi xác nhận câu';

  @override
  String get previewVoice => 'Nghe thử giọng đọc';

  @override
  String get voiceHint =>
      'Giọng đọc mặc định theo ngôn ngữ ứng dụng. Nếu thiếu giọng, hãy cài dữ liệu giọng đọc trên thiết bị.';

  @override
  String voiceName(String code) {
    String _temp0 = intl.Intl.selectLogic(code, {
      'en': 'tiếng Anh',
      'other': 'tiếng Việt',
    });
    return '$_temp0';
  }

  @override
  String voiceMissing(Object language) {
    return 'Chưa dùng được giọng $language. Hãy kiểm tra bộ đọc và cài dữ liệu giọng nói trên thiết bị.';
  }

  @override
  String voiceReady(Object language) {
    return 'Đã nhận giọng $language. Bấm Phát để nghe.';
  }

  @override
  String voiceInstall(Object language) {
    return 'Cài giọng $language';
  }

  @override
  String voiceReading(Object language) {
    return 'Đang đọc $language…';
  }

  @override
  String voiceDevice(Object language) {
    return 'Sử dụng giọng $language được cài trên thiết bị.';
  }

  @override
  String get voiceSettingsPath =>
      'Mở Cài đặt thiết bị → Chuyển văn bản thành giọng nói.';

  @override
  String get translationInvalid =>
      'Hãy rút ngắn câu hoặc bỏ ký tự đặc biệt. Mỗi lần dịch tối đa 40 từ hoặc cụm từ, mỗi cụm tối đa 40 ký tự.';

  @override
  String get translationUnavailable =>
      'Dịch câu tạm thời không khả dụng. Câu gốc vẫn được giữ. Hãy thử lại sau.';

  @override
  String get translationNetwork =>
      'Không kết nối được dịch vụ dịch câu. Hãy kiểm tra mạng và thử lại.';

  @override
  String get translationAuth => 'Hãy đăng nhập lại để dịch câu.';

  @override
  String get translationLimited =>
      'Bạn đã dịch quá nhiều lần. Hãy đợi một phút rồi thử lại.';

  @override
  String get theme => 'Chủ đề';

  @override
  String get systemTheme => 'Hệ thống';

  @override
  String get lightTheme => 'Sáng';

  @override
  String get darkTheme => 'Tối';

  @override
  String get fontSize => 'Cỡ chữ';

  @override
  String get settingsSync => 'Áp dụng ngay và đồng bộ theo tài khoản.';

  @override
  String get language => 'Ngôn ngữ / Language';

  @override
  String get languageScope =>
      'Ngôn ngữ giao diện. Bạn có thể chọn giọng đọc riêng trong Cài đặt giọng nói.';

  @override
  String get localeOffline =>
      'Đã lưu trên thiết bị. Sẽ đồng bộ khi kết nối lại.';

  @override
  String get collapseNavigation => 'Thu gọn thanh điều hướng';

  @override
  String get expandNavigation => 'Mở thanh điều hướng';

  @override
  String get collapse => 'Thu gọn';

  @override
  String get sidebarAccount => 'Tài khoản trên thanh điều hướng';

  @override
  String get accountMenu => 'Menu tài khoản';

  @override
  String get guestData => 'Dữ liệu khách và thời hạn';

  @override
  String get studySchedule => 'Lịch học';

  @override
  String get administrator => 'Quản trị viên';

  @override
  String get staff => 'Nhân viên';

  @override
  String get user => 'Người dùng';

  @override
  String get pleaseSignIn => 'Vui lòng đăng nhập để tiếp tục.';

  @override
  String get rewards => 'Phần thưởng';

  @override
  String get rewardDescription => 'Huy hiệu và mốc học liên tục';

  @override
  String get onboardingAgain => 'Xem lại hướng dẫn bắt đầu';

  @override
  String get onboardingAgainDescription =>
      'Mục tiêu, camera, nhận diện ký hiệu và lộ trình học';

  @override
  String get adminArea => 'Khu vực quản trị';

  @override
  String get adminPermissions => 'Truy cập theo quyền của tài khoản';

  @override
  String get editProfile => 'Chỉnh sửa hồ sơ';

  @override
  String get accountDetails => 'Thông tin tài khoản và vai trò sử dụng';

  @override
  String get privacy => 'Quyền riêng tư';

  @override
  String get privacyDescription =>
      'Chính sách, phiên đăng nhập và dữ liệu cá nhân';

  @override
  String get application => 'Ứng dụng';

  @override
  String get voiceDescription =>
      'Ngôn ngữ, tốc độ, cao độ và tự động phát âm thanh';

  @override
  String get appearanceDescription => 'Chế độ tối, cỡ chữ và ngôn ngữ';

  @override
  String get reminder => 'Lịch nhắc học';

  @override
  String get reminderDescription => 'Giờ và ngày nhắc học';

  @override
  String get dataSync => 'Đồng bộ dữ liệu';

  @override
  String get dataSyncDescription => 'Trạng thái sao lưu từ điển & hội thoại';

  @override
  String get other => 'Khác';

  @override
  String get about => 'Thông tin ứng dụng';

  @override
  String get aboutDescription => 'Phiên bản SignVoice & điều khoản';

  @override
  String get endTrial => 'Kết thúc dùng thử';

  @override
  String get synced => 'Đã đồng bộ';

  @override
  String get unknownDevice => 'Không rõ thiết bị';

  @override
  String get unknownTime => 'Chưa có thời gian';

  @override
  String get genericError => 'Chưa thực hiện được yêu cầu. Vui lòng thử lại.';

  @override
  String get networkError =>
      'Không có kết nối mạng. Kiểm tra mạng rồi bấm Thử lại.';

  @override
  String get serverBusy => 'Máy chủ đang bận, thử lại sau ít phút.';

  @override
  String get sessionExpired =>
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

  @override
  String get invalidCredentials => 'Email hoặc mật khẩu không đúng.';

  @override
  String get emailInUse => 'Email đã được sử dụng.';

  @override
  String get rateLimited => 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.';

  @override
  String get invalidResetToken =>
      'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.';

  @override
  String get validationError => 'Vui lòng kiểm tra thông tin đã nhập.';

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
  String get authFailed => 'Không thể xác thực. Vui lòng thử lại.';

  @override
  String get accountUnavailable =>
      'Tài khoản không khả dụng. Vui lòng liên hệ hỗ trợ.';

  @override
  String get accountLocked => 'Tài khoản đang bị khóa. Vui lòng thử lại sau.';

  @override
  String get oauthCancelled => 'Đã hủy đăng nhập Google.';

  @override
  String get oauthCollision =>
      'Email đã có tài khoản. Hãy đăng nhập bằng phương thức đã đăng ký.';

  @override
  String get oauthExpired =>
      'Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.';

  @override
  String get oauthDisabled =>
      'Đăng nhập Google hiện không khả dụng. Vui lòng dùng email.';

  @override
  String get reauthenticationRequired =>
      'Vui lòng đăng nhập lại bằng Google trước khi tạo mật khẩu.';

  @override
  String get offlineLearning => 'Học ngoại tuyến';

  @override
  String get offlineDescription =>
      'Tải chủ đề · Xem trạng thái · Đồng bộ khi có mạng';

  @override
  String get notifications => 'Thông báo';

  @override
  String get closeNotifications => 'Đóng thông báo';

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
      other: '$totalString bản ghi',
      zero: 'Không có bản ghi',
    );
    return '$_temp0 · $pageSizeString mục/trang';
  }

  @override
  String unreadNotifications(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Thông báo, $countString chưa đọc',
      zero: 'Thông báo',
    );
    return '$_temp0';
  }

  @override
  String get offlineEmpty => 'Bản tải xuống, dung lượng và kết quả chờ đồng bộ';

  @override
  String offlinePending(int topics, int pending) {
    final intl.NumberFormat topicsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String topicsString = topicsNumberFormat.format(topics);
    final intl.NumberFormat pendingNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String pendingString = pendingNumberFormat.format(pending);

    return '$topicsString chủ đề đã tải · $pendingString chờ đồng bộ';
  }

  @override
  String offlineConflicts(int topics, int conflicts) {
    final intl.NumberFormat topicsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String topicsString = topicsNumberFormat.format(topics);
    final intl.NumberFormat conflictsNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String conflictsString = conflictsNumberFormat.format(conflicts);

    return '$topicsString chủ đề đã tải · $conflictsString xung đột cần xử lý';
  }

  @override
  String get syncLoading => 'Đang tải dữ liệu từ máy chủ...';

  @override
  String get syncNever => 'Chưa tải dữ liệu thành công.';

  @override
  String get favoriteSigns => 'Ký hiệu yêu thích';

  @override
  String get syncNow => 'Đồng bộ ngay';

  @override
  String get syncDone => 'Đã tải lại dữ liệu đã lưu trên máy chủ.';

  @override
  String get syncFailed => 'Không đồng bộ được.';

  @override
  String get syncDescription =>
      'Đồng bộ hồ sơ, cài đặt, yêu thích và hội thoại từ máy chủ.';

  @override
  String lastSynced(String time) {
    return 'Tải gần nhất: $time';
  }

  @override
  String get learnNoResultsPendingSync =>
      'Không có kết quả nào đang chờ đồng bộ.';

  @override
  String get learnNext => 'Tiếp theo';

  @override
  String get learnFeedbackReviewSuggestions => 'Nhận xét & gợi ý ôn tập';

  @override
  String get learnSomeResultsConflictWithServerDataChoose =>
      'Có kết quả xung đột với dữ liệu máy chủ. Chọn Mở chủ đề, Tải lại chủ đề hoặc Bỏ kết quả xung đột bên dưới.';

  @override
  String get learnUnableToLoadTopicPleaseTryAgain =>
      'Chưa tải được chủ đề. Hãy thử lại.';

  @override
  String get learnTapADayToSeeWordsStudied =>
      'Chạm vào một ngày để xem các từ đã học và ôn.';

  @override
  String get learnWaitingForTheFirstCameraFrame =>
      'Đang chờ khung hình đầu tiên từ camera...';

  @override
  String get learnYouRecalledItYourself => 'Bạn đã tự nhớ được';

  @override
  String get learnWatchSignVideo => 'Xem video ký hiệu';

  @override
  String get learnNoSyncAttemptsYet => 'Chưa có lượt đồng bộ nào';

  @override
  String get learnWordsYouHaveNeverOpenedOrPractised =>
      'Từ bạn chưa mở bài học hoặc luyện tập lần nào.';

  @override
  String get learnWithSupport => 'Có hỗ trợ';

  @override
  String get learnMeaningYouRecallVietnamese => 'Nghĩa bạn nhớ';

  @override
  String get learnStudyRecorded => 'Đã ghi nhận học';

  @override
  String learnSpeedP0(Object? p0) {
    return 'Tốc độ $p0';
  }

  @override
  String get learnWatchSampleAt05Speed => 'Xem video mẫu chậm 0,5×';

  @override
  String get learnUnableToGetAIFeedbackYourScore =>
      'Chưa lấy được nhận xét AI. Điểm và kết quả của bạn đã được lưu.';

  @override
  String get learnYouReachedTheReportingLimitPleaseTry =>
      'Bạn đã đạt giới hạn báo cáo. Vui lòng thử lại vào ngày mai.';

  @override
  String get learnWatchAgain => 'Xem lại';

  @override
  String get learnReview => 'Ôn';

  @override
  String get learnUnlockedSentencesComplete => 'Hoàn thành các câu đã mở khóa!';

  @override
  String get learnNoWordsLeftInThisSection => 'Không còn từ trong mục này';

  @override
  String get learnStudyAndReviewAttemptsWillAppearHere =>
      'Các lượt học và ôn tập sẽ xuất hiện ở đây khi được ghi nhận.';

  @override
  String get learnPlayVideo => 'Phát video';

  @override
  String get learnClearTheSearchOrSelectAll =>
      'Thử xóa từ khóa hoặc chuyển sang bộ lọc Tất cả.';

  @override
  String get learnGetReviewSuggestions => 'Nhận gợi ý ôn tập';

  @override
  String get learnPractiseAgainFromTheStart => 'Luyện lại từ đầu';

  @override
  String learnP0P1Complete(Object? p0, Object? p1) {
    return '$p0/$p1 hoàn thành';
  }

  @override
  String learnTopicP0P1(Object? p0, Object? p1) {
    return 'Chủ đề $p0/$p1';
  }

  @override
  String get learnUnableToSubmitYourChoicesAreKept =>
      'Chưa nộp được bài. Lựa chọn được giữ lại; hãy thử nộp lại.';

  @override
  String learnChooseAnAnswerForQuestionP0Before(Object? p0) {
    return 'Hãy chọn đáp án cho câu $p0 trước khi nộp.';
  }

  @override
  String get learnConfirmDiscard => 'Xác nhận bỏ';

  @override
  String learnLessonP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Bài $p0 / $p1 · $p2';
  }

  @override
  String get learnUpdatingTodaySReviewQueue =>
      'Đang cập nhật hàng đợi Ôn hôm nay…';

  @override
  String get learnYouConfirmedTheSameMeaningReviewAgain =>
      'Bạn tự xác nhận cùng nghĩa · sẽ ôn lại';

  @override
  String get learnSearchSubtopics => 'Tìm chủ đề con';

  @override
  String learnTopicP0OfP1P2P3P4(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
    Object? p5,
  ) {
    return 'Chủ đề $p0 trên $p1, $p2, $p3, $p4 từ$p5';
  }

  @override
  String get learnPause => 'Tạm dừng';

  @override
  String get learnDailyProgress => 'Tiến độ ngày';

  @override
  String get learnCompletedFilesAreKeptForResumingInterrupted =>
      'Các tệp hoàn tất được giữ để tiếp tục. Tệp đang tải sẽ tải lại khi bị ngắt. Cập nhật sẽ tải nội dung mới của chủ đề.';

  @override
  String get learnChoicesAreSavedWhenChangingQuestionsOr =>
      'Lựa chọn được lưu khi chuyển câu hoặc nộp bài. Bạn có thể quay lại để đổi đáp án.';

  @override
  String get learnAHandLeftTheFrameOrWas =>
      'Tay rời khung hoặc bị che giữa động tác - giữ tay liên tục trong khung.';

  @override
  String get learnSummaryOfYourLearningData => 'Tổng hợp từ dữ liệu học tập';

  @override
  String learnP0P1SentencesUnderstood(Object? p0, Object? p1) {
    return '$p0/$p1 câu đã hiểu';
  }

  @override
  String learnP0ResultsPendingSyncP1ConflictsTo(Object? p0, Object? p1) {
    return '$p0 kết quả chờ đồng bộ · $p1 xung đột cần xử lý';
  }

  @override
  String get learnPreparingSuggestionsYouCanViewYourResults =>
      'Đang chuẩn bị gợi ý. Bạn có thể xem lại kết quả trong lúc chờ.';

  @override
  String get learnLearningAssistant => 'Trợ lý học tập';

  @override
  String get learnCameraPermissionHasNotBeenGranted =>
      'Chưa được cấp quyền camera';

  @override
  String get learnSelfPractice => 'Tự thực hành';

  @override
  String get learnUnderstood => 'Đã hiểu';

  @override
  String get learnVIETNAMESEMEANING => 'NGHĨA TIẾNG VIỆT';

  @override
  String get learnUnableToSendTheReportYouCan =>
      'Chưa gửi được báo cáo. Bạn có thể thử lại.';

  @override
  String get learnYourAnswerIsCloseCheckAccentsSpelling =>
      'Câu nhập khá gần đáp án. Hãy kiểm tra dấu, chính tả và ý nghĩa trước khi tự đối chiếu.';

  @override
  String get learnPreviousWord => 'Từ trước';

  @override
  String get learnLessonsInThisGroup => 'Bài trong nhóm';

  @override
  String get learnPracticeReview => 'Luyện / Ôn';

  @override
  String get learnUnableToPlaySignVideo => 'Không phát được video ký hiệu';

  @override
  String get learnWaitingForHandAndPoseLandmarks =>
      'Đang chờ điểm tay và tư thế…';

  @override
  String get learnTryReloadingInAFewMinutes => 'Hãy thử tải lại sau ít phút.';

  @override
  String get learnLearningWordsBecomeRememberedWhenAnsweredCorrectly =>
      'Từ đang học được ghi nhớ khi trả lời đúng ngay lần đầu.';

  @override
  String learnQuestionP0P1(Object? p0, Object? p1) {
    return 'Câu $p0 / $p1';
  }

  @override
  String get learnCreateNewWord => 'Tạo từ mới';

  @override
  String get learnTemporaryResultsRemainOnThisDeviceOpen =>
      'Kết quả tạm vẫn được giữ trên máy. Mở đúng chủ đề, tải lại bản mới nhất hoặc bỏ kết quả xung đột để các lượt khác đồng bộ tiếp.';

  @override
  String get learnTopicsInProgress => 'Chủ đề đang học';

  @override
  String get learnWatchTheSampleTryToRecallThen =>
      'Xem mẫu, thử tự nhớ rồi nhập nghĩa bên dưới.';

  @override
  String get learnMoveToEnd => 'Xếp cuối lượt';

  @override
  String get learnUnableToSaveYourCurrentInputIs =>
      'Chưa lưu được bài. Nội dung đang nhập vẫn được giữ.';

  @override
  String get learnSaveWeeklyGoal => 'Lưu mục tiêu tuần';

  @override
  String get learnLetSRelearnThisWord => 'Cùng học lại từ này';

  @override
  String get learnConnectingToAI => 'Đang kết nối AI';

  @override
  String get learnNoLessonsYet => 'Chưa có bài học';

  @override
  String get learnChooseAFamiliarTopicViewImagesAnd =>
      'Chọn một chủ đề gần gũi. Xem ảnh, video và học từng nhóm 10 từ.';

  @override
  String get learnYouHaveAnUnfinishedPracticeSession =>
      'Bạn có phiên luyện tập chưa hoàn tất.';

  @override
  String get learnAWordQualifiesWhenAllQuizzesAre =>
      'Một từ đạt điều kiện khi mọi quiz đúng lần đầu và camera bắt buộc đã đạt hoặc được miễn.';

  @override
  String learnP0Lessons(Object? p0) {
    return '$p0 bài';
  }

  @override
  String get learnWatchTheVideoOrImageSequenceThen =>
      'Xem video hoặc chuỗi ảnh, rồi chọn một đáp án.';

  @override
  String learnLessonP0(Object? p0) {
    return 'Bài $p0';
  }

  @override
  String get learnReferenceMeaningAIDraftAwaitingEditorialReview =>
      'Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)';

  @override
  String get learnWatchTheSampleThenPractiseWithThe =>
      'Xem mẫu rồi thực hành bằng camera.';

  @override
  String get learnReportReceivedThankYou => 'Đã nhận báo cáo. Cảm ơn bạn!';

  @override
  String get learnTryTheSignAgain => 'Làm lại ký hiệu';

  @override
  String learnCameraRecognizedP0(Object? p0) {
    return 'Camera nhận diện: $p0';
  }

  @override
  String learnLessonP0P1P2P3TapFor(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Bài $p0, $p1$p2$p3. Chạm để xem chi tiết ký hiệu';
  }

  @override
  String get learnWordsSentences => 'từ/câu';

  @override
  String get learnReviewResults => 'Kết quả ôn tập';

  @override
  String learnLessonProgressP0OfP1(Object? p0, Object? p1) {
    return 'Tiến độ bài học $p0 trên $p1';
  }

  @override
  String learnManageP0PendingSync(Object? p0) {
    return 'Quản lý ($p0 chờ đồng bộ)';
  }

  @override
  String learnBestP0(Object? p0) {
    return 'Cao nhất $p0%';
  }

  @override
  String get learnSending => 'Đang gửi…';

  @override
  String get learnCheck => 'Kiểm tra';

  @override
  String learnP0GroupsP1(Object? p0, Object? p1) {
    return '$p0 nhóm $p1';
  }

  @override
  String get learnUnableToLoadMistakesPleaseTryAgain =>
      'Chưa tải được sổ lỗi. Hãy thử lại.';

  @override
  String learnDiscardOnlyThePendingResultForP0(Object? p0) {
    return 'Chỉ bỏ bản chờ của \"$p0\" trên máy này. Tiến độ đã có trên máy chủ được giữ nguyên.';
  }

  @override
  String get learnTheMobileDefaultIsRecallMeaningFor =>
      'Mặc định trên điện thoại là Tự nhớ nghĩa (luyện nhớ chủ động). Bạn có thể đổi sang Chọn nghĩa đúng và lựa chọn sẽ được nhớ.';

  @override
  String get learnMeaning => 'Ý nghĩa';

  @override
  String learnP0QuestionsStillNotAnsweredCorrectly(Object? p0) {
    return 'Còn $p0 câu chưa giải đúng';
  }

  @override
  String learnPreviousTopicP0(Object? p0) {
    return 'Chủ đề trước: $p0';
  }

  @override
  String get learnPassed => 'Đã đạt';

  @override
  String get learnSentenceReview => 'Ôn tập câu';

  @override
  String learnP0OfflineSyncConflicts(Object? p0) {
    return 'Có $p0 xung đột đồng bộ ngoại tuyến';
  }

  @override
  String get learnLoadingQuestionVideo => 'Đang tải video câu hỏi…';

  @override
  String get learnTopicsWithPublishedWordsWillAppearHere =>
      'Các chủ đề có từ đã xuất bản sẽ xuất hiện tại đây.';

  @override
  String get learnYouFoundTheMeaning => 'Bạn đã tìm ra nghĩa';

  @override
  String get learnPractiseWithTheSample => 'Tự thực hành với mẫu';

  @override
  String get learnYourCurrentInputHasNotBeenSaved =>
      'Nội dung đang nhập chưa được lưu. Lưu lại để ôn tiếp sau.';

  @override
  String learnStep2ReviewDueSentencesP0(Object? p0) {
    return 'Bước 2 · Ôn câu đến hạn ($p0)';
  }

  @override
  String get learnNextQuestion => 'Câu tiếp';

  @override
  String get learnComponentWords => ' từ thành phần';

  @override
  String get learnCorrectAnswer => 'đáp án đúng';

  @override
  String get learnDownloadedLearnOffline => 'Đã tải · Học ngoại tuyến';

  @override
  String get learnViewStepsAsImages => 'Xem các bước bằng ảnh';

  @override
  String get learnUnableToLoadTheWordListPlease =>
      'Chưa tải được danh sách từ. Hãy thử lại.';

  @override
  String get learnThisWordDoesNotRequireCameraPractice =>
      'Từ này không cần thực hành camera.';

  @override
  String learnReviewP0DueSentences(Object? p0) {
    return 'Ôn $p0 câu đến hạn';
  }

  @override
  String get learnLoadWeeklyGoal => 'Tải mục tiêu tuần';

  @override
  String learnTodaySReviewP0P1P2Attempts(Object? p0, Object? p1, Object? p2) {
    return 'Ôn hôm nay: $p0/$p1 · Còn $p2 lượt';
  }

  @override
  String get learnSaveExit => 'Lưu & thoát';

  @override
  String learnThereAreP0SentencesDueEachBatch(Object? p0, Object? p1) {
    return 'Hiện có $p0 câu đến hạn. Mỗi đợt tối đa $p1 câu; mục tiêu ngày là mục tiêu mềm, bạn có thể tiếp tục ôn câu ở đợt sau.';
  }

  @override
  String get learnNextLesson => 'Bài tiếp theo';

  @override
  String get learnOpenATopicInExploreAndTap =>
      'Mở một chủ đề trong Khám phá rồi bấm \"Tải học ngoại tuyến\" hoặc biểu tượng tải xuống ở góc trên.';

  @override
  String get learnNotCorrectYetObserveTheSignAnd =>
      'Chưa đúng. Hãy quan sát ký hiệu và thử lại.';

  @override
  String get learnTheContentVersionChanged => 'Nội dung đã đổi phiên bản.';

  @override
  String get learnExploreDictionary => 'Khám phá từ điển';

  @override
  String learnP0FrequentlyMissedWordsArePrioritisedFor(Object? p0) {
    return '$p0 từ hay sai được ưu tiên ôn trước';
  }

  @override
  String get learnAfterSubmittingACameraQuizWordsThat =>
      'Sau khi nộp quiz camera, các từ từng nhận diện chưa khớp sẽ xuất hiện ở đây.';

  @override
  String get learnNoRecordsFound => 'Chưa tìm thấy bản ghi';

  @override
  String get learnCameraPractice => 'Thực hành camera';

  @override
  String get learnNotStarted => 'Chưa bắt đầu';

  @override
  String get learnChooseATopicInExploreAndTap =>
      'Chọn một chủ đề trong Khám phá và bấm Bắt đầu học.';

  @override
  String learnPositionP0P1(Object? p0, Object? p1) {
    return 'Vị trí $p0: $p1';
  }

  @override
  String get learnResendCameraResult => 'Gửi lại kết quả camera';

  @override
  String get learnUnableToOpenReviewPleaseTryAgain =>
      'Chưa mở được bài ôn tập. Hãy thử lại.';

  @override
  String get learnBackToDictionary => 'Về trang Từ điển';

  @override
  String learnP0P1Words(Object? p0, Object? p1) {
    return '$p0/$p1 từ';
  }

  @override
  String get learnReorder => 'Xếp lại';

  @override
  String learnQuestionStepP0(Object? p0) {
    return 'câu hỏi, bước $p0';
  }

  @override
  String get learnYouViewedAllLessonsInThisTopic =>
      'Bạn đã xem hết các bài trong chủ đề.';

  @override
  String get learnPleaseWait => 'Vui lòng chờ…';

  @override
  String get learnLoadingVideo => 'Đang tải video...';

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
    return 'Ngày $p0: học $p1 từ · ôn $p2 từ/câu';
  }

  @override
  String get learnLoadNextSentenceBatch => 'Tải đợt câu tiếp theo';

  @override
  String get learnPreviousPage => 'Trang trước';

  @override
  String get learnWatchTheDirectionOfMovementAgainAt =>
      'Xem lại hướng di chuyển ở tốc độ 0,5×.';

  @override
  String get learnWordSelfCheckResult => 'Kết quả tự kiểm tra từ';

  @override
  String get learnWordsAppearHereAutomaticallyAFewDays =>
      'Các từ sẽ tự động xuất hiện ở đây sau vài ngày kể từ khi bạn đạt “Đã nhớ”. Hãy học ký hiệu và trả lời đúng ngay lần đầu trong phần luyện tập để bắt đầu lịch ôn tập.';

  @override
  String learnFilteringPageP0P1ChangePageTo(Object? p0, Object? p1) {
    return 'Đang lọc trên trang $p0/$p1. Chuyển trang để tìm thêm.';
  }

  @override
  String learnEnterAWholeNumberFrom1To(Object? p0) {
    return 'Nhập số nguyên từ 1 đến $p0.';
  }

  @override
  String get learnRemembered => 'Đã nhớ';

  @override
  String get learnGoalVietnamese => 'Mục tiêu';

  @override
  String learnSelectedP0P1(Object? p0, Object? p1) {
    return 'Đã chọn $p0/$p1';
  }

  @override
  String get learnPublicDictionary => 'Từ điển công khai';

  @override
  String get learnWatchVideoAndChooseAnAnswer => 'Xem video và chọn đáp án';

  @override
  String get learn075 => '0.75×';

  @override
  String learnStepP0P1(Object? p0, Object? p1) {
    return 'Bước $p0/$p1';
  }

  @override
  String get learnProgressWasNotUpdated => 'Không cập nhật tiến độ.';

  @override
  String get learnAIDidNotReturnACameraResult =>
      'AI chưa trả kết quả từ camera trong 15 giây. Hãy thử kết nối lại.';

  @override
  String get learnTheHandsRequiredByTheSampleWere =>
      'Mẫu cần tay chưa được nhận diện đủ - giữ các tay như mẫu trong khung suốt động tác.';

  @override
  String get learnNewWordsDay => 'Từ mới/ngày';

  @override
  String learnRecognizedP0YouCanSaveTheResult(Object? p0) {
    return 'Đã ghi nhận: $p0. Bạn có thể lưu kết quả.';
  }

  @override
  String get learn05 => '0,5×';

  @override
  String get learnViewEachStep => 'Xem từng bước';

  @override
  String get learnUnableToLoadTheLearningAssistantPlease =>
      'Chưa tải được trợ lý học tập. Hãy thử lại.';

  @override
  String get learnFirstAttemptDidNotPass => 'Lần thử đầu chưa đạt';

  @override
  String get learnArrangeTheSignsInTheCorrectOrder =>
      'Sắp xếp các ký hiệu theo đúng thứ tự';

  @override
  String get learn28Seconds => '2–8 giây';

  @override
  String get learnEachCorrectlyRecognizedSignEarns10Points =>
      'Từng ký hiệu camera nhận diện đúng được tính 10 điểm và chuyển sang Đã nhớ. Các từ chưa khớp vẫn ở mục Cần ôn.';

  @override
  String get learnSubmitReview => 'Nộp bài ôn tập?';

  @override
  String get learnAIIsWritingFeedbackScoresAndAnswers =>
      'AI đang viết nhận xét. Điểm và đáp án đã được lưu; bạn có thể xem lại trong lúc chờ.';

  @override
  String get learnReviewGoalComplete => 'Hoàn thành mục tiêu ôn';

  @override
  String get learnAIAssistantSuggestions => 'Gợi ý từ trợ lý AI';

  @override
  String learnUnderstoodP0P1SentencesUnlockedP2P3(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Đã hiểu $p0/$p1 câu · Mở khóa $p2/$p3';
  }

  @override
  String learnRemovedP0FromTheSequence(Object? p0) {
    return 'Đã bỏ “$p0” khỏi thứ tự.';
  }

  @override
  String learnSyncP0(Object? p0) {
    return 'Đồng bộ: $p0';
  }

  @override
  String get learnReviewSign => 'Xem lại ký hiệu';

  @override
  String get learnVideoIsProcessedOnlyOnYourDevice =>
      'Video chỉ xử lý trên máy bạn';

  @override
  String get learnEdit => 'Chỉnh sửa';

  @override
  String get learnNeedsReview => 'Cần ôn';

  @override
  String get learnUnableToLoadStatisticsPleaseTryAgain =>
      'Chưa tải được thống kê. Hãy thử lại.';

  @override
  String get learnStay => 'Ở lại';

  @override
  String get learnSearchWordsInTopic => 'Tìm kiếm từ trong chủ đề';

  @override
  String get learnViewSampleAndMeaning => 'Xem mẫu và ý nghĩa';

  @override
  String get learnRecalledCorrectly => 'Tự nhớ đúng';

  @override
  String get learnTheOfflineSessionClosedBecauseTheAccount =>
      'Phiên học ngoại tuyến đã đóng vì tài khoản hoặc bản tải thay đổi.';

  @override
  String learnP0StudiedP1ReviewedP2(Object? p0, Object? p1, Object? p2) {
    return '$p0: học $p1, ôn $p2';
  }

  @override
  String learnSyncConflictP0(Object? p0) {
    return 'Xung đột đồng bộ · $p0';
  }

  @override
  String get learnSentencesDue => 'Câu đến hạn';

  @override
  String get learnExitWithoutSaving => 'Thoát không lưu';

  @override
  String get learnTheSentenceOrTopicWasArchivedOr =>
      'Câu hoặc chủ đề đã được lưu trữ hoặc ngừng xuất bản.';

  @override
  String get learnCorrectInThisSession => 'Đúng trong phiên';

  @override
  String learnReviewNextSentenceBatchP0SentencesLeft(Object? p0) {
    return 'Ôn đợt câu tiếp theo (còn $p0 câu)';
  }

  @override
  String learnExampleVietnameseP0(Object? p0) {
    return 'Ví dụ: $p0';
  }

  @override
  String get learnPractiseCameraAgain => 'Luyện lại camera';

  @override
  String get learnDeleteDownload => 'Xóa bản tải xuống?';

  @override
  String get learnAutomaticReviewReminders => 'Tự động nhắc ôn';

  @override
  String get learnPreviousLessonGroup => 'Nhóm bài trước';

  @override
  String learnMatchedSignP0(Object? p0) {
    return 'Đúng ký hiệu “$p0”';
  }

  @override
  String learnP0WordsP1Unresolved(Object? p0, Object? p1) {
    return '$p0 từ · $p1 chưa khắc phục';
  }

  @override
  String get learnGoToNextSentence => 'Sang câu tiếp theo';

  @override
  String learnP0SentencesToReview(Object? p0) {
    return '$p0 câu cần ôn';
  }

  @override
  String get learnUnderstandMeaning => 'Hiểu nghĩa';

  @override
  String get learnPractice => 'Luyện tập';

  @override
  String get learnOfflineDownloadedCopy => 'Ngoại tuyến · bản tải xuống';

  @override
  String get learnThisIsASelfAssessmentTheWord =>
      'Phần này là tự đánh giá. Từ vẫn ở Cần ôn cho đến khi bạn tự nhớ lại.';

  @override
  String learnGetReadyP0(Object? p0) {
    return 'Chuẩn bị: $p0';
  }

  @override
  String get learnMistakesNotebook => 'Sổ lỗi';

  @override
  String get learnInvalidSentenceLessonLink =>
      'Đường dẫn bài học câu không hợp lệ.';

  @override
  String get learnReloadingSignerSVideo => 'Đang tải lại video người ký...';

  @override
  String get learnStartCountdown321 => 'Bắt đầu · đếm ngược 3–2–1';

  @override
  String learnBestScoreP0OutOf100(Object? p0) {
    return 'Điểm cao nhất $p0 trên 100.';
  }

  @override
  String get learnSuggestedFirstLesson => 'Gợi ý bài học đầu tiên';

  @override
  String get learnReadyToStudyDownloadedWordCardsOffline =>
      'Sẵn sàng học thẻ từ khi mất mạng';

  @override
  String learnTodaySPlanReviewP0DueWords(Object? p0) {
    return 'Lộ trình hôm nay: Ôn $p0 từ đến hạn';
  }

  @override
  String get learnUnableToGetAHintYouCan =>
      'Chưa lấy được gợi ý. Bạn có thể thử lại.';

  @override
  String get learnOpenSettings => 'Mở Cài đặt';

  @override
  String get learnUnableToSaveYourChoiceTheAnswer =>
      'Chưa lưu được lựa chọn. Đáp án vẫn được giữ trên màn hình; hãy thử lại.';

  @override
  String get learnReadyForEndOfGroupPracticeTo =>
      'Đã sẵn sàng luyện tập cuối nhóm để ghi nhớ từ.';

  @override
  String get learnCreateNewSession => 'Tạo phiên mới';

  @override
  String get learnSourceNotesVietnamese => 'Nguồn & ghi chú';

  @override
  String get learnSavingResult => 'Đang lưu kết quả…';

  @override
  String get learnYourCamera => 'Camera của bạn';

  @override
  String get learnBackToDictionaryTopics => 'Quay lại danh sách chủ đề Từ điển';

  @override
  String get learnNoSentenceLessonDataYet => 'Chưa có dữ liệu bài học câu';

  @override
  String get learnCheckMeaning => 'Kiểm tra nghĩa';

  @override
  String learnArrangedP0P1Cards(Object? p0, Object? p1) {
    return 'Đã xếp $p0/$p1 thẻ';
  }

  @override
  String get learnSignTopic => 'Chủ đề ký hiệu';

  @override
  String get learnThisTopicHasAnUnfinishedRecallReview =>
      'Chủ đề có bài tự nhớ nghĩa đang làm. Hãy hoàn tất bài đó để bắt đầu bài chọn đáp án.';

  @override
  String learnP0StepP1(Object? p0, Object? p1) {
    return '$p0, bước $p1';
  }

  @override
  String get learnRecognitionMatchedTheTargetWord =>
      'Nhận diện khớp từ mục tiêu';

  @override
  String get learnCancelAndTurnOffCamera => 'Hủy và tắt camera';

  @override
  String learnProcessingP0FramesSecondP1Mode(Object? p0, Object? p1) {
    return 'Máy xử lý ~$p0 khung/giây · chế độ $p1.';
  }

  @override
  String get learnRecalledWithAHintReviewAgain => 'Nhớ với gợi ý · sẽ ôn lại';

  @override
  String get learnResultsAreStillSavedLocallyReconnectIf =>
      'Kết quả vẫn được giữ trên máy. Hãy kết nối lại; nếu chính sách đã đổi, tải lại chủ đề trước khi tiếp tục.';

  @override
  String learnP0WordsStillNeedReview(Object? p0) {
    return '$p0 từ vẫn Cần ôn.';
  }

  @override
  String get learnKeepBothHandsInTheFrame => 'Đưa hai tay vào khung hình.';

  @override
  String get learnKeepYourShouldersAndUpperBodyIn =>
      'Giữ vai và thân trên trong khung.';

  @override
  String get learnUnableToOpenTheOnlineTopicCheck =>
      'Chưa mở được chủ đề trực tuyến. Hãy kiểm tra mạng rồi thử lại.';

  @override
  String get learnDiscardConflictingResult => 'Bỏ kết quả xung đột';

  @override
  String get learnYouAreActingALittleQuicklyWait =>
      'Bạn thao tác hơi nhanh. Hãy chờ một chút rồi thử lại.';

  @override
  String get learnSubmit => 'Nộp bài';

  @override
  String learnP0Signs(Object? p0) {
    return '$p0 ký hiệu';
  }

  @override
  String learnCompleteP0(Object? p0) {
    return 'Hoàn thành ($p0)';
  }

  @override
  String learnDateP0(Object? p0) {
    return 'Ngày $p0';
  }

  @override
  String get learnNormalSpeed => 'Tốc độ bình thường';

  @override
  String get learnUnableToDecodeTheSignVideoTap =>
      'Không giải mã được video ký hiệu. Hãy bấm “Thử tải lại” hoặc xem chuỗi ảnh bên dưới.';

  @override
  String get learnReload => 'Thử tải lại';

  @override
  String get learnSavedStatus => 'Trạng thái đã lưu';

  @override
  String get learnTodaySReviewDueSentenceQueue =>
      'Ôn hôm nay · Hàng đợi câu đến hạn';

  @override
  String get learnRetryThisQuestion => 'Thử lại câu này';

  @override
  String learnStatusP0(Object? p0) {
    return 'Trạng thái: $p0';
  }

  @override
  String get learnResolved => 'Đã khắc phục';

  @override
  String get learnCancelDownloadKeepForLater => 'Hủy tải · giữ để tiếp tục';

  @override
  String get learnWordSentenceReviewsPerDay => 'Lượt ôn từ/câu mỗi ngày';

  @override
  String get learn1 => '1×';

  @override
  String get learnRecognitionServiceConnectionLost =>
      'Mất kết nối dịch vụ nhận diện.';

  @override
  String get learnClearFilters => 'Xóa bộ lọc';

  @override
  String get learnAll => 'Tất cả';

  @override
  String get learnHistoryForThisWord => 'Lịch sử từ này';

  @override
  String get learnSentenceLessonsAppearOnceARealSigner =>
      'Các bài học câu chỉ xuất hiện khi đã có video người ký thật và được duyệt đầy đủ. Hãy tiếp tục học và ôn các từ trong chủ đề này trước nhé.';

  @override
  String get learnPreparingYourLearningPlan => 'Đang chuẩn bị kế hoạch học…';

  @override
  String learnP0WordsDueWithinTodaySGoal(Object? p0) {
    return 'Còn $p0 từ đến hạn trong mục tiêu hôm nay.';
  }

  @override
  String get learnNewWords => 'từ mới';

  @override
  String learnP0SignP1(Object? p0, Object? p1) {
    return '$p0 ký hiệu $p1';
  }

  @override
  String get learnShowMeaningToSelfCheck => 'Hiện nghĩa để tự kiểm tra';

  @override
  String get learnSignUnderReview => 'Ký hiệu đang ôn';

  @override
  String get learnWords => 'từ';

  @override
  String get learnThisQuizHasNoQuestionsReturnTo =>
      'Bài này chưa có câu hỏi. Hãy về chủ đề để tạo lại bài.';

  @override
  String get learnViewWordList => 'Xem danh sách từ';

  @override
  String learnIncorrectP0P1Attempts(Object? p0, Object? p1) {
    return 'Sai $p0/$p1 lượt';
  }

  @override
  String get learnChooseASelfAssessmentInTheResult =>
      'Chọn một cách tự đối chiếu trong thẻ kết quả để mở “Từ tiếp”.';

  @override
  String get learnTheRecognitionServiceEncounteredAnError =>
      'Dịch vụ nhận diện gặp lỗi.';

  @override
  String get learnFramesInSequence => 'Khung hình theo thứ tự';

  @override
  String get learnNoSampleImagesOrVideoAreAvailable =>
      'Chưa có ảnh/video mẫu để xem cho từ này.';

  @override
  String get learnFollowTheSampleOnceOrTwiceThen =>
      '• Tập làm theo 1–2 lần rồi nhấn xác nhận để sang bước thực hành camera.';

  @override
  String get learnCreateNewQuestionAttempt => 'Tạo lượt câu hỏi mới';

  @override
  String get learnNoMatchingTopicsFound => 'Chưa tìm thấy chủ đề phù hợp';

  @override
  String get learnThisWordingIsNotInTheAnswer =>
      'Cách diễn đạt này chưa có trong đáp án. Bạn có thể tự đối chiếu ý nghĩa bên dưới.';

  @override
  String get learnViewAllWords => 'Xem tất cả từ';

  @override
  String get learnRecordingYourSignCompleteTheMovementThen =>
      'Đang thu ký hiệu. Làm đủ động tác rồi hạ tay.';

  @override
  String learnTodaySProgressP0P1P2Attempts(Object? p0, Object? p1, Object? p2) {
    return 'Tiến độ hôm nay: $p0/$p1 · Còn $p2 lượt';
  }

  @override
  String get learnFormat => 'Hình thức';

  @override
  String get learnNoDownloadedTopicsYet => 'Chưa có chủ đề đã tải';

  @override
  String learnFilterPageP0P1(Object? p0, Object? p1) {
    return 'Lọc nhanh trên trang $p0/$p1...';
  }

  @override
  String get learnSomeChoicesAreNotSavedSavedReviews =>
      'Bạn có lựa chọn chưa được lưu. Bài đã lưu có thể tiếp tục khi mở lại.';

  @override
  String get learnGettingHint => 'Đang lấy gợi ý…';

  @override
  String get learnUnableToCompleteCameraPractice =>
      'Chưa thực hiện được lượt camera';

  @override
  String get learnSearchSignsInTopic => 'Tìm ký hiệu trong chủ đề...';

  @override
  String learnP0StudiedP1WordsReviewedP2Words(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return '$p0: học $p1 từ, ôn $p2 từ/câu';
  }

  @override
  String get learnLiveHandAndPoseLandmarksPreviewImages =>
      'Xem trước điểm tay và tư thế trực tiếp, không lưu hình ảnh';

  @override
  String get learnDiscardTheConflictingResult => 'Bỏ kết quả đang xung đột?';

  @override
  String get learnSyncConflictOpenRecovery => 'Có xung đột đồng bộ · Mở xử lý';

  @override
  String get learnCORRECTVIETNAMESEMEANING => 'NGHĨA ĐÚNG';

  @override
  String get learnYouReachedTodaySReviewGoal =>
      'Bạn đã đạt mục tiêu ôn hôm nay!';

  @override
  String learnTopicP0(Object? p0) {
    return 'Chủ đề #$p0';
  }

  @override
  String get learnPractiseThisWordWithTheCameraTo =>
      'Thực hành camera từ này để cập nhật tiến độ';

  @override
  String get learnReturnToTopic => 'Quay lại chủ đề';

  @override
  String learnReviewDueSentencesP0(Object? p0) {
    return 'Ôn câu đến hạn ($p0)';
  }

  @override
  String get learnINeedMoreReview => 'Tôi cần ôn thêm';

  @override
  String get learnSourceAI => 'Nguồn: AI';

  @override
  String get learnReviewSample => 'Xem lại mẫu';

  @override
  String get learnTheDownloadHasMissingOrDamagedFiles =>
      'Bản tải có tệp thiếu hoặc hỏng. Hãy tải lại chủ đề.';

  @override
  String get learnUnableToReloadTheTopicCheckYour =>
      'Chưa tải lại được chủ đề. Hãy kiểm tra kết nối mạng.';

  @override
  String get learnDownloadResumeUpdate => 'Tải / Tiếp tục / Cập nhật';

  @override
  String get learnReloadingSignVideo => 'Đang tải lại video ký hiệu...';

  @override
  String get learnSelectSignCardsBelowToBuildThe =>
      'Chọn các thẻ ký hiệu bên dưới để xếp thành câu hoàn chỉnh. Dùng nút mũi tên lên/xuống để đổi thứ tự.';

  @override
  String learnRememberedP0P1WordsP2P3(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Đã nhớ $p0/$p1 từ ($p2%)$p3';
  }

  @override
  String get learnOnlineCopyOnThisDevice =>
      'Trực tuyến · Bản tải trên thiết bị';

  @override
  String get learnFinishReview => 'Hoàn tất lượt ôn';

  @override
  String learnOptionsForWordP0(Object? p0) {
    return 'Tùy chọn từ $p0';
  }

  @override
  String get learnDuration => 'Thời lượng';

  @override
  String get learnOpenTopic => 'Mở chủ đề';

  @override
  String learnP0WordsP1LearnersEnrolled(Object? p0, Object? p1) {
    return '$p0 từ · $p1 người đã tham gia';
  }

  @override
  String learnStorageP0P1(Object? p0, Object? p1) {
    return 'Dung lượng: $p0 / $p1';
  }

  @override
  String learnNextP0SentencesDueP1P2(Object? p0, Object? p1, Object? p2) {
    return 'Bước tiếp theo: còn $p0 câu đến hạn$p1$p2.';
  }

  @override
  String get learnThisTopicNeeds4PublishedSentencesWith =>
      'Chủ đề hiện chưa đủ 4 câu đã xuất bản có nghĩa khác nhau để tạo 4 lựa chọn hợp lệ. Bạn vẫn có thể xem video người ký mẫu ở trên.';

  @override
  String get learnPreparing => 'Đang chuẩn bị…';

  @override
  String learnP0RememberedP1P2WordsP3P4(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
  ) {
    return '• $p0: đã nhớ $p1/$p2 từ ($p3%)$p4.';
  }

  @override
  String learnP0P1P2P3DayStreak(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return '$p0/$p1 $p2 · Chuỗi $p3 ngày';
  }

  @override
  String get learnCheckSequence => 'Kiểm tra thứ tự';

  @override
  String get learnBackToTodaySReview => 'Về Ôn hôm nay';

  @override
  String learnP0Images(Object? p0) {
    return '$p0 ảnh';
  }

  @override
  String get learnYouCompletedTodaySGoals =>
      'Hôm nay bạn đã hoàn thành mục tiêu!';

  @override
  String get learnSaving => 'Đang lưu…';

  @override
  String get learnRequestingCameraAccess => 'Xin quyền camera';

  @override
  String learnTodaySCombinedPlanStep1Review(Object? p0, Object? p1) {
    return 'Lộ trình gộp hôm nay: Bước 1 ôn từ ($p0) · Bước 2 ôn câu ($p1)';
  }

  @override
  String get learnQuestion => 'câu hỏi';

  @override
  String get learnLoadingSignerSVideo => 'Đang tải video người ký...';

  @override
  String get learnCameraResultsSavedOnThisDevicePending =>
      'Kết quả camera đã lưu trên máy · chờ đồng bộ';

  @override
  String learnP0Days(Object? p0) {
    return '$p0 ngày';
  }

  @override
  String get learnTurnOffCamera => 'Tắt camera';

  @override
  String get learnContinuePractice => 'Tiếp tục luyện tập';

  @override
  String get learnRefreshSentenceMistakes => 'Làm mới lỗi câu';

  @override
  String learnP0WordsLeftToFinish(Object? p0) {
    return 'Còn $p0 từ để hoàn thành';
  }

  @override
  String get learnSIGNDESCRIPTIONVIETNAMESE => 'MÔ TẢ KÝ HIỆU';

  @override
  String get learnPlayAtHalfSpeed => 'Phát chậm một nửa';

  @override
  String learnContinueWithDueSentencesP0(Object? p0) {
    return 'Ôn tiếp câu đến hạn ($p0 câu)';
  }

  @override
  String learnTodaySReviewGoalReachedP0P1(Object? p0, Object? p1) {
    return 'Ôn hôm nay: Đã đạt mục tiêu ($p0/$p1)';
  }

  @override
  String get learnStudySentences => 'Học câu';

  @override
  String learnP0NeedReview(Object? p0) {
    return '$p0 cần ôn';
  }

  @override
  String get learnUsageExampleVietnamese => 'Ví dụ sử dụng';

  @override
  String get learnChooseCorrectMeaning => 'Chọn nghĩa đúng';

  @override
  String get learnEnrolInThisTopicBeforePractising =>
      'Hãy ghi danh chủ đề trước khi luyện tập.';

  @override
  String get learnSomeQuestionsAreStillNotAnsweredCorrectly =>
      'Vẫn còn câu chưa giải đúng. Bạn có thể quay lại hoặc chủ động bỏ qua để hoàn tất.';

  @override
  String get learnOpenOfflineWordLesson => 'Mở bài từ ngoại tuyến';

  @override
  String get learnBackToWordList => 'Quay lại danh sách từ';

  @override
  String get learnMinutes => 'phút';

  @override
  String get learnThisLessonIsLockedCompleteEarlierLessons =>
      'Bài này chưa mở. Hãy hoàn thành các bài trước.';

  @override
  String get learnUnableToLoadReviewPleaseTryAgain =>
      'Chưa tải được bài ôn tập. Hãy thử lại.';

  @override
  String get learnUnavailableTheSentenceChangedOrWasArchived =>
      'Không còn khả dụng: câu đã thay đổi hoặc được lưu trữ. Hãy quay lại Sổ lỗi.';

  @override
  String learnChoiceP0(Object? p0) {
    return 'lựa chọn $p0';
  }

  @override
  String get learnRecording => 'Đang quay';

  @override
  String get learnItemsPerPage => 'Số mục mỗi trang: ';

  @override
  String get learnNotCorrectYet => 'Chưa đúng';

  @override
  String get learnUnableToFinishCheckedWordResultsAre =>
      'Chưa hoàn tất được bài. Kết quả từng từ đã kiểm tra được giữ lại.';

  @override
  String learnOpenedP0(Object? p0) {
    return 'Đã mở ($p0)';
  }

  @override
  String get learnChooseAWeeklyNumberOfWordsOr =>
      'Chọn số từ hoặc phút học mỗi tuần.';

  @override
  String get learnChooseTheVideoForThisVietnameseWord =>
      'Chọn video thể hiện từ sau';

  @override
  String get learnCheckingAnswer => 'Đang chấm đáp án…';

  @override
  String get learnWordsDue => 'Từ đến hạn';

  @override
  String get learnPendingResultsHaveSyncedWithTheServer =>
      'Đã đồng bộ xong kết quả chờ với máy chủ.';

  @override
  String get learnSaveChoicesBeforeLeaving => 'Lưu lựa chọn trước khi thoát?';

  @override
  String get learnCreatingQuestionAttempt => 'Đang tạo lượt câu hỏi…';

  @override
  String learnAskAboutP0(Object? p0) {
    return 'Hỏi về “$p0”';
  }

  @override
  String learnSignVideoForP0(Object? p0) {
    return 'Video ký hiệu $p0';
  }

  @override
  String learnP0WordsToReview(Object? p0) {
    return '$p0 từ cần ôn';
  }

  @override
  String learnDownloadedTopicsP0(Object? p0) {
    return 'Chủ đề đã tải ($p0)';
  }

  @override
  String learnP0P1FilesP2(Object? p0, Object? p1, Object? p2) {
    return '$p0/$p1 tệp · $p2';
  }

  @override
  String get learnUnableToCreateAMultipleChoiceQuestion =>
      'Chưa thể tạo câu hỏi trắc nghiệm cho câu này';

  @override
  String get learnPreviousLesson => 'Bài trước';

  @override
  String get learnLearningActivityUsesVietnamTimeUTC7 =>
      'Hoạt động học tập theo giờ Việt Nam (UTC+7).';

  @override
  String get learnNoCameraSampleIsAvailableForThis =>
      'Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.';

  @override
  String get learnKeepYourHandsAndShouldersInThe =>
      'Giữ tay, vai trong khung và xem lại mẫu chậm.';

  @override
  String get learnDetails => 'Chi tiết';

  @override
  String get learnPerformTheSignNaturallyFollowingTheSample =>
      'Hãy thực hiện ký hiệu tự nhiên theo mẫu.';

  @override
  String learnTodaySProgressReachedP0P1You(Object? p0, Object? p1) {
    return 'Tiến độ hôm nay đã đạt $p0/$p1. Bạn có thể tiếp tục ôn câu; đây là mục tiêu mềm, không phải giới hạn ngày.';
  }

  @override
  String get learnDownloadOverWiFiOnly => 'Chỉ tải qua Wi-Fi';

  @override
  String get learnCloseLessonList => 'Đóng danh sách bài';

  @override
  String get learnSearch => 'Tìm kiếm';

  @override
  String get learnNoLearningHistoryYet => 'Chưa có lịch sử học tập';

  @override
  String get learnSentenceLessonTemporarilyUnavailable =>
      'Bài học câu tạm thời chưa khả dụng';

  @override
  String get learnCameraIsOnWaitingForRecognition =>
      'Camera đã bật. Đang chờ dịch vụ nhận diện...';

  @override
  String get learnPractiseSentenceAgain => 'Luyện lại câu';

  @override
  String get learnNotEnoughDataToScore => 'Chưa đủ dữ liệu để chấm.';

  @override
  String learnP0ToReview(Object? p0) {
    return '$p0 ôn tập';
  }

  @override
  String learnYouEnteredP0(Object? p0) {
    return 'Bạn nhập: $p0';
  }

  @override
  String get learnYouUsedAHintThisWordWill =>
      'Bạn đã dùng gợi ý. Từ này sẽ được ôn lại để củng cố.';

  @override
  String get learnResultsSavedOnThisDevicePendingSync =>
      'Kết quả đã lưu trên máy · chờ đồng bộ';

  @override
  String get learnInstructionsVietnamese => 'Hướng dẫn';

  @override
  String get learnUnableToRefreshContentShowingTheLoaded =>
      'Chưa làm mới được nội dung. Đang hiển thị danh sách đã tải.';

  @override
  String get learnUnableToSaveReviewPleaseTryAgain =>
      'Chưa lưu được bài. Hãy thử lại.';

  @override
  String get learnWordsAndSentencesShareTheDailyGoal =>
      'Từ và câu dùng chung mục tiêu ngày. Xong lượt ôn từ, bạn có thể chuyển thẳng sang ôn câu hoặc về hàng đợi mới nhất.';

  @override
  String get learnReviewBrieflyToStrengthenYourSignsAnd =>
      'Ôn nhanh để củng cố ký hiệu và cập nhật lịch nhắc.';

  @override
  String get learnUnableToLoadHistoryPleaseTryAgain =>
      'Chưa tải được lịch sử. Hãy thử lại.';

  @override
  String get learnTheDownloadIsNotReadyOrHas =>
      'Bản tải chưa sẵn sàng hoặc có tệp hỏng. Hãy tải lại chủ đề.';

  @override
  String get learnAssessedBySignRecognition =>
      'Đánh giá bằng nhận diện ký hiệu';

  @override
  String get learnBeginner => 'Cơ bản';

  @override
  String learnEstimatedP0P1WordsActualSizeDepends(Object? p0, Object? p1) {
    return 'Ước tính $p0 · $p1 từ. Dung lượng thực tùy video.';
  }

  @override
  String get learnPlaceTheCameraAtEyeLevelSo =>
      'Đặt camera ngang mắt để thấy rõ mặt.';

  @override
  String get learnOpenSentenceList => 'Mở danh sách câu';

  @override
  String get learnOnlyServerScoredAnswersFromTheLast =>
      'Chỉ gồm đáp án do máy chủ chấm trong 7 ngày gần nhất. Các lượt cũ tự hết hạn; đây không phải lịch sử đầy đủ.';

  @override
  String get learnTheMotionWasTooShortCompleteThe =>
      'Chuyển động quá ngắn - làm đủ động tác; thử Tùy chỉnh thời gian dài hơn.';

  @override
  String get learnNoTopicDataYet => 'Chưa có dữ liệu chủ đề';

  @override
  String learnWordP0P1(Object? p0, Object? p1) {
    return 'Từ $p0 / $p1';
  }

  @override
  String get learnSaveFinish => 'Lưu & hoàn tất';

  @override
  String get learnOpenOfflineLearning => 'Mở học ngoại tuyến';

  @override
  String learnReviewDueSentencesP0Sentences(Object? p0) {
    return 'Ôn câu đến hạn ($p0 câu)';
  }

  @override
  String get learnUnableToOpenSettingsOpenYourDevice =>
      'Chưa mở được Cài đặt. Hãy mở Cài đặt của thiết bị.';

  @override
  String learnYouCompletedABatchOfP0Sentences(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Bạn đã hoàn tất đợt ôn gồm $p0 câu$p1$p2';
  }

  @override
  String learnReachP0ToUnlockTheNextLesson(Object? p0) {
    return 'Đạt từ $p0% để mở bài tiếp theo';
  }

  @override
  String get learnContinueLearning => 'Tiếp tục học';

  @override
  String get learnPracticeResultsSaved => 'Đã lưu kết quả luyện tập.';

  @override
  String get learnLearningHistory => 'Lịch sử học tập';

  @override
  String get learnRequestingCameraAccessTheMicrophoneIsNot =>
      'Đang xin quyền camera. Không sử dụng micro.';

  @override
  String get learnThePracticeSessionExpiredOrIsUnavailable =>
      'Phiên luyện tập đã hết hạn hoặc không còn khả dụng. Hãy tạo phiên mới.';

  @override
  String get learnClose => 'Đóng';

  @override
  String get learnRecallMeaning => 'Tự nhớ nghĩa';

  @override
  String learnReachedP0Words(Object? p0) {
    return 'Đã đạt mốc $p0 từ';
  }

  @override
  String get learnRetryCreatingQuestion => 'Thử tạo lại câu hỏi';

  @override
  String learnP0PassAtP1(Object? p0, Object? p1) {
    return '$p0Đạt từ $p1%';
  }

  @override
  String get learnReloading => 'Đang tải lại...';

  @override
  String get learnFiveMinuteReviewSuggestions => 'Gợi ý ôn trong 5 phút';

  @override
  String get learnExploreSigns => 'Khám phá ký hiệu';

  @override
  String get learnHideImageSequence => 'Thu gọn chuỗi ảnh';

  @override
  String learnP0Suggestions(Object? p0) {
    return '$p0 gợi ý';
  }

  @override
  String get learnUnsyncedResultsRemainOnThisDevice =>
      'Kết quả chưa đồng bộ vẫn được giữ trên máy.';

  @override
  String get learnNoMatchingSignsFound => 'Không tìm thấy ký hiệu phù hợp';

  @override
  String learnP0P1(Object? p0, Object? p1) {
    return '$p0$p1';
  }

  @override
  String get learnStudied => 'Đã học';

  @override
  String get learnNotAssessed => 'Chưa đánh giá';

  @override
  String get learnCameraPassed => 'Đã đạt camera';

  @override
  String get learnStep12WatchVideo => 'Bước 1/2 · Xem video';

  @override
  String learnYouStudiedForP0DaysInA(Object? p0) {
    return 'Bạn đã học liên tiếp $p0 ngày. Mỗi lần học đều là một bước tiến!';
  }

  @override
  String learnP0P1RememberedP2(Object? p0, Object? p1, Object? p2) {
    return '$p0/$p1 đã nhớ · $p2%';
  }

  @override
  String get learnStudyAndReviewActivity => 'Hoạt động học và ôn';

  @override
  String get learnNoResultsFound => 'Chưa tìm thấy kết quả';

  @override
  String get learnUpdated => 'Đã cập nhật';

  @override
  String get learnCreateWordsAddSignPhotosAndExample =>
      'Tự tạo từ, thêm ảnh ký hiệu và câu ví dụ. Danh sách được lưu riêng theo tài khoản.';

  @override
  String get learnViewAllHistory => 'Xem tất cả lịch sử';

  @override
  String get learnLocalTemporaryResultsNoLongerMatchThe =>
      'Kết quả tạm trên máy không còn khớp với dữ liệu máy chủ.';

  @override
  String get learnTheStartOrEndWasMissingReview =>
      'Thiếu nhịp đầu hoặc cuối - xem lại mẫu và thử Tùy chỉnh thời gian dài hơn.';

  @override
  String get learnUnableToStartTopicPleaseTryAgain =>
      'Chưa bắt đầu được chủ đề. Hãy thử lại.';

  @override
  String get learnKeep => 'Giữ lại';

  @override
  String get learnRetryConnection => 'Thử lại kết nối';

  @override
  String learnLessonsP0P1(Object? p0, Object? p1) {
    return 'Bài $p0 – $p1';
  }

  @override
  String get learnReturnToUnansweredQuestions => 'Quay lại câu chưa giải';

  @override
  String get learnPreviousQuestion => 'Câu trước';

  @override
  String get learnReportScoringIssue => 'Báo chấm sai';

  @override
  String learnTopicSentencesUnderstoodP0OfP1Unlocked(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Câu của chủ đề: $p0 trên $p1 câu đã hiểu, đã mở khóa $p2 trên $p3 câu';
  }

  @override
  String get learnPractiseWordsToUnlock => 'Luyện từ để mở khóa';

  @override
  String get learnSampleSimilarity => 'Mức giống mẫu';

  @override
  String get learnYourTopics => 'Chủ đề của bạn';

  @override
  String get learnUnableToChangePlaybackSpeedYouCan =>
      'Thiết bị chưa đổi được tốc độ. Bạn vẫn có thể xem ở tốc độ hiện tại.';

  @override
  String get learnTipsToRememberThisSign => 'Mẹo nhớ ký hiệu này';

  @override
  String get learnCorrectOnFirstAttempt => 'Đúng ngay lần đầu';

  @override
  String get learnShowLess => 'Thu gọn';

  @override
  String get learnIntermediate => 'Trung cấp';

  @override
  String get learnLoadingImage => 'Đang tải ảnh';

  @override
  String get learnNotStudied => 'Chưa học';

  @override
  String get learnExpandLearningTips => 'Mở mẹo học';

  @override
  String get learnSentenceStudyComplete => 'Hoàn thành phần học câu!';

  @override
  String learnCorrectP0P1Questions(Object? p0, Object? p1) {
    return 'Đúng $p0/$p1 câu';
  }

  @override
  String learnTodaySPlanReviewP0DueSentences(Object? p0) {
    return 'Lộ trình hôm nay: Ôn $p0 câu đến hạn';
  }

  @override
  String learnP0LearnersEnrolled(Object? p0) {
    return '$p0 người đã tham gia';
  }

  @override
  String get learnReviewTheSampleVideoSlowlyThenTry =>
      'Hãy xem lại video mẫu ở tốc độ chậm rồi thử lại.';

  @override
  String get learnUnknown => 'chưa xác định';

  @override
  String get learnNoWordsToReviewReturnToThe =>
      'Chưa có từ để ôn. Hãy về chủ đề để thử lại.';

  @override
  String get learnContinueFromHere => 'Tiếp tục từ đây';

  @override
  String get learnTopicNotFound => 'Không tìm thấy chủ đề';

  @override
  String learnVersionP0(Object? p0) {
    return 'Phiên bản $p0';
  }

  @override
  String get learnThisSentenceLessonIsLocked => 'Chưa mở khóa bài học câu này';

  @override
  String learnP0P1WordsQualifiedInThisSession(Object? p0, Object? p1) {
    return '$p0 / $p1 từ đạt điều kiện trong phiên';
  }

  @override
  String get learnYourPersonalWordCollection => 'Bộ từ mang dấu ấn của bạn';

  @override
  String get learnViewSample => 'Xem mẫu';

  @override
  String learnNotMatchedAIRecognizedP0(Object? p0) {
    return 'Chưa khớp: AI nhận diện “$p0”';
  }

  @override
  String get learnMatchTheFullRangeOfMotionIn =>
      'Thể hiện rõ biên độ chuyển động như mẫu.';

  @override
  String get learnPractiseMoreSentences => 'Luyện thêm câu';

  @override
  String get learnQuestionSignVideo => 'Video ký hiệu câu hỏi';

  @override
  String get learnDailyGoals => 'Mục tiêu mỗi ngày';

  @override
  String get learnIndependentRecall => 'Tự nhớ';

  @override
  String get learnEnter28Seconds => 'Nhập 2–8 giây';

  @override
  String get learnSendQuestion => 'Gửi câu hỏi';

  @override
  String get learnReloadCameraPolicy => 'Tải lại chính sách camera';

  @override
  String get learnYouCanRetryWithoutLimitTheQuiz =>
      'Có thể thử lại không giới hạn. Quiz chỉ ghi nhớ khi đúng lần đầu.';

  @override
  String get learnScoredReviewIsAvailableWhenOnlineWords =>
      'Ôn tập tính điểm sau khi có mạng. Từ cần ôn vẫn giữ quy tắc quiz trên máy chủ. Luyện câu và Ôn tập hôm nay (Today) chỉ thực hiện khi có mạng.';

  @override
  String get learnTopicSentences => 'Câu của chủ đề';

  @override
  String get learnTheScoreAssessesRecallOfSignMeanings =>
      'Điểm đánh giá ghi nhớ nghĩa ký hiệu, chưa đánh giá động tác thực hành.';

  @override
  String get learnViewed => 'Đã xem';

  @override
  String get learnLearningTipsNotesVietnamese => 'Mẹo học & ghi chú';

  @override
  String learnPassThresholdP0(Object? p0) {
    return 'Mốc đạt $p0%';
  }

  @override
  String get learnOfflineUsingDownloadedCopy => 'Ngoại tuyến · Dùng bản đã tải';

  @override
  String get learnMatchedOnLatestAttempt => 'Đã khớp gần nhất';

  @override
  String get learnWritingFeedback => 'Đang viết nhận xét';

  @override
  String get learnOfflineTemporaryResultsPendingServerConfirmation =>
      'Ngoại tuyến · Kết quả tạm lưu, chờ máy chủ xác nhận';

  @override
  String get learnLoadingSampleVideo => 'Đang tải video mẫu…';

  @override
  String get learnViewEachLessonThenPractiseWithVideos =>
      'Xem từng bài, sau đó luyện tập với video và nghĩa của từ.';

  @override
  String get learnCameraPracticePassed => 'Đạt thực hành camera.';

  @override
  String get learnHowDoesYourAnswerCompare => 'Bạn tự đối chiếu thế nào?';

  @override
  String get learnUnableToScoreThisAttempt => 'Chưa chấm được lượt này';

  @override
  String learnYouChoseVietnameseP0(Object? p0) {
    return 'Bạn chọn: $p0';
  }

  @override
  String get learnSentencesInThisBatch => 'Số câu đợt này';

  @override
  String get learnPractiseWithCamera => 'Thực hành bằng camera';

  @override
  String get learnYourListIsEmpty => 'Danh sách của bạn đang trống';

  @override
  String get learnOpenRecognitionCamera => 'Mở camera nhận diện';

  @override
  String learnReloadVideoP0(Object? p0) {
    return 'Thử tải lại video $p0';
  }

  @override
  String get learnTheServerAlreadyRecordedThisResultFrom =>
      'Kết quả này đã được máy chủ ghi nhận từ lần gửi trước (không tính lặp lại).';

  @override
  String learnTopicNotStartedP0Signs(Object? p0) {
    return 'Chưa bắt đầu chủ đề, $p0 ký hiệu';
  }

  @override
  String learnCheckedP0P1(Object? p0, Object? p1) {
    return 'Đã đối chiếu $p0/$p1';
  }

  @override
  String get learnChooseTheCorrectVietnameseMeaningOfThe =>
      'Chọn nghĩa đúng của câu bạn vừa xem';

  @override
  String get learnYourAccountSessionChangedReopenThisFrom =>
      'Phiên tài khoản đã thay đổi. Vui lòng mở lại từ tài khoản hiện tại.';

  @override
  String get learnThisAttemptMayNotAccuratelyReflectYour =>
      'Lượt này chưa phản ánh chính xác động tác của bạn.';

  @override
  String learnScoreReachedP0ImproveFrameQuality(Object? p0) {
    return 'Điểm đạt $p0%, cần tăng chất lượng khung hình';
  }

  @override
  String get learnThisReviewUsesAnEarlierVersionReturn =>
      'Đây là lượt ôn của phiên bản trước. Về chủ đề để bắt đầu bài tự nhớ nghĩa mới.';

  @override
  String get learnCloseSelfPractice => 'Đóng tự thực hành';

  @override
  String get learnAnswerTheQuizToUnlockCameraContent =>
      'Hãy trả lời quiz để mở nội dung camera.';

  @override
  String get learnPrivateCards => 'Thẻ riêng';

  @override
  String get learnUnableToLoadTheReviewSchedulePlease =>
      'Chưa tải được lịch ôn. Hãy thử lại.';

  @override
  String get learnHowDoesWordReinforcementWork =>
      'Mục củng cố hoạt động thế nào?';

  @override
  String get learnBackToTopic => 'Về chủ đề';

  @override
  String get learnTheRecognitionServiceDisconnected =>
      'Dịch vụ nhận diện đã ngắt kết nối.';

  @override
  String get learnTurnOnTheCameraAndWaitFor =>
      'Bật camera và chờ AI nhận diện ký hiệu trước khi lưu.';

  @override
  String get learnLoadingSignVideo => 'Đang tải video ký hiệu';

  @override
  String learnP0Attempts(Object? p0) {
    return '$p0 lượt';
  }

  @override
  String get learnNoMatchingSubtopicsFound =>
      'Không tìm thấy chủ đề con phù hợp';

  @override
  String learnNextTopicP0(Object? p0) {
    return 'Chủ đề tiếp: $p0';
  }

  @override
  String get learnSkipRemainingQuestionsAndFinish =>
      'Bỏ qua câu còn lại và hoàn tất';

  @override
  String get learnTheSampleDidNotMatchYetYou =>
      'Chưa khớp mẫu. Bạn có thể thử lại.';

  @override
  String get learnNoWordsInYourMistakesNotebookYet =>
      'Chưa có từ nào trong sổ lỗi.';

  @override
  String learnOfflineP0DownloadedTopics(Object? p0) {
    return 'Đang ngoại tuyến · $p0 chủ đề đã tải';
  }

  @override
  String get learnNextSentence => 'Câu tiếp theo';

  @override
  String get learnSkipThisQuestion => 'Bỏ qua câu này';

  @override
  String get learnWatchTheSampleThenSignWithThe =>
      'Xem mẫu rồi mở camera và thực hiện ký hiệu. Khi AI hiện kết quả nhận diện, bạn có thể dừng camera và lưu. Video mẫu không phải kết quả camera.';

  @override
  String get learnPause05Sample => 'Tạm dừng mẫu 0,5×';

  @override
  String get learnUpdateReviewSchedule => 'Cập nhật lịch ôn';

  @override
  String learnAllP0(Object? p0) {
    return 'Tất cả ($p0)';
  }

  @override
  String learnP0P1P2(Object? p0, Object? p1, Object? p2) {
    return '$p0. $p1$p2';
  }

  @override
  String get learnSourceDictionary => 'Nguồn: từ điển';

  @override
  String get learnSyncWhenOnline => 'Đồng bộ khi có mạng';

  @override
  String learnSentenceLessonProgressUnderstoodP0OfP1(Object? p0, Object? p1) {
    return 'Tiến độ bài học câu: đã hiểu $p0 trên $p1 câu';
  }

  @override
  String get learnBasicReviewSuggestions => 'Gợi ý ôn tập cơ bản';

  @override
  String get learnUnableToLoadSentenceMistakesPleaseTry =>
      'Chưa tải được lỗi câu. Hãy thử lại.';

  @override
  String get learnRetryWithCamera => 'Thử lại bằng camera';

  @override
  String get learnYourAccountChangedReopenTheLesson =>
      'Tài khoản đã thay đổi. Hãy mở lại bài học.';

  @override
  String get learnRetryWithANewAttempt => 'Thử lại với lượt mới';

  @override
  String learnSignImageForP0(Object? p0) {
    return 'Ảnh ký hiệu $p0';
  }

  @override
  String get learnLoading => 'Đang tải...';

  @override
  String learnSentenceListP0P1Understood(Object? p0, Object? p1) {
    return 'Danh sách câu ($p0/$p1 đã hiểu)';
  }

  @override
  String learnStepP0(Object? p0) {
    return 'Bước $p0';
  }

  @override
  String learnP0P1OutOfP2P3(Object? p0, Object? p1, Object? p2, Object? p3) {
    return '$p0 $p1 trên $p2 $p3';
  }

  @override
  String get learnHowCanIRememberItIn30 =>
      'Ghi nhớ trong 30 giây bằng cách nào?';

  @override
  String learnOfflineLearningP0DownloadedTopics(Object? p0) {
    return 'Học ngoại tuyến · $p0 chủ đề đã tải';
  }

  @override
  String get learnLetSCompare => 'Cùng đối chiếu';

  @override
  String get learnRetrySync => 'Thử đồng bộ lại';

  @override
  String get learnRecallResultsSavedYouCanReviewEach =>
      'Kết quả ghi nhớ được lưu. Bạn có thể xem lại từng từ và luyện thêm bất cứ lúc nào.';

  @override
  String get learnViewProgress => 'Nhìn lại tiến độ';

  @override
  String get learnChooseAnotherFilterToKeepLearningOr =>
      'Chọn bộ lọc khác để tiếp tục học hoặc ôn tập.';

  @override
  String get learnNoSentenceLessonsRemainDueInThe =>
      'Không còn bài học câu nào đến hạn trong hàng đợi. Quay về Ôn hôm nay để xem tiến độ ngày.';

  @override
  String get learnLockedRememberAtLeast80OfComponent =>
      'Chưa mở khóa · Ghi nhớ ít nhất 80% số từ thành phần trong chủ đề để mở bài học câu.';

  @override
  String get learnLatestAttemptDidNotMatch => 'Lần gần nhất: chưa khớp';

  @override
  String get learnPractiseThisSentenceAgain => 'Luyện lại câu này';

  @override
  String get learnStudyReviewOffline => 'Học / Ôn ngoại tuyến';

  @override
  String get learnPreparingTheSampleAndOnDeviceProcessor =>
      'Đang chuẩn bị mẫu và bộ xử lý trên máy…';

  @override
  String get learnViewSampleVideoOrImages => 'Xem video hoặc ảnh mẫu';

  @override
  String get learnReloadMistakes => 'Tải lại sổ lỗi';

  @override
  String get learnViewSign => 'Xem ký hiệu';

  @override
  String get learnRealSignerSVideo => 'Video người ký thật';

  @override
  String get learnStep22CameraPractice => 'Bước 2/2 · Thực hành camera';

  @override
  String learnYouAnsweredP0P1QuestionsAfterSubmitting(Object? p0, Object? p1) {
    return 'Bạn đã chọn $p0/$p1 câu. Sau khi nộp, bạn có thể xem đáp án và gợi ý ôn tập.';
  }

  @override
  String get learnStartReview => 'Bắt đầu ôn';

  @override
  String get learnReviewSentences => 'Ôn câu';

  @override
  String get learnTheSampleIsNotUsableYetReload =>
      'Mẫu chưa đủ điều kiện. Hãy tải lại bài học.';

  @override
  String get learnUnableToDeleteTheWordPleaseTry =>
      'Chưa xóa được từ. Hãy thử lại.';

  @override
  String get learnTheTopicOrWordIsNoLonger =>
      'Chủ đề hoặc mục từ không còn khả dụng như bản tải cũ.';

  @override
  String get learnClearedTheEntireSequenceToStartAgain =>
      'Đã xóa toàn bộ thứ tự để xếp lại.';

  @override
  String get learnReviewed => 'Đã ôn';

  @override
  String get learnLearnMoreWordsToUnlockRemainingSentences =>
      'Học thêm từ để mở khóa câu còn lại';

  @override
  String get learnYourDeviceIsProcessingFramesSlowlyThis =>
      'Thiết bị đang xử lý khung hình chậm. Lượt này chưa phản ánh chính xác động tác của bạn.';

  @override
  String get learnANetworkErrorPreventedLoadingTheVideo =>
      'Không tải được video do lỗi kết nối mạng. Hãy kiểm tra mạng rồi bấm “Thử tải lại”.';

  @override
  String get learnStep1WordReviewDuration => 'Bước 1 · Thời lượng ôn từ';

  @override
  String get learnLocked => 'Chưa mở khóa';

  @override
  String get learnWatchARealSignerAndChooseThe =>
      'Xem video người ký thật và chọn nghĩa đúng của câu.';

  @override
  String learnP0Words10WordsPage(Object? p0) {
    return '$p0 từ · 10 từ/trang';
  }

  @override
  String get learnRecognitionDidNotMatchTheTargetWord =>
      'Nhận diện chưa khớp từ mục tiêu';

  @override
  String get learnDataBasedSuggestions => 'Gợi ý theo dữ liệu';

  @override
  String get learnNoHandsDetectedKeepYourFullHands =>
      'Chưa thấy tay. Đưa trọn tay và mặt vào khung hình.';

  @override
  String learnAttemptedP05Times(Object? p0) {
    return 'Đã thử $p0 / 5 lần';
  }

  @override
  String get learnCloseAssistant => 'Đóng trợ lý';

  @override
  String get learnStart => 'Bắt đầu';

  @override
  String get learnPreviousStep => 'Bước trước';

  @override
  String get learnContinueYourLessonsAndReviewOnTime =>
      'Tiếp tục bài học và ôn tập đúng lúc.';

  @override
  String get learnWordsActuallyRecordedOnThisDayIn =>
      'Danh sách từ thực tế đã ghi nhận trong ngày, theo giờ Việt Nam.';

  @override
  String get learnOnlyDownloadedWordCardsAreSupportedOffline =>
      'Chỉ hỗ trợ thẻ từ đã tải khi ngoại tuyến. Ôn tập hôm nay (Today), luyện câu và chấm điểm chính thức cần có mạng để máy chủ xác nhận.';

  @override
  String get learnResolveConflicts => 'Xử lý xung đột';

  @override
  String get learnClearTheSearchOrSelectAllGroups =>
      'Thử xóa từ khóa hoặc chuyển về bộ lọc Tất cả nhóm.';

  @override
  String learnYouRememberedP0WordsAndNoneAre(Object? p0) {
    return 'Bạn đã nhớ $p0 từ và hôm nay chưa có từ nào đến lịch ôn lại. Các từ đã nhớ sẽ tự động quay lại đây sau vài ngày (3 → 7 → 14 → 30 ngày) theo lịch lặp lại ngắt quãng.';
  }

  @override
  String get learnHint => 'Gợi ý';

  @override
  String get learnTodaySGoals => 'Mục tiêu hôm nay';

  @override
  String get learnUnavailable => 'Không còn khả dụng';

  @override
  String learnDetectedP0HandsCompleteTheSignP1(Object? p0, Object? p1) {
    return 'Đã thấy $p0 tay. Làm trọn ký hiệu “$p1”, rồi hạ tay để kết thúc động tác.';
  }

  @override
  String get learnTemporaryLearningResult => 'Kết quả học tạm';

  @override
  String get learnViewAllSubtopics => 'Xem tất cả chủ đề con';

  @override
  String learnNotStudiedP0(Object? p0) {
    return 'Chưa học ($p0)';
  }

  @override
  String learnUsingYourPreviousFormatP0YourNew(Object? p0) {
    return 'Đang dùng hình thức bạn đã chọn trước đó ($p0). Lựa chọn mới sẽ được nhớ cho lần ôn sau.';
  }

  @override
  String learnPlayVideoP0(Object? p0) {
    return 'Phát video $p0';
  }

  @override
  String get learnNewWordsCountWhenProgressIsFirst =>
      'Từ mới là lần đầu ghi nhận tiến độ của từ. Mục tiêu ôn cộng từ trong quiz chọn video/nhớ lại/camera đã được máy chủ ghi nhận và câu trong chế độ ôn đã được chấm, mỗi từ hoặc câu tính một lần trong ngày, kể cả trả lời sai. Ôn câu là mục tiêu mềm; có thể ôn tiếp sau khi đạt. Chi tiết từng ngày chỉ liệt kê từ.';

  @override
  String get learnTapCreateNewWordToAddYour =>
      'Bấm Tạo từ mới để thêm thẻ học đầu tiên.';

  @override
  String get learnPendingSyncDataNoLongerMatchesThis =>
      'Dữ liệu chờ đồng bộ không còn phù hợp với phiên học hiện tại.';

  @override
  String get learnStartANewReview => 'Bắt đầu lượt ôn mới';

  @override
  String learnMovedP0ToPositionP1(Object? p0, Object? p1) {
    return 'Đã chuyển “$p0” lên vị trí $p1.';
  }

  @override
  String get learnNoTopicsYet => 'Chưa có chủ đề';

  @override
  String get learnUnableToLoadCameraPolicyCheckYour =>
      'Chưa tải được chính sách camera. Hãy kiểm tra mạng và thử lại.';

  @override
  String get learnAdvice => 'Lời khuyên';

  @override
  String get learnUse05PlaybackToObserveHand =>
      '• Chuyển tốc độ 0,5× trong trình phát để quan sát rõ hình dạng bàn tay, hướng di chuyển và nét mặt.';

  @override
  String learnP0SubtopicsP1Groups(Object? p0, Object? p1) {
    return '$p0 chủ đề nhỏ · $p1 nhóm';
  }

  @override
  String get learnYourGoals => 'Mục tiêu của bạn';

  @override
  String get learnWordsUsingHintsOrSelfAssessmentStay =>
      'Từ có gợi ý hoặc tự đối chiếu vẫn ở Cần ôn. Phần này ghi nhận hiểu nghĩa, không chấm động tác.';

  @override
  String get learnLatestAttemptMatched => 'Lần gần nhất: đã khớp';

  @override
  String get learnOpenCameraToCheckYourMovements => 'Mở camera để soi động tác';

  @override
  String get learnSkipOptionalCamera => 'Bỏ qua camera tùy chọn';

  @override
  String get learn1OpenAStudiedTopicSelectNeeds =>
      '1. Vào chủ đề đã học, chọn bộ lọc Cần ôn → Bắt đầu quiz ôn tập. Nếu chưa có từ ôn, chọn Cần ôn ở từ đang học cần luyện.\n2. Làm ký hiệu bằng camera, ghi nhận kết quả từng từ rồi nộp quiz.\n3. Các từ chưa khớp được xếp theo số lượt cần luyện trong 30 ngày.\nNếu lần gần nhất đã khớp, từ vẫn có thể còn trong danh sách do các lượt chưa khớp trước đó. Xem lại mẫu hoặc mở chủ đề để luyện tiếp.';

  @override
  String get learnSearchMyWords => 'Tìm trong từ của tôi...';

  @override
  String get learnUnableToPreparePracticeCheckYourConnection =>
      'Chưa chuẩn bị được bài luyện tập. Hãy kiểm tra mạng và thử lại.';

  @override
  String get learnStatisticsGoals => 'Thống kê & mục tiêu';

  @override
  String learnTopicGroupProgressP0RememberedP1Of(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Tiến độ nhóm chủ đề $p0: $p1 trên $p2 từ đã nhớ, $p3 phần trăm';
  }

  @override
  String learnTopicProgressRememberedP0OfP1Words(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Tiến độ chủ đề: $p0 trên $p1 từ đã nhớ, $p2 phần trăm';
  }

  @override
  String learnPractiseTheP0WordsShownOnThis(Object? p0) {
    return 'Luyện $p0 từ đang hiển thị trên trang này.';
  }

  @override
  String get learnChooseReviewSession => 'Chọn lượt ôn';

  @override
  String get learnWeeklyGoalSaved => 'Đã lưu mục tiêu tuần.';

  @override
  String learnLastSyncedP0(Object? p0) {
    return 'Đồng bộ gần nhất: $p0';
  }

  @override
  String get learnGetAShortPlanFocusedOnWords =>
      'Nhận kế hoạch ngắn, tập trung vào những từ bạn chưa tự nhớ.';

  @override
  String learnMovementSequenceImageP0P1(Object? p0, Object? p1) {
    return 'Thứ tự động tác · Ảnh $p0/$p1';
  }

  @override
  String learnSentenceReviewP0P1(Object? p0, Object? p1) {
    return 'Ôn câu: $p0 · $p1';
  }

  @override
  String learnP0SignsLearnWithoutACamera(Object? p0) {
    return '$p0 ký hiệu · Học không cần camera';
  }

  @override
  String get learnDelete => 'Xóa';

  @override
  String get learnTapToWatchSignVideo => 'Chạm để xem video ký hiệu';

  @override
  String get learnPractiseTheseWords => 'Luyện các từ này';

  @override
  String get learnWhatDoesThisSignMean => 'Ký hiệu này có nghĩa là gì?';

  @override
  String learnP0OfYourWords10WordsPage(Object? p0) {
    return '$p0 từ của bạn · 10 từ/trang';
  }

  @override
  String learnNoWordsP0OnThisDay(Object? p0) {
    return 'Chưa có từ $p0 trong ngày này';
  }

  @override
  String get learnUnableToReadDownloadsReopenTheApp =>
      'Chưa đọc được bản tải xuống. Hãy mở lại ứng dụng.';

  @override
  String get learnStopCamera => 'Dừng camera';

  @override
  String get learnLearning => 'Đang học';

  @override
  String get learnAIAssistedFeedback => 'Nhận xét có AI hỗ trợ';

  @override
  String get learnPauseVideo => 'Tạm dừng video';

  @override
  String learnP010Points(Object? p0) {
    return '$p0 / 10 điểm';
  }

  @override
  String learnRememberAtLeastP0P1ComponentWords(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Cần ghi nhớ ít nhất $p0/$p1 từ thành phần (≥ 80%) để mở khóa $p2.';
  }

  @override
  String learnP0WordsMovedToRemembered(Object? p0) {
    return '$p0 từ chuyển sang Đã nhớ.';
  }

  @override
  String get learnSavedTopic => 'Chủ đề đã lưu';

  @override
  String get learnUnableToConnectToTheServerYour =>
      'Chưa kết nối được máy chủ. Bài luyện tập được giữ để bạn thử lại.';

  @override
  String learnYouHaveP0WordsDueForReview(Object? p0) {
    return 'Bạn có $p0 từ đến hạn ôn tập';
  }

  @override
  String get learnSkipSentences => 'Bỏ qua phần câu';

  @override
  String get learnPrevious => 'Trước';

  @override
  String get learnTryAShorterKeywordOrAnotherTopic =>
      'Thử từ khóa ngắn hơn hoặc tìm tên chủ đề khác.';

  @override
  String get learnStudy => 'Học';

  @override
  String get learnQuestionAboutThisWord => 'Câu hỏi về từ đang học';

  @override
  String get learnRecordingDuration => 'Thời lượng ghi hình';

  @override
  String get learnCustom => 'Tùy chỉnh';

  @override
  String learnP0WordsDueSentenceCountUnavailable(Object? p0) {
    return '$p0 từ đến hạn · Chưa cập nhật được số câu';
  }

  @override
  String get learnDeleteWord => 'Xóa từ';

  @override
  String get learnSentenceReviewBatchComplete => 'Hoàn tất đợt ôn câu!';

  @override
  String get learnWhenIsThisWordUsed => 'Từ này dùng khi nào?';

  @override
  String learnMoveP0Earlier(Object? p0) {
    return 'Di chuyển “$p0” lên trước';
  }

  @override
  String learnSignForQuestionP0(Object? p0) {
    return 'Ký hiệu câu $p0';
  }

  @override
  String learnLastRecordedAtP0(Object? p0) {
    return 'Ghi nhận gần nhất lúc $p0';
  }

  @override
  String learnP0WordsAndSentencesDueAboutP1(Object? p0, Object? p1) {
    return '$p0 từ và câu đến hạn · Khoảng $p1 phút';
  }

  @override
  String get learnFourDistinctVideosAndAnswersAreNeeded =>
      'Chưa đủ bốn video và đáp án khác nhau để luyện tập.';

  @override
  String get learnProgressHasBeenReset => 'Tiến độ đã được đặt lại.';

  @override
  String get learnLoadingReviewSchedule => 'Đang tải lịch ôn';

  @override
  String learnViewImageP0(Object? p0) {
    return 'Xem ảnh $p0';
  }

  @override
  String learnContinueLearningP0(Object? p0) {
    return 'Học tiếp: $p0';
  }

  @override
  String get learnYourAnswerMatchesTheWordOrA =>
      'Nghĩa bạn nhập khớp từ hoặc tên gọi trong từ điển.';

  @override
  String get learnContinueLesson => 'Tiếp tục bài học';

  @override
  String get learnSync => 'đồng bộ';

  @override
  String get learnDictionary => 'Từ điển';

  @override
  String get learnSentencesUnderstood => 'Câu đã hiểu';

  @override
  String get learnViewFeedbackAndAShortReviewPlan =>
      'Xem nhận xét và kế hoạch ôn ngắn dựa trên bài vừa làm.';

  @override
  String get learnCompareYourMovementsWithTheSampleThis =>
      'So sánh động tác của bạn với mẫu. Phần này không chấm điểm và không ghi hình.';

  @override
  String get learnUnableToLoadContentPleaseTryAgain =>
      'Chưa tải được nội dung. Hãy thử lại.';

  @override
  String get learnStudyPractise => 'Học & luyện tập';

  @override
  String learnSampleSimilarityP0OutOf100Pass(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Mức giống mẫu $p0 trên 100, mốc đạt $p1 phần trăm. $p2.';
  }

  @override
  String learnReviewP0DueSentencesNow(Object? p0) {
    return 'Ôn ngay $p0 câu đến hạn';
  }

  @override
  String get learnNoSentenceMistakesInTheLast7 =>
      'Chưa có lỗi câu trong 7 ngày gần nhất.';

  @override
  String get learnResultsSavedReturnToTodaySReview =>
      'Kết quả đã được lưu. Quay về Ôn hôm nay để xem hàng đợi mới nhất.';

  @override
  String get learnNoTopicsInThisSectionYet => 'Chưa có chủ đề trong mục này';

  @override
  String learnShowP0MoreSubtopics(Object? p0) {
    return 'Xem thêm $p0 chủ đề con';
  }

  @override
  String get learnRetryReviewSchedule => 'Thử lại lịch ôn';

  @override
  String get learnStudyGoalComplete => 'Hoàn thành mục tiêu học';

  @override
  String get learnNotCorrectAfter5AttemptsYouCan =>
      'Chưa đúng sau 5 lần thử. Bạn có thể chuyển sang câu khác.';

  @override
  String get learnSyncing => 'Đang đồng bộ…';

  @override
  String learnLastIncorrectAttemptP0(Object? p0) {
    return 'Lần sai gần nhất: $p0';
  }

  @override
  String learnAddedP0AtPositionP1(Object? p0, Object? p1) {
    return 'Đã thêm “$p0” vào vị trí $p1.';
  }

  @override
  String get learnViewResults => 'Xem kết quả';

  @override
  String get learnUnableToLoadTheVideoTapReload =>
      'Chưa tải được video. Hãy bấm “Thử tải lại” hoặc xem chuỗi ảnh bên dưới.';

  @override
  String get learnTodaySReviewQueueIsTemporarilyIncomplete =>
      'Hàng đợi Ôn hôm nay tạm thời chưa đầy đủ.';

  @override
  String get learnRecordingProgress => 'Tiến độ ghi hình';

  @override
  String get learnUnableToOpenReviewUpdateTheSchedule =>
      'Chưa mở được lượt ôn. Hãy cập nhật lịch ôn và thử lại.';

  @override
  String get learnNoDateYet => 'Chưa có ngày';

  @override
  String get learnNoConfirmedScoreYet => 'Chưa có điểm xác nhận.';

  @override
  String get learnThisDeviceDoesNotSupportCameraProcessing =>
      'Thiết bị chưa hỗ trợ xử lý camera';

  @override
  String learnStartWithP0(Object? p0) {
    return 'Bắt đầu với: $p0';
  }

  @override
  String learnViewStepP0OfP1(Object? p0, Object? p1) {
    return 'Xem bước $p0 trên $p1';
  }

  @override
  String get learnUnableToGetAISuggestionsReviewResults =>
      'Chưa lấy được gợi ý AI. Kết quả ôn tập đã được lưu.';

  @override
  String learnTopicGroupP0P1SubtopicsP2Words(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
    Object? p4,
  ) {
    return 'Nhóm chủ đề $p0, $p1 chủ đề con, $p2 từ, đã nhớ $p3 trên $p4 từ';
  }

  @override
  String get learnSyncResults => 'Đồng bộ kết quả';

  @override
  String get learnPleaseTryAgain => 'Hãy thử lại.';

  @override
  String get learnOnlyRecordedAttemptsAppearHere =>
      'Chỉ các lượt được ghi nhận mới xuất hiện ở đây.';

  @override
  String learnP0QuizAttemptsTodayCountedAs1(Object? p0) {
    return '$p0 lượt quiz trong ngày, tính 1 từ ôn.';
  }

  @override
  String learnRememberedP0OfP1ComponentWordsAt(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return 'Đã nhớ $p0 trên $p1 từ thành phần, cần tối thiểu $p2 từ để mở khóa';
  }

  @override
  String get learnUseSavedPosition => 'Dùng vị trí đã lưu';

  @override
  String learnP0Subtopics(Object? p0) {
    return '$p0 chủ đề con';
  }

  @override
  String get learnUnableToLoadTheSlowSampleCheck =>
      'Chưa tải được mẫu chậm. Hãy kiểm tra mạng rồi thử lại.';

  @override
  String get learnContinueReview => 'Tiếp tục ôn';

  @override
  String get learnCopyOnThisDeviceReadyForOffline =>
      'Bản tải trên thiết bị · sẵn sàng khi mất mạng';

  @override
  String get learnYourPositionChangedOnAnotherDevice =>
      'Vị trí đã thay đổi trên thiết bị khác';

  @override
  String get learnLearnSignsByTopic => 'Học ký hiệu theo chủ đề';

  @override
  String learnUnlockedP0P1SentencesWatchAReal(Object? p0, Object? p1) {
    return 'Đã mở khóa $p0/$p1 câu · Xem video người ký thật và chọn nghĩa đúng.';
  }

  @override
  String get learnViewSummary => 'Xem tổng kết';

  @override
  String get learnReviewAnswers => 'Xem lại đáp án';

  @override
  String get learnAllSignsInThisTopicGroupedAs =>
      'Tất cả ký hiệu trong chủ đề, chia theo trạng thái Chưa học và Đang học.';

  @override
  String get learnThisWeek => 'Tuần này';

  @override
  String get learnUnableToStartANewReview => 'Chưa mở được lượt ôn mới.';

  @override
  String learnViewEachStepP0FramesInSequence(Object? p0) {
    return 'Xem từng bước, $p0 khung hình theo thứ tự';
  }

  @override
  String get learnStartTopic => 'Bắt đầu chủ đề';

  @override
  String get learnCollapseAll => 'Thu gọn tất cả';

  @override
  String get learnUnableToPlayTheSignVideoCheck =>
      'Không phát được video ký hiệu. Vui lòng kiểm tra kết nối rồi bấm “Thử tải lại”.';

  @override
  String get learnTheModelNeedsMoreTimeToPrepare =>
      'Mô hình đang cần thêm thời gian để chuẩn bị. Bạn có thể chờ thêm hoặc thử lại.';

  @override
  String get learnReturnToTheLessonAndCompleteCamera =>
      'Hãy quay lại bài học và hoàn thành thực hành camera trước khi xác nhận kết quả.';

  @override
  String get learnWordsJustReviewed => 'Những từ vừa ôn';

  @override
  String learnP0MoreToReachP1(Object? p0, Object? p1) {
    return 'Còn thiếu $p0% để chạm mốc $p1%';
  }

  @override
  String get learnScoringAndWaitingForServerConfirmation =>
      'Đang chấm và chờ xác nhận từ máy chủ…';

  @override
  String get learnTheCameraIsOpenButRecognitionIs =>
      'Camera đã mở nhưng chưa kết nối được dịch vụ nhận diện. Hãy thử kết nối lại.';

  @override
  String get learnOfflineCameraPractice => 'Luyện camera ngoại tuyến';

  @override
  String get learnWordsOpenedButNotAnsweredCorrectlyOn =>
      'Từ đã mở xem nhưng chưa trả lời đúng ngay lần đầu trong luyện tập.';

  @override
  String get learnSyncingPractice => 'Đang đồng bộ luyện tập…';

  @override
  String learnP0SentencesNeedReviewP1ResolvedP2(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return '$p0 câu cần ôn · $p1 đã khắc phục · $p2 không còn khả dụng';
  }

  @override
  String learnSearchP0Subtopics(Object? p0) {
    return 'Tìm trong $p0 chủ đề con...';
  }

  @override
  String learnP0Learning(Object? p0) {
    return '$p0 đang học';
  }

  @override
  String get learnChooseAGoalFrom1To2000 => 'Chọn mục tiêu từ 1 đến 2000.';

  @override
  String get learnYouCompletedBothGoalsToday =>
      'Bạn đã hoàn thành cả hai mục tiêu hôm nay!';

  @override
  String get learnSocialUseVietnamese => 'Ứng dụng trong xã hội';

  @override
  String learnIncorrectP0P1AttemptsP2(Object? p0, Object? p1, Object? p2) {
    return 'Sai $p0/$p1 lượt · $p2%';
  }

  @override
  String learnReviewP0DueWords(Object? p0) {
    return 'Ôn $p0 từ đến hạn';
  }

  @override
  String get learnYourShouldersAndUpperBodyAreUnclear =>
      'Chưa thấy rõ vai và thân trên - lùi máy và tăng ánh sáng phía trước.';

  @override
  String get learnReviewSigns => 'Ôn ký hiệu';

  @override
  String get learnCameraPracticeAttempt => 'Lượt luyện camera';

  @override
  String get learnHowGoalsAreCounted => 'Cách tính mục tiêu';

  @override
  String get learnKeepPractising => 'Luyện tiếp';

  @override
  String get learnWordsToStrengthen => 'Từ cần củng cố';

  @override
  String get learnGoToPractice => 'Sang luyện tập';

  @override
  String get learnTheSessionChangedReloadedTheServerS =>
      'Phiên đã thay đổi. Đã tải lại trạng thái từ máy chủ.';

  @override
  String get learnCheckingSequence => 'Đang chấm thứ tự…';

  @override
  String get learnUnableToSaveTheCameraResult =>
      'Chưa lưu được kết quả camera.';

  @override
  String get learnSearchWordsOrTopics => 'Tìm từ hoặc chủ đề...';

  @override
  String learnP0WordsP1(Object? p0, Object? p1) {
    return '$p0 từ $p1';
  }

  @override
  String get learnReloadLesson => 'Tải lại bài học';

  @override
  String get learnFindATopicYouLike => 'Tìm chủ đề bạn quan tâm...';

  @override
  String get learnNoCameraFound => 'Không tìm thấy camera';

  @override
  String get learnUnableToUpdateStorageReopenThisScreen =>
      'Chưa cập nhật được bộ nhớ. Hãy mở lại màn hình rồi thử lại.';

  @override
  String get learnSavingReview => 'Đang lưu bài…';

  @override
  String get learnThisQuestionAttemptExpiredAfter30Minutes =>
      'Lượt câu hỏi đã quá hạn 30 phút. Hãy tạo lượt mới để tiếp tục.';

  @override
  String learnSignPassAtP0(Object? p0) {
    return 'Ký hiệu · Đạt ≥ $p0%';
  }

  @override
  String get learnRememberedWordsWithAutomaticSpacedReviewAfter =>
      'Các từ đã ghi nhớ và sẽ tự động nhắc ôn theo lịch giãn cách 3 → 7 → 14 → 30 ngày.';

  @override
  String get learnNotYetRecalled => 'Chưa nhớ';

  @override
  String learnRememberedP0P1Words(Object? p0, Object? p1) {
    return 'Đã nhớ $p0/$p1 từ';
  }

  @override
  String get learnYourAccountChangedReopenYourGoals =>
      'Tài khoản đã thay đổi. Hãy mở lại mục tiêu.';

  @override
  String get learnRelatedOrOppositeWords => 'Từ trái nghĩa hoặc gần nghĩa?';

  @override
  String learnSourceP0(Object? p0) {
    return 'Nguồn: $p0';
  }

  @override
  String get learnSavedStatusIsTheLatestWordUpdate =>
      'Trạng thái đã lưu là lần cập nhật gần nhất của từ chưa có nhật ký từng lượt.';

  @override
  String get learnTheAssistantIsAnswering => 'Trợ lý đang trả lời…';

  @override
  String get learnNextWord => 'Từ tiếp theo';

  @override
  String get learnLoadingCameraPolicy => 'Đang tải chính sách camera…';

  @override
  String get learnUnableToLoadReview => 'Chưa tải được bài ôn tập.';

  @override
  String get learnOpeningReview => 'Đang mở lượt ôn…';

  @override
  String get learnCheckAnswer => 'Kiểm tra đáp án';

  @override
  String get learnContinueSentenceReviewFlexibleGoal =>
      'Tiếp tục ôn câu (mục tiêu mềm)';

  @override
  String get learnWordsNotYetRememberedAnswerCorrectlyOn =>
      'Các từ chưa đạt “Đã nhớ”. Trả lời đúng ngay lần đầu trong luyện tập để chuyển sang Đã nhớ.';

  @override
  String learnP0Minutes(Object? p0) {
    return '$p0 phút';
  }

  @override
  String get learnViewSummaryReturnToTodaySReview =>
      'Xem tổng kết & về Ôn hôm nay';

  @override
  String get learnRecallProgress => 'Tiến độ ghi nhớ';

  @override
  String get learnReady => 'Sẵn sàng';

  @override
  String learnWordsAnsweredIncorrectlyInTheLastP0(Object? p0) {
    return 'Các từ đã trả lời sai trong $p0 ngày gần nhất.';
  }

  @override
  String get learnWeeklyGoalUnit => 'Đơn vị mục tiêu tuần';

  @override
  String get learnInvalidRecognitionResponseReconnectTheCamera =>
      'Phản hồi nhận diện không hợp lệ. Hãy kết nối lại camera.';

  @override
  String get learnStatusLegend => 'Chú thích trạng thái';

  @override
  String learnUnderstoodP0OfP1SentenceLessonsUnlocked(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Đã hiểu $p0 trên $p1 bài học câu, đã mở khóa $p2 trên $p3 câu';
  }

  @override
  String learnRemoveP0FromTheSequence(Object? p0) {
    return 'Bỏ “$p0” khỏi thứ tự';
  }

  @override
  String get learnThisWordWillBeRemovedFromYour =>
      'Từ này sẽ được xóa khỏi danh sách riêng của bạn.';

  @override
  String get learnExpandAll => 'Mở rộng tất cả';

  @override
  String get learnNoSentencesDueForReview => 'Chưa có câu đến hạn ôn';

  @override
  String get learnThePreviousAttemptDidNotPassPerform =>
      'Lần trước chưa đạt. Hãy thực hiện lại ký hiệu theo mẫu.';

  @override
  String learnP0SentenceItemsIn7Days(Object? p0) {
    return '$p0 mục câu trong 7 ngày';
  }

  @override
  String get learnWordTopic => 'Từ / Chủ đề';

  @override
  String learnSignsInSentencesP0P1Correct(Object? p0, Object? p1) {
    return 'Ký hiệu trong câu: đúng $p0/$p1 câu.';
  }

  @override
  String get learnKeepYourHandsInTheFrameThroughout =>
      'Hãy giữ tay trong khung hình suốt động tác rồi thử lại.';

  @override
  String get learnTodaySReview => 'Ôn hôm nay';

  @override
  String get learnFinishingAReviewImmediatelyUpdatesWhatRemains =>
      'Hoàn tất lượt ôn sẽ cập nhật ngay phần còn lại trong mục tiêu hôm nay.';

  @override
  String learnP0SubtopicsP1Words(Object? p0, Object? p1) {
    return '$p0 chủ đề con · $p1 từ';
  }

  @override
  String get learnLearningOptions => 'Tùy chọn học tập';

  @override
  String get learnChooseAWordBelowToStudyAnd =>
      'Chọn một từ bên dưới để học và hoàn thành luyện tập (trả lời đúng ngay lần đầu để chuyển sang “Đã nhớ”).';

  @override
  String get learnStudyCountsSelfAssessedWordsReviewCounts =>
      'Học: số từ tự đánh giá. Ôn: số từ trong quiz camera đã hoàn tất. Mỗi từ chỉ tính một lần mỗi ngày trong từng nhóm; lịch sử cũ chỉ có trạng thái không được coi là một lượt học.';

  @override
  String get learnViewRecordedWordsStudyTimesAndReview =>
      'Xem các từ đã ghi nhận, thời điểm học và kết quả ôn tập, mới nhất trước.';

  @override
  String get learnANetworkErrorPreventedLoadingTheSign =>
      'Không tải được video ký hiệu do lỗi kết nối mạng. Hãy kiểm tra mạng rồi bấm “Thử tải lại”.';

  @override
  String get learnSomeComponentSignsInThisSentenceAre =>
      'Một số ký hiệu thành phần của câu này hiện chưa xuất bản đầy đủ nên hệ thống chưa thể mở khóa.';

  @override
  String get learnNoActivityInThisPeriodYet => 'Chưa có hoạt động trong kỳ.';

  @override
  String get learnSyncConflictOpenOfflineRecovery =>
      'Có xung đột đồng bộ · Mở xử lý ngoại tuyến';

  @override
  String get learnSentenceMistakes7Days => 'Lỗi câu · 7 ngày';

  @override
  String get learnRemainingToday => 'Còn lại hôm nay';

  @override
  String get learnNeedsMorePractice => 'Cần luyện thêm';

  @override
  String learnSavedResultP010Points(Object? p0) {
    return 'Kết quả đã lưu: $p0 / 10 điểm';
  }

  @override
  String get learnExploreTopics => 'Khám phá chủ đề';

  @override
  String get learnNextTopic => 'Chủ đề tiếp';

  @override
  String learnMoveP0Later(Object? p0) {
    return 'Di chuyển “$p0” xuống sau';
  }

  @override
  String get learnStartLearning => 'Bắt đầu học';

  @override
  String get learnYouHaveNotFinishedThisReviewChecked =>
      'Bạn chưa hoàn tất lượt ôn. Câu đã đối chiếu sẽ được giữ; bạn có thể lưu bài và ôn tiếp sau.';

  @override
  String get learnCollapseLearningTips => 'Thu gọn mẹo học';

  @override
  String get learnSeconds => 'giây';

  @override
  String learnWeeklyGoalP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Mục tiêu tuần: $p0/$p1 $p2';
  }

  @override
  String get learnBackToCollection => 'Về bộ sưu tập';

  @override
  String get learnUnableToSaveGoalsPleaseTryAgain =>
      'Chưa lưu được mục tiêu. Hãy thử lại.';

  @override
  String get learnComplete => 'Hoàn thành';

  @override
  String get learnWordsAnsweredCorrectlyOnTheFirstPractice =>
      'Từ đã trả lời đúng ngay lần đầu trong phần luyện tập.';

  @override
  String get learnUnlocksAfterThePreviousLessonTapTo =>
      ', mở sau bài trước, chạm để xem nhanh';

  @override
  String get learnViewUnlockRequirements => 'Xem điều kiện mở';

  @override
  String get learnGiveAnExampleSentenceUsingThisWord =>
      'Cho ví dụ câu dùng từ này';

  @override
  String get learnUnableToCheckYourAnswerIsKept =>
      'Chưa kiểm tra được. Câu bạn nhập vẫn được giữ để thử lại.';

  @override
  String get learnActivity => 'Hoạt động';

  @override
  String get learnScoring => 'Đang chấm…';

  @override
  String get learnLoadingSentenceMistakes => 'Đang tải lỗi câu';

  @override
  String learnComparisonScoreBarPassThresholdP0Percent(Object? p0, Object? p1) {
    return 'Thanh điểm đối chiếu, mốc đạt $p0 phần trăm. $p1.';
  }

  @override
  String get learnUnableToOpenTheCameraYouCan =>
      'Chưa mở được camera. Bạn vẫn có thể xem mẫu và ôn tiếp.';

  @override
  String get learnLearningWordStatusLegend => 'Chú thích trạng thái từ học';

  @override
  String learnThisBatchP0P1DueSentencesUp(Object? p0, Object? p1, Object? p2) {
    return 'Đợt này $p0/$p1 câu đến hạn (tối đa $p2 câu/đợt).';
  }

  @override
  String get learnNoComparisonSampleIsAvailableYet =>
      'Chưa có mẫu đối chiếu khả dụng.';

  @override
  String get learnFavouriteSigns => 'Ký hiệu yêu thích';

  @override
  String get learnIExpressedTheSameMeaning => 'Tôi diễn đạt cùng nghĩa';

  @override
  String get learnCorrect => 'Chính xác!';

  @override
  String get learnUnableToSaveYourSelfAssessmentPlease =>
      'Chưa lưu được phần tự đối chiếu. Hãy thử lại.';

  @override
  String get learnContinueRecallReview => 'Tiếp tục bài tự nhớ nghĩa';

  @override
  String get learnComeBackWhenThisTopicHasMore =>
      'Hãy quay lại khi chủ đề có thêm từ.';

  @override
  String learnDeleteP0(Object? p0) {
    return 'Xóa “$p0”?';
  }

  @override
  String get learnWhenStorageIsFullTheLeastUsed =>
      'Khi đầy, chủ đề ít dùng nhất được xóa tự động. Kết quả chưa đồng bộ luôn được giữ lại.';

  @override
  String get learnPracticeResults => 'Kết quả luyện tập';

  @override
  String get learnUnableToLoadTheWeeklyGoalPlease =>
      'Chưa tải được mục tiêu tuần. Hãy thử lại.';

  @override
  String get learnShowingFiguresFromTheLastUpdate =>
      'Đang giữ số liệu lần cập nhật trước';

  @override
  String get learnOpeningPractice => 'Đang mở bài luyện…';

  @override
  String get learnOpenWordLessonNow => 'Mở bài từ ngay';

  @override
  String get learnUnableToSaveResultsKeepThisScreen =>
      'Chưa lưu được kết quả. Hãy giữ màn hình và thử lại.';

  @override
  String get learnManageDownloads => 'Quản lý tải';

  @override
  String learnThisSessionHasUpToP0Words(Object? p0) {
    return 'Lượt này ước tính tối đa $p0 từ (tối đa 20 từ/lượt và trong mục tiêu còn lại hôm nay).';
  }

  @override
  String get learnNoMatchingWordsOnThisPageChoose =>
      'Không có từ phù hợp trên trang này. Hãy chọn trang khác hoặc xem tất cả.';

  @override
  String learnPassAtP0(Object? p0) {
    return 'Đạt từ $p0%';
  }

  @override
  String get learnOpenViewEachStepToCompareEach =>
      '• Mở “Xem từng bước” nếu cần đối chiếu chậm từng nhịp động tác trước khi luyện camera.';

  @override
  String get learnReviewSuggestions => 'Gợi ý ôn tập';

  @override
  String get learnSort => 'Sắp xếp';

  @override
  String get learnTodaySReviewSentences => 'Ôn hôm nay · Câu';

  @override
  String get learnFrom1To2000 => 'Từ 1 đến 2000';

  @override
  String get learnSignVideoReloaded => 'Đã tải lại video ký hiệu.';

  @override
  String learnThisBatchP0P1SentencesReviewedP2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Đợt này $p0$p1 câu · Đã ôn $p2/$p3';
  }

  @override
  String get learnReconnect => 'Thử kết nối lại';

  @override
  String get learnAbout2MBPerWordIncludingVideos =>
      'Ước tính khoảng 2 MB mỗi từ, bao gồm video, ảnh và mẫu camera.';

  @override
  String get learnOpenTopicsInProgress => 'Mở chủ đề đang học';

  @override
  String get learnStillNeed => 'Còn thiếu ';

  @override
  String learnLicenceP0(Object? p0) {
    return 'Giấy phép: $p0';
  }

  @override
  String get learnFrameRateIsLowCloseOtherApps =>
      'Tốc độ khung hình thấp; hãy đóng bớt ứng dụng và tăng ánh sáng phía trước.';

  @override
  String get learnTodaySPlan => 'Hôm nay nên làm';

  @override
  String get learnReviewOnTime => 'Ôn đúng lúc';

  @override
  String learnAnswerP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Đáp án $p0: $p1$p2';
  }

  @override
  String get learnReadyToTurnOnTheCamera => 'Sẵn sàng bật camera';

  @override
  String get learnReachRemembered => 'Đạt “Đã nhớ”';

  @override
  String get learnLearningTips => 'Mẹo học';

  @override
  String get learnRememberedWordsDueForPeriodicSpacedReview =>
      'Từ đã nhớ đã đến ngày ôn tập định kỳ (lặp lại ngắt quãng).';

  @override
  String get learnProgressChangedDuringTheReviewTheLatest =>
      'Tiến độ đã đổi trong lúc làm bài; giữ trạng thái mới nhất.';

  @override
  String get learnStatus => 'Trạng thái';

  @override
  String get learnReviewQuiz => 'Quiz ôn tập';

  @override
  String learnOpenTopicGroupP0(Object? p0) {
    return 'Mở nhóm chủ đề $p0';
  }

  @override
  String get learnCorrectOnFirstAttemptThisSession =>
      'Đúng ngay lần đầu (phiên này)';

  @override
  String get learnReadyToMoveToTheNextLesson =>
      'Đã sẵn sàng chuyển sang bài tiếp theo.';

  @override
  String get learnSelfAssessment => 'Tự đánh giá';

  @override
  String get learnYourTrialSessionExpiredSignInTo =>
      'Phiên dùng thử đã hết hạn. Hãy đăng nhập để tiếp tục.';

  @override
  String get learnWhatWouldYouLikeToKnowAbout =>
      'Bạn muốn hỏi gì về từ đang học? Trợ lý trả lời theo từ điển; hãy xem video mẫu để quan sát động tác.';

  @override
  String get learnDownloadedManageDownload =>
      'Đã tải ngoại tuyến · Mở quản lý bản tải';

  @override
  String get learnLessonList => 'Danh sách bài';

  @override
  String get learnKeepYourFaceShouldersAndBothHands =>
      'Giữ mặt, vai và hai tay trong khung rồi bắt đầu.';

  @override
  String get learnHintUsed => 'Đã dùng gợi ý';

  @override
  String learnP0ResultsPendingSync(Object? p0) {
    return '$p0 kết quả chờ đồng bộ';
  }

  @override
  String learnAnswerVietnameseP0(Object? p0) {
    return 'Đáp án: $p0';
  }

  @override
  String get learnYourHandsAreUnclearMoveThemInto =>
      'Chưa thấy rõ bàn tay - đưa tay vào vùng sáng và tránh che khuất.';

  @override
  String get learnEachQuestionAttemptCanBeSubmittedOnce =>
      'Mỗi lượt câu hỏi chỉ nộp một lần. Xem lại video rồi tạo lượt mới để thử lại với thứ tự đáp án mới.';

  @override
  String learnBackToTodaySReviewP0Words(Object? p0) {
    return 'Về Ôn hôm nay ($p0 từ còn lại)';
  }

  @override
  String get learnReviewNextSentenceBatch => 'Ôn đợt câu tiếp theo';

  @override
  String get learnCloseOtherAppsAndImproveTheLighting =>
      'Đóng bớt ứng dụng và tăng ánh sáng phía trước.';

  @override
  String get learnPractiseSigns => 'Luyện ký hiệu';

  @override
  String get learnUnavailableTheSentenceVersionChangedReturnTo =>
      'Không còn khả dụng: câu đã đổi phiên bản. Hãy quay lại Sổ lỗi.';

  @override
  String get learnMorePracticeRecommended => 'Nên luyện thêm';

  @override
  String get learnYouFinishedThisReview => 'Bạn đã hoàn tất lượt ôn';

  @override
  String get learnReferenceMeaningAwaitingEditorialReview =>
      'Nghĩa tham khảo, đang chờ biên tập';

  @override
  String get learnClearSearch => 'Xóa tìm kiếm';

  @override
  String get learnReviewSampleVideo => 'Xem lại video mẫu';

  @override
  String get learnUnableToFinishReview => 'Chưa hoàn tất được bài ôn tập.';

  @override
  String learnWordsNotYetRememberedInThisTopic(Object? p0, Object? p1) {
    return 'Các từ chưa nhớ trong chủ đề (hiển thị $p0/$p1)';
  }

  @override
  String get learnThisTopicHasNoPublishedSentenceLessons =>
      'Chủ đề này chưa có bài học câu đã xuất bản';

  @override
  String get learnAdvanced => 'Nâng cao';

  @override
  String get learnReloadTopics => 'Tải lại chủ đề';

  @override
  String learnP0P1WordsCorrectOnFirstAttempt(Object? p0, Object? p1) {
    return '$p0 / $p1 từ đúng ngay lần đầu';
  }

  @override
  String learnP0WordsNeedMoreReview(Object? p0) {
    return '$p0 từ cần ôn thêm';
  }

  @override
  String get learnYouCanPractiseMoreAtAnyTime =>
      'Bạn có thể luyện thêm bất cứ lúc nào.';

  @override
  String get learnUnlockedSentences => 'Câu đã mở khóa';

  @override
  String get learnTheServerSTopicContentOrPolicy =>
      'Nội dung hoặc chính sách chủ đề trên máy chủ đã thay đổi.';

  @override
  String learnDownloadingForOfflineUseP0P1(Object? p0, Object? p1) {
    return 'Đang tải ngoại tuyến ($p0/$p1)';
  }

  @override
  String get learnUpdateQueue => 'Cập nhật hàng đợi';

  @override
  String get learnResendThisAttemptSResult => 'Gửi lại kết quả cùng lượt';

  @override
  String get learnDownloadForOfflineLearning => 'Tải về để học ngoại tuyến';

  @override
  String get learnTime => 'Thời gian';

  @override
  String get learnUnableToOpenPracticeReloadMistakesAnd =>
      'Chưa mở được bài luyện. Hãy tải lại sổ lỗi và thử lại.';

  @override
  String get learnEnterTheMeaningYouRecallOrChoose =>
      'Nhập nghĩa bạn nhớ, hoặc chọn Chưa nhớ.';

  @override
  String get learnPreparingAdvice => 'Đang chuẩn bị lời khuyên';

  @override
  String get learnUpdate => 'Cập nhật';

  @override
  String learnReachP0ToUnlockPractice(Object? p0) {
    return 'Đạt từ $p0% để mở luyện tập.';
  }

  @override
  String get learnThatSOkayReviewTheSampleTry =>
      'Không sao. Xem lại mẫu, thử nhớ nghĩa rồi ôn lại sau.';

  @override
  String get learnNeedsMoreReview => 'Cần ôn thêm';

  @override
  String get learnTopicDownloadUpdatedReopenItOrTap =>
      'Đã cập nhật bản tải chủ đề. Bạn có thể mở lại hoặc bấm Đồng bộ.';

  @override
  String get learnUnlocksAfterThePreviousLessonPreview =>
      'Mở sau bài trước · Xem nhanh';

  @override
  String get learnUnresolved => 'Chưa khắc phục';

  @override
  String get learnLeaveReview => 'Rời bài ôn tập?';

  @override
  String get learnEachAttemptCanBeSubmittedOnceYou =>
      'Mỗi lượt chỉ nộp một lần. Bạn có thể xem lại video chậm trước khi nộp.';

  @override
  String learnLessonP0OfP1(Object? p0, Object? p1) {
    return 'Bài $p0 trên $p1';
  }

  @override
  String learnP0StepP1P2(Object? p0, Object? p1, Object? p2) {
    return '$p0 · Bước $p1/$p2';
  }

  @override
  String get learnTheSignLibraryWasUpdatedStartA =>
      'Thư viện ký hiệu vừa được cập nhật. Hãy bắt đầu lượt ôn mới để dùng ảnh, video và đáp án hiện tại. Kết quả các lượt đã hoàn tất vẫn được giữ.';

  @override
  String get learnEnterAVietnameseWordOrPhrase =>
      'Nhập từ hoặc cụm từ tiếng Việt';

  @override
  String get learnHowIsItDifferentFromWordsIn => 'Khác từ cùng chủ đề chỗ nào?';

  @override
  String learnRecognizedP0(Object? p0) {
    return 'Nhận diện: $p0';
  }

  @override
  String get learnLoadingMistakes => 'Đang tải sổ lỗi';

  @override
  String learnP0P1UnmatchedAttemptsP2(Object? p0, Object? p1, Object? p2) {
    return '$p0 / $p1 lượt chưa khớp ($p2%)';
  }

  @override
  String get learnWordsDueForSpacedReviewToday =>
      'Các từ đã đến hạn ôn lại hôm nay theo lịch lặp lại ngắt quãng.';

  @override
  String get learnContinueWithNewWords => 'Học tiếp từ mới';

  @override
  String learnToReachP0Words(Object? p0) {
    return ' để đạt mốc $p0 từ';
  }

  @override
  String learnYouUnderstoodAllP0PublishedSentencesIn(Object? p0) {
    return 'Bạn đã hiểu toàn bộ $p0 câu đã xuất bản trong chủ đề này.';
  }

  @override
  String get learnSaveNextQuestion => 'Lưu & câu tiếp';

  @override
  String get learnPreviousTopic => 'Chủ đề trước';

  @override
  String get learnSkipKeepThisWordInNeedsReview =>
      'Bỏ qua — giữ từ này ở Cần ôn';

  @override
  String learnReviewedP0OfP1SentencesInThis(Object? p0, Object? p1) {
    return 'Đã ôn $p0 trên $p1 câu trong đợt này';
  }

  @override
  String get learnShowMore => 'Xem thêm';

  @override
  String learnCorrectAnswerVietnameseP0(Object? p0) {
    return 'Đáp án đúng: $p0';
  }

  @override
  String get learnNoSubmittedCameraQuizzesOrUnmatchedWords =>
      'Chưa có quiz camera đã nộp hoặc chưa có từ nhận diện chưa khớp trong 30 ngày. Hãy vào Đang học → chủ đề → Cần ôn để bắt đầu.';

  @override
  String get learnChecking => 'Đang đối chiếu…';

  @override
  String get learnAnotherAppIsUsingTheCamera =>
      'Camera đang bận ở ứng dụng khác';

  @override
  String learnAllGroupsP0(Object? p0) {
    return 'Tất cả nhóm ($p0)';
  }

  @override
  String get learnTapABarToViewADay =>
      'Chạm cột để xem từng ngày; vuốt ngang khi cần.';

  @override
  String get learnLoop => 'Lặp lại';

  @override
  String get learnNoWordsToStrengthenYet => 'Chưa có từ cần củng cố';

  @override
  String get learnWeeklyGoal => 'Mục tiêu tuần';

  @override
  String get learnViewDetails => 'Xem chi tiết';

  @override
  String get learnNextStep => 'Bước tiếp';

  @override
  String learnCameraPracticeP0(Object? p0) {
    return 'Thực hành camera · $p0';
  }

  @override
  String get learnUnableToSavePleaseTryAgain => 'Chưa lưu được. Hãy thử lại.';

  @override
  String learnYouReachedTodaySGoalP0P1(Object? p0, Object? p1) {
    return 'Bạn đã đạt mục tiêu hôm nay ($p0/$p1)';
  }

  @override
  String get learnPart22SignsInSentences => 'Phần 2/2 · Ký hiệu trong câu';

  @override
  String get learnScoringIssueReported => 'Đã báo chấm sai';

  @override
  String get learnResendSelectedAnswer => 'Gửi lại đáp án vừa chọn';

  @override
  String learnP0Words(Object? p0) {
    return '$p0 từ';
  }

  @override
  String get learnSpeed => 'Tốc độ:';

  @override
  String get learnYouCompletedYourWeeklyGoal =>
      'Bạn đã hoàn thành mục tiêu tuần!';

  @override
  String get learnAIConnected => 'AI đã kết nối';

  @override
  String get learnTryAnotherKeywordOrClearTheSelected =>
      'Thử từ khóa khác hoặc xóa bộ lọc đang chọn.';

  @override
  String get learnAskAssistant => 'Hỏi trợ lý';

  @override
  String get learnNoImageYet => 'Chưa có ảnh';

  @override
  String learnP0Topics10TopicsPage(Object? p0) {
    return '$p0 chủ đề · 10 chủ đề/trang';
  }

  @override
  String get learnADayStudyingWordsOrReviewingWords =>
      'Một ngày học từ hoặc ôn từ/câu được tính vào chuỗi. Ôn câu không tính vào điều kiện nhận thưởng; phần thưởng vẫn dựa trên hoạt động từ. Hôm nay chưa học vẫn giữ chuỗi đến hết ngày; nghỉ trọn một ngày thì bắt đầu lại. Không có đóng băng chuỗi.';

  @override
  String get learnTheWeekRunsFromMondayToSunday =>
      'Tuần từ thứ Hai đến Chủ nhật. Phút học là số phút có hoạt động được máy chủ ghi nhận, không phải thời gian mở ứng dụng.';

  @override
  String learnGetReadyP0Variant2(Object? p0) {
    return 'Chuẩn bị $p0';
  }

  @override
  String get learnNoCameraFoundVariant2 => 'Không tìm thấy camera.';

  @override
  String get learnReviewVariant2 => 'Ôn tập';

  @override
  String get learnNewWordsVariant2 => 'Từ mới';

  @override
  String learnRememberedP0P1WordsVariant2(Object? p0, Object? p1) {
    return 'Đã nhớ $p0 / $p1 từ';
  }

  @override
  String get learnContinueLearningVariant2 => 'Học tiếp';

  @override
  String get learnEditVariant2 => 'Sửa';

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
    return 'Chủ đề $p0 trên $p1, $p2, $p3, $p4 từ, $p5, đã nhớ $p6 trên $p7 từ';
  }

  @override
  String learnTopicP0P1Variant2(Object? p0, Object? p1) {
    return 'Chủ đề: $p0. $p1';
  }

  @override
  String get learnMinutesVariant2 => 'Phút';

  @override
  String get learnWordsVariant2 => 'Từ';

  @override
  String get learnRememberedVariant2 => 'Đã nhớ ';

  @override
  String get learnUnableToDecodeTheSignVideoTapVariant2 =>
      'Không giải mã được video ký hiệu. Hãy bấm “Thử tải lại” hoặc thử thiết bị khác.';

  @override
  String get learn05Variant2 => '0.5×';

  @override
  String get learnDownloadForOfflineLearningVariant2 => 'Tải học ngoại tuyến';

  @override
  String learnTopicP0Variant2(Object? p0) {
    return 'Chủ đề: $p0';
  }

  @override
  String get learnDeleteDownloadVariant2 => 'Xóa bản tải';

  @override
  String learnP0P1WordsVariant2(Object? p0, Object? p1) {
    return '$p0, $p1 từ';
  }

  @override
  String get learnNextWordVariant2 => 'Từ tiếp';

  @override
  String get learnThisReviewUsesAnEarlierVersionReturnVariant2 =>
      'Đây là bài ôn tập của phiên bản cũ. Hãy về chủ đề và bắt đầu quiz xem video mới.';

  @override
  String learnQuestionP0P1Variant2(Object? p0, Object? p1) {
    return 'Câu $p0 · $p1';
  }

  @override
  String learnTodaySReviewGoalReachedP0P1Variant2(Object? p0, Object? p1) {
    return 'Đã đạt mục tiêu ôn hôm nay ($p0/$p1).';
  }

  @override
  String learnTodaySReviewP0P1P2AttemptsVariant2(
    Object? p0,
    Object? p1,
    Object? p2,
    Object? p3,
  ) {
    return 'Ôn hôm nay: $p0/$p1 · Còn $p2 lượt$p3';
  }

  @override
  String get learnLockedVariant2 => 'Khóa';

  @override
  String learnMovedP0ToPositionP1Variant2(Object? p0, Object? p1) {
    return 'Đã chuyển “$p0” xuống vị trí $p1.';
  }

  @override
  String get learnReloadingSignVideoVariant2 => 'Đang tải lại video ký hiệu';

  @override
  String learnWordsNotYetRememberedInThisTopicVariant2(Object? p0) {
    return 'Các từ chưa nhớ trong chủ đề ($p0)';
  }

  @override
  String learnTodaySCombinedPlanStep1ReviewVariant2(Object? p0) {
    return 'Lộ trình gộp hôm nay: Bước 1 ôn từ ($p0) · Hết mục tiêu sau bước 1';
  }

  @override
  String learnReachP0ToUnlockTheNextLessonVariant2(Object? p0) {
    return 'Đạt từ $p0% để mở bài tiếp theo.';
  }

  @override
  String get learnNextVariant2 => 'Tiếp';

  @override
  String get learnChangeGoals => 'Đổi mục tiêu';

  @override
  String get learnUnableToLoadDataPleaseTryAgain =>
      'Chưa tải được dữ liệu. Hãy thử lại.';

  @override
  String get learnNextPage => 'Trang sau';

  @override
  String get learnEnglishMeaningUnavailable => 'Chưa có nghĩa tiếng Anh';

  @override
  String get learnVslDisclaimer =>
      'Bạn đang học Ngôn ngữ ký hiệu Việt Nam (VSL). Nghĩa tiếng Anh chỉ giải thích từ tiếng Việt; không phải ASL hay BSL.';

  @override
  String get learnVietnameseContent => 'Nội dung tiếng Việt (VSL)';

  @override
  String learnP0RememberedP1OfP2Words(Object? p0, Object? p1, Object? p2) {
    return ', $p0, đã nhớ $p1 trên $p2 từ';
  }

  @override
  String get learnExpand => 'Mở rộng';

  @override
  String get learnUnableToConnectToTheAssistantYou =>
      'Chưa kết nối được trợ lý. Bạn có thể thử lại.';

  @override
  String learnNoExampleSentenceIsSavedToPractise(Object? p0, Object? p1) {
    return 'Từ điển chưa lưu câu ví dụ. Để luyện nghĩa, hoàn thành câu: “$p0” có nghĩa là $p1';
  }

  @override
  String get learnNoExampleSentenceYetAskYourTeacher =>
      'Chưa có câu ví dụ; hãy nhờ giáo viên cung cấp một câu đúng ngữ cảnh.';

  @override
  String learnUnableToLoadMeaningsFromThisTopic(Object? p0) {
    return 'Chưa tải được nghĩa từ cùng chủ đề để so sánh. $p0';
  }

  @override
  String learnAssociateP0WithP1P2WatchThe(Object? p0, Object? p1, Object? p2) {
    return 'Gắn “$p0” với $p1. ${p2}Xem mẫu, luyện với camera rồi ôn lại vào ngày mai.';
  }

  @override
  String learnUnableToLoadRelatedOrOppositeWords(Object? p0) {
    return 'Chưa tải được từ gần nghĩa hoặc trái nghĩa của “$p0”. Hãy đối chiếu trong từ điển; cùng chủ đề không có nghĩa là đồng nghĩa.';
  }

  @override
  String learnIn30SecondsReadTheMeaningOf(Object? p0) {
    return 'Trong 30 giây: đọc nghĩa “$p0” (10 giây), xem mẫu (10 giây), che mẫu và nhớ lại (10 giây). Ôn lại vào ngày mai.';
  }

  @override
  String learnP0IsUsedToMeanP1(Object? p0, Object? p1) {
    return '“$p0” dùng với nghĩa: $p1';
  }

  @override
  String get learnNoMatchingInformationFoundOpenTheDictionary =>
      'Chưa tìm thấy dữ liệu khớp câu hỏi; hãy mở từ điển hoặc xem video mẫu.';

  @override
  String get learnWords2 => ' từ';

  @override
  String get learnTopic => 'Chủ đề';

  @override
  String learnP0SentencesInTotal(Object? p0) {
    return ' (tổng $p0 câu)';
  }

  @override
  String learnAndP0Words(Object? p0) {
    return ' và $p0 từ';
  }

  @override
  String get learnNotRecognizedSkipped => 'Chưa nhận diện (bỏ qua)';

  @override
  String get learnCorrectAnswer2 => ', đáp án đúng';

  @override
  String get learnNotCorrectYet2 => ', chưa đúng';

  @override
  String get learnLocked2 => ', chưa mở khóa';

  @override
  String get learnUnderstood2 => ', đã hiểu';

  @override
  String learnP0SentencesDueInTotalP1Left(Object? p0, Object? p1) {
    return ' (tổng $p0 câu đến hạn; còn $p1 câu ở đợt tiếp theo).';
  }

  @override
  String learnTodaySProgressP0P1P2Attempts2(
    Object? p0,
    Object? p1,
    Object? p2,
  ) {
    return ' Tiến độ hôm nay: $p0/$p1 · Còn $p2 lượt.';
  }

  @override
  String get learnSentenceSpacedReviewIsUpdatedIndependentlyOf =>
      ' Lịch ôn giãn cách cho câu được cập nhật độc lập với tiến độ từng từ.';

  @override
  String learnYouPractisedAllUnlockedSentencesP0Sentences(Object? p0) {
    return 'Bạn đã luyện xong các câu hiện mở khóa. Còn $p0 câu đang khóa chờ bạn ghi nhớ thêm từ trong chủ đề.';
  }

  @override
  String get learnYouCompletedAllSentenceLessonsInThis =>
      'Bạn đã hoàn tất toàn bộ bài học câu trong chủ đề này. Lịch ôn tập ngắt quãng cho câu được theo dõi độc lập với tiến độ từng từ.';

  @override
  String learnP0WordsStillDue(Object? p0) {
    return ' · Còn $p0 từ đến hạn';
  }

  @override
  String get learnLocked3 => ' · Chưa mở';

  @override
  String get learnNotCorrectYet3 => 'Chưa đúng.';

  @override
  String learnVietnameseMeaningP0(Object? p0) {
    return ' Nghĩa: “$p0”.';
  }

  @override
  String get learnCorrect2 => 'Đúng';

  @override
  String get learnSavedPositionUsed => 'Đã dùng vị trí đã lưu';

  @override
  String get learnOfflinePositionPending =>
      'Ngoại tuyến · vị trí đang chờ đồng bộ.';

  @override
  String get learnPositionPending => 'Chưa đồng bộ · vị trí đang chờ đồng bộ.';

  @override
  String get learnSentenceWordsLocked =>
      'Hãy ghi nhớ thêm từ thành phần để mở khóa câu.';

  @override
  String get learnSentenceUnavailable =>
      'Bài học câu không còn khả dụng. Hãy tải lại chủ đề.';

  @override
  String get learnSentenceChoicesUnavailable =>
      'Chưa đủ câu có nghĩa khác nhau để tạo lựa chọn. Bạn vẫn có thể xem mẫu.';

  @override
  String get learnSentenceOrderUnavailable =>
      'Thứ tự ký hiệu chưa được duyệt. Hãy thử bài hiểu nghĩa.';

  @override
  String get learnSentenceChanged =>
      'Nội dung hoặc lịch ôn đã thay đổi. Hãy tải lại danh sách.';

  @override
  String get learnSentenceExpired =>
      'Lượt câu hỏi đã hết hạn. Hãy tạo lượt mới.';

  @override
  String get learnSentenceSubmitted =>
      'Lượt này đã nộp. Hãy tải lại kết quả hoặc tạo lượt mới.';

  @override
  String get learnPracticePassed => 'Luyện tập đạt';

  @override
  String get learnPracticeNotPassed => 'Luyện tập chưa đạt';

  @override
  String get learnProgressNotUpdated => ' · Chưa cập nhật tiến độ';

  @override
  String learnOfflineTopicSummary(Object? count, Object? status) {
    return '$count từ · sẵn sàng khi mất mạng$status';
  }

  @override
  String learnOfflineConflicts(Object? count) {
    return ' · $count xung đột';
  }

  @override
  String learnOfflinePending(Object? count) {
    return ' · $count chờ đồng bộ';
  }

  @override
  String learnSignP0(Object? p0) {
    return 'Ký hiệu “$p0” · ';
  }

  @override
  String learnP0Topics(Object? p0) {
    return ' · $p0 chủ đề';
  }

  @override
  String learnP0WordsNeedReview(Object? p0) {
    return ', cần ôn $p0 từ';
  }

  @override
  String get learnStudied2 => 'đã học';

  @override
  String get learnReviewed2 => 'đã ôn';

  @override
  String get learnPositionSaved => 'Đã lưu vị trí';

  @override
  String get learnLoadingContent => 'Đang tải nội dung…';

  @override
  String get learnQueueChooseDuration =>
      'Chọn thời lượng để ôn các từ và câu đến hạn.';

  @override
  String get learnQueueNoDueItems => 'Chưa có từ hoặc câu đến hạn ôn tập.';

  @override
  String get restUnableToLoadAvatars => 'Chưa tải được ảnh đại diện.';

  @override
  String get restUnableToLoadNotificationsPleaseRetry =>
      'Chưa tải được thông báo. Hãy thử lại.';

  @override
  String get restAYearOfLearning => 'Hành trình một năm';

  @override
  String restP0P1WordsPerSessionUpTo10(Object? p0, int p1) {
    return '$p0: $p1 từ/lượt · tối đa 10 từ.';
  }

  @override
  String get restSignSavedToCollection => 'Đã lưu ký hiệu vào bộ sưu tập.';

  @override
  String get restUnableToOpenTheReviewPleaseRetry =>
      'Chưa mở được bài ôn. Hãy thử lại.';

  @override
  String get restChooseACollectionToSaveTheSign => 'Chọn bộ để lưu ký hiệu';

  @override
  String get restEnableSharing => 'Bật chia sẻ';

  @override
  String get restEnableNotificationsInAppSettings =>
      'Hãy bật quyền thông báo trong Cài đặt ứng dụng.';

  @override
  String get restUnableToEquipPleaseRetry => 'Chưa trang bị được. Hãy thử lại.';

  @override
  String get restContentIsTooLongCopyJustTheCollection =>
      'Nội dung quá dài. Hãy sao chép riêng liên kết của bộ.';

  @override
  String get restAllTopics => 'Tất cả chủ đề';

  @override
  String get restCheckDeviceScheduleAgain => 'Kiểm tra lại lịch trên máy';

  @override
  String get restTextCopied => 'Đã sao chép văn bản.';

  @override
  String restP024Earned(Object? p0) {
    return 'đã nhận $p0/24';
  }

  @override
  String get restAddSigns => 'Thêm ký hiệu';

  @override
  String get restExplorePublicCollections => 'Khám phá bộ công khai';

  @override
  String get restSearchPublicCollections => 'Tìm bộ công khai';

  @override
  String get restSending => 'Đang gửi...';

  @override
  String get restUnableToPlayVideoYouCanRetry =>
      'Không phát được video. Bạn có thể thử lại.';

  @override
  String get restPublicInExplore => 'Công khai trong khám phá';

  @override
  String get restSwitchToDarkMode => 'Chuyển sang giao diện tối';

  @override
  String restP0SentencesDueForReview(int p0) {
    return '$p0 câu đến hạn ôn tập';
  }

  @override
  String get restCanceling => 'Đang hủy…';

  @override
  String restP0WordsDueForReview(int p0) {
    return '$p0 từ đến hạn ôn tập';
  }

  @override
  String get restEquipNow => 'Đeo ngay';

  @override
  String get restPhoneNotifications => 'Thông báo trên điện thoại';

  @override
  String get restNextImage => 'Ảnh tiếp';

  @override
  String get restOtherDevice => 'Thiết bị khác';

  @override
  String get restPublicSigns => 'Ký hiệu công khai';

  @override
  String get restEarned => 'đã nhận';

  @override
  String get restExistingPersonalWords => 'Từ riêng đã có';

  @override
  String restP0DaysAgo(int p0) {
    return '$p0 ngày trước';
  }

  @override
  String get restSelectUpTo200WordsAtATime => 'Tối đa 200 từ mỗi lần chọn.';

  @override
  String get restLearnEveryDayToEarnYourFirstReward =>
      'Học đều mỗi ngày để nhận phần thưởng đầu tiên.';

  @override
  String get restLoadMore => 'Tải thêm';

  @override
  String get restRemoveFavorite => 'Bỏ yêu thích';

  @override
  String get restAddWordsToCollection => 'Thêm từ vào bộ';

  @override
  String get restStopPreview => 'Dừng xem trước';

  @override
  String restP0P1MilestonesUnlocked(Object? p0, int p1) {
    return '$p0/$p1 mốc đã mở';
  }

  @override
  String get restText => 'Văn bản';

  @override
  String get restChangeAvatar => 'Đổi ảnh đại diện';

  @override
  String get restChooseAToolYourCameraAndMicrophoneTurn =>
      'Chọn công cụ phù hợp. Camera và microphone chỉ bật khi bạn cho phép.';

  @override
  String restShareCodeP0(Object? p0) {
    return 'Mã chia sẻ $p0';
  }

  @override
  String restP0ImageP1(Object? p0, Object? p1) {
    return '$p0, ảnh $p1';
  }

  @override
  String restP0MoreNewRewards(int p0) {
    return 'Còn $p0 phần thưởng mới';
  }

  @override
  String get restSaveToMyCollections => 'Lưu vào bộ sưu tập của tôi';

  @override
  String restP0MinutesAgo(int p0) {
    return '$p0 phút trước';
  }

  @override
  String get restUnableToEnableNotificationsPleaseRetry =>
      'Chưa bật được thông báo. Hãy thử lại.';

  @override
  String get restExampleCommunicationAtTheDoctorS =>
      'Ví dụ: Giao tiếp khi đi khám';

  @override
  String get restAllowNotifications => 'Cho phép thông báo';

  @override
  String get restTheAccountHasChanged => 'Tài khoản đã thay đổi.';

  @override
  String get restConversationNotFound => 'Không tìm thấy hội thoại';

  @override
  String get restDataIsUsedToAuthenticateYouProvideFeatures =>
      'Dữ liệu được dùng để xác thực, cung cấp chức năng và bảo vệ tài khoản. Dữ liệu ứng dụng được lưu trong cơ sở dữ liệu máy chủ; Google xử lý đăng nhập Google theo chính sách của họ.';

  @override
  String get restSpeakOrTypeVietnameseThenTapTranslateTo =>
      'Nói hoặc nhập văn bản rồi nhấn “Dịch” để xem ký hiệu.';

  @override
  String get restViewFingerspelling => 'Xem đánh vần';

  @override
  String get restResubmitContentForReview => 'Gửi lại nội dung để kiểm tra?';

  @override
  String restDeleteAllP0NotificationsThisCannotBeUndone(int p0) {
    return 'Xóa toàn bộ $p0 thông báo? Không thể hoàn tác.';
  }

  @override
  String get restWonderful => 'Tuyệt vời';

  @override
  String get restPreviewCollection => 'Xem trước bộ';

  @override
  String get restConversationDetails => 'Chi tiết hội thoại';

  @override
  String get restTheStudyRemindersCategoryIsDisabledInYour =>
      'Mục “Nhắc học” đang bị tắt trong cài đặt thông báo của điện thoại.';

  @override
  String get restSignVoiceNoLongerSupportsFacebookSignInExisting =>
      'SignVoice đã ngừng đăng nhập Facebook. Dữ liệu tài khoản cũ được giữ nguyên; nếu chưa có mật khẩu và chưa liên kết Google, hãy liên hệ email hỗ trợ trên bản web /privacy để xác minh quyền sở hữu. Khi đăng nhập bằng Google, SignVoice nhận mã định danh tài khoản, tên và email nếu nhà cung cấp trả về. Đăng nhập bằng email sử dụng email, tên và mật khẩu được băm. Hệ thống lưu hồ sơ, cài đặt, phiên đăng nhập và dữ liệu hội thoại/mục yêu thích khi bạn sử dụng chức năng lưu trên máy chủ.';

  @override
  String restP0LetterP1(Object? p0, Object? p1) {
    return '$p0 (chữ $p1)';
  }

  @override
  String restGettingStartedP0(Object? p0) {
    return 'Khởi đầu · $p0';
  }

  @override
  String restP0P1Characters(Object? p0, int p1) {
    return '$p0/$p1 ký tự';
  }

  @override
  String get restOpenIfRemindersAreMissing => 'Mở khi chưa nhận được lời nhắc';

  @override
  String get restDeleteAllConversations => 'Xóa tất cả hội thoại';

  @override
  String get restMicrophoneOff => 'Micro chưa bật';

  @override
  String get restWaitingForSignUpdates => 'Đang chờ cập nhật ký hiệu';

  @override
  String get restTextSavedToConversationHistory =>
      'Đã lưu văn bản vào lịch sử hội thoại.';

  @override
  String get restPasteFromClipboard => 'Dán từ bộ nhớ';

  @override
  String get restDeleteConversation => 'Xóa hội thoại';

  @override
  String get restYouCanDenyCameraMicrophoneAccessRevokeSign =>
      'Bạn có thể từ chối quyền camera/microphone, thu hồi phiên đăng nhập, xóa lịch sử hội thoại hoặc yêu cầu xóa vĩnh viễn tài khoản. Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản và xác thực bằng mật khẩu hiện tại hoặc đăng nhập Google trong vòng 10 phút. Yêu cầu có 7 ngày chờ. Trong thời gian chờ tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu; các phiên khác bị thu hồi. Đăng nhập lại để xem ngày xóa và hủy. Thời hạn xóa bản sao lưu chưa được người vận hành xác nhận. Ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung và hạn dùng thử giữ mã băm thiết bị, thời điểm để bảo toàn tính toàn vẹn và chống lạm dụng; các mã không còn liên kết với hồ sơ đã xóa. Việc xóa tài khoản SignVoice không xóa tài khoản Google của bạn.';

  @override
  String get restChooseAStudyTimeToBuildADaily =>
      'Chọn giờ học để duy trì thói quen mỗi ngày.';

  @override
  String get restDeletedDataAndSupport => 'Dữ liệu bị xóa và hỗ trợ';

  @override
  String get restQRCodeOpensTheSharedCollection =>
      'Mã QR mở bộ sưu tập được chia sẻ';

  @override
  String get restNothingCapturedYet => 'Chưa ghi nhận được';

  @override
  String get restYourStudySchedule => 'Lịch học của bạn';

  @override
  String get restUnread => 'Chưa đọc';

  @override
  String get restImagesShowBasicLettersToneMarksAreRetained =>
      'Ảnh thể hiện chữ cái cơ bản; dấu thanh được giữ trong văn bản.';

  @override
  String get restYouMustSignInAgainWithin10Minutes =>
      'Bạn cần đăng nhập lại trong vòng 10 phút để xác thực quyền sở hữu tài khoản.';

  @override
  String get restWatchMovement => 'Xem động tác';

  @override
  String get restShowInPublicExplore => 'Hiện trong khám phá công khai';

  @override
  String get restManage => 'Quản lý';

  @override
  String get restSwitchToLightMode => 'Chuyển sang giao diện sáng';

  @override
  String get restSignInSecurity => 'Đăng nhập & bảo mật';

  @override
  String get restOpenProfile => 'Mở trang cá nhân';

  @override
  String restP0LetSLearnForAFewMinutes(Object? p0) {
    return '$p0. Cùng học vài phút nhé.';
  }

  @override
  String get restPlay => 'Phát';

  @override
  String get restKeepPrivate => 'Để riêng tư';

  @override
  String restSignVideoP0(Object? p0) {
    return 'Video ký hiệu $p0';
  }

  @override
  String get restDataSignVoiceProcesses => 'Dữ liệu SignVoice xử lý';

  @override
  String get restPersonal => 'Cá nhân';

  @override
  String get restCreateACollectionToSaveThisSign =>
      'Tạo một bộ để lưu ký hiệu này.';

  @override
  String get restPasting => 'Đang dán…';

  @override
  String get restFirebaseAcceptedTheSendRequestCheckYourDevice =>
      'Firebase đã nhận yêu cầu gửi. Kiểm tra thông báo trên máy.';

  @override
  String restBeyondAYearP0(Object? p0) {
    return 'Vượt mốc năm · $p0';
  }

  @override
  String get restRefreshReviews => 'Cập nhật lịch ôn';

  @override
  String get restPhoneNotificationsAreNotAllowed =>
      'Chưa cho phép thông báo trên điện thoại.';

  @override
  String get restRefreshPublicCollections => 'Làm mới bộ công khai';

  @override
  String get restYouReAllCaughtUp => 'Bạn đã ôn đủ lúc này!';

  @override
  String get restTextMustContain12000Characters =>
      'Văn bản phải có từ 1 đến 2.000 ký tự.';

  @override
  String get restIncreaseTextSize => 'Tăng cỡ chữ';

  @override
  String get restDeleteCollection => 'Xóa bộ';

  @override
  String get restViewInSequence => 'Xem lần lượt';

  @override
  String get restSharedCollection => 'Bộ được chia sẻ';

  @override
  String get restPhoneNotificationsAreAvailableInTheAndroidApp =>
      'Thông báo trên màn hình điện thoại dùng trong ứng dụng Android. Bạn vẫn có thể xem thông báo tại đây.';

  @override
  String get restNotificationSavedTheServerIsWaitingToRetry =>
      'Đã lưu thông báo; máy chủ đang chờ gửi lại.';

  @override
  String get restSignInSessions => 'Phiên đăng nhập';

  @override
  String restP0SignsP1Saves(int p0, int p1) {
    return '$p0 ký hiệu · $p1 lượt lưu';
  }

  @override
  String get restDeleteNotification => 'Xóa thông báo';

  @override
  String get restSaveFavoriteSigns => 'Lưu ký hiệu yêu thích';

  @override
  String get restPurposeAndProcessors => 'Mục đích và bên xử lý';

  @override
  String get restTranscriptReceived => 'Đã nhận bản chép lời';

  @override
  String get restCancelExport => 'Hủy xuất dữ liệu';

  @override
  String get restOtherSessionsAreRevokedDuringThe7Day =>
      'Các phiên khác bị thu hồi. Trong 7 ngày chờ, tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu trên thông báo ngày xóa. Đăng nhập lại và chọn Hủy yêu cầu trước khi hệ thống thực hiện xóa để mở khóa tài khoản. Sau ngày hẹn, tác vụ xóa chạy khi máy chủ khởi động và mỗi 6 giờ khi hoạt động; máy chủ ngủ hoặc lỗi có thể làm chậm việc xóa.';

  @override
  String get restAfter7DaysYourProfileSettingsSessionsLearning =>
      'Sau 7 ngày, hồ sơ, cài đặt, phiên đăng nhập, tiến độ và lịch sử học, hội thoại, yêu thích, từ và bộ sưu tập cá nhân, ghi chú, thông báo và phần thưởng sẽ bị xóa vĩnh viễn. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Không thể khôi phục sau khi đã xóa.';

  @override
  String get restOnlyYouCanSeeThisNoteEvenWhen =>
      'Chỉ bạn nhìn thấy ghi chú này, kể cả khi chia sẻ bộ.';

  @override
  String get restForExampleDoctorSVisitOrEverydayCommunication =>
      'Ví dụ: “Đi khám bệnh” hoặc “Giao tiếp hằng ngày”. Bạn có thể chọn từ có sẵn trong từ điển.';

  @override
  String get restPrivateNote => 'Ghi chú riêng';

  @override
  String get restViewReward => 'Xem phần thưởng';

  @override
  String get restTwoWayCommunicationInVietnameseSignLanguageFor =>
      'Hỗ trợ giao tiếp hai chiều bằng ngôn ngữ ký hiệu tiếng Việt giữa người điếc, khiếm thính và người nghe.';

  @override
  String get restRevokeSession => 'Thu hồi phiên?';

  @override
  String get restNoUngroupedPersonalWords => 'Chưa có từ riêng chưa xếp bộ';

  @override
  String get rest1SignInToTheSignVoiceAccountYou =>
      '1. Đăng nhập tài khoản SignVoice cần xóa.\n2. Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản.\n3. Nhập mật khẩu hiện tại hoặc đăng nhập lại Google trong 10 phút, nhập XÓA và xác nhận yêu cầu xóa sau 7 ngày.';

  @override
  String get restShareLinkOrCode => 'Liên kết hoặc mã chia sẻ';

  @override
  String get restNotificationPermissionNeeded => 'Cần bật quyền thông báo';

  @override
  String get restNoPublicCollectionsYet => 'Chưa có bộ công khai';

  @override
  String get restCurrentPasswordToChangeEmail =>
      'Mật khẩu hiện tại để đổi email';

  @override
  String get restIncludesProgressAndSentenceExercisesLargeExportsMay =>
      'Gồm tiến độ và bài tập câu. Dữ liệu lớn có thể mất thời gian; hãy thử lại nếu bị gián đoạn.';

  @override
  String get restHideQRCode => 'Ẩn mã QR';

  @override
  String get restNoSignsFound => 'Không tìm thấy ký hiệu';

  @override
  String get restIllustrativeSigns => 'Kết quả ký hiệu minh họa';

  @override
  String get restCollectionCover => 'Ảnh đại diện bộ';

  @override
  String get restSignInToSaveCollection => 'Đăng nhập để lưu bộ';

  @override
  String get restUnableToLoadReviewsRetryWhenConnected =>
      'Chưa tải được lịch ôn. Hãy thử lại khi có kết nối.';

  @override
  String get restUnableToSaveNotificationSettingsPleaseRetry =>
      'Chưa lưu được cài đặt thông báo. Hãy thử lại.';

  @override
  String get restTheWordsMayHaveBeenRemovedFromThe =>
      'Các từ có thể đã được gỡ khỏi thư viện.';

  @override
  String get restViewDataDeletionInstructions => 'Xem hướng dẫn xóa dữ liệu';

  @override
  String get restMultipleSignsHaveTheSameNameVariantsMust =>
      'Có nhiều mẫu cùng tên; cần duyệt biến thể trước khi hiển thị.';

  @override
  String get restTryADifferentNameOrSpelling => 'Thử tên hoặc cách gọi khác.';

  @override
  String get restGuestTrial => 'Phiên dùng thử của khách';

  @override
  String get restUpdating => 'Đang cập nhật…';

  @override
  String get restTranscript => 'Bản chép lời';

  @override
  String get restThisCollectionIsBlockedOthersCannotOpenIts =>
      'Bộ đang bị chặn. Liên kết và QR không thể mở cho người khác. Hãy xem lý do ở trang bộ và gửi lại sau khi chỉnh sửa.';

  @override
  String get restThisDevice => 'Thiết bị hiện tại';

  @override
  String get restPublicCollections => 'Bộ sưu tập công khai';

  @override
  String get restNoVideoForThisSegmentTapNextTo =>
      'Chưa có video cho đoạn này. Bấm tiếp để xem đoạn sau.';

  @override
  String get restMarkAsRead => 'Đánh dấu đã đọc';

  @override
  String get restStudyTime => 'Giờ học';

  @override
  String get restTestPushNotification => 'Thử thông báo đẩy';

  @override
  String get restLoadingNotifications => 'Đang tải thông báo';

  @override
  String get restReplay => 'Phát lại';

  @override
  String get restChecking => 'Đang kiểm tra…';

  @override
  String get restSignUp => 'Đăng ký';

  @override
  String get restChooseAnExistingCollectionOrCreateOne =>
      'Chọn một bộ có sẵn hoặc tạo bộ mới.';

  @override
  String get restDiscardSelection => 'Bỏ lựa chọn';

  @override
  String get restYourRightsAndDataDeletion => 'Quyền và xóa dữ liệu';

  @override
  String get restSpeechSign => 'Giọng nói → Ký hiệu';

  @override
  String restTodaySGoalP0P1P2(Object? p0, Object? p1, Object? p2) {
    return 'Mục tiêu hôm nay: $p0/$p1 $p2';
  }

  @override
  String get restViewTheQuickGuide => 'Xem hướng dẫn nhanh';

  @override
  String get restReceiveUpdates => 'Nhận cập nhật';

  @override
  String get restLetPeopleFindThisCollectionInSignVoiceTurning =>
      'Để mọi người tìm bộ trong SignVoice. Tắt mục này vẫn giữ liên kết riêng.';

  @override
  String get restNewWordsAndReviewRemindersWillAppearHere =>
      'Từ mới và lời nhắc ôn tập sẽ xuất hiện tại đây.';

  @override
  String get restRewardsAreTemporarilyDisabled => 'Phần thưởng đang tạm tắt.';

  @override
  String get restNoSignVideoYet => 'Chưa có video ký hiệu';

  @override
  String get restDataDeletedYouAreStillSignedIn =>
      'Đã xóa dữ liệu. Tài khoản vẫn đăng nhập.';

  @override
  String get restUnableToCompleteThisActionCheckNotificationPermissions =>
      'Chưa thực hiện được. Hãy kiểm tra quyền thông báo và thử lại.';

  @override
  String get restAddAtLeastOneLibraryWordForOthers =>
      'Thêm ít nhất một từ thư viện để người khác có nội dung xem. Từ riêng vẫn chỉ thuộc tài khoản của bạn.';

  @override
  String get restShareCollection => 'Chia sẻ bộ';

  @override
  String get restPreviousImage => 'Ảnh trước';

  @override
  String get restSpeakOrTypeVietnameseToSeeTheCorresponding =>
      'Nói hoặc nhập văn bản để xem ký hiệu tương ứng.';

  @override
  String restAchievementP0(Object? p0) {
    return 'Chinh phục · $p0';
  }

  @override
  String get restSignsFollowWordsPhrasesInTheTextThis =>
      'Ký hiệu theo từ/cụm từ trong văn bản. Chưa phải bản dịch ngữ pháp ngôn ngữ ký hiệu.';

  @override
  String get restRecentlyPublished => 'Mới xuất bản';

  @override
  String get restUseNow => 'Dùng ngay';

  @override
  String restImageP0P1SwipeToFollowTheMovement(Object? p0, Object? p1) {
    return 'Ảnh $p0/$p1 · Vuốt để xem thứ tự động tác';
  }

  @override
  String get restRemoveSignFromCollection => 'Bỏ ký hiệu khỏi bộ?';

  @override
  String get restPrivacyPolicy => 'Chính sách quyền riêng tư';

  @override
  String get restCameraAndMicrophone => 'Camera và microphone';

  @override
  String get restUnableToOpenNotificationPleaseRetry =>
      'Chưa mở được thông báo. Hãy thử lại.';

  @override
  String get restDeletePersonalWord => 'Xóa từ riêng';

  @override
  String get restNextReminder => 'Lần nhắc tiếp theo';

  @override
  String get restDecreaseTextSize => 'Giảm cỡ chữ';

  @override
  String get restNameAZ => 'Tên: A–Z';

  @override
  String get restClaimViewRewards => 'Nhận / Xem phần thưởng';

  @override
  String get restExactRemindersAreNotAllowedAndroidMayDelay =>
      'Chưa cho phép nhắc đúng giờ. Android có thể trì hoãn lịch đã đặt.';

  @override
  String get restFindingSigns => 'Đang tìm ký hiệu…';

  @override
  String get restFavorites => 'Yêu thích';

  @override
  String get restPleaseSpeakClearlyInVietnamese =>
      'Hãy nói rõ ràng bằng tiếng Việt';

  @override
  String get restExactReminderPermissionChecked =>
      'Đã kiểm tra quyền nhắc đúng giờ.';

  @override
  String get restPreviewImagesWatchTheVideoToFollowThe =>
      'Ảnh xem trước; xem video để theo dõi động tác.';

  @override
  String restFingerspellP0(Object? p0) {
    return 'Đánh vần $p0';
  }

  @override
  String get restDescriptionOptional => 'Mô tả (không bắt buộc)';

  @override
  String get restLinkGoogle => 'Liên kết Google';

  @override
  String get restExplore => 'Khám phá';

  @override
  String get restPreviouslyLoadedDataMayBeOutOfDate =>
      'Dữ liệu lần tải trước, có thể chưa cập nhật.';

  @override
  String get restTapTranslateToSeeSigns => 'Nhấn “Dịch” để xem ký hiệu.';

  @override
  String get restSubmittedAwaitingReview => 'Đã gửi · Chờ kiểm tra';

  @override
  String get restCollections => 'Bộ sưu tập';

  @override
  String get restCheckIfRemindersStopWhenTheScreenIs =>
      'Kiểm tra nếu mất nhắc khi tắt màn hình';

  @override
  String get restSessionRevoked => 'Đã thu hồi phiên đăng nhập.';

  @override
  String restP0P1Milestones(Object? p0, int p1) {
    return '$p0/$p1 mốc';
  }

  @override
  String restP0P1P2Rewards(Object? p0, Object? p1, int p2) {
    return '$p0, $p1, $p2 phần thưởng';
  }

  @override
  String get restCodeCopied => 'Đã sao chép mã.';

  @override
  String get restRevoke => 'Thu hồi';

  @override
  String get restSaturday => 'Thứ Bảy';

  @override
  String get restManageCollection => 'Quản lý bộ';

  @override
  String get restAddToCollection => 'Thêm vào bộ sưu tập';

  @override
  String get restThisCollectionIsEmpty => 'Bộ sưu tập đang trống';

  @override
  String get restUndo => 'Hoàn tác';

  @override
  String get restNotificationsAreNotAllowedEnableThemInApp =>
      'Chưa có quyền thông báo. Hãy bật trong Cài đặt ứng dụng rồi thử lại.';

  @override
  String get restEnterAVietnameseWord => 'Nhập từ tiếng Việt';

  @override
  String get restScheduledStudyReminders => 'Nhắc học theo lịch';

  @override
  String restP0HoursAgo(int p0) {
    return '$p0 giờ trước';
  }

  @override
  String get restUnableToChooseAnImagePleaseRetry =>
      'Chưa chọn được ảnh. Hãy thử lại.';

  @override
  String restP0P1P2SignsP3(Object? p0, Object? p1, int p2, Object? p3) {
    final intl.NumberFormat p2NumberFormat = intl.NumberFormat.decimalPattern(
      localeName,
    );
    final String p2String = p2NumberFormat.format(p2);

    return '$p0–$p1 / $p2String ký hiệu$p3';
  }

  @override
  String get restDataDeletionInstructions => 'Hướng dẫn xóa dữ liệu';

  @override
  String get restPublishCollectionInExplore => 'Đăng bộ lên khám phá?';

  @override
  String get restNoActiveSessions => 'Không có phiên hoạt động.';

  @override
  String get restJustNow => 'Vừa xong';

  @override
  String get restExploreANewTopic => 'Khám phá chủ đề mới';

  @override
  String get restUnableToSubmitReportPleaseRetry =>
      'Chưa gửi được báo cáo. Hãy thử lại.';

  @override
  String get restConversationHistoryDeleted => 'Đã xóa lịch sử hội thoại.';

  @override
  String get restEveryLearningSessionIsAStepForward =>
      'Mỗi lần học đều là một bước tiến.';

  @override
  String get restTodaySReminderTimeHasPassedTheApp =>
      'Giờ nhắc hôm nay đã qua. Ứng dụng sẽ nhắc vào ngày kế tiếp trong lịch.';

  @override
  String get restKeepEditing => 'Chỉnh sửa tiếp';

  @override
  String get restYourNote => 'Ghi chú của bạn';

  @override
  String get restNoNotificationsYet => 'Chưa có thông báo';

  @override
  String get restAddNote => 'Thêm ghi chú';

  @override
  String get restThursday => 'Thứ Năm';

  @override
  String get restDuringThe7DayWaitingPeriodOtherSessions =>
      'Trong 7 ngày chờ, các phiên khác bị thu hồi. Tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu. Đăng nhập lại để hủy trước khi hệ thống thực hiện xóa.';

  @override
  String get restDeleteData => 'Xóa dữ liệu';

  @override
  String get restTranslate => 'Dịch';

  @override
  String get restReviewThisCollection => 'Ôn bộ này';

  @override
  String get restIssueToReport => 'Vấn đề cần báo cáo';

  @override
  String get restAllowSignVoiceToRunInTheBackgroundIn =>
      'Cho phép SignVoice hoạt động nền trong cài đặt pin.';

  @override
  String get restSignCollections => 'Bộ sưu tập ký hiệu';

  @override
  String get restWednesday => 'Thứ Tư';

  @override
  String get restDisableShareCode => 'Tắt mã chia sẻ';

  @override
  String get restSendTheCurrentNameCoverImageDescriptionAnd =>
      'Gửi tên, ảnh đại diện, mô tả và các từ thư viện hiện tại cho quản trị. Từ riêng, ghi chú và tiến độ không được gửi. Bộ vẫn giữ trạng thái hiện tại trong lúc chờ.';

  @override
  String get restNoAchievementsOfThisTypeYetKeepLearning =>
      'Chưa có thành tựu loại này. Tiếp tục học để mở khóa.';

  @override
  String get restStudyScheduleSaved => 'Đã lưu lịch học.';

  @override
  String get restProfileSavedToTheServer => 'Đã lưu hồ sơ trên máy chủ.';

  @override
  String get restHowWouldYouLikeToCommunicate =>
      'Bạn muốn giao tiếp theo cách nào?';

  @override
  String restPreviewVideoP0(Object? p0) {
    return 'Xem trước video $p0';
  }

  @override
  String get restNoDetailedInstructionsForThisSignYet =>
      'Chưa có hướng dẫn chi tiết cho ký hiệu này.';

  @override
  String get restTestReminderIn1Minute => 'Thử nhắc sau 1 phút';

  @override
  String get restReason => 'Lý do';

  @override
  String get restDescribeTheIssueUsingAtLeast5Characters =>
      'Mô tả vấn đề bằng ít nhất 5 ký tự.';

  @override
  String get restCreatePersonalWord => 'Tạo từ riêng';

  @override
  String get restEditCollection => 'Chỉnh sửa bộ';

  @override
  String get restPopular => 'Phổ biến';

  @override
  String get restTermsOfUse => 'Điều khoản sử dụng';

  @override
  String get restUnableToMarkNotificationPleaseRetry =>
      'Chưa đánh dấu được thông báo. Hãy thử lại.';

  @override
  String get restUnableToSavePleaseRetry => 'Chưa lưu được. Hãy thử lại.';

  @override
  String get restYourSpeechOrTextAppearsHere =>
      'Lời nói hoặc văn bản của bạn hiện ở đây.';

  @override
  String get restRemoveFromCollection => 'Bỏ khỏi bộ';

  @override
  String get restDictionaryWordsNotesAndProgressAreKeptPersonal =>
      'Các từ trong từ điển, ghi chú và tiến độ vẫn được giữ. Từ riêng sẽ được giữ trong danh sách chưa xếp bộ để bạn thêm lại vào bộ khác.';

  @override
  String get restDeselect => 'Bỏ chọn';

  @override
  String restSignP0TopicP1(Object? p0, Object? p1) {
    return 'Ký hiệu: $p0, chủ đề $p1';
  }

  @override
  String get restSignDetails => 'Chi tiết ký hiệu';

  @override
  String restP0PublicSigns(int p0) {
    return '$p0 ký hiệu công khai';
  }

  @override
  String get restOpenSignVideo => 'Mở video ký hiệu';

  @override
  String restThisDeletesAllP0ConversationsInYourAccount(int p0) {
    return 'Thao tác này xóa tất cả $p0 hội thoại trong tài khoản, kể cả các trang khác. Không thể hoàn tác.';
  }

  @override
  String get restReturnToTheAppAfterCheckingSettings =>
      'Quay lại ứng dụng sau khi kiểm tra cài đặt.';

  @override
  String get restNoWordsToLookUp => 'Không có từ để tra ký hiệu.';

  @override
  String get restAboutTheApp => 'Thông tin ứng dụng';

  @override
  String get restTodaySReview => 'Ôn tập hôm nay';

  @override
  String get restKeepChoosing => 'Chọn tiếp';

  @override
  String get restGoodMorning => 'Chào buổi sáng,';

  @override
  String get restOpenWebsite => 'Mở bản web';

  @override
  String get restAbout => 'Trang giới thiệu';

  @override
  String get restReportContent => 'Báo cáo nội dung';

  @override
  String get restUnableToRevealCodePleaseRetry =>
      'Chưa mở được mã. Hãy thử lại.';

  @override
  String get restTopics => 'Chủ đề';

  @override
  String get restManageConversations => 'Quản lý hội thoại';

  @override
  String get restUseDefaultAvatarColor => 'Dùng màu đại diện mặc định';

  @override
  String restP0ReachedP1OfP2Milestones(Object? p0, Object? p1, int p2) {
    return '$p0, đã đạt $p1 trên $p2 mốc';
  }

  @override
  String get restPermissionsHelp => 'Quyền & hỗ trợ';

  @override
  String get restYouHaveUnsavedChangesTapSaveSettingsTo =>
      'Bạn có thay đổi chưa lưu. Bấm “Lưu cài đặt” để áp dụng lịch mới.';

  @override
  String get restDeleting => 'Đang xóa…';

  @override
  String get restEditPersonalWord => 'Chỉnh sửa từ riêng';

  @override
  String get restYouCanStillFindThisSignInThe =>
      'Bạn vẫn tìm được ký hiệu này trong từ điển.';

  @override
  String get restSpeakAloud => 'Phát giọng nói';

  @override
  String get restStartWithAFewFamiliarSigns =>
      'Bắt đầu với vài ký hiệu quen thuộc.';

  @override
  String get restPressToSearch => 'Phím / để tìm kiếm';

  @override
  String restP0ItemsPageP1P2(int p0, Object? p1, Object? p2) {
    return '$p0 mục · Trang $p1/$p2';
  }

  @override
  String restContinueP0(Object? p0) {
    return 'Học tiếp: $p0';
  }

  @override
  String restP0PersonalWordsOnlyYouCanSeeThem(int p0) {
    return '$p0 từ riêng · chỉ bạn nhìn thấy';
  }

  @override
  String restP0FingerspellP1(Object? p0, Object? p1) {
    return '$p0 · đánh vần “$p1”';
  }

  @override
  String get restAddYourFirstSign => 'Thêm ký hiệu đầu tiên';

  @override
  String get restPersonalWordOnlyYouCanSeeIt => 'Từ riêng · chỉ bạn thấy';

  @override
  String get restAdditionalDetails => 'Mô tả thêm';

  @override
  String get restLater => 'Để sau';

  @override
  String get restLoadingReviews => 'Đang tải lịch ôn…';

  @override
  String get restThisConversationWillBeRemovedFromHistory =>
      'Hội thoại này sẽ được xóa khỏi lịch sử.';

  @override
  String get restExploreLessons => 'Khám phá bài học';

  @override
  String get restAllConversationsForThisAccountWillBeDeleted =>
      'Chỉ toàn bộ hội thoại của tài khoản này bị xóa trên máy chủ; các dữ liệu khác được giữ nguyên.';

  @override
  String restP0P1Days(Object? p0, int p1) {
    return '$p0–$p1 ngày';
  }

  @override
  String get restConversationCopied => 'Đã sao chép hội thoại.';

  @override
  String get restReload => 'Tải lại';

  @override
  String get restNoDictionaryEntrySelected => 'Chưa chọn mục từ điển.';

  @override
  String get restClearFiltersToDeleteAll => 'Bỏ bộ lọc để xóa tất cả';

  @override
  String get restTestNotificationSentToYourPhone =>
      'Đã gửi thông báo thử trên điện thoại.';

  @override
  String restIPP0(Object? p0) {
    return 'IP: $p0';
  }

  @override
  String get restEnabling => 'Đang bật…';

  @override
  String get learnNoHandsRetry => 'Không thấy tay. Hãy thử lại.';

  @override
  String get restSaveSettings => 'Lưu cài đặt';

  @override
  String get restTryAShorterNameOrADifferentSpelling =>
      'Thử tên ngắn hơn hoặc cách gọi khác.';

  @override
  String restP0P1YouRetainAllYourDataAnd(Object? p0, Object? p1) {
    return '$p0. $p1 Bạn vẫn giữ toàn bộ dữ liệu và có thể chỉnh sửa bộ.';
  }

  @override
  String get restThisEntryHasNoUsableImagesOrVideo =>
      'Mục từ chưa có ảnh/video dùng được.';

  @override
  String get restCurrent => 'Hiện tại';

  @override
  String
  get restDeleteFavoritesConversationsLookupHistoryLearningProgressNotes =>
      'Xóa yêu thích, hội thoại, lịch sử tra cứu, tiến độ học, ghi chú, bộ sưu tập, thông báo và cài đặt. Không thể hoàn tác. Tài khoản và đăng nhập được giữ; phần thưởng trọn đời được giữ để tránh cấp trùng.';

  @override
  String get restCommunityCollectionsWillAppearHereExploreThePublic =>
      'Các bộ được cộng đồng chia sẻ sẽ xuất hiện tại đây. Bạn có thể khám phá từ điển công khai trong lúc chờ bộ mới.';

  @override
  String get restChooseFromLibrary => 'Chọn từ thư viện';

  @override
  String get restExportPersonalData => 'Xuất dữ liệu cá nhân';

  @override
  String get restUnableToDeleteNotificationPleaseRetry =>
      'Chưa xóa được thông báo. Hãy thử lại.';

  @override
  String get restTheseWordsHaveNotBeenAddedToThe =>
      'Các từ này chưa được thêm vào bộ.';

  @override
  String get restCloseNotification => 'Đóng thông báo';

  @override
  String get restTestReminderScheduledFor1MinuteFromNow =>
      'Đã hẹn nhắc thử sau 1 phút. Bạn có thể tắt màn hình để kiểm tra.';

  @override
  String get restUnableToOpenSharingUseCopyLinkAnd =>
      'Chưa mở được trình chia sẻ. Dùng “Sao chép liên kết” rồi dán vào Zalo hoặc tin nhắn.';

  @override
  String get restUnableToReadTheClipboardPressAndHold =>
      'Không đọc được bộ nhớ sao chép. Nhấn giữ trong ô để dán.';

  @override
  String get restChooseLibraryWordsImagesAndVideosAreShared =>
      'Chọn từ từ thư viện. Ảnh và video được dùng chung, không cần tải lên lại.';

  @override
  String restDeleteAllP0Conversations(int p0) {
    return 'Xóa toàn bộ $p0 hội thoại?';
  }

  @override
  String get restWaiting => 'Đang chờ';

  @override
  String get restEditNote => 'Sửa ghi chú';

  @override
  String get restCreateCollection => 'Tạo bộ sưu tập';

  @override
  String get restLinkCopied => 'Đã sao chép liên kết.';

  @override
  String get restSaveToTheAppSDocumentsFolderOn =>
      'Lưu vào Documents của ứng dụng trên thiết bị';

  @override
  String get restRequestDeletionAfter7Days => 'Yêu cầu xóa sau 7 ngày';

  @override
  String get restTranslating => 'Đang dịch…';

  @override
  String get restCopyCode => 'Sao chép mã';

  @override
  String get restNameZA => 'Tên: Z–A';

  @override
  String get restUnableToChangeAvatarPleaseRetry =>
      'Chưa đổi được ảnh. Hãy thử lại.';

  @override
  String get restShowQRCode => 'Hiện mã QR';

  @override
  String get restConversationActions => 'Thao tác hội thoại';

  @override
  String get restSaveThisConversation => 'Lưu hội thoại này';

  @override
  String get restNoFavoriteSignsYet => 'Chưa có ký hiệu yêu thích';

  @override
  String get restStatsGoals => 'Thống kê & mục tiêu';

  @override
  String get restSpeakAgain => 'Nói lại';

  @override
  String get restLoadMoreConversations => 'Tải thêm hội thoại';

  @override
  String get restUseTheCameraToRecognizeSignsAndTurn =>
      'Dùng camera nhận diện ký hiệu và chuyển thành lời nói.';

  @override
  String get restOnlyYouCanSeePersonalWordsPreviouslyCreated =>
      'Từ riêng chỉ bạn nhìn thấy. Các từ đã tạo trước đây vẫn nằm trong “Thêm từ riêng đã có”.';

  @override
  String get restSaveCollection => 'Lưu bộ';

  @override
  String restP0P1WordsRemembered(Object? p0, int p1) {
    return 'Đã nhớ $p0/$p1 từ';
  }

  @override
  String get restNameMustBe250Characters => 'Tên cần từ 2 đến 50 ký tự.';

  @override
  String get restSearchSigns => 'Tìm kiếm ký hiệu';

  @override
  String get restChooseAnIssueReportsAreReviewedAndDo =>
      'Chọn vấn đề bạn gặp. Báo cáo được gửi để kiểm tra, không tự động chặn bộ. Danh tính của bạn không hiện cho nhân viên.';

  @override
  String get restChooseAStudyTimeBetween0800And =>
      'Chọn giờ học trong khoảng 08:00–21:59.';

  @override
  String restPerseveranceP0(Object? p0) {
    return 'Bền bỉ · $p0';
  }

  @override
  String get restRemoveAvatar => 'Bỏ ảnh đại diện';

  @override
  String get restOpeningReview => 'Đang mở bài ôn…';

  @override
  String get restShareViaApp => 'Chia sẻ qua ứng dụng';

  @override
  String get restAchieved => 'đã đạt';

  @override
  String restYouEarnedP0Rewards(int p0) {
    return 'Bạn đã nhận $p0 phần thưởng!';
  }

  @override
  String get restTapTheHeartToSaveSignsHere =>
      'Nhấn vào trái tim để lưu ký hiệu tại đây.';

  @override
  String get restDeleteLearningAndPersonalData =>
      'Xóa dữ liệu học tập và cá nhân';

  @override
  String get restDataActionsRequireAServerConnection =>
      'Các thao tác dữ liệu cần kết nối backend.';

  @override
  String restRewardIllustrationP0(Object? p0) {
    return 'Minh họa phần thưởng $p0';
  }

  @override
  String restCompletedP0P1Milestones(Object? p0, int p1) {
    return 'Đã hoàn thành $p0/$p1 mốc';
  }

  @override
  String get rest1Year365Days => '1 năm · 365 ngày';

  @override
  String get restSunday => 'Chủ nhật';

  @override
  String get restSigns => 'Ký hiệu';

  @override
  String get restTuesday => 'Thứ Ba';

  @override
  String get restTestScheduledAndroidMayDelayItBecauseExact =>
      'Đã hẹn thử. Android có thể nhắc trễ vì chưa cho phép nhắc đúng giờ.';

  @override
  String restStudyReminderAtP0P1(Object? p0, Object? p1) {
    return 'Nhắc học lúc $p0:$p1';
  }

  @override
  String get restDeviceScheduleCheckedAgain =>
      'Đã kiểm tra lại lịch trên điện thoại.';

  @override
  String get restCheckWhetherYourPhoneDisplaysNotifications =>
      'Kiểm tra điện thoại có hiển thị thông báo';

  @override
  String get restPleaseEnterYourCurrentPassword =>
      'Vui lòng nhập mật khẩu hiện tại.';

  @override
  String get restPublicNavigation => 'Điều hướng công khai';

  @override
  String get restRepeatOn => 'Lặp lại vào';

  @override
  String get restReturnToTheCollectionAndChooseAddWords =>
      'Quay lại bộ và chọn Thêm từ → Tạo từ riêng.';

  @override
  String get restFindCollectionsPeopleHaveChosenToSharePopularity =>
      'Tìm bộ được mọi người chủ động chia sẻ. Phổ biến dựa trên lượt lưu trong 30 ngày qua. Xem trước và lưu một bản riêng để học theo cách của bạn.';

  @override
  String get restStartRecognition => 'Bắt đầu nhận diện';

  @override
  String restRemoveFavoriteP0(Object? p0) {
    return 'Bỏ yêu thích $p0';
  }

  @override
  String get restLinkingGoogle => 'Đang liên kết Google…';

  @override
  String get restReloadNote => 'Tải lại ghi chú';

  @override
  String get restCancelRequest => 'Hủy yêu cầu';

  @override
  String get restDeleteHistory => 'Xóa lịch sử?';

  @override
  String get restTestNotificationNow => 'Thử thông báo ngay';

  @override
  String restLearnNowP0P1Words(Object? p0, int p1) {
    return 'Học ngay: $p0 ($p1 từ)';
  }

  @override
  String get restUnableToCopySelectAndCopyTheCode =>
      'Không sao chép được. Bạn có thể chọn và sao chép mã bên dưới.';

  @override
  String get restLoadingSignExample => 'Đang tải mẫu ký hiệu';

  @override
  String get restExampleXinChOCMNVietnamese => 'Ví dụ: Xin chào, cảm ơn';

  @override
  String get restTurnOnMicrophone => 'Bật micro';

  @override
  String get restThePersonalWordAndItsImagesWillBe =>
      'Từ riêng và ảnh của từ sẽ bị xóa khỏi tài khoản. Thao tác này không thể hoàn tác.';

  @override
  String get restLoadPrivateImage => 'Tải ảnh riêng';

  @override
  String get restShareCode => 'Mã chia sẻ';

  @override
  String get restChoosingImage => 'Đang chọn ảnh...';

  @override
  String get restProgress => 'Tiến độ';

  @override
  String get restThisRecordWillBeDeletedFromTheServer =>
      'Bản ghi này sẽ được xóa trên máy chủ.';

  @override
  String get restEnterACollectionName => 'Nhập tên bộ sưu tập.';

  @override
  String get restOpeningLibrary => 'Đang mở thư viện…';

  @override
  String get restChooseAStudyTimeAndDaysThatSuit =>
      'Chọn giờ và ngày học phù hợp với bạn.';

  @override
  String get restCommunicate => 'Giao tiếp';

  @override
  String get restYouHaveNoCollectionsYet => 'Bạn chưa có bộ sưu tập';

  @override
  String get restBatteryAndBackgroundActivity => 'Pin và hoạt động nền';

  @override
  String get restSubmitForReview => 'Gửi kiểm tra';

  @override
  String get restAllowed => 'Đã cho phép';

  @override
  String restAddP0Signs(int p0) {
    return 'Thêm $p0 ký hiệu';
  }

  @override
  String get restIHaveACodeOrLink => 'Tôi có mã hoặc liên kết';

  @override
  String get restNoPublishedSignsForThisSegmentYet =>
      'Chưa có ký hiệu đã xuất bản cho đoạn này.';

  @override
  String get restViewSigns => 'Xem ký hiệu';

  @override
  String restP0SignsP1DueForReview(int p0, Object? p1) {
    return '$p0 ký hiệu · $p1 cần ôn';
  }

  @override
  String get restThisDeviceWillNeedToSignInAgain =>
      'Thiết bị này sẽ phải đăng nhập lại.';

  @override
  String get restUnableToSendPushCheckYourConnectionAnd =>
      'Chưa gửi được push. Hãy kiểm tra mạng và đăng ký thiết bị.';

  @override
  String get restNotificationDeleted => 'Đã xóa thông báo';

  @override
  String get restRequestPermanentDeletionInSignVoice =>
      'Yêu cầu xóa vĩnh viễn trong SignVoice';

  @override
  String get restStartWithASmallCollection => 'Bắt đầu với một bộ nhỏ';

  @override
  String get restUnableToLoadRewardsPleaseRetry =>
      'Chưa tải được phần thưởng. Hãy thử lại.';

  @override
  String restP0Earned(Object? p0) {
    return '$p0 đã nhận';
  }

  @override
  String get restHelloWelcomeToSignVoice =>
      'Xin chào, chào mừng bạn đến với SignVoice';

  @override
  String get restImportCollection => 'Nhận bộ sưu tập';

  @override
  String get restFullScreen => 'Toàn màn hình';

  @override
  String get restSearchConversations => 'Tìm kiếm hội thoại...';

  @override
  String get restViewAll => 'Xem tất cả';

  @override
  String get restNoPublishedSignsYet => 'Chưa có ký hiệu được xuất bản.';

  @override
  String get restMonday => 'Thứ Hai';

  @override
  String get restResubmitForReview => 'Gửi lại để kiểm tra';

  @override
  String get restSeeMovementsClearlyAndExploreWordsByTopic =>
      'Xem rõ động tác, khám phá từ theo chủ đề.';

  @override
  String get restCreateSignInPassword => 'Tạo mật khẩu đăng nhập';

  @override
  String get restToday => 'Hôm nay';

  @override
  String get restLearningSpace => 'Không gian học';

  @override
  String get restSignSpeech => 'Ký hiệu → Giọng nói';

  @override
  String get restNoCodeOrLinkInTheClipboard =>
      'Chưa có mã hoặc liên kết trong bộ nhớ sao chép.';

  @override
  String get restUnableToLoadSignsYourTextHasBeen =>
      'Không tải được ký hiệu. Văn bản của bạn vẫn được giữ nguyên.';

  @override
  String get restListening => 'Đang nghe giọng nói…';

  @override
  String get restExample => 'Ví dụ';

  @override
  String get restFingerspellingFallback => 'Đánh vần thay thế';

  @override
  String get restScanWithAnotherPhoneSCameraToOpen =>
      'Dùng camera điện thoại khác quét mã để mở bộ.';

  @override
  String restEnlargeP0ImageP1(Object? p0, Object? p1) {
    return 'Phóng to $p0, ảnh $p1';
  }

  @override
  String get restSearchSignsInCollection => 'Tìm ký hiệu trong bộ';

  @override
  String get restSaveNote => 'Lưu ghi chú';

  @override
  String get restYouReceiveAnIndependentCopyOfTheLibrary =>
      'Bạn nhận một bản độc lập gồm các từ thư viện. Từ riêng, ghi chú và tiến độ của người chia sẻ không được sao chép.';

  @override
  String get restNoMatchingCollections => 'Chưa tìm thấy bộ phù hợp';

  @override
  String get restSomeReviewsCouldNotBeLoaded => 'Chưa tải đủ lịch ôn tập.';

  @override
  String get restSpeakOrType => 'Nói hoặc nhập văn bản';

  @override
  String
  get restYourProfileSettingsSessionsConversationsFavoritesLookupHistory =>
      'Hồ sơ, cài đặt, phiên đăng nhập, hội thoại, yêu thích, lịch sử tra cứu, tiến độ và lịch sử học, từ và bộ sưu tập cá nhân, ghi chú, thông báo, phần thưởng và snapshot khôi phục sẽ bị xóa vĩnh viễn. Chỉ giữ dấu vết kiểm toán đã ẩn danh. Nếu không đăng nhập được, xem email hỗ trợ trên trang web /data-deletion qua nút Mở bản web bên dưới. Cung cấp tên tài khoản và phương thức đăng nhập để người vận hành xác minh quyền sở hữu và xác nhận phạm vi xử lý trước khi thực hiện. Không gửi mật khẩu, mã OTP hoặc mã truy cập. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung; hạn dùng thử độc lập giữ mã băm thiết bị và thời điểm để bảo toàn tính toàn vẹn và chống lạm dụng. Các mã không còn liên kết với hồ sơ đã xóa. Nhật ký vận hành dạng file và bản sao lưu cần được người vận hành xác nhận cách xử lý riêng.';

  @override
  String get restReportReceivedStaffWillReviewTheContent =>
      'Đã ghi nhận báo cáo. Nhân viên sẽ kiểm tra nội dung.';

  @override
  String restMilestoneProgressP0(Object? p0) {
    return 'Tiến độ mốc $p0';
  }

  @override
  String get restCategory => 'Danh mục';

  @override
  String get restTheScheduledDate => 'ngày đã hẹn';

  @override
  String get restGroupSignsBySituationAndReviewYourWay =>
      'Gom ký hiệu theo tình huống và ôn theo cách của bạn.';

  @override
  String get restCloseImportDialog => 'Đóng hộp nhận bộ';

  @override
  String get restPasteHere => 'Dán vào đây';

  @override
  String get restSelectAtLeastOneStudyDay => 'Chọn ít nhất một ngày học.';

  @override
  String get restAMilestoneToBeProudOf => 'Một dấu mốc đáng tự hào';

  @override
  String get restShareTheCoverImageAndLibraryWordsYour =>
      'Chia sẻ ảnh đại diện và các từ thư viện trong bộ. Từ riêng, ghi chú và tiến độ của bạn không được chia sẻ.';

  @override
  String get restPleaseEnterADescription => 'Vui lòng nhập mô tả.';

  @override
  String restReviewP0Sentences(int p0) {
    return 'Ôn $p0 câu';
  }

  @override
  String get restSignDictionary => 'Từ điển ký hiệu';

  @override
  String get restSpeech => 'Giọng nói';

  @override
  String get restEveryoneCanFindTheNameCoverImageDescription =>
      'Mọi người sẽ tìm được tên, ảnh đại diện, mô tả và các từ thư viện trong bộ. Từ riêng, ghi chú và tiến độ không được chia sẻ. Bạn có thể gỡ bộ bất cứ lúc nào.';

  @override
  String restP0DaysToGo(int p0) {
    return 'Còn $p0 ngày';
  }

  @override
  String get restGoToPage => 'Đến trang';

  @override
  String get restSignVoiceSupportsCommunicationAndSignLanguageReferenceCheck =>
      'SignVoice hỗ trợ giao tiếp và tham khảo ngôn ngữ ký hiệu. Hãy kiểm tra lại kết quả nhận diện trước khi sử dụng trong giao tiếp quan trọng.';

  @override
  String get restTheAppRequestsPermissionOnlyWhenYouUse =>
      'Ứng dụng chỉ yêu cầu quyền khi bạn sử dụng chức năng tương ứng. Khung hình camera được gửi tới dịch vụ AI của SignVoice để nhận diện và không chủ động lưu video. Giọng nói được xử lý qua dịch vụ nhận dạng của thiết bị hoặc trình duyệt; văn bản bạn chọn lưu có thể được giữ trong lịch sử hội thoại.';

  @override
  String get restGoogleLinked => 'Đã liên kết Google';

  @override
  String restYourAccountWillBePermanentlyDeletedOnP0(Object? p0, int p1) {
    return 'Tài khoản sẽ bị xóa vĩnh viễn vào $p0 (còn $p1 ngày). Tài khoản chỉ có thể xem dữ liệu hoặc hủy yêu cầu.';
  }

  @override
  String restStopPreviewP0(Object? p0) {
    return 'Dừng xem trước $p0';
  }

  @override
  String get restCloseThisWindowAndOpenTheSignAgain =>
      'Đóng cửa sổ này và mở lại mẫu để xem phiên bản mới.';

  @override
  String get restRepeatOnSelectedDays => 'Lặp lại vào các ngày đã chọn.';

  @override
  String get restSaveJSONFile => 'Lưu tệp JSON';

  @override
  String get restSaveContentFromACommunicationSessionToView =>
      'Lưu nội dung từ một phiên giao tiếp để xem lại tại đây.';

  @override
  String get restDeleteAll => 'Xóa tất cả';

  @override
  String get restSearchCollections => 'Tìm bộ sưu tập';

  @override
  String get restDiscardSelectedWords => 'Bỏ các từ đang chọn?';

  @override
  String get restCollectionResubmittedForReview => 'Đã gửi lại bộ để kiểm tra.';

  @override
  String get restSignsYouHaveSaved => 'Các mẫu ký hiệu bạn đã lưu.';

  @override
  String get restChooseAnIssueToReview => 'Chọn vấn đề cần kiểm tra.';

  @override
  String restP0WordsInProgress(int p0) {
    return '$p0 từ đang học';
  }

  @override
  String restFavoriteP0(Object? p0) {
    return 'Yêu thích $p0';
  }

  @override
  String get restUseACollectionLinkOrA32Character =>
      'Dùng liên kết bộ sưu tập hoặc mã chia sẻ gồm 32 ký tự.';

  @override
  String restOptionsForSignP0(Object? p0) {
    return 'Tùy chọn ký hiệu $p0';
  }

  @override
  String get restExploreTheDictionary => 'Khám phá từ điển';

  @override
  String get restAdding => 'Đang thêm…';

  @override
  String get restStop => 'Dừng';

  @override
  String get restLoadingVideo => 'Đang tải video…';

  @override
  String get restOpenNavigation => 'Mở điều hướng';

  @override
  String get restAddFavorite => 'Thêm yêu thích';

  @override
  String get restRefreshCollection => 'Làm mới bộ';

  @override
  String get restSetStudySchedule => 'Đặt lịch học';

  @override
  String get restPasteALinkOrCodeYouReceivedTo =>
      'Dán liên kết hoặc mã bạn nhận để xem trước bộ của người khác.';

  @override
  String get restWordSentenceReviews => 'lượt ôn từ/câu';

  @override
  String get restInUse => 'Đang dùng';

  @override
  String get restSubmitting => 'Đang gửi…';

  @override
  String get restChooseUngroupedPersonalWordsIncludingWordsYouCreated =>
      'Chọn từ riêng chưa xếp bộ, bao gồm những từ bạn đã tạo trước đây. Ảnh và nội dung được giữ nguyên.';

  @override
  String get restClaim => 'Nhận';

  @override
  String restLastActiveP0(Object? p0) {
    return 'Hoạt động gần nhất: $p0';
  }

  @override
  String restP0P1(Object? p0, Object? p1) {
    return '$p0, $p1';
  }

  @override
  String get restSignInToEarnLearningRewards =>
      'Đăng nhập để nhận phần thưởng học tập.';

  @override
  String restDeleteP0Conversations(int p0) {
    return 'Xóa $p0 hội thoại';
  }

  @override
  String get restGoogleLinkedYouCanUseGoogleToSign =>
      'Đã liên kết Google. Bạn có thể đăng nhập bằng Google từ lần sau.';

  @override
  String get restEnterVietnameseTextToTranslateIntoSigns =>
      'Nhập văn bản để dịch sang ký hiệu';

  @override
  String get restCollectionName => 'Tên bộ';

  @override
  String get restShareASignVoiceCollection => 'Chia sẻ bộ sưu tập SignVoice';

  @override
  String get restRead => 'Đã đọc';

  @override
  String get restPleaseEnterVietnameseTextItCannotBeEmpty =>
      'Vui lòng nhập văn bản tiếng Việt (không để trống).';

  @override
  String restVersion(String version) {
    return 'Phiên bản $version';
  }

  @override
  String get restSignInToSaveFavoriteSignsAndView =>
      'Đăng nhập để lưu ký hiệu yêu thích và xem lại trên các thiết bị của bạn.';

  @override
  String get restSavingCollection => 'Đang lưu bộ…';

  @override
  String get restCopyLink => 'Sao chép liên kết';

  @override
  String get restDeleteConversationHistory => 'Xóa lịch sử hội thoại';

  @override
  String get restYouEarnedANewReward => 'Bạn nhận được phần thưởng mới';

  @override
  String get restGuestsCanBrowseThePublicCatalogAndTry =>
      'Khách được xem kho công khai và dùng thử phiên dịch trong thời hạn quy định. Bản ghi hạn dùng không chứa ảnh camera, âm thanh, hội thoại hay email. Tạo tài khoản để lưu hội thoại, yêu thích và đồng bộ dữ liệu.';

  @override
  String get restTurnHandSignsIntoTextAndSpeech =>
      'Chuyển ký hiệu tay thành văn bản và lời nói.';

  @override
  String get restGoodEvening => 'Chào buổi tối,';

  @override
  String get restNewSignsAndReviewSuggestionsStudySchedulesAre =>
      'Ký hiệu mới và gợi ý ôn tập. Lịch học được đặt riêng.';

  @override
  String get restReportCollection => 'Báo cáo bộ sưu tập';

  @override
  String get restWatchTheVideoAndChooseTheCorrectMeaning =>
      'Xem video và chọn nghĩa đúng.';

  @override
  String get restViewSignExample => 'Xem mẫu ký hiệu';

  @override
  String get restUnableToPlayVideoYouCanStillView =>
      'Chưa phát được video. Bạn vẫn xem được ảnh ký hiệu.';

  @override
  String get rest7DayWaitingPeriodAndCancellation => '7 ngày chờ và cách hủy';

  @override
  String get restMemoryTipsContextOrConfusingWords =>
      'Cách nhớ, ngữ cảnh hoặc từ hay nhầm';

  @override
  String get restPublish => 'Đăng công khai';

  @override
  String get restChooseYourFirstLesson => 'Chọn bài học đầu tiên';

  @override
  String get restUnableToUpdateYourGoalsAndLearningStreak =>
      'Chưa cập nhật được mục tiêu và chuỗi ngày học.';

  @override
  String restP0CollectionsLoaded(int p0) {
    return 'Đã tải $p0 bộ';
  }

  @override
  String get restFriday => 'Thứ Sáu';

  @override
  String get restThisSignWasJustUpdated => 'Ký hiệu vừa được cập nhật';

  @override
  String get restCopied => 'Đã sao chép.';

  @override
  String get restSpeakOrTypeVietnameseToSeeSignImages =>
      'Nói hoặc nhập văn bản để xem ảnh và video ký hiệu.';

  @override
  String get restGoodAfternoon => 'Chào buổi chiều,';

  @override
  String restIncludesP0OfYourPersonalWords(int p0) {
    return 'Gồm $p0 từ riêng của bạn';
  }

  @override
  String get restYourAchievements => 'Thành tựu của bạn';

  @override
  String get restSaveChanges => 'Lưu thay đổi';

  @override
  String get restEarnedAvatars => 'Ảnh đại diện đã nhận';

  @override
  String get restExactReminders => 'Nhắc đúng giờ';

  @override
  String get restNoAvailableWordsInThisCollection => 'Bộ chưa có từ khả dụng';

  @override
  String get restUnableToSaveRewardPleaseRetry =>
      'Chưa lưu được phần thưởng. Hãy thử lại.';

  @override
  String get restAlreadyInCollection => 'Đã có trong bộ';

  @override
  String get restSignInWithAPermanentAccountToSubmit =>
      'Đăng nhập tài khoản chính thức để gửi báo cáo.';

  @override
  String get restTypeXAToConfirm => 'Nhập XÓA để xác nhận';

  @override
  String get restSharedByLink => 'Chia sẻ bằng liên kết';

  @override
  String get restAddExistingPersonalWord => 'Thêm từ riêng đã có';

  @override
  String get restAddWords => 'Thêm từ';

  @override
  String get restAddCoverImage => 'Thêm ảnh đại diện';

  @override
  String get restSubmitReport => 'Gửi báo cáo';

  @override
  String get restChooseAPublishedTopicToWatchExampleVideos =>
      'Chọn một chủ đề đang xuất bản để xem video mẫu — có thể học không cần camera.';

  @override
  String get restTryADifferentKeywordOrTopic => 'Thử từ khóa hoặc chủ đề khác.';

  @override
  String get restYouSkippedTheTourYouCanStillStart =>
      'Bạn đã bỏ qua hướng dẫn — vẫn có thể bắt đầu bài học đầu tiên ngay mà không cần camera.';

  @override
  String get restSelectTheCodeToCopyItManually =>
      'Chọn mã để sao chép thủ công.';

  @override
  String restLearnTheP0CollectionOnSignVoiceP1(Object? p0, Object? p1) {
    return 'Cùng học bộ “$p0” trên SignVoice:\n$p1';
  }

  @override
  String get restClear => 'Nhập lại';

  @override
  String get restTryAShorterNameOrDifferentKeyword =>
      'Thử tên ngắn hơn hoặc từ khóa khác.';

  @override
  String get restPermanentlyDeleteAccount => 'Xóa vĩnh viễn tài khoản';

  @override
  String restAvatarColorP0(Object? p0) {
    return 'Màu đại diện $p0';
  }

  @override
  String get restNewest => 'Mới nhất';

  @override
  String get restSavedRemindersMayBeDelayedBecauseExactAlarms =>
      'Đã lưu. Hệ thống có thể nhắc trễ vì chưa cho phép báo thức chính xác.';

  @override
  String get restTapAddWordsToChooseLibrarySignsOr =>
      'Bấm Thêm từ để chọn ký hiệu thư viện hoặc tạo từ riêng có ảnh, video và ví dụ của bạn.';

  @override
  String get restHowToSign => 'Hướng dẫn thực hiện';

  @override
  String get restNotAllowedRemindersMayBeDelayed =>
      'Chưa cho phép · có thể nhắc trễ';

  @override
  String get restNoMatchingConversations => 'Chưa có hội thoại phù hợp';

  @override
  String get restEquip => 'Trang bị';

  @override
  String get restCopy => 'Sao chép';

  @override
  String get restTapToRemove => 'Nhấn để tháo';

  @override
  String get restCompleteALessonTodayToStartANew =>
      'Hoàn thành 1 bài học hôm nay để bắt đầu chuỗi mới.';

  @override
  String get restCompleteALessonTodayToLightUpYour =>
      'Hoàn thành 1 bài học hôm nay để thắp sáng chuỗi đầu tiên.';

  @override
  String get restRevealVoucher => 'Xem mã ưu đãi';

  @override
  String restP0MoreDaysToEarnP1(int p0, Object? p1) {
    return 'Còn $p0 ngày để nhận $p1';
  }

  @override
  String restProgressP0(Object? p0) {
    return 'Tiến độ $p0';
  }

  @override
  String restUsingP0TapToRemove(Object? p0) {
    return 'Đang dùng $p0, nhấn để tháo';
  }

  @override
  String get restLearningStreak => 'Chuỗi học';

  @override
  String restEquipP0(Object? p0) {
    return 'Trang bị $p0';
  }

  @override
  String get restDays => 'ngày';

  @override
  String get restWonderfulYouReBuildingASteadyLearningHabit =>
      'Tuyệt vời, bạn đang duy trì thói quen học rất đều!';

  @override
  String restEarnedP0(Object? p0) {
    return 'Đã nhận $p0';
  }

  @override
  String get restRare => 'Hiếm';

  @override
  String get restEpic => 'Sử thi';

  @override
  String get restLegendary => 'Huyền thoại';

  @override
  String get restCommon => 'Thường';

  @override
  String get restBadges => 'Huy hiệu';

  @override
  String get restTitles => 'Danh hiệu';

  @override
  String get restPictures => 'Ảnh';

  @override
  String get restInappropriateContent => 'Nội dung không phù hợp';

  @override
  String get restIncorrectOrMisleadingContent =>
      'Nội dung sai hoặc gây hiểu nhầm';

  @override
  String get restAdvertisingOrSpam => 'Quảng cáo, spam';

  @override
  String get restCopyrightViolation => 'Vi phạm bản quyền';

  @override
  String get restOtherIssue => 'Vấn đề khác';

  @override
  String get restIncorrectContent => 'Nội dung chưa chính xác';

  @override
  String get restIncorrectSignVideo => 'Video ký hiệu chưa chính xác';

  @override
  String get restOtherReason => 'Lý do khác';

  @override
  String get restUnableToAccessTheMicrophoneOpenAndroidSettings =>
      'Chưa truy cập được microphone. Mở Cài đặt Android → Ứng dụng → SignVoice → Thông tin ứng dụng → Quyền → Microphone, chọn Cho phép rồi thử lại.';

  @override
  String get restUnableToSaveProfile => 'Không lưu được hồ sơ.';

  @override
  String get restUnableToDeleteData => 'Không xóa được dữ liệu.';

  @override
  String get restUnableToDeleteHistory => 'Chưa xóa được lịch sử.';

  @override
  String get restAvatarFrames => 'Khung';

  @override
  String get restCachedData => 'Đang hiển thị dữ liệu đã lưu';

  @override
  String get restUnknown => 'Không xác định';

  @override
  String get restKeepLearningToUnlock => 'Tiếp tục học để mở khóa';

  @override
  String get restCongratulationsOnYourNewReward =>
      'Chúc mừng bạn đã nhận phần thưởng mới!';

  @override
  String get restLocked => 'chưa mở khóa';

  @override
  String get restPreview => 'Xem trước';

  @override
  String get restUnableToLinkGoogle => 'Không liên kết được Google.';

  @override
  String get restUnableToSaveChanges => 'Không lưu được thay đổi.';

  @override
  String get restThisRecordDoesNotExistOrHasBeen =>
      'Bản ghi không tồn tại hoặc đã bị xóa.';

  @override
  String get restUnableToSave => 'Không lưu được.';

  @override
  String get restUnableToDelete => 'Không xóa được.';

  @override
  String get restUnableToSaveFavorite => 'Không lưu được yêu thích.';

  @override
  String get restThisEntryWasDeletedOrIsNoLonger =>
      'Mục từ đã bị xóa hoặc không còn được xuất bản.';

  @override
  String get restUnableToSaveStudySchedule => 'Chưa lưu được lịch học.';

  @override
  String get restUnableToSaveConversation => 'Không lưu được hội thoại.';

  @override
  String get restSharingIsBlockedForThisCollection => 'Bộ đang bị chặn chia sẻ';

  @override
  String get restThisCollectionIsHiddenFromExplore =>
      'Bộ đang ẩn khỏi khám phá';

  @override
  String restNextMilestoneInP0Days(int p0) {
    return 'mốc tiếp theo, còn $p0 ngày';
  }

  @override
  String restImageP0(Object? p0) {
    return 'Ảnh $p0';
  }

  @override
  String restJsonFileSavedP0(Object? p0) {
    return 'Đã lưu tệp JSON: $p0';
  }

  @override
  String get restJsonSharingOpenedChooseAnAppToShare =>
      'Đã mở bảng chia sẻ file JSON. Chọn ứng dụng để chia sẻ hoặc lưu dữ liệu.';

  @override
  String get restDiscardUnsavedChanges => 'Bỏ thay đổi chưa lưu?';

  @override
  String get restYourPersonalWordHasUnsavedChanges =>
      'Nội dung đang nhập cho từ riêng chưa được lưu.';

  @override
  String get restKeepWriting => 'Viết tiếp';

  @override
  String get restDiscardChanges => 'Bỏ thay đổi';

  @override
  String get restImageMustBeSmallerThan1MbChoose =>
      'Ảnh cần nhỏ hơn 1 MB. Hãy chọn ảnh nhỏ hơn.';

  @override
  String get restChooseAJpgPngOrWebpImage => 'Hãy chọn ảnh JPG, PNG hoặc WebP.';

  @override
  String get restUnableToSaveWordPleaseRetry =>
      'Chưa lưu được từ. Vui lòng thử lại.';

  @override
  String get restCreatePersonalWordInCollection => 'Tạo từ riêng trong bộ';

  @override
  String get restCreateYourOwnLearningCardsOnlyYourAccount =>
      'Tạo thẻ học theo cách của bạn. Chỉ tài khoản của bạn nhìn thấy những từ này.';

  @override
  String get restWordOrPhrase => 'Từ hoặc cụm từ *';

  @override
  String get restExampleXinChOVietnamese => 'Ví dụ: Xin chào';

  @override
  String get restEnterAWordYouWantToLearn => 'Nhập từ bạn muốn học.';

  @override
  String get restMeaning => 'Ý nghĩa *';

  @override
  String get restAddAMeaningToHelpWithReview => 'Thêm ý nghĩa để dễ ôn tập.';

  @override
  String get restRemoveImage => 'Bỏ ảnh';

  @override
  String get restAddSignImage => 'Thêm ảnh ký hiệu';

  @override
  String get restChangeImage => 'Đổi ảnh';

  @override
  String get restExampleSentenceOptional => 'Câu ví dụ (không bắt buộc)';

  @override
  String get restHttpsVideoLinkOptional => 'Link video HTTPS (không bắt buộc)';

  @override
  String get restEnterALinkStartingWithHttps =>
      'Nhập link bắt đầu bằng https://';

  @override
  String get restMemoryTipsReferenceSource => 'Mẹo ghi nhớ / nguồn tham khảo';

  @override
  String get restSaveWord => 'Lưu từ';

  @override
  String get restProfileHistoryDeleteError => 'Không xóa được lịch sử.';

  @override
  String get restProfileImageError => 'Không chọn được ảnh. Hãy thử lại.';

  @override
  String get restSearchCollectionSigns => 'Tìm ký hiệu';

  @override
  String get restAddToCollectionShort => 'Thêm vào bộ';

  @override
  String get restPreviewReceivedCollection => 'Xem trước bộ sưu tập';

  @override
  String get restShareCollectionDialog => 'Chia sẻ bộ sưu tập';

  @override
  String get restRewardAvatarPicture => 'Ảnh đại diện';

  @override
  String get restRewardVoucher => 'Mã ưu đãi';

  @override
  String get restConfirmDeleteLearningAndPersonalData =>
      'Xóa dữ liệu học tập và cá nhân?';

  @override
  String restStreakProgressDays(Object? p0, int p1) {
    return '$p0/$p1 ngày';
  }

  @override
  String get restConfirmDeleteConversation => 'Xóa hội thoại?';

  @override
  String get restConfirmDeleteCollection => 'Xóa bộ sưu tập?';

  @override
  String get restConfirmDeletePersonalWord => 'Xóa từ riêng?';

  @override
  String get restRewardAvatarFrame => 'Khung avatar';

  @override
  String get restMicrophonePermissionRecovery =>
      'Chưa truy cập được microphone. Hãy cho phép microphone trong cài đặt trình duyệt hoặc thiết bị rồi thử lại.';

  @override
  String restStreakDayUnit(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'ngày',
    );
    return '$_temp0';
  }

  @override
  String restChooseImageSmallerThanKb(int size) {
    return 'Chọn ảnh nhỏ hơn $size KB.';
  }

  @override
  String get restSpeechNetworkError =>
      'Không kết nối được dịch vụ nhận dạng giọng nói. Kiểm tra Internet rồi thử lại.';

  @override
  String get restSpeechNoSpeechError =>
      'Chưa nghe rõ lời nói. Bấm microphone để thử lại.';

  @override
  String get restSpeechNotAvailableError =>
      'Nhận dạng giọng nói chưa được hỗ trợ. Kiểm tra thiết bị rồi thử lại.';

  @override
  String get restSpeechRecognitionError =>
      'Chưa nhận dạng được giọng nói. Kiểm tra microphone và thử lại.';

  @override
  String get learnTipKeepSigningHandInView =>
      'Giữ tay ký hiệu trong khung suốt động tác. Dùng tay nào cũng được, tay còn lại không cần vào khung.';

  @override
  String get learnKeepYourFaceShouldersAndSigningHand =>
      'Giữ mặt, vai và tay ký hiệu trong khung rồi bắt đầu.';

  @override
  String get learnKeepYourFaceShouldersAndHands =>
      'Giữ mặt, vai và tay trong khung rồi bắt đầu.';

  @override
  String get learnLiveHandNone => 'Chưa thấy tay';

  @override
  String get learnLiveHandSecond => 'Chưa thấy tay thứ hai';

  @override
  String get learnLiveEdgeWarn => 'Tay sát mép khung: đưa vào trong';

  @override
  String get learnLiveShouldersWarn => 'Chưa thấy hai vai: ngồi lùi ra';

  @override
  String learnSelectMistakeWord(String word) {
    return 'Chọn $word để luyện';
  }

  @override
  String get learnChooseMistakeWords =>
      'Chọn từ muốn luyện. Nếu không chọn, bạn sẽ luyện tất cả từ đang hiển thị.';

  @override
  String learnSelectedMistakeWords(int count) {
    return 'Đã chọn $count từ';
  }

  @override
  String get learnPractiseSelectedMistakeWords => 'Luyện các từ đã chọn';

  @override
  String get learnOfflineLearningOptionDesc =>
      'Tải chủ đề về máy để xem và ôn từ khi không có mạng.';

  @override
  String get learnLearningHistoryOptionDesc =>
      'Xem lại các từ đã học và kết quả luyện tập gần đây.';

  @override
  String get learnStatisticsGoalsOptionDesc =>
      'Theo dõi tiến độ, chuỗi ngày và mục tiêu hằng ngày.';

  @override
  String get homeSignSpeechShortDesc => 'Dịch ký hiệu tay sang lời nói.';

  @override
  String get homeSpeechImagesShortDesc => 'Nói hoặc gõ để xem ký hiệu.';

  @override
  String get restAllowCameraTitle => 'Cho phép sử dụng camera';

  @override
  String get restAllowCameraHint =>
      'Đặt bàn tay và phần thân trên vào giữa khung hình để bắt đầu nhận diện.';

  @override
  String get restAllowCameraButton => 'Cho phép camera';

  @override
  String get restStopCamera => 'Dừng camera';

  @override
  String get restModePrefix => 'Chế độ: ';

  @override
  String get restModeWords => 'Từ/cụm từ';

  @override
  String get restModeLetters => 'Chữ cái';

  @override
  String get restModeDigits => 'Chữ số';

  @override
  String get restModeAll => 'Chữ và số';

  @override
  String get restResultsAndSentence => 'Kết quả & Tạo câu';

  @override
  String get restRecognizedSign => 'Ký hiệu vừa nhận diện';

  @override
  String get restWaitingResult => 'Chờ kết quả';

  @override
  String get restRecognized => 'Đã nhận diện';

  @override
  String get restUnclearRecognition => 'Chưa nhận diện rõ';

  @override
  String get restCameraNotOpened => 'Chưa mở được camera';

  @override
  String get restAiNotConnected => 'Chưa kết nối AI';

  @override
  String get restAddToSentence => 'Thêm vào câu';

  @override
  String restSentenceDraftCount(int count) {
    return 'Câu đang ghép ($count cụm)';
  }

  @override
  String get restSentenceEmptyHint =>
      'Chưa có từ nào. Nhấn “Thêm vào câu” để ghép câu hoàn chỉnh.';

  @override
  String get restClearSentence => 'Xóa câu';

  @override
  String get restSaveConversation => 'Lưu hội thoại';

  @override
  String get restSavingConversation => 'Đang lưu…';

  @override
  String get restRecognitionSettings => 'Cài đặt nhận diện';

  @override
  String get collectionPublishModerationBlocked =>
      'Bộ đang được kiểm duyệt. Hãy chỉnh sửa và gửi lại để kiểm tra.';

  @override
  String get collectionPublishEmpty =>
      'Thêm ít nhất một ký hiệu công khai trước khi đăng bộ.';

  @override
  String get commMode => 'Chế độ';

  @override
  String get commAutoSpeak => 'Tự đọc kết quả';

  @override
  String get commTranslationLanguage => 'Ngôn ngữ dịch câu';

  @override
  String get commSignLanguage => 'Ngôn ngữ ký hiệu';

  @override
  String get commVoiceLanguage => 'Giọng đọc';

  @override
  String get commVietnamese => 'Tiếng Việt';

  @override
  String get commCloseSettings => 'Đóng cài đặt';

  @override
  String get commSaveSettings => 'Lưu';

  @override
  String get commNextWordSuggestions => 'Gợi ý từ tiếp theo';

  @override
  String get commTranslateSentence => 'Dịch câu';

  @override
  String get commTranslating => 'Đang dịch…';

  @override
  String get commVoiceUnavailable =>
      'Chưa phát được giọng đọc trên thiết bị này.';

  @override
  String get commUsingEnglishVoice =>
      'Thiết bị thiếu giọng Tiếng Việt. Đang dùng giọng English.';

  @override
  String get commUsingVietnameseVoice =>
      'Thiết bị thiếu giọng English. Đang dùng giọng Tiếng Việt.';

  @override
  String get commSettingsRecognitionGroup => 'Nhận diện';

  @override
  String get commSettingsSpeechGroup => 'Dịch & giọng đọc';

  @override
  String get commReadVietnamese => 'Đọc tiếng Việt';

  @override
  String get commReadEnglish => 'Đọc tiếng Anh';

  @override
  String get learnDueSummaryZero => '0 đến hạn';

  @override
  String learnDueCountChip(int p0) {
    return '$p0 đến hạn';
  }

  @override
  String learnDueDailyLimitChip(int p0) {
    return '$p0 đến hạn · Đạt mục tiêu';
  }

  @override
  String learnDueSummaryChip(int p0, int p1) {
    return '$p0 đến hạn · ~$p1 phút';
  }

  @override
  String learnDueWordsChip(int p0) {
    return '$p0 từ đến hạn';
  }

  @override
  String get learnReadyForTodayReview => 'Sẵn sàng ôn tập hôm nay.';

  @override
  String get learnMistakesOptionDesc => 'Ôn lại các từ và câu đã trả lời sai.';

  @override
  String learnLastP0Days(int p0) {
    return '$p0 ngày';
  }

  @override
  String learnP0UnresolvedChip(int p0) {
    return '$p0 chưa khắc phục';
  }

  @override
  String get learnSentenceMistakesShortNote =>
      'Lượt chấm gần nhất trong 7 ngày, tự động hết hạn.';

  @override
  String learnTopicGroupCompactStats(int p0, int p1, int p2) {
    return '$p0 chủ đề · $p1 ký hiệu · $p2/$p0 xong';
  }

  @override
  String get learnDecreaseRecordingDuration => 'Giảm thời lượng ghi hình';

  @override
  String get learnIncreaseRecordingDuration => 'Tăng thời lượng ghi hình';

  @override
  String get learnRecordingDurationRangeLabel =>
      'Thời lượng ghi hình (2–8 giây)';

  @override
  String get learnEndTopicSentenceReview => 'Ôn theo câu';

  @override
  String get learnEndTopicSentenceReviewHint =>
      'Ký lần lượt từng từ trong câu bằng camera.';

  @override
  String get learnCombinedReview => 'Ôn kết hợp';

  @override
  String get learnCombinedReviewDesc => 'Xen kẽ ôn từ và ôn câu bằng camera.';

  @override
  String get learnWordCameraReview => 'Ôn từ bằng camera';

  @override
  String get learnSentenceCameraReview => 'Ôn câu bằng camera';

  @override
  String get learnReviewWithCamera => 'Ôn bằng camera';

  @override
  String get learnStartCombinedReview => 'Bắt đầu ôn kết hợp';

  @override
  String get learnTurnOnCamera => 'Bật camera';

  @override
  String get learnCameraPrivacyNote =>
      'Camera chỉ bật khi bạn bấm “Bật camera”. Hình ảnh được xử lý trực tiếp trên thiết bị, không tải lên máy chủ.';

  @override
  String get learnStagePrepare => 'Chuẩn bị';

  @override
  String get learnStageSign => 'Ký';

  @override
  String get learnStageResult => 'Kết quả';

  @override
  String get learnHandFrameGuide =>
      'Đặt khuôn mặt, vai và hai tay gọn trong khung hình';

  @override
  String learnSignWordInOrder(int p0, int p1, String p2) {
    return 'Ký từ $p0/$p1: $p2';
  }

  @override
  String learnSentenceProgressCounter(int p0, int p1) {
    return 'Câu $p0/$p1';
  }

  @override
  String learnCombinedItemCounter(int p0, int p1) {
    return 'Mục $p0/$p1';
  }

  @override
  String get learnSelfCheckMode => 'Tự kiểm tra';

  @override
  String get learnSelfCheckNoTemplateNote =>
      'Từ này chưa có mẫu camera — chuyển sang tự kiểm tra với video mẫu.';

  @override
  String get learnSelfCheckNoCameraNote =>
      'Không có camera hoặc chưa cấp quyền — chuyển sang tự kiểm tra với video mẫu.';

  @override
  String get learnProvisionalOrderSelfCheckNote =>
      'Danh sách từ thành phần tạm thời (thứ tự ký hiệu chưa được duyệt chính thức) — dùng tự kiểm tra cho câu này.';

  @override
  String get learnSelfCheckSwitchBtn => 'Tự kiểm tra không cần camera';

  @override
  String get learnSelfCheckPrompt =>
      'Hãy tự nhớ và thực hiện ký hiệu, sau đó mở video mẫu để đối chiếu.';

  @override
  String get learnSelfCheckRevealVideo => 'Xem video mẫu & đối chiếu';

  @override
  String get learnSelfCheckQuestion =>
      'So sánh với video mẫu — bạn đã ký đúng chưa?';

  @override
  String get learnSelfCheckCorrect => 'Đúng';

  @override
  String get learnSelfCheckIncorrect => 'Chưa đúng';

  @override
  String get learnReferenceVideoCompare => 'Video mẫu để đối chiếu';

  @override
  String learnCameraMatchPassedP0(int p0) {
    return 'Đạt · $p0%';
  }

  @override
  String learnCameraMatchRetryP0(int p0) {
    return 'Chưa đạt · $p0%';
  }

  @override
  String get learnSignAgain => 'Ký lại';

  @override
  String get learnNextItem => 'Mục tiếp theo';

  @override
  String get learnSummaryWordsToRetry => 'Các từ cần luyện lại';

  @override
  String get learnRetryMissedWords => 'Luyện lại các từ chưa đạt';

  @override
  String get learnAllWordsPassedSummary =>
      'Tuyệt vời! Bạn đã hoàn thành tất cả ký hiệu trong phiên này.';

  @override
  String learnSummaryPassedCountP0P1(int p0, int p1) {
    return 'Đã đạt $p0/$p1 từ';
  }

  @override
  String get learnFallbackWordRecallNote =>
      'Chủ đề chưa có bài câu mở khóa — chuyển sang ôn từng từ bằng camera.';

  @override
  String learnCombinedPlanDetailP0P1(int p0, int p1) {
    return 'Phiên ôn kết hợp gồm khoảng $p0 từ và $p1 câu đến hạn (bằng camera hoặc tự kiểm tra).';
  }

  @override
  String get learnCameraDefaultCombinedNote =>
      'Mặc định là Ôn kết hợp (từ + câu bằng camera). Nếu chưa có camera hoặc mẫu, ứng dụng tự chuyển sang tự kiểm tra.';

  @override
  String get learnFinishAndBack => 'Hoàn tất';

  @override
  String get hwStudentSection => 'Bài tập';

  @override
  String get hwStudentTodo => 'Cần làm';

  @override
  String get hwStudentOverdue => 'Trễ hạn';

  @override
  String get hwStudentDone => 'Đã xong';

  @override
  String get hwStudentEmpty => 'Chưa có bài tập nào trong mục này.';

  @override
  String get hwStudentContinue => 'Làm tiếp';

  @override
  String get hwStudentDoHomework => 'Làm bài';

  @override
  String get hwStudentViewDetail => 'Chi tiết bài tập';

  @override
  String get hwStudentItemsTitle => 'Danh sách mục bài tập';

  @override
  String get hwStudentItemTodo => 'Chưa làm';

  @override
  String get hwStudentItemReview => 'Cần ôn lại';

  @override
  String get hwStudentItemDone => 'Đã xong';

  @override
  String get hwStudentItemUnavailable => 'Không khả dụng';

  @override
  String get hwStatusNotStarted => 'Chưa làm';

  @override
  String get hwStatusInProgress => 'Đang làm';

  @override
  String get hwStatusDone => 'Hoàn thành';

  @override
  String get hwStatusDoneLate => 'Hoàn thành trễ';

  @override
  String get hwStatusLate => 'Trễ hạn';

  @override
  String hwDueAt(String date) {
    return 'Hạn nộp: $date';
  }

  @override
  String hwActiveTimeEstimate(String duration) {
    return 'Thời gian (ước tính): $duration';
  }

  @override
  String get hwMinShort => 'p';

  @override
  String get hwSecShort => 's';

  @override
  String get hwLoading => 'Đang tải bài tập…';

  @override
  String get hwLoadMore => 'Tải thêm';

  @override
  String get hwMorePagesHint =>
      'Chưa thấy bài tập khớp trong các trang đã tải. Chọn \"Tải thêm\" để xem tiếp.';

  @override
  String get hwLoadFailed => 'Chưa tải được danh sách bài tập.';

  @override
  String get hwNotReady => 'Tính năng bài tập chưa sẵn sàng';

  @override
  String get hwUnavailable =>
      'Bài tập không còn khả dụng hoặc bạn chưa đồng ý điều khoản mới.';

  @override
  String get hwOpenItemFailed =>
      'Chưa mở được mục bài tập này. Vui lòng thử lại.';

  @override
  String get hwConsent2026Banner =>
      'Điều khoản lớp học cập nhật lên phiên bản 2026-12-16: bổ sung thời điểm bắt đầu/hoàn thành, thời gian học ước tính và độ chính xác chỉ trong bài giao. Email, video camera, hoạt động ngoài bài giao và lớp khác luôn riêng tư.';

  @override
  String get hwConsent2026Detail =>
      'Phiên bản 2026-12-16: Giáo viên thấy bí danh, tiến độ bài giao, thời điểm bắt đầu/hoàn thành, thời gian học ước tính và độ chính xác trong bài giao. Không bao giờ chia sẻ email, video camera, hoạt động ngoài bài giao hay lớp khác.';

  @override
  String get hwMarkRemembered => 'Đánh dấu đã nhớ';

  @override
  String get hwReviewItem => 'Ôn lại từ này';

  @override
  String get hwAssignmentContextBanner =>
      'Đang làm trong ngữ cảnh bài tập · Camera tắt mặc định';

  @override
  String get themePickerTitle => 'Chọn giao diện';

  @override
  String get themePickerSubtitle =>
      'Chọn sắc màu và họa tiết cho không gian SignVoice của bạn.';

  @override
  String get themeSectionLabel => 'Giao diện chủ đề';

  @override
  String get themeChangeAction => 'Đổi giao diện';

  @override
  String get themeSeasonalTitle => 'Theo mùa';

  @override
  String themeSeasonalWithName(String season) {
    return 'Theo mùa · $season';
  }

  @override
  String get themeSeasonalSubtitle =>
      'Tự động theo giao diện mùa đang áp dụng.';

  @override
  String get themeSeasonalDisabled => 'Giao diện theo mùa hiện đang tắt.';

  @override
  String get themeDefaultTitle => 'Mặc định';

  @override
  String get themeDefaultSubtitle => 'Bảng màu xanh dương chuẩn SignVoice';

  @override
  String get themeDisplayMode => 'Chế độ hiển thị';

  @override
  String get themeModeSystemLong => 'Theo hệ thống';

  @override
  String get themeBackgroundMotion => 'Chuyển động nền';

  @override
  String get themeBackgroundMotionSubtitle =>
      'Họa tiết nền chuyển động nhẹ theo chủ đề.';

  @override
  String get themeMotionReducedBySystem =>
      'Đang tắt theo cài đặt giảm chuyển động của thiết bị.';

  @override
  String themeSelectedSummary(String name) {
    return 'Đang chọn: $name';
  }

  @override
  String get themeSavedDeviceNote => 'Lưu trên thiết bị này';

  @override
  String get themeSavedAccountNote => 'Đồng bộ theo tài khoản';

  @override
  String get themeDone => 'Hoàn tất';

  @override
  String get themeHighContrastActive =>
      'Chế độ tương phản cao của thiết bị đang ưu tiên bảng màu chuẩn.';

  @override
  String get adminThemesNavTitle => 'Giao diện';

  @override
  String get adminThemesNavDescription => 'Chủ đề, bảng màu và lịch theo mùa';

  @override
  String get adminThemesTitle => 'Quản lý giao diện';

  @override
  String get adminThemesAddTooltip => 'Thêm chủ đề';

  @override
  String get adminThemesSeasonalHeading => 'Giao diện theo mùa';

  @override
  String adminThemesSeasonalPreview(String name) {
    return 'Người dùng chọn \"Theo mùa\" hiện thấy: $name';
  }

  @override
  String get adminThemesEnableSeasonal => 'Bật giao diện theo mùa';

  @override
  String get adminThemesSeasonalOverrideLabel => 'Chủ đề mùa áp dụng';

  @override
  String get adminThemesSeasonalAuto => 'Tự động theo tháng (VN)';

  @override
  String get adminThemesSaveSeasonal => 'Lưu cài đặt theo mùa';

  @override
  String get adminThemesSavedSeasonal => 'Đã lưu cài đặt giao diện theo mùa.';

  @override
  String adminThemesListHeading(int count) {
    return 'Danh sách chủ đề ($count)';
  }

  @override
  String get adminThemesMoveUp => 'Lên trên';

  @override
  String get adminThemesMoveDown => 'Xuống dưới';

  @override
  String get adminThemesEditAction => 'Sửa';

  @override
  String get adminThemesDeleteAction => 'Xóa';

  @override
  String get adminThemesDeleteTitle => 'Xóa chủ đề giao diện?';

  @override
  String adminThemesDeleteMessage(String name) {
    return 'Chủ đề \"$name\" sẽ bị vô hiệu hóa. Người dùng đang chọn chủ đề này sẽ tự chuyển sang theo mùa hoặc mặc định.';
  }

  @override
  String adminThemesEnabledToast(String name) {
    return 'Đã bật chủ đề $name.';
  }

  @override
  String adminThemesDisabledToast(String name) {
    return 'Đã tắt chủ đề $name.';
  }

  @override
  String get adminThemesReorderedToast => 'Đã cập nhật thứ tự giao diện.';

  @override
  String adminThemesDeletedToast(String name) {
    return 'Đã xóa chủ đề $name.';
  }

  @override
  String get adminThemesCreatedToast => 'Đã tạo chủ đề giao diện.';

  @override
  String adminThemesUpdatedToast(String name) {
    return 'Đã cập nhật chủ đề $name.';
  }

  @override
  String get adminThemesCreateTitle => 'Thêm chủ đề giao diện';

  @override
  String adminThemesEditTitle(String name) {
    return 'Sửa chủ đề: $name';
  }

  @override
  String get adminThemesSlugLabel => 'Mã chủ đề (slug)';

  @override
  String get adminThemesSlugHint => 'vd: mua-hoa-phuong';

  @override
  String get adminThemesSlugError =>
      'Dùng 2–40 ký tự chữ thường, số và dấu - (không dùng seasonal)';

  @override
  String get adminThemesNameLabel => 'Tên chủ đề';

  @override
  String get adminThemesNameError => 'Nhập tên chủ đề';

  @override
  String get adminThemesTaglineLabel => 'Mô tả ngắn';

  @override
  String get adminThemesKindLabel => 'Loại chủ đề';

  @override
  String get adminThemesKindStandard => 'Tiêu chuẩn';

  @override
  String get adminThemesSeasonLabel => 'Mùa';

  @override
  String get adminThemesSeasonSpring => 'Xuân';

  @override
  String get adminThemesSeasonSummer => 'Hạ';

  @override
  String get adminThemesSeasonAutumn => 'Thu';

  @override
  String get adminThemesSeasonWinter => 'Đông';

  @override
  String get adminThemesArtworkLabel => 'Hình minh họa';

  @override
  String get adminThemesMotifLabel => 'Họa tiết nền';

  @override
  String get adminThemesLightPaletteHeading => 'Bảng màu Sáng (Hex)';

  @override
  String get adminThemesDarkPaletteHeading => 'Bảng màu Tối (Hex)';

  @override
  String get adminThemesBackgroundColorLabel => 'Nền';

  @override
  String get adminThemesHexError => 'Dùng mã hex #RRGGBB';

  @override
  String get adminThemesContrastWarning =>
      'Cảnh báo: một số cặp màu chưa đạt độ tương phản WCAG AA (>= 4.5:1).';

  @override
  String get learnMissingLeftHandCorrection =>
      'Tay trái chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay.';

  @override
  String get learnMissingRightHandCorrection =>
      'Tay phải chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay.';

  @override
  String get signGuideDialogHeader => 'Bắt đầu cùng SignVoice';

  @override
  String get signGuideStepShortLabel => 'Nhận diện';

  @override
  String get signGuideStepTitle => 'Nhận diện ký hiệu';

  @override
  String get signGuideStepSubtitle =>
      'Hướng dẫn chi tiết cách đặt máy, thực hiện ký hiệu, chọn kết quả và ghép câu.';

  @override
  String get signGuideButtonLabel => 'Hướng dẫn';

  @override
  String get signGuideButtonTooltip => 'Hướng dẫn nhận diện ký hiệu';

  @override
  String get signGuideClose => 'Đóng';

  @override
  String get signGuidePrepareTitle => 'Chuẩn bị';

  @override
  String get signGuidePrepareBody =>
      'Đặt máy ngang ngực, cách ~0,8–1,2 m; khung hình thấy từ đầu đến bụng và cả hai tay; ánh sáng chiếu từ phía trước, tránh ngồi ngược sáng; nền càng gọn càng tốt; tay áo không che cổ tay.';

  @override
  String get signGuideCameraTitle => 'Bật camera';

  @override
  String get signGuideCameraBody =>
      'Bấm “Cho phép camera”, thiết bị hỏi quyền thì chọn Cho phép. Khi hình camera hiện lên là sẵn sàng (trên điện thoại hỗ trợ và khi bật hiển thị khung xương, khung xương tay sẽ hiện trên tay).';

  @override
  String get signGuideRoundTitle => 'Một lượt nhận diện';

  @override
  String get signGuideRoundBody =>
      'Đếm 3‑2‑1 → máy ghi trong khoảng 3 giây: làm trọn MỘT ký hiệu với tốc độ bình thường, bắt đầu và kết thúc với tay ở tư thế nghỉ.';

  @override
  String get signGuideSelectTitle => 'Chọn kết quả';

  @override
  String get signGuideSelectBody =>
      'Hiện tối đa 3 kết quả. Chạm vào kết quả để chọn ngay. Trên điện thoại hỗ trợ, bạn có thể giơ 1 / 2 / 3 ngón (chỉ để một tay trong khung, hướng lòng bàn tay về camera: 1 = ngón trỏ, 2 = trỏ + giữa, 3 = trỏ + giữa + áp út) và giữ khoảng 1 giây đến khi vòng tròn quanh số đầy; nếu không, chạm vào kết quả. Không đúng kết quả nào thì bấm “Thử lại”.';

  @override
  String get signGuideSentenceTitle => 'Ghép câu & tạm dừng';

  @override
  String get signGuideSentenceBody =>
      'Từ được chọn vào câu và máy tự sang lượt tiếp; chạm vào màn camera lúc đang đếm để tạm dừng, chạm lần nữa để tiếp tục. Xong thì bấm “Phát giọng nói” (hoặc Lưu hội thoại / Dịch câu).';

  @override
  String get signGuideTroubleshootTitle => 'Khi máy chưa nhận ra';

  @override
  String get signGuideTroubleshootBody =>
      'Đảm bảo cả hai tay nằm gọn trong khung hình (và khung xương hiện trên cả hai tay nếu điện thoại hỗ trợ); lùi xa hoặc thêm sáng; làm chậm và rõ hơn một chút; xem lại video mẫu trong Từ điển.';

  @override
  String get signGuidePrivacyLine =>
      'Quyền riêng tư: để nhận diện, điểm bàn tay — và khi thiết bị không dò tay cục bộ hoặc dịch vụ cần ảnh cho chế độ nhận diện, khung hình từ camera — được gửi tới dịch vụ AI đã cấu hình của SignVoice; mặc định không lưu lại.';

  @override
  String get signGuideRecordBarLabel => 'Đang ghi ký hiệu';

  @override
  String get signGuideFinger1 => 'Ngón trỏ';

  @override
  String get signGuideFinger2 => 'Trỏ + giữa';

  @override
  String get signGuideFinger3 => 'Trỏ + giữa + áp út';

  @override
  String firstRunStepPill(int current, int total) {
    return 'Bước $current/$total';
  }

  @override
  String firstRunProgressSemantics(int current, int total) {
    return 'Tiến độ hướng dẫn bắt đầu: bước $current trên $total';
  }

  @override
  String get firstRunSkipTour => 'Bỏ qua hướng dẫn';

  @override
  String get firstRunSkipStep => 'Bỏ qua bước này';

  @override
  String get firstRunBack => 'Quay lại';

  @override
  String get firstRunContinue => 'Tiếp tục';

  @override
  String get firstRunSaveAndContinue => 'Lưu và tiếp tục';

  @override
  String get firstRunSaving => 'Đang lưu…';

  @override
  String get firstRunStartLearning => 'Bắt đầu học';

  @override
  String get cameraPermissionGuideTitle => 'Hướng dẫn cấp quyền';

  @override
  String get cameraPermissionGuideNative =>
      'Bật quyền Camera trong Cài đặt rồi quay lại bấm Thử lại.';

  @override
  String get cameraPermissionGuideWeb =>
      '1. Bấm Cho phép camera rồi chọn Cho phép khi thiết bị hỏi.\n2. Nếu đã chặn: mở Cài đặt trang web → Camera → Cho phép rồi thử lại.';

  @override
  String get cameraOpenSettings => 'Mở Cài đặt';

  @override
  String get cameraOpenSettingsFailed =>
      'Chưa mở được Cài đặt. Hãy mở Cài đặt của thiết bị.';
}
