import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

bool get canOpenMediaAppSettings =>
    !kIsWeb &&
    (defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS);

Future<bool> openMediaAppSettings() async {
  try {
    if (!canOpenMediaAppSettings) return false;
    if (defaultTargetPlatform == TargetPlatform.android) {
      return await const MethodChannel('signvoice/speech')
              .invokeMethod<bool>('openAppSettings') ??
          false;
    }
    return await launchUrl(Uri.parse('app-settings:'));
  } on PlatformException {
    return false;
  } on MissingPluginException {
    return false;
  }
}

class MediaAccessException implements Exception {
  const MediaAccessException(this.message);
  final String message;
  @override
  String toString() => message;
}

MediaAccessException mediaAccessError(
  String reason, {
  String device = 'camera',
}) {
  final code = reason.toLowerCase();
  if (code.contains('insecure') || code.contains('securecontext')) {
    return MediaAccessException(
      'Truy cập bằng HTTPS hoặc http://localhost để dùng $device. Địa chỉ HTTP qua IP mạng không được trình duyệt cấp quyền.',
    );
  }
  if (code.contains('securityerror')) {
    return MediaAccessException(
      'Trình duyệt đã vô hiệu hóa $device vì chính sách bảo mật. Hãy mở bằng HTTPS và kiểm tra chính sách trình duyệt hoặc liên hệ quản trị viên.',
    );
  }
  if (code.contains('overconstrained') ||
      code.contains('constraintnotsatisfied')) {
    return MediaAccessException(
      '$device không đáp ứng cấu hình hình ảnh yêu cầu. Hãy chọn camera khác hoặc giảm độ phân giải rồi Thử lại.',
    );
  }
  if (code.contains('aborterror')) {
    return MediaAccessException(
      'Thiết bị đã gián đoạn việc mở $device. Hãy đợi một lát rồi Thử lại.',
    );
  }
  if (code.contains('invalidstate')) {
    return MediaAccessException(
      'Trang chưa ở trạng thái hoạt động để mở $device. Hãy quay lại ứng dụng hoặc tải lại trang rồi Thử lại.',
    );
  }
  if (code == 'typeerror') {
    return MediaAccessException(
      'Không thể yêu cầu $device. Hãy dùng HTTPS hoặc localhost trên trình duyệt hỗ trợ rồi Thử lại.',
    );
  }
  if (code.contains('notallowed') ||
      code.contains('permission') ||
      code.contains('accessdenied')) {
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return MediaAccessException(
        device == 'camera'
            ? 'Quyền camera đang bị tắt. Mở Cài đặt > Ứng dụng > SignVoice > Quyền > Camera rồi bật lại.'
            : 'Chưa truy cập được microphone. Mở Cài đặt Android → Ứng dụng → SignVoice → Thông tin ứng dụng → Quyền → Microphone, chọn Cho phép rồi thử lại.',
      );
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.iOS) {
      return MediaAccessException(
        'Quyền $device đang bị tắt. Mở Cài đặt > SignVoice > ${device == 'camera' ? 'Camera' : 'Microphone'} rồi bật lại.',
      );
    }
    return MediaAccessException(
      'Quyền $device đang bị chặn hoặc chưa được cấp. Trên Chrome, mở biểu tượng bên trái địa chỉ → Cài đặt trang web → $device → Cho phép, rồi bấm Thử lại. Nếu vẫn bị chặn, kiểm tra quyền trong cài đặt hệ điều hành.',
    );
  }
  if (code.contains('notfound') ||
      code.contains('nodevice') ||
      code.contains('no device')) {
    return MediaAccessException(
      'Không tìm thấy $device. Kiểm tra thiết bị đã kết nối và được hệ điều hành nhận.',
    );
  }
  if (code.contains('notreadable') ||
      code.contains('trackstart') ||
      code.contains('in use')) {
    return MediaAccessException(
      '$device đang được dùng bởi ứng dụng/tab khác hoặc chưa sẵn sàng. Hãy đóng ứng dụng khác đang dùng thiết bị, đợi một lát rồi Thử lại.',
    );
  }
  return MediaAccessException(
    'Không mở được $device. Kiểm tra quyền trang web, quyền hệ điều hành và thiết bị, rồi Thử lại.',
  );
}
