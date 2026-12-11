# Đăng ký và xét duyệt giáo viên

Task TEACHROLE, 2026-12-11. Quyết định mới tại `TEACHER-FLOW-2026-12-11.md` thay phần hồ sơ giáo viên của đề xuất `CLASSROOM_API.md`: trạng thái `APPROVED/REVOKED`, quyền `teacher:use`, không triển khai lớp học Pha 1. Hợp đồng thực thi nằm trong `backend/docs/openapi.yaml`.

- Web VI: `/app/ho-so/giao-vien`, `/app/quan-tri/giao-vien`; EN dùng tiền tố `/en`. Cả hai đi qua allowlist Next proxy.
- `POST /api/v1/teachers/apply`, `GET /api/v1/teachers/me`; quản trị `GET /api/v1/admin/teachers` và `POST /api/v1/admin/teachers/:id/approve|reject|revoke`. ID là ID đơn, không phải ID người dùng.
- Đơn sở hữu bởi `userId` (unique), gồm `displayName`, `organisation`, `role` (`TEACHER/ASSISTANT/INTERPRETER`), `isDeaf?`, `message`, `status`, `reviewedBy`, `reviewedAt`, `reviewReason`, `version` và timestamps. Chưa đăng ký trả `data:null`; không trả email.
- Xét duyệt cần `teachers:review` (ADMIN, STAFF hoặc custom role được cấp quyền). Theo quyết định owner cho TEACHR2FIX, giữ nguyên `isDeaf` trong DTO/UI của cả STAFF và ADMIN reviewer, bỏ mục sửa 5 của REV-TEACHR2. Gửi lại đơn chỉ khi `REJECTED/REVOKED`. Duyệt từ `PENDING/REJECTED/REVOKED`, từ chối từ `PENDING`, thu hồi từ `APPROVED`. `version` chặn thao tác trên bản cũ; lý do bắt buộc khi từ chối/thu hồi. Chi tiết reset cooldown, thông báo và kết nối dùng chung tại `TEACHER_REALTIME.md`.
- `authorizationFor` hợp nhất quyền hiện có với trạng thái đơn mới đọc từ DB. Chỉ tài khoản ACTIVE, không phải khách, không chờ xóa và có đơn APPROVED mới được `teacher:use`; kể cả ADMIN hoặc custom role cũng không tự có quyền này. `/auth/me`, refresh/login và middleware xác thực dùng cùng nguồn. Thu hồi có hiệu lực từ request xác thực tiếp theo, không đợi JWT hết hạn. Menu web lấy quyền mới khi nạp lại phiên/trang.
- Mọi API xác thực dùng `Cache-Control:no-store`; limiter GET 120/phút, ghi xét duyệt 30/phút, đăng ký 5/giờ theo người. Validation theo middleware hiện có: `400 VALIDATION_ERROR`, từ chối trường thừa. Nhật ký TEACHER_APPLY/APPROVE/REJECT/REVOKE commit cùng đơn; không ghi thông tin người Điếc/lời nhắn vào audit.
- Xóa tài khoản xóa đơn và audit gắn trực tiếp đơn; detach reviewer nếu quản trị viên bị xóa. Reset học tập giữ đơn/quyền. Xuất dữ liệu gồm đơn, loại ID reviewer.

Vòng sửa TEACHROLE-R1: `teacher:use` không thuộc tập quyền cấp qua role (kể cả ADMIN); role cũ có lưu quyền này được lọc khi đọc. So sánh quyền quản trị tài khoản bỏ qua quyền giáo viên phát sinh từ đơn, nên admin chưa có đơn vẫn tạo/gán ADMIN, sửa/khóa/kích hoạt/reset mật khẩu/xóa giáo viên theo các quyền quản trị hiện có. Admin không thể tự duyệt đơn của mình (`403 TEACHER_SELF_APPROVAL_FORBIDDEN`); cần quản trị viên khác.

Đơn REJECTED/REVOKED chỉ được gửi lại sau 24 giờ từ `reviewedAt` (fallback `updatedAt` cho dữ liệu cũ), tại đúng mốc được gửi. Hằng cấu hình `teacherReapplyCooldownMs` trong `teacher-application.service.ts` điều khiển khoảng chờ; nếu đổi phải đồng bộ copy VI/EN. Trước mốc trả `409 TEACHER_REAPPLY_COOLDOWN` với thông báo tiếng Việt và thời điểm được gửi lại, không đổi đơn/ghi thêm audit. Giới hạn 5 lần/giờ vẫn áp dụng, gồm các lần gửi sai hoặc quá sớm.

Nút mở `/app/giao-vien` chỉ hiện khi đơn APPROVED và phiên đã có `teacher:use`; nếu phiên cũ chưa có quyền, nút Tải lại nạp lại phiên. Route không gian giáo viên và allowlist của route đó phụ thuộc task **TEACHUI** đang làm song song; cần tích hợp TEACHUI trước khi bật hành trình không gian giáo viên, các test fixture không chứng minh route này tồn tại.

## Chỉ mục trước khi mở trên môi trường triển khai

Production/Atlas tắt autoIndex. Chủ dự án/Lead cần chọn đúng môi trường, review rồi chạy từ `backend/`: `npx tsx scripts/teacher-indexes.ts` để kiểm tra, thêm `--apply` để chỉ tạo collection/chỉ mục giáo viên. Không drop index hoặc sửa document; unique index thất bại nếu dữ liệu đã trùng. Worker không chạy lệnh này lên DB thật. Khi thiếu unique index `{userId:1}`, API đăng ký trả `503 TEACHER_INDEXES_NOT_READY`, không lưu đơn.

Chỉ mục schema: `{userId:1}` unique; `{status:1,_id:1}` cho danh sách phân trang. Chưa tích hợp/hành động deploy; cần Claude review và chủ dự án duyệt trước khi mở.
