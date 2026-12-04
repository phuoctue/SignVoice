# Phần thưởng học liên tục (V127)

- Mở **Quản trị → Phần thưởng**. Quyền `rewards:read` để xem; `rewards:write` để cấu hình, nhập kho mã và cấp/thu hồi. Vai trò quản trị mặc định có đủ quyền; vai trò tùy chỉnh phải được thêm quyền và quyền vào khu quản trị.
- Khi khởi động, server tạo 8 phần thưởng mặc định: huy hiệu và danh hiệu Tuần 1/2/3, Tháng 1 (7/14/21/30 ngày). Chạy lại không ghi đè chỉnh sửa. Cần MongoDB replica set; owner chuẩn bị collection/index bằng lệnh riêng trước startup, không tự chạy DDL.
- Tạo phần thưởng với tên, mô tả, emoji, loại, số ngày nguyên dương, thời hạn, tổng lượt cấp tối đa (để trống = không giới hạn; 0 = hết kho). Bật/tắt bằng ô **Bật phần thưởng**. Ngày giờ nhập theo múi giờ của trình duyệt, lưu bằng UTC; ngày kết thúc bao gồm thời điểm đã chọn.
- Mặc định một lần/người. Bỏ chọn để cấp một lần cho mỗi chuỗi liên tục; danh tính chuỗi dùng thời điểm hoạt động gốc và lịch thưởng ghim ở lần đánh giá đầu tiên. Đổi múi giờ nhắc học không chia lại chuỗi đã thưởng. Sau khi có lượt cấp, loại và cách lặp được khóa; muốn đổi hãy tạo phần thưởng mới. Thu hồi không cấp lại, không trả stock và không tái sử dụng mã.
- Lưu cấu hình rồi **Xem trước khi bật**: chỉ đếm người sẽ nhận với cấu hình đã lưu, tính cả kho còn lại, không ghi lượt cấp. Với mã ưu đãi, dán mỗi dòng một mã (tối đa 2.000/lần); loại mã trùng chính xác sau khi bỏ khoảng trắng đầu/cuối. Danh sách chỉ hiện mã che; mã thật chỉ chủ sở hữu lượt cấp được mở/sao chép. Không nhập dữ liệu cá nhân vào mã.
- Server tự kiểm tra sau hoạt động học, khi đọc tổng kết/phần thưởng và qua tác vụ hàng ngày (50 tài khoản/phút, tiếp tục đến hết). Dùng sự kiện học/ôn có dấu thời gian server và múi giờ trong lịch nhắc học; client không gửi streak. Chuỗi đã hoàn thành trong quá khứ cũng đủ điều kiện; thời hạn và stock được kiểm tra tại lúc cấp, không giả lập ngày cấp cũ.
- Mỗi lượt cấp dùng transaction, khóa tài khoản, khóa stock và index duy nhất `(userId, definitionId, period)`. Kho mã, audit và thông báo nằm trong cùng transaction. Nhận huy hiệu/danh hiệu không cần bấm nhận; nút **Tuyệt vời!** chỉ đóng thông báo chúc mừng. Mở mã chuyển trạng thái sang `CLAIMED`.
- Học viên xem **Cá nhân → Phần thưởng** trên web và Flutter: mốc kế tiếp, số ngày còn lại, huy hiệu/danh hiệu đã nhận và mã ưu đãi. Chúc mừng hỗ trợ giảm chuyển động. Thông báo mở trực tiếp trang phần thưởng.
- Lịch sử lọc phần thưởng/ID học viên/ngày, phân trang 50 dòng. Xuất CSV tối đa 5.000 dòng mỗi lần theo bộ lọc, không gồm mã hoặc email; nếu bị giới hạn hãy chia khoảng ngày. Cấp/thu hồi thủ công bắt buộc lý do và vẫn kiểm tra tài khoản, thời hạn, trạng thái bật và kho. Thống kê chuỗi là lần kiểm tra gần nhất, không phải số liệu trực tiếp của tất cả tài khoản chưa quét.
- Cờ `STREAK_REWARDS_ENABLED=false` dừng cấp tự động/thủ công và mở mã; mặc định bật cho test deploy. Tắt cờ không xóa phần thưởng, lượt cấp hoặc kho mã. Khi triển khai thật cần reviewer kiểm tra và chủ dự án duyệt trước, theo chính sách dự án.

## Hợp đồng API bổ sung

Tất cả route yêu cầu phiên đăng nhập, tài khoản lâu dài, `Cache-Control: no-store`; trả envelope `{success:true,data:...}`. Input dư field bị từ chối; không nhận streak từ client. Giới hạn theo tài khoản: học viên 60/phút; admin 120/phút, nhập mã 10/phút, xem trước 3/phút, cấp thủ công 20/phút.

| Route | Quyền / nội dung |
| --- | --- |
| `GET /api/v1/rewards` | Chủ tài khoản; `{enabled,streakDays,next,grants}` không có mã thật |
| `POST /api/v1/rewards/:grantId/seen` | Chủ tài khoản; body `{}` |
| `POST /api/v1/rewards/:grantId/reveal` | Chủ tài khoản voucher còn hiệu lực; `{code}`; audit lần claim đầu |
| `GET/POST /api/v1/admin/rewards` | read/write; danh sách / tạo định nghĩa |
| `PATCH /api/v1/admin/rewards/:id` | write; thay toàn bộ trường cấu hình, không sửa bộ đếm |
| `GET /api/v1/admin/rewards/grants` | read; `reward,user,from,to,page,export=csv`; CSV trong `data.csv` |
| `GET /api/v1/admin/rewards/stats` | read; tổng lượt cấp từng trạng thái, phân bố chuỗi đã kiểm tra |
| `GET/POST /api/v1/admin/rewards/:id/vouchers` | read/write; danh sách che mã / `{codes:string[]}` |
| `POST /api/v1/admin/rewards/:id/preview` | read; `{cursor?:string}` → `{eligible,wouldReceive,sampled,partial,nextCursor}`, giả định bật; số liệu mẫu khi `partial=true` |
| `POST /api/v1/admin/rewards/:id/grant` | write; `{userId,reason}`; 409 khi đã cấp/hết kho/ngoài hạn/tắt |
| `POST /api/v1/admin/rewards/grants/:id/revoke` | write; `{reason}`; lặp lại an toàn |

Kiểm chứng: `cd backend; npm test -- V127-rewards` dùng Mongo tách biệt. Web: `node --test app/V127-rewards.test.ts app/quan-tri.test.ts`; sau build chạy Next trên loopback rồi `node e2e/V127-rewards.cjs` (mặc định cổng 3497; fixture API, không truy cập DB). Flutter: `flutter test test/v127_rewards_test.dart test/v68b_retention_widget_test.dart`. Ảnh `V127-*` trong thư mục evidence do task cấu hình.

## V130 — giới hạn và vận hành

- Reset `DELETE /users/data` xóa dữ liệu học và checkpoint quét, giữ grant (kể cả REVOKED), mã đã cấp và múi giờ thưởng. Không trả mã đã dùng về kho. Xóa tài khoản thật mới xóa grant và ẩn danh liên kết mã đã dùng.
- Mọi reveal, kể cả đã CLAIMED, cần định nghĩa đang bật và `validFrom <= now <= validTo` (null không giới hạn). Sửa hạn/bật tắt áp dụng cho grant cũ; không snapshot hạn riêng. Kiểm tra và claim cùng transaction, có write fence chống sửa định nghĩa đồng thời; thất bại trả 409 và không lộ mã.
- ADMIN hoặc custom role có `rewards:write` đều không được tự cấp/tự thu hồi (403). Guard phân quyền vai trò hiện có vẫn áp dụng.
- Mỗi owner chỉ có một evaluation đang chạy trong tiến trình, tối đa 128 owner đồng thời. Mỗi lượt đọc 512 ngày UTC (tối đa 513 ngày lịch), query/aggregate lịch sử `maxTimeMS=1000`, deadline evaluation/giao dịch 8 giây, tối đa 50 định nghĩa và 50 ứng viên cấp thưởng. Checkpoint `scanFrom/carry/definitionAfter/workOffset` tiếp tục ở lượt sau; carry nối chuỗi qua cửa sổ, hỗ trợ ngưỡng 401/800 ngày. Hết lịch sử thì quét lại để nhận backfill; dữ liệu dài cần nhiều lượt/job. Summary vẫn có cửa sổ 400 ngày riêng.
- Preview chỉ đọc tối đa 50 tài khoản, 50 chuỗi/tài khoản, deadline 8 giây và rate limit 3/phút; `partial=true` khi còn tài khoản/lịch sử hoặc hết budget. `nextCursor` tiếp tục tài khoản, không phải tổng chính xác toàn hệ thống; stock áp dụng riêng từng mẫu. Preview không ghi checkpoint/grant.
- Batch tối đa 50 tài khoản/45 giây, cursor tiếp tục ở tick sau; lỗi một owner được trì hoãn, không chặn owner sau. Coalescing theo tiến trình; nhiều replica dựa trên transaction và unique index để không cấp trùng.

### Index do chủ dự án chuẩn bị

Từ `backend/`, dùng môi trường DB do owner quản lý: `npm run db:reward-indexes` chỉ kiểm tra; `npm run db:reward-indexes -- --apply` tạo collection/index khai báo còn thiếu, không drop index hoặc sửa document. Chỉ owner chạy `--apply` sau review/backup; worker không chạy trên DB thật. Startup chỉ đọc metadata, fail closed `REWARD_INDEXES_NOT_READY:<collection>` trước seed/job/grant nếu thiếu index. Model rewards tắt autoCreate/autoIndex ngoài test cô lập; tài khoản runtime cần metadata/CRUD, không cần DDL.

| Collection | Index ngoài `_id` |
| --- | --- |
| `reward_definitions` | `{seedKey:1}` unique sparse; `{active:1,criteria.threshold:1}` |
| `reward_grants` | `{userId:1,definitionId:1,period:1}` unique; `{definitionId:1,grantedAt:-1}`; `{userId:1,grantedAt:-1}`; `{grantedAt:-1}` |
| `reward_vouchers` | `{definitionId:1,codeHash:1}` unique; `{definitionId:1,allocatedTo:1}` |
| `reward_evaluations` | `{userId:1}` unique; `{evaluatedAt:1}` |

Kiểm tra V130: `npm test -- V130-rewards V127-rewards --no-file-parallelism`; typecheck/lint và full suite chia `--shard=1/2`, `--shard=2/2` dưới cap 900 giây.
