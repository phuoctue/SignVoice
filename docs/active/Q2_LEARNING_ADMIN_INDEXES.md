# Q2 - Chỉ mục Atlas cho "Quản trị học tập"

Chủ dự án tạo tay trên Atlas bằng `mongosh` sau khi `use <tên database>`.
FBE đã khai báo ba index dưới đây và index camera tùy chọn trong model; `npm run db:indexes -- --apply` cũng thêm chúng.
Lệnh này giữ hành vi sửa index cũ của script nên chủ dự án phải xem dry-run trước; FBE không chạy script trên Atlas.
Nếu không tạo, API vẫn đúng nhưng `overview` và thống kê chủ đề phải quét toàn bộ collection (chậm khi dữ liệu lớn);
mọi truy vấn đều có `maxTimeMS` 5 giây nên sẽ trả lỗi thay vì treo.

## Cần tạo (3 index)

```js
// 1) Học viên hoạt động 7 ngày gần nhất (overview.activeLast7Days) - hiện chỉ có index bắt đầu bằng userId
db.learning_events.createIndex({ createdAt: -1 }, { name: 'admin_learning_events_recent' })

// 2) Từ đã nhớ theo người học và theo chủ đề (overview.wordsRemembered, topics[].completionRate)
db.learning_word_progress.createIndex({ stage: 1, userId: 1 }, { name: 'admin_learning_stage_user' })
db.learning_word_progress.createIndex({ topicId: 1, stage: 1, userId: 1 }, { name: 'admin_learning_topic_stage_user' })
```

## Tùy chọn (khi có >100.000 dòng tiến độ)

```js
// Tỷ lệ qua camera (chỉ các từ đã thử camera) - partial index nhỏ
db.learning_word_progress.createIndex(
  { userId: 1 },
  { name: 'admin_learning_camera_attempted', partialFilterExpression: { 'camera.attempts': { $gt: 0 } } }
)
```

## Đã có sẵn, không cần tạo

| Collection | Index đang dùng | Dùng cho |
| --- | --- | --- |
| `learning_enrollments` | `{userId:1, topicId:1}` unique, `{topicId:1}` | số học viên của chủ đề, danh sách học viên |
| `learning_events` | `{userId:1, createdAt:-1, _id:-1}` | lần hoạt động cuối, chuỗi ngày (streak) của từng học viên trong trang |
| `categories` | `{status:1, sortOrder:1, _id:1}` | danh sách/sắp xếp chủ đề |
| `dictionary_entries` | `{categoryId:1, status:1}` | số từ đã xuất bản của chủ đề |
| `users` | `{isGuest:1, _id:1}`, `{lastLoginAt:-1}` | lọc khách, sắp xếp danh sách học viên |
| `audit_logs` | `{resourceType:1, resourceId:1, timestamp:-1}` | lịch sử sửa chủ đề (`LEARNING_TOPIC_UPDATE`) |

Tìm kiếm tên/email dùng regex không phân biệt hoa thường (đã escape) trên `users` và `categories`: quét collection nhỏ, không cần index.

## Ghi chú vận hành
- `overview` được cache 60 giây trong bộ nhớ mỗi instance backend; sửa chủ đề (PATCH) không xóa cache này, số liệu tổng quan cập nhật sau tối đa 60 giây.
- Kiểm tra kế hoạch truy vấn sau khi tạo index: `db.learning_word_progress.find({stage:'REMEMBERED'}).explain('executionStats')` phải dùng `admin_learning_stage_user`.
