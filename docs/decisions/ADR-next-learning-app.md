# ADR — Web học tập dùng Next.js

Chủ dự án chốt quyết định ngày 2026-11-20. Việc chuyển màn hình học chưa bắt đầu.

## Bối cảnh

Kế hoạch W4–W10 trước đây dự kiến xây một SPA React + Vite riêng tại `/app`. `apps/website` đã có luồng xác thực tại `/dang-nhap` (commit `2d0f85d`), quản lý phiên, theme, header/footer, design tokens và API client.

## Quyết định

Xây web học tập sau đăng nhập trong ứng dụng Next.js hiện có tại `apps/website`. Quyết định này thay thế phương án SPA React + Vite. W4–W10 sẽ chuyển từng màn hình từ Flutter Web sang Next.js, dựa trên luồng đăng nhập và phiên hiện có. Quiz và camera có thể dùng Client Components cho tương tác và các API trình duyệt.

## Hệ quả

- Trang công khai và web học tập dùng chung phiên, giao diện, API client, một stack, một bản build và một lần triển khai web. Hướng triển khai tương lai là Vercel cho Next.js, Render hoặc Railway cho backend.
- Flutter tiếp tục phục vụ mobile. Flutter Web tiếp tục chạy tại `/legacy-web` trong suốt quá trình chuyển từng màn hình.

## Thứ tự chuyển màn hình

0. **Nền tảng.** Tạo shell Next.js cho các màn hình sau đăng nhập trong một route group, ví dụ `(app)`. Session guard đọc handoff từ `/dang-nhap` (`2d0f85d`). Dùng chung API client, điều hướng, header và theme. Giữ hành vi vòng 4 (`1c3d26c`) khi đăng xuất hoặc hết phiên, gồm dọn lịch sử trong app, chặn khôi phục màn hình bảo vệ qua nút Back hoặc bộ nhớ đệm điều hướng (bfcache), và đưa người dùng về trang đăng nhập. Điều hướng đến `/legacy-web#/<route>` cho từng màn hình chưa được chuyển.
1. **Trang chủ** sau đăng nhập.
2. **Từ điển và thư viện** (`lib/features/library`), gồm bộ sưu tập cá nhân và mục yêu thích.
3. **Học tập** (`lib/features/learning`), gồm ôn tập, quiz và tiến độ.
4. **Hồ sơ và tài khoản** (`lib/features/profile`, `lib/features/notifications`, `lib/features/system`), gồm thông báo, cài đặt tài khoản, mật khẩu và xóa dữ liệu.
5. **Camera nhận diện** (`lib/features/recognition`). Trước khi triển khai màn hình, chạy một thử nghiệm kỹ thuật để kiểm chứng quyền camera, so sánh MediaPipe chạy trong trình duyệt với dịch vụ AI và đo hiệu năng trên các trình duyệt mục tiêu.
6. **Giọng nói** (`lib/features/speech`).
7. **Quản trị và nhân viên** (`lib/screens/admin`, `lib/screens/staff`) chuyển sau cùng. Các màn hình này có thể tiếp tục chạy trên Flutter Web cho đến đợt gỡ Flutter Web nếu đã có màn hình Next.js tương đương khi gỡ.
8. **Gỡ Flutter Web** sau khi mọi màn hình đạt parity, toàn bộ E2E đều đạt và đã qua một thời gian theo dõi ổn định. Chủ dự án quyết định độ dài thời gian theo dõi. Flutter mobile tiếp tục hoạt động.

## Tiêu chí cho từng màn hình

- Lập checklist parity với màn hình Flutter về dữ liệu, trạng thái trống và lỗi, cùng các quyền truy cập. Mọi thay đổi hợp đồng backend cần một task riêng đã được phê duyệt.
- Dùng chung hệ thống giao diện sáng/tối và header. Nội dung giao diện dùng tiếng Việt và khả năng truy cập đạt WCAG mức AA.
- Chạy Playwright E2E, gồm đăng xuất và xác nhận nút Back không khôi phục màn hình bảo vệ. Lighthouse mobile phải đạt ít nhất 90 điểm.
- Màn hình xử lý xác thực, phiên hoặc dữ liệu cá nhân cần được review bảo mật.
- Sau khi review đạt, chuyển đường dẫn Flutter từ `/legacy-web#/x` sang route Next.js tương ứng bằng redirect xử lý hash phía trình duyệt. Rollback bằng cách hoàn tác redirect của màn hình đó để quay về Flutter.

## Quy trình từng màn hình

Worker Codex phụ trách logic, dữ liệu và kiểm thử. Worker Antigravity phụ trách giao diện. Sonnet review độc lập. Chủ dự án duyệt trước khi commit hoặc push, với phê duyệt tường minh cho thay đổi xác thực, bảo mật hoặc cấu hình.

Các mốc và trạng thái nằm trong [W4–W10](../TASKS.md#w4w10--nextjs-learning-app).
