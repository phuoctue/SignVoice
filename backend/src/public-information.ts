import { publicLearningSessionTag, servePublicLearningSession } from './public-learning-session';
import { Application } from 'express';

const escape = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
const safeSettingsFrom = /^\/app\/ho-so(?:\/[a-z0-9-]+)?(?:\?muc=[a-z0-9-]+)?$/;

/** Restricts `?from=` on public policy pages strictly to `/app/ho-so...` (no traversal, double slashes, or schemes). */
export function safePublicReturn(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 128) return '';
  return safeSettingsFrom.test(raw) ? raw : '';
}

/** Public HTML works without Flutter, a login, or cookies (including review crawlers). */
export function servePublicInformation(app: Application): void {
  servePublicLearningSession(app);
  const operator = process.env.PRIVACY_OPERATOR_NAME?.trim() || '';
  const email = process.env.SUPPORT_EMAIL?.trim() || '';
  const configured = !!operator && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const contact = configured
    ? `<p>Đơn vị/cá nhân vận hành: ${escape(operator)}. Liên hệ: <a href="mailto:${escape(email)}">${escape(email)}</a>.</p>`
    : '<p role="alert">BẢN NHÁP: Chưa xác nhận tên người vận hành và email hỗ trợ. Chưa dùng trang này để phát hành hoặc nộp xét duyệt.</p>';
  const pages: Record<string, [string, (keep: string) => string]> = {
    '/privacy': ['Chính sách quyền riêng tư', (keep) => `
      ${contact}
      <h2>Dữ liệu SignVoice xử lý</h2>
      <p>Khi đăng nhập bằng Facebook hoặc Google, SignVoice nhận mã định danh tài khoản, tên và email nếu nhà cung cấp trả về. Đăng nhập bằng email sử dụng email, tên và mật khẩu được băm. Hệ thống lưu hồ sơ, cài đặt, phiên đăng nhập và dữ liệu hội thoại/mục yêu thích khi bạn sử dụng chức năng lưu trên server.</p>
      <h2>Mục đích và bên xử lý</h2>
      <p>Dữ liệu được dùng để xác thực, cung cấp chức năng và bảo vệ tài khoản. Dữ liệu ứng dụng được lưu trong MongoDB Atlas. Google và Meta xử lý đăng nhập theo chính sách của họ. Khi truy cập qua Conveyor, lưu lượng đi qua dịch vụ tunnel Conveyor.</p>
      <h2>Camera và microphone</h2>
      <p>Ứng dụng yêu cầu quyền khi bạn sử dụng chức năng tương ứng. Khung hình camera được gửi tới dịch vụ AI của SignVoice để suy luận. Giọng nói được xử lý qua dịch vụ nhận dạng của trình duyệt/thiết bị và có thể được gửi tới nhà cung cấp dịch vụ đó. Bản triển khai này không chủ động lưu bản ghi âm hoặc video camera; văn bản bạn chọn lưu có thể được giữ trong dữ liệu hội thoại.</p>
      <h2>Phiên dùng thử của khách</h2>
      <p>Khách được xem kho công khai và thử phiên dịch 10 phút từ lúc bấm bắt đầu. Một mã ngẫu nhiên được lưu trong trình duyệt/bản cài đặt; cookie signvoice_guest_device có thời hạn tối đa một năm. Máy chủ lưu mã băm và hạn dùng để tải lại trang hoặc đăng xuất không cấp thêm lượt thử. Bản ghi hạn dùng không chứa ảnh camera, âm thanh, hội thoại hay email và được giữ độc lập với tài khoản để ghi nhận lượt đã sử dụng. Tạo tài khoản để lưu hội thoại, yêu thích và đồng bộ dữ liệu.</p>
      <h2>Cookie, nhật ký và thời gian lưu</h2>
      <p>Cookie phiên và OAuth hỗ trợ đăng nhập. Bạn có thể tự yêu cầu xóa vĩnh viễn tài khoản trong Quyền riêng tư. Yêu cầu có 7 ngày chờ và có thể hủy trước khi hệ thống thực hiện xóa. Nhật ký vận hành có thể chứa địa chỉ IP, trình duyệt và thời điểm truy cập; bản sao lưu do người vận hành cấu hình có thể còn dữ liệu sau khi xóa trên hệ thống đang hoạt động. Thời hạn xóa bản sao lưu chưa được người vận hành xác nhận.</p>
      <h2>Quyền và xóa dữ liệu</h2>
      <p>Sau xóa, chỉ giữ dấu vết kiểm toán đã ẩn danh. Ngoại lệ kỹ thuật: ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung và bản ghi hạn dùng thử giữ mã băm thiết bị, thời điểm, để bảo toàn tính toàn vẹn và chống cấp lại lượt thử. Không giữ hồ sơ hoặc dữ liệu cá nhân đã xóa trong các bản ghi này.</p>
      <p>Bạn có thể từ chối quyền camera/microphone, đăng xuất hoặc <a href="/data-deletion${keep}">yêu cầu xóa vĩnh viễn tài khoản</a>: vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản, xác thực bằng mật khẩu hiện tại hoặc đăng nhập lại bằng Google/Facebook trong 10 phút. Trong 7 ngày chờ, các phiên khác bị thu hồi và tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu; đăng nhập lại để xem ngày xóa và hủy. Việc xóa tài khoản SignVoice không xóa tài khoản Facebook/Google của bạn.</p>`],
    '/data-deletion': ['Xóa tài khoản và dữ liệu', () => `
      ${contact}
      <h2>Tự yêu cầu xóa vĩnh viễn trong SignVoice</h2>
      <ol><li><a href="/#S05">Mở SignVoice</a> và đăng nhập tài khoản cần xóa.</li><li>Vào Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản.</li><li>Xác thực bằng mật khẩu hiện tại; nếu chỉ đăng nhập Google/Facebook, hãy đăng nhập lại trong vòng 10 phút.</li><li>Đọc thông báo, nhập XÓA và xác nhận yêu cầu xóa vĩnh viễn sau 7 ngày.</li></ol>
      <p>Trong 7 ngày chờ, tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu và các phiên đăng nhập khác bị thu hồi. Đăng nhập lại để xem ngày xóa và chọn Hủy yêu cầu trước khi hệ thống thực hiện xóa; tài khoản được mở khóa ngay sau khi hủy. Sau ngày hẹn, tác vụ xóa chạy khi máy chủ khởi động và mỗi 6 giờ khi hoạt động; nếu máy chủ ngủ hoặc xử lý lỗi, việc xóa có thể diễn ra muộn hơn.</p>
      <p>Khi xóa, hệ thống xóa hồ sơ (kể cả liên kết Facebook/Google), cài đặt, phiên đăng nhập, hội thoại, yêu thích, lịch sử tra cứu, tiến độ và lịch sử học, từ và bộ sưu tập cá nhân, ghi chú, thông báo, phần thưởng và các bản chụp khôi phục học tập. Chỉ giữ dấu vết kiểm toán đã ẩn danh gồm mã băm, thời điểm xóa và số bản ghi. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Dữ liệu đã xóa không thể khôi phục qua ứng dụng.</p>
      <p>Ngoại lệ kỹ thuật: ledger kiểm toán chỉ ghi thêm giữ mã kỹ thuật không mang tên/email/nội dung; bản ghi hạn dùng thử giữ mã băm thiết bị và thời điểm để bảo toàn tính toàn vẹn và chống cấp lại lượt thử. Các mã không còn liên kết với hồ sơ đã xóa.</p>
      <h2>Không đăng nhập được</h2>
      <p>Liên hệ email hỗ trợ ở trên, cho biết tên tài khoản và phương thức đăng nhập để xác minh quyền sở hữu. Không gửi mật khẩu, mã OTP hoặc access token.</p>
      <p>Thời hạn xóa bản sao lưu chưa được người vận hành xác nhận. Nhật ký vận hành dạng file và bản sao lưu không thuộc giao dịch xóa database; liên hệ người vận hành về việc xử lý các bản sao đó. Bản ghi hạn dùng thử độc lập không chứa hội thoại/email được giữ để không cấp lại lượt thử.</p>
      <p>Bạn cũng có thể gỡ quyền SignVoice trong phần cài đặt ứng dụng và trang web của Facebook. Gỡ quyền trên Facebook không tự xóa dữ liệu SignVoice; hãy dùng một trong các cách ở trên.</p>`],
  };
  for (const [route, [title, renderContent]] of Object.entries(pages)) {
    app.get(route, (req, res) => {
      const from = safePublicReturn(req.query.from);
      const backHref = from;
      const back = backHref ? `<a class="back" href="${escape(backHref)}">← Quay lại Cài đặt</a>` : '';
      const keep = from ? `?from=${encodeURIComponent(from)}` : '';
      res.setHeader('Cache-Control', 'no-store');
      res.status(configured ? 200 : 503).type('html').send(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · SignVoice</title><style>body{font:18px/1.65 system-ui,sans-serif;color:#162337;background:#f4f7fb;margin:0}main{max-width:820px;margin:32px auto;padding:32px;background:white;border-radius:16px}a{color:#145ac4}a:focus-visible{outline:3px solid currentColor;outline-offset:2px;border-radius:4px}h1{line-height:1.2}h2{font-size:1.25em;margin-top:28px}[role=alert]{padding:16px;background:#fff0cd}nav{display:flex;gap:20px;flex-wrap:wrap;align-items:center}nav a{display:inline-flex;align-items:center;min-height:44px}.back{font-weight:600}@media(prefers-color-scheme:dark){body{color:#e6edf7;background:#0d1424}main{background:#141e33}a{color:#8ab4ff}[role=alert]{background:#4a3810;color:#fff4d6}}@media(max-width:600px){main{margin:0;padding:22px;border-radius:0}}</style><main><nav aria-label="Điều hướng">${back}<a href="/">SignVoice</a><a href="/privacy${keep}">Quyền riêng tư</a><a href="/data-deletion${keep}">Xóa dữ liệu</a></nav><h1>${title}</h1>${renderContent(keep)}</main>${publicLearningSessionTag}</html>`);
    });
  }
}
