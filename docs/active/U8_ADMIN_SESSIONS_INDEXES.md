# U8 — Chỉ mục danh sách phiên quản trị

Atlas/production tắt `autoIndex` trong `backend/src/config/database.ts`; định nghĩa model không tự tạo hai index mới. Lead/chủ DB tạo **trên DB test đã xác nhận**, không chạy `syncIndexes()` hay xóa index hiện có:

```javascript
db.auth_sessions.createIndex(
  {status: 1, lastUsedAt: -1, _id: -1, expiresAt: 1},
  {name: 'admin_sessions_recent'}
);
db.auth_sessions.createIndex(
  {userId: 1, status: 1, lastUsedAt: -1, _id: -1, expiresAt: 1},
  {name: 'admin_sessions_user_recent'}
);
```

Các lookup dùng index đã có: `users._id_`, `users.oauth_email_unique` (email chính xác), `session_chains.{userId:1,chainId:1}` unique. Xác nhận `getIndexes()` trước nghiệm thu; nếu thiếu index cũ, dùng định nghĩa model tương ứng để tạo, không bỏ tính unique.

Query bắt đầu bằng status ACTIVE (+ userId khi tìm kiếm), expiresAt > now, sort lastUsedAt/_id giảm dần; kiểm tra user/passwordVersion/epoch và trạng thái chain bằng lookup theo khóa, rồi facet count và skip/limit. Tổng chính xác vẫn cần MongoDB duyệt các phiên ứng viên, nhưng không có N+1 network round trip, không tải mọi phiên về Node; chỉ populate trang kết quả. Mỗi truy vấn aggregation, tra email và populate có maxTimeMS 5000; lỗi vẫn đi qua error handler, không biến thành danh sách rỗng thành công.

Sau deploy, làm nóng container trước khi đo, gọi danh sách không lọc / email / userId, trang 1 và 2; kiểm total, thứ tự và dữ liệu cùng tài khoản đã biết. Dùng explain executionStats cho match/sort tương ứng để xác nhận IXSCAN và không có blocking SORT; với bản ghi đủ nhiều, lấy thêm explain toàn pipeline để kiểm lookup dùng index. Đo lặp ít nhất 5 lần, mục tiêu API dưới deadline web 15 giây; lưu thời gian thực tế cùng số ứng viên thay vì khẳng định hiệu năng chỉ từ unit test.
