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
                'SignVoice đã ngừng đăng nhập Facebook. Dữ liệu tài khoản cũ được giữ nguyên; nếu chưa có mật khẩu và chưa liên kết Google, hãy liên hệ email hỗ trợ trên bản web /privacy để xác minh quyền sở hữu. Khi đăng nhập bằng Google, SignVoice nhận mã định danh tài khoản, tên và email nếu nhà cung cấp trả về. '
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
                'Bạn có thể từ chối quyền camera/microphone, thu hồi phiên đăng nhập, xóa lịch sử hội thoại hoặc yêu cầu xóa vĩnh viễn tài khoản. '
                'Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản và xác thực bằng mật khẩu hiện tại hoặc đăng nhập Google trong vòng 10 phút. '
                'Yêu cầu có 7 ngày chờ. Trong thời gian chờ tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu; các phiên khác bị thu hồi. Đăng nhập lại để xem ngày xóa và hủy. '
                'Thời hạn xóa bản sao lưu chưa được người vận hành xác nhận. '
                'Ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung và hạn dùng thử giữ mã băm thiết bị, thời điểm để bảo toàn tính toàn vẹn và chống lạm dụng; các mã không còn liên kết với hồ sơ đã xóa. '
                'Việc xóa tài khoản SignVoice không xóa tài khoản Google của bạn.',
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
            title: 'Yêu cầu xóa vĩnh viễn trong SignVoice',
            body:
                '1. Đăng nhập tài khoản SignVoice cần xóa.\n'
                '2. Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản.\n'
                '3. Nhập mật khẩu hiện tại hoặc đăng nhập lại Google trong 10 phút, nhập XÓA và xác nhận yêu cầu xóa sau 7 ngày.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: '7 ngày chờ và cách hủy',
            body:
                'Các phiên khác bị thu hồi. Trong 7 ngày chờ, tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu trên thông báo ngày xóa. '
                'Đăng nhập lại và chọn Hủy yêu cầu trước khi hệ thống thực hiện xóa để mở khóa tài khoản. '
                'Sau ngày hẹn, tác vụ xóa chạy khi máy chủ khởi động và mỗi 6 giờ khi hoạt động; máy chủ ngủ hoặc lỗi có thể làm chậm việc xóa.',
          ),
          const SizedBox(height: 16),
          const _LegalSection(
            title: 'Dữ liệu bị xóa và hỗ trợ',
            body:
                'Hồ sơ, cài đặt, phiên đăng nhập, hội thoại, yêu thích, lịch sử tra cứu, tiến độ và lịch sử học, từ và bộ sưu tập cá nhân, ghi chú, thông báo, phần thưởng và snapshot khôi phục sẽ bị xóa vĩnh viễn. Chỉ giữ dấu vết kiểm toán đã ẩn danh. '
                'Nếu không đăng nhập được, xem email hỗ trợ trên trang web /data-deletion qua nút Mở bản web bên dưới. '
                'Cung cấp tên tài khoản và phương thức đăng nhập để người vận hành xác minh quyền sở hữu và xác nhận phạm vi xử lý trước khi thực hiện. '
                'Không gửi mật khẩu, mã OTP hoặc mã truy cập. '
                'Nội dung từ điển công khai được giữ và gỡ tên tác giả. Ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung; hạn dùng thử độc lập giữ mã băm thiết bị và thời điểm để bảo toàn tính toàn vẹn và chống lạm dụng. Các mã không còn liên kết với hồ sơ đã xóa. Nhật ký vận hành dạng file và bản sao lưu cần được người vận hành xác nhận cách xử lý riêng.',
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
