import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/sign_ai/media_access_error.dart';

void main() {
  final cases = {
    'NotAllowedError': 'Quyền camera',
    'PermissionDeniedError': 'Quyền camera',
    'CameraAccessDenied': 'Quyền camera',
    'NotReadableError': 'ứng dụng/tab khác',
    'TrackStartError': 'ứng dụng/tab khác',
    'NotFoundError': 'Không tìm thấy',
    'DevicesNotFoundError': 'Không tìm thấy',
    'OverconstrainedError': 'cấu hình',
    'ConstraintNotSatisfiedError': 'cấu hình',
    'SecurityError': 'chính sách bảo mật',
    'AbortError': 'gián đoạn',
    'InvalidStateError': 'trạng thái hoạt động',
    'TypeError': 'HTTPS',
  };
  for (final entry in cases.entries) {
    test('V126 maps ${entry.key}', () {
      expect(mediaAccessError(entry.key).message, contains(entry.value));
    });
  }
}
