import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../services/api/api_config.dart';
import '../../widgets/ui.dart';

const _privacyFromQuery = '/app/ho-so?muc=quyen-rieng-tu';

Future<void> openPrivacyPolicy(BuildContext context) =>
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        settings: const RouteSettings(name: '/profile/privacy-policy'),
        builder: (_) => const PrivacyPolicyScreen(),
      ),
    );

Future<void> openDataDeletionGuide(BuildContext context) =>
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        settings: const RouteSettings(name: '/profile/data-deletion'),
        builder: (_) => const DataDeletionGuideScreen(),
      ),
    );

Uri _publicLegalUri(String path) => Uri.base
    .resolve(ApiConfig.baseUrl)
    .resolveUri(
      Uri(path: path, queryParameters: const {'from': _privacyFromQuery}),
    );

class PrivacyPolicyScreen extends StatelessWidget {
  const PrivacyPolicyScreen({super.key});

  @override
  Widget build(BuildContext context) => AppPage(
    title: 'Chính sách quyền riêng tư',
    contentMaxWidth: 780,
    child: AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const _LegalSection(
            title: 'Dữ liệu SignVoice xử lý',
            body:
                'Khi đăng nhập bằng Facebook hoặc Google, SignVoice nhận mã định danh tài khoản, tên và email nếu nhà cung cấp trả về. '
                'Đăng nhập bằng email sử dụng email, tên và mật khẩu được băm. '
                'Hệ thống lưu hồ sơ, cài đặt, phiên đăng nhập và dữ liệu hội thoại/mục yêu thích khi bạn sử dụng chức năng lưu trên máy chủ.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Mục đích và bên xử lý',
            body:
                'Dữ liệu được dùng để xác thực, cung cấp chức năng và bảo vệ tài khoản. '
                'Dữ liệu ứng dụng được lưu trong cơ sở dữ liệu máy chủ; Google và Meta xử lý đăng nhập theo chính sách của họ.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Camera và microphone',
            body:
                'Ứng dụng chỉ yêu cầu quyền khi bạn sử dụng chức năng tương ứng. '
                'Khung hình camera được gửi tới dịch vụ AI của SignVoice để nhận diện và không chủ động lưu video. '
                'Giọng nói được xử lý qua dịch vụ nhận dạng của thiết bị hoặc trình duyệt; văn bản bạn chọn lưu có thể được giữ trong lịch sử hội thoại.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Phiên dùng thử của khách',
            body:
                'Khách được xem kho công khai và dùng thử phiên dịch trong thời hạn quy định. '
                'Bản ghi hạn dùng không chứa ảnh camera, âm thanh, hội thoại hay email. '
                'Tạo tài khoản để lưu hội thoại, yêu thích và đồng bộ dữ liệu.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Quyền và xóa dữ liệu',
            body:
                'Bạn có thể từ chối quyền camera/microphone, thu hồi phiên đăng nhập, xóa lịch sử hội thoại hoặc đóng tài khoản. '
                'Thao tác Xóa tài khoản chỉ đóng tài khoản và thu hồi phiên đăng nhập. Dữ liệu vẫn được giữ; quản trị viên có thể mở lại tài khoản. '
                'Thời hạn lưu dữ liệu và bản sao lưu chưa được người vận hành xác nhận. '
                'Để yêu cầu xóa vĩnh viễn, xem email hỗ trợ trong Hướng dẫn xóa dữ liệu (Mở bản web). '
                'Việc đóng hoặc xóa tài khoản SignVoice không xóa tài khoản Google hoặc Facebook của bạn.',
          ),
          const SizedBox(height: 16),
          IconTile(
            icon: Icons.help_outline,
            title: 'Xem hướng dẫn xóa dữ liệu',
            onTap: () => Navigator.of(context).pushReplacement<void, void>(
              MaterialPageRoute<void>(
                settings: const RouteSettings(name: '/profile/data-deletion'),
                builder: (_) => const DataDeletionGuideScreen(),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => launchUrl(
                _publicLegalUri('/privacy'),
                mode: LaunchMode.externalApplication,
              ),
              icon: const Icon(Icons.open_in_new, size: 18),
              label: const Text('Mở bản web'),
            ),
          ),
        ],
      ),
    ),
  );
}

class DataDeletionGuideScreen extends StatelessWidget {
  const DataDeletionGuideScreen({super.key});

  @override
  Widget build(BuildContext context) => AppPage(
    title: 'Hướng dẫn xóa dữ liệu',
    contentMaxWidth: 780,
    child: AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const _LegalSection(
            title: 'Đóng tài khoản trong SignVoice',
            body:
                '1. Đăng nhập tài khoản SignVoice cần đóng.\n'
                '2. Vào Cá nhân → Quyền riêng tư → Xóa tài khoản (đóng tài khoản).\n'
                '3. Đọc thông báo và xác nhận đóng tài khoản.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Dữ liệu được giữ',
            body:
                'Sau khi thành công, tài khoản bị đóng và các phiên đăng nhập bị thu hồi. '
                'Dữ liệu vẫn được giữ, gồm hồ sơ (kể cả liên kết Google/Facebook), cài đặt, hội thoại, mục yêu thích và lịch sử học tập; quản trị viên có thể mở lại tài khoản. '
                'Thao tác này không xóa vĩnh viễn tài khoản hay dữ liệu. '
                'Thời hạn lưu dữ liệu và bản sao lưu chưa được người vận hành xác nhận.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Yêu cầu xóa vĩnh viễn hoặc không đăng nhập được',
            body:
                'Để yêu cầu xóa vĩnh viễn tài khoản và dữ liệu, liên hệ email hỗ trợ trên trang web /data-deletion qua nút Mở bản web bên dưới. '
                'Cung cấp tên tài khoản và phương thức đăng nhập để người vận hành xác minh quyền sở hữu và xác nhận phạm vi xử lý trước khi thực hiện. '
                'Không gửi mật khẩu, mã OTP hoặc mã truy cập. '
                'Nội dung từ điển công khai không tự bị xóa theo tài khoản. Nhật ký vận hành dạng file và bản sao lưu cần được người vận hành xác nhận cách xử lý riêng.',
          ),
          const SizedBox(height: 16),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => launchUrl(
                _publicLegalUri('/data-deletion'),
                mode: LaunchMode.externalApplication,
              ),
              icon: const Icon(Icons.open_in_new, size: 18),
              label: const Text('Mở bản web'),
            ),
          ),
        ],
      ),
    ),
  );
}

class _LegalSection extends StatelessWidget {
  const _LegalSection({required this.title, required this.body});
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Heading(title, size: 16),
      const SizedBox(height: 8),
      BodyText(body),
    ],
  );
}
