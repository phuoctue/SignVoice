# Hợp đồng tiến độ chủ đề (V23)

> **Cập nhật superseding V23 — 10/12/2026 tại dbea8731.** Topic kể cả UNSEEN hiện **20 từ/trang**. Progress summary mặc định **25**, đầu ra tối đa **50**, có `pagination.maxPageSize:50`; route schema nhận1–200 nhưng service clamp50. Client phải đọc `pagination.pageSize/pages` trả về; ví dụ100 ở ghi chú V23 dưới đây không bảo đảm100 dòng. [Snapshot và source](CONTRACT_SNAPSHOT_20261210.md#phân-trang-và-lịch-ôn) thay các con số10/100/200 cũ ở phần lịch sử sau đây; semantics đếm UNSEEN vẫn giữ.

`GET /api/v1/learning/topics/:id` bổ sung `summary.unseen` và `items[].displayStage`.
`UNSEEN` nghĩa là từ đã xuất bản chưa có `WordProgress` của tài khoản hiện tại;
lịch sử chỉ lưu trên thiết bị chưa tạo progress không được server biết đến.
`stage=UNSEEN` lọc trên toàn chủ đề, phân trang 10 từ; `summary` luôn đếm toàn
chủ đề, `pagination.total` đếm kết quả lọc. DRAFT và progress tài khoản khác không được tính.

Để giữ tương thích các ứng dụng đã phát hành, `stage=LEARNING`, `items[].stage`
và `summary.learning` giữ nghĩa cũ, bao gồm cả từ chưa có progress. Vì vậy:

- `total = learning + remembered + review`.
- `unseen` là một phần của `learning`; số từ đang học đã mở bằng `learning - unseen`.
- `displayStage` có bốn giá trị `UNSEEN | LEARNING | REMEMBERED | REVIEW`.
- `resumePage`, `studyPage` và thứ tự mở khóa camera không đổi khi lọc UNSEEN.

`GET /api/v1/learning/progress/summary?parentId=<ObjectId>&page=1&pageSize=100`
trả tiến độ tất cả chủ đề con trực tiếp đang ACTIVE, kể cả chưa đăng ký và chủ đề
rỗng. Bỏ `parentId` để lấy toàn bộ danh mục ACTIVE cho tổng quan. Giới hạn mỗi
trang 1–200 (mặc định 100), `page` 1–10000; sắp theo `sortOrder`, rồi `_id`.
Client đọc đến `pagination.pages`, không cắt ở 8 trang/80 chủ đề.

Mỗi dòng gồm `topic: {_id, name, parentId?, sortOrder}`, `enrolled`, `completed`
và `summary: {total, unseen, learning, remembered, review}`. Ở endpoint **mới**,
các nhóm tách biệt: `total = unseen + learning + remembered + review`.
REMEMBERED tới hạn được tính REVIEW; completed chỉ true khi đã đăng ký,
total > 0 và toàn bộ từ hiện đang REMEMBERED. Không ghi đăng ký hoặc progress.
Số đếm luôn gắn tài khoản gọi API; không nhận userId từ query. Giữ nguyên
auth và điều kiện trial của API tiến độ; cha thiếu/ARCHIVED trả 404 TOPIC_NOT_FOUND.

Web và Flutter ưu tiên displayStage/số đếm mới khi có; backend cũ thiếu endpoint
thì fallback đọc toàn bộ `/learning/progress` phân trang. Chỉ 404 endpoint không
tồn tại cho phép fallback, không nuốt 401/403/500 hoặc TOPIC_NOT_FOUND. Backend
cũ thiếu `summary.unseen` tiếp tục dùng phân loại local như trước. Khi có trường
này, bộ lọc Chưa học gọi `stage=UNSEEN` để phân trang đúng xuyên toàn chủ đề.
