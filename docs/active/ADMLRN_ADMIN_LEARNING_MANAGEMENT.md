# ADMLRN — Quản lý tiến độ học viên

## Hợp đồng

Base `/api/v1/admin/learning`; sử dụng requireAuth + requireManagement của router cha.
Các lệnh ghi yêu cầu vai trò **ADMIN và learning:write**, giới hạn chung 60 thao tác/phút/người quản trị, Cache-Control no-store.
Mỗi lệnh ghi thành công ghi AuditLog trong cùng transaction; khóa dataVersion tài khoản bằng userTransaction hiện có.
Chỉ hỗ trợ tài khoản học viên đang ACTIVE, không phải guest. Không sửa người dùng khác hoặc nội dung từ điển.

| Phương thức / đường dẫn | Body / kết quả |
| --- | --- |
| POST `/students/:userId/reset` | `{scope:'ALL'|'TOPIC', topicId?, includeRewards?:boolean, confirmEmail}`; email phải khớp chính xác email trong DB. TOPIC bắt buộc topicId và không nhận includeRewards=true; ALL không nhận topicId. Trả `{backupId, expiresAt, counts}` theo tên collection. |
| POST `/students/:userId/restore/:backupId` | Body rỗng; trả `{backupId, alreadyRestored, counts}`. Chỉ backup của đúng học viên, chưa hết hạn. |
| PUT `/students/:userId/words/:entryId` | `{stage:'LEARNING'|'REVIEW'|'REMEMBERED', reviewStep?:0..4, nextReviewAt?:ISO8601|null}`. Chỉ từ đã PUBLISHED; topicId lấy từ từ điển. Bỏ reviewStep/lịch ôn = 0/null; giữ bằng chứng camera cũ, không giả mạo lượt camera hay sự kiện học. |
| DELETE `/students/:userId/words/:entryId` | Xóa một WordProgress và các quiz DRAFT/practice OPEN có từ này; giữ sự kiện và lịch sử đã hoàn thành. Idempotent. |
| POST / DELETE `/students/:userId/topics/:topicId/enroll` | Thêm/hủy một đăng ký; hủy đăng ký giữ nguyên tiến độ/lịch sử. Idempotent, mỗi yêu cầu thành công vẫn được audit. |
| GET `/students/:userId/topics/:topicId/words?page=1&limit=20` | learning:read; tối đa 50 mục/trang. Danh sách từ PUBLISHED, kể cả chưa học (`stage:null`), trạng thái/bước/lịch ôn hiện tại. |

Validation body strict và ObjectId; lỗi 400 khi email/options không hợp lệ, 403 thiếu quyền, 404 đối tượng/backup không tồn tại, 409 restore có dữ liệu, 413 backup vượt giới hạn, 429 quá nhiều thao tác, 503 backup chưa sẵn sàng.
Không thêm dependency, không đổi API học viên hiện hữu.

## Dữ liệu reset

ALL xóa learning_enrollments, learning_word_progress, learning_events (gồm camera), learning_review_quizzes,
learning_practice_sessions, sentence_progress, sentence_exercises, scoringreports và reward_evaluations của đúng userId.
Daily/weekly progress và streak được tính từ events/quizzes/exercises; xóa các nguồn này đưa số liệu về 0.
Giữ UserSettings (mục tiêu/nhắc học/timezone), tài khoản, personal words, SignCollection/SignNote, favorites và notifications.
RewardGrant giữ mặc định; includeRewards=true xóa grant của học viên. Voucher allocations và global grantedCount vẫn được coi là đã dùng, không trả mã đã lộ về kho hoặc hoàn hạn mức.

TOPIC xóa đăng ký, word progress, events theo topicId hoặc từ hiện thuộc chủ đề; quizzes/practice chứa các từ đó bị xóa cả receipt (có thể là lượt trộn nhiều chủ đề).
Scoring reports chỉ xóa theo entryId của chủ đề. Giữ dữ liệu câu, reward evaluations/grants và lịch sử độc lập của chủ đề khác.
Streak/mục tiêu tổng được tính lại từ phần lịch sử còn lại. Mixed receipts là đơn vị nguyên vẹn, không tách câu hỏi để tránh làm sai đáp án, chữ ký và kết quả.

Mỗi reset sao lưu raw BSON (ObjectId, Date và các trường select:false được giữ) trước khi xóa, audit và backup commit cùng transaction.
Giới hạn 10.000 document tổng / 8 MiB BSON snapshot, truy vấn 5 giây, từ chối toàn bộ trước khi xóa nếu vượt giới hạn.
Các truy vấn bắt đầu từ userId/categoryId/_id và dùng index hiện hữu; không thêm quét toàn cục.
Restore bảo thủ: **bất kỳ** dữ liệu hiện tại nào trong phạm vi backup đều chặn toàn bộ restore; không ghi đè hoặc restore một phần.
Restore đã hoàn tất trả alreadyRestored=true, không ghi lại dữ liệu/audit. Backup đã hết hạn bị từ chối ngay cả khi TTL monitor chưa xóa.
Không cung cấp endpoint đọc nội dung snapshot; chỉ ADMIN có API restore, model mặc định ẩn snapshots/filters.

## Vận hành — chủ dự án tạo DDL trước khi dùng reset

Không chạy lệnh này trên DB thật trong task. Production tắt autoIndex/autoCreate. Chủ dự án áp dụng trong đúng DB và giới hạn quyền đọc collection sao lưu cho nhân sự vận hành được phép:

```js
db.createCollection('learning_admin_backups') // bỏ qua nếu đã tồn tại
db.learning_admin_backups.createIndex({expiresAt:1}, {expireAfterSeconds:0, name:'learning_admin_backup_ttl'})
db.learning_admin_backups.createIndex({userId:1,createdAt:-1})
```

Reset xác minh đúng TTL index (tên, key, expireAfterSeconds=0) trước thao tác; backup có expiresAt=createdAt+30 ngày.
TTL MongoDB chạy nền nên xóa vật lý có thể trễ; API không cho restore sau expiresAt.
Replica set/transactions là điều kiện có sẵn của backend. Chủ dự án phải duyệt tay thay đổi xóa dữ liệu trước khi triển khai.

## Website

Quản trị học tập → Học viên → drawer học viên: menu “Thao tác học viên” → “Học lại từ đầu”.
Xác nhận nằm trong cùng modal có focus trap/Escape hiện có, focus bắt đầu ở Hủy, yêu cầu email, checkbox xóa thưởng mặc định tắt.
Hiển thị chính xác phạm vi xóa/giữ, giới hạn restore; khóa đóng/gửi khi đang ghi. Sau reset hiển thị mã backup và nút khôi phục backup vừa tạo.
“Thêm đăng ký chủ đề” tải chủ đề khi mở, hỗ trợ tìm kiếm/phân trang. Mỗi chủ đề có reset và đăng ký/hủy đăng ký.
“Xem / sửa từng từ” tải từng trang khi mở; trạng thái, bước ôn và datetime-local có nhãn, nút lưu/đánh dấu nhớ, xác nhận xóa riêng.
Thông báo notify success/error toàn cục và feedback sticky trong drawer; tải lại detail/list sau thao tác, nút disabled khi ghi.
Chỉ ADMIN có learning:write thấy nút ghi; người có learning:read vẫn xem từ. Tái sử dụng CSS token dark/light, controls tối thiểu 44px, layout co về một cột trên màn hẹp.

## Kiểm chứng

Backend memory-server tests bao phủ ownership, ADMIN/permission, email/options, ALL/TOPIC, backup BSON/TTL, restore/idempotency/conflict/expiry, audit/rollback, kích thước backup, CRUD từ/enrollment và phân trang từ chưa học.
Website helper/client tests bao phủ quyền, email chính xác, decode, lịch ôn, URL/method/body từng API. Kết quả chạy và giới hạn browser/full suite ghi tại `E:\WorkSpace\SignVoice\ADMLRN-report.md`.
