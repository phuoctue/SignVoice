# Đăng ký và xét duyệt giáo viên

Task TEACHROLE, 2026-12-11. Quyết định mới tại `TEACHER-FLOW-2026-12-11.md` thay phần hồ sơ giáo viên của đề xuất `CLASSROOM_API.md`: trạng thái `APPROVED/REVOKED`, quyền `teacher:use`, không triển khai lớp học Pha 1. Hợp đồng thực thi nằm trong `backend/docs/openapi.yaml`.

- Web VI: `/app/ho-so/giao-vien`, `/app/quan-tri/giao-vien`; EN dùng tiền tố `/en`. Cả hai đi qua allowlist Next proxy.
- `POST /api/v1/teachers/apply`, `GET /api/v1/teachers/me`; quản trị `GET /api/v1/admin/teachers` và `POST /api/v1/admin/teachers/:id/approve|reject|revoke`. ID là ID đơn, không phải ID người dùng.
- Đơn sở hữu bởi `userId` (unique), gồm `displayName`, `organisation`, `role` (`TEACHER/ASSISTANT/INTERPRETER`), `isDeaf?`, `message`, `status`, `reviewedBy`, `reviewedAt`, `reviewReason`, `version` và timestamps. Chưa đăng ký trả `data:null`; không trả email.
- Xét duyệt cần cả `admin:access` và `users:write`. Gửi lại đơn chỉ khi `REJECTED/REVOKED`. Duyệt từ `PENDING/REJECTED/REVOKED`, từ chối từ `PENDING`, thu hồi từ `APPROVED`. `version` chặn thao tác trên bản cũ; lý do bắt buộc khi từ chối/thu hồi.
- `authorizationFor` hợp nhất quyền hiện có với trạng thái đơn mới đọc từ DB. Chỉ tài khoản ACTIVE, không phải khách, không chờ xóa và có đơn APPROVED mới được `teacher:use`; kể cả ADMIN hoặc custom role cũng không tự có quyền này. `/auth/me`, refresh/login và middleware xác thực dùng cùng nguồn. Thu hồi có hiệu lực từ request xác thực tiếp theo, không đợi JWT hết hạn. Menu web lấy quyền mới khi nạp lại phiên/trang.
- Mọi API xác thực dùng `Cache-Control:no-store`; limiter GET 120/phút, ghi xét duyệt 30/phút, đăng ký 5/giờ theo người. Validation theo middleware hiện có: `400 VALIDATION_ERROR`, từ chối trường thừa. Nhật ký TEACHER_APPLY/APPROVE/REJECT/REVOKE commit cùng đơn; không ghi thông tin người Điếc/lời nhắn vào audit.
- Xóa tài khoản xóa đơn và audit gắn trực tiếp đơn; detach reviewer nếu quản trị viên bị xóa. Reset học tập giữ đơn/quyền. Xuất dữ liệu gồm đơn, loại ID reviewer.

## Chỉ mục trước khi mở trên môi trường triển khai

Production/Atlas tắt autoIndex. Chủ dự án/Lead cần chọn đúng môi trường, review rồi chạy từ `backend/`: `npx tsx scripts/teacher-indexes.ts` để kiểm tra, thêm `--apply` để chỉ tạo collection/chỉ mục giáo viên. Không drop index hoặc sửa document; unique index thất bại nếu dữ liệu đã trùng. Worker không chạy lệnh này lên DB thật. Khi thiếu unique index `{userId:1}`, API đăng ký trả `503 TEACHER_INDEXES_NOT_READY`, không lưu đơn.

Chỉ mục schema: `{userId:1}` unique; `{status:1,_id:1}` cho danh sách phân trang. Chưa tích hợp/hành động deploy; cần Claude review và chủ dự án duyệt trước khi mở.
