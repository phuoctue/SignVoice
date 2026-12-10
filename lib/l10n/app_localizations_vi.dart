// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Vietnamese (`vi`).
class AppLocalizationsVi extends AppLocalizations {
  AppLocalizationsVi([String locale = 'vi']) : super(locale);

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
  String get vietnameseVoice =>
      'Giọng tiếng Việt phụ thuộc trình duyệt hoặc thiết bị.';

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
  String get highContrast => 'Tương phản cao';

  @override
  String get settingsSync => 'Áp dụng ngay và đồng bộ theo tài khoản.';

  @override
  String get language => 'Ngôn ngữ / Language';

  @override
  String get languageScope =>
      'Ngôn ngữ giao diện. Nội dung ký hiệu và giọng đọc vẫn là tiếng Việt.';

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
  String get onboardingAgainDescription => 'Mục tiêu, camera và lộ trình học';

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
  String get voiceDescription => 'Tốc độ, cao độ và tự động phát âm thanh';

  @override
  String get appearanceDescription => 'Chế độ tối, cỡ chữ và độ tương phản cao';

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
}
