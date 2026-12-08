# Phần thưởng học liên tục (V127)

- Mở **Quản trị → Phần thưởng**. Quyền `rewards:read` để xem; `rewards:write` để cấu hình, nhập kho mã và cấp/thu hồi. Vai trò quản trị mặc định có đủ quyền; vai trò tùy chỉnh phải được thêm quyền và quyền vào khu quản trị.
- Khi khởi động, server bổ sung catalog 52 phần thưởng mặc định: huy hiệu, danh hiệu, khung avatar và emoji ở 13 mốc từ 3 đến 365 ngày. Chạy lại không ghi đè chỉnh sửa. Cần MongoDB replica set; owner chuẩn bị collection/index bằng lệnh riêng trước startup, không tự chạy DDL.
- Tạo phần thưởng với tên, mô tả, emoji, loại, số ngày nguyên dương, thời hạn, tổng lượt cấp tối đa (để trống = không giới hạn; 0 = hết kho). Bật/tắt bằng ô **Bật phần thưởng**. Ngày giờ nhập theo múi giờ của trình duyệt, lưu bằng UTC; ngày kết thúc bao gồm thời điểm đã chọn.
- Mặc định một lần/người. Bỏ chọn để cấp một lần cho mỗi chuỗi liên tục; danh tính chuỗi dùng thời điểm hoạt động gốc và lịch thưởng ghim ở lần đánh giá đầu tiên. Đổi múi giờ nhắc học không chia lại chuỗi đã thưởng. Sau khi có lượt cấp, loại và cách lặp được khóa; muốn đổi hãy tạo phần thưởng mới. Thu hồi không cấp lại, không trả stock và không tái sử dụng mã.
- Lưu cấu hình rồi **Xem trước khi bật**: chỉ đếm người sẽ nhận với cấu hình đã lưu, tính cả kho còn lại, không ghi lượt cấp. Với mã ưu đãi, dán mỗi dòng một mã (tối đa 2.000/lần); loại mã trùng chính xác sau khi bỏ khoảng trắng đầu/cuối. Danh sách chỉ hiện mã che; mã thật chỉ chủ sở hữu lượt cấp được mở/sao chép. Không nhập dữ liệu cá nhân vào mã.
- Server tự kiểm tra sau hoạt động học, khi đọc tổng kết/phần thưởng và qua tác vụ hàng ngày (50 tài khoản/phút, tiếp tục đến hết). Dùng sự kiện học/ôn có dấu thời gian server và múi giờ trong lịch nhắc học; client không gửi streak. Chuỗi đã hoàn thành trong quá khứ cũng đủ điều kiện; thời hạn và stock được kiểm tra tại lúc cấp, không giả lập ngày cấp cũ.
- H1: `VOUCHER_CODE` chỉ cấp tự động cho `STREAK_DAYS` hoặc `WORDS_REMEMBERED` khi đủ sự kiện chấm phía server: practice thuộc namespace `session:` hoặc quiz VIDEO_CHOICE/VIDEO_RECALL đúng độc lập, đã áp dụng. Tự đánh giá, practice offline cũ và nhãn CAMERA không đủ điều kiện; các tiêu chí voucher khác tạm không cấp tự động. Lịch/mốc hiển thị và xem trước vẫn dùng thống kê học chung; cấp voucher thực tế kiểm tra lại nguồn. Cấp thủ công vẫn theo quyền và audit hiện có. Voucher chỉ cung cấp mã do admin nhập, không cộng tiền hay quyền truy cập trong SignVoice; giá trị ngoài hệ thống phụ thuộc mã.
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
| `GET /api/v1/admin/rewards/grants` | read; `reward,user,from,to,page,limit(<=50),export=csv`; mỗi item thêm `learner{id,displayName,email}` (tài khoản xóa: `Tài khoản đã xóa`, email null), `reason`, `grantedBy{displayName}` (chỉ cấp tay), `reward{id,name,kind,icon,frameStyle,tier}`; CSV trong `data.csv` |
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

## V138 — bộ sưu tập một năm và trang bị

- 13 mốc: **3, 7, 14, 21, 30, 45, 60, 100, 150, 200, 250, 300, 365 ngày**; mỗi mốc có 4 phần thưởng riêng (52 tổng cộng). Tên cấp: Mầm xanh, Tuần 1/2/3, Tháng 1, Bền bỉ, Tỏa sáng, Trăm ngày, Kiên định, Tiên phong, Rực rỡ, Đỉnh cao, Huyền thoại một năm.
- Khung tăng cấp: 3/7 đồng (`bronze`), 14/21 bạc (`silver`), 30/45 vàng (`gold`), 60 ngọc lục bảo (`emerald`), 100/150 lam ngọc (`sapphire`), 200 hồng ngọc (`ruby`), 250/300 cầu vồng (`rainbow`), 365 huyền thoại (`legend`). Đây là allowlist CSS, không nhận CSS tùy ý.
- Seed dùng khóa ổn định `KIND:days` và `$setOnInsert`; giữ nguyên 8 khóa V127 và mọi chỉnh sửa của quản trị, không ghi đè cả tên, lịch, trạng thái hoặc điều kiện. Catalog trên môi trường đã chỉnh sửa có thể khác mặc định. Không cần migration hoặc index mới; **các bước Atlas thủ công ở trên giữ nguyên**.
- Trường bổ sung: định nghĩa/grant có `frameStyle?`; grant có `equipped` (mặc định false). Snapshot grant giữ kiểu khung đã nhận. Loại cũ và grant cũ tiếp tục hoạt động. Thu hồi đồng thời bỏ trang bị; grant đã thu hồi không xuất hiện trên avatar.
- `GET /api/v1/rewards` bổ sung `catalog` (định nghĩa đang có hiệu lực: `_id,name,icon,kind,frameStyle,criteria`); grant bổ sung `equipped,frameStyle`. `GET /api/v1/rewards/equipment` trả `{items:[{_id,name,icon,kind,frameStyle}]}` của chính người dùng, tối đa 3 món, không kích hoạt đánh giá chuỗi.
- `POST /api/v1/rewards/:grantId/equip`, body strict `{equipped:boolean}`: 404 nếu không sở hữu/đã thu hồi, 400 nếu loại không hỗ trợ; chỉ `AVATAR_FRAME`, `EMOJI`, `TITLE`. Khóa transaction tài khoản đảm bảo một món mỗi loại, thao tác lặp lại an toàn. Đây là vật phẩm đã kiếm được nên hết hạn định nghĩa không xóa quyền dùng; tắt cờ thưởng ẩn trang bị và chặn thao tác.
- Một chuỗi nhảy qua nhiều mốc cấp mọi định nghĩa đủ điều kiện, dùng nguyên bộ kiểm tra server/idempotency V130. Giữ ngân sách 50 định nghĩa/lượt: catalog 52 món cần lượt tiếp tục để cấp hai món cuối khi đủ cả năm; checkpoint/job hiện có tự tiếp tục, không tăng tải không giới hạn.
- Admin có chip tổng số/đang bật/lượt cấp **7 ngày gần nhất** (`stats.grantedThisWeek`), lọc loại, công tắc bật/tắt, một editor ngay dưới dòng đang chọn. Thêm mới ở đầu danh sách; Escape/Hủy đóng và trả focus; trường emoji, kiểu khung xem trước, ngày trống không giới hạn. Cấp/thu hồi thủ công mở trong panel thu gọn, bắt buộc ID học viên và lý do như trước.
- Web/Flutter có lộ trình 13 mốc và nút Trang bị/Tháo; avatar menu/hồ sơ dùng khung và emoji, danh hiệu hiển thị trong hồ sơ/menu web và tooltip avatar Flutter. Flutter không có màn quản trị rewards riêng để đổi editor. Không bổ sung hiệu ứng chuyển động riêng.
- Kiểm chứng V138: `cd backend; npm test -- V138-rewards V127-rewards --no-file-parallelism`; `node --test apps/website/app/V127-rewards.test.ts apps/website/app/V138-rewards.test.ts`; `node apps/website/e2e/V138-rewards.cjs` (Next loopback 3498, fixture API); `flutter test --no-pub test/v127_rewards_test.dart test/v138_rewards_test.dart`. Ảnh `V138-*` trong `E:/WorkSpace/SignVoice/Image`.


## V143 — lời nhắn, mục tiêu, ảnh đại diện và nhận thưởng

- Catalog mới: 52 món theo chuỗi (13 mốc × huy hiệu/danh hiệu/khung/ảnh), 10 mục tiêu, 10 ảnh theo mục tiêu và 1 ảnh huyền thoại ở chuỗi 365 ngày (73 định nghĩa, 24 ảnh khác nhau). `EMOJI` cũ không bị xóa: loại khỏi catalog/admin và cấp tự động ở thời điểm đọc, giữ snapshot grant cũ để xem lịch sử; không còn trang bị emoji. `CUSTOM_TEXT` không còn tab riêng; lời nhắn là trường của mọi phần thưởng.
- `message` tối đa 160 ký tự trong editor/API; token `{ten}` là tên người nhận, `{ngay}` là số ngày hoặc số đếm điều kiện, `{phan_thuong}` là tên phần thưởng. Server thay token tại lúc cấp và lưu snapshot trên grant; notification và trang học viên dùng cùng snapshot. Seed dùng `$setOnInsert`; chỉ bổ sung message cho seed V138 **thiếu hẳn trường**, không thay lời đã sửa (kể cả chuỗi rỗng).
- Các ảnh `avatar-01`…`avatar-24` là SVG tự vẽ tại `apps/website/public/avatars/`, không script, mạng hay tài sản ngoài. 1–6 thường, 7–12 hiếm, 13–18 sử thi, 19–24 huyền thoại; các mốc khó mở nhóm hiếm hơn. Flutter dùng cùng khóa, bảng màu và chủ đề qua gradient + Material icon (không thêm package). Khung vẫn là slot độc lập.
- Admin chọn phần thưởng → tìm tên/email (từ 2 ký tự, tối đa 80 ký tự tìm kiếm), chọn người → lý do một dòng hoặc chip → **Cấp**. ID nội bộ không phải trường người dùng nhập. **Thu hồi...** mở danh sách tối đa 50 lượt mới nhất của học viên, chọn lượt và xác nhận; lịch sử dùng tìm tên tương tự và khoảng ngày.
- `GET /api/v1/admin/rewards/students?q=...`: yêu cầu management + `rewards:read`, permanent account, giới hạn admin 120/phút; tìm literal substring không phân biệt hoa thường ở `displayName`/`email`, không nhận regex, tối đa 8 tài khoản USER đang ACTIVE không guest, loại chính admin; chỉ trả `_id,displayName,email,avatarUrl`, no-store, query 1 giây.
- Định nghĩa mới hỗ trợ `kind:GOAL|AVATAR_PICTURE`, `avatarKey` thuộc allowlist và `criteria.type` bên dưới; mục tiêu luôn `oncePerUser:true`. Preview dùng cùng điều kiện server và chỉ đọc. Điều kiện không nhận từ client; gọi sau mutation học tập hiện có, đọc rewards/retention và batch. Transaction + unique `(userId,definitionId,period='once')` bảo đảm một lượt mỗi định nghĩa trong đời tài khoản, cả khi retry/concurrent; thu hồi không cấp lại.

| `criteria.type` | Đủ điều kiện phía server |
| --- | --- |
| `STREAK_DAYS` | Lịch sử học/ôn theo lịch phần thưởng ghim, như V130; threshold số ngày |
| `DAILY_GOAL` | Hôm nay đạt cả số từ mới và số từ ôn theo `learningGoals`, dùng timestamp server và timezone nhắc học |
| `WEEKLY_GOAL` | Tuần hiện tại (thứ Hai–Chủ Nhật) đạt `weeklyGoal.target` theo words/minutes |
| `FIRST_LESSON` | Có WordProgress đầu tiên đạt REMEMBERED hoặc REVIEW qua luồng học |
| `TOPIC_COMPLETED` | Một chủ đề không rỗng có WordProgress REMEMBERED/REVIEW cho mọi từ PUBLISHED hiện tại |
| `WORDS_REMEMBERED` | Số WordProgress REMEMBERED hoặc REVIEW đạt 10/50/100/250/500/1000; REVIEW là từ đã nhớ đến lịch ôn |

- `PATCH /api/v1/users/settings` thêm `avatarPicture:''|avatar-01…avatar-24`: transaction kiểm tra grant của chính owner chưa REVOKED, 403 nếu chưa sở hữu; chọn ảnh đồng thời cập nhật slot trang bị. `avatarColor` vẫn 0–3 và trả về mặc định; `POST /rewards/:grant/equip` cũng cập nhật field này. Revoke bỏ trang bị và xóa lựa chọn nếu khớp. Header/profile web và Flutter đọc equipment đã xác thực; grant ảnh/frame/title hỗ trợ **Đeo ngay**.
- Notification `REWARD:<grantId>` được upsert trong cùng transaction cấp thưởng, tiêu đề **Bạn nhận được phần thưởng mới**, nội dung message snapshot, route `/rewards` (web `/app/phan-thuong`). Hết hạn 90 ngày theo luồng cũ. Web bell/Flutter inbox hiển thị và mở đúng trang.
- Web hiển thị popup tĩnh `aria-live=polite` khi mở trang/focus; Flutter dialog khi vào app/foreground. Queue tối đa 3 lượt mỗi lần, sau đó **Xem tất cả**; **Nhận / Xem phần thưởng / Đeo ngay** ghi `/seen` phía server sau thao tác thành công. Đóng Flutter dialog chưa nhận sẽ để lần sau; lỗi ghi không đánh dấu đã nhận. Không thêm animation, panel Flutter tôn trọng giảm chuyển động.
- Kiểm chứng V143: backend `npm test -- V143-rewards V138-rewards V127-rewards --no-file-parallelism` (Mongo cô lập); website `node --test apps/website/app/V143-rewards.test.ts apps/website/app/V138-rewards.test.ts apps/website/app/V127-rewards.test.ts`; Flutter `flutter test --no-pub test/v143_rewards_test.dart test/v138_rewards_test.dart test/v127_rewards_test.dart`. Một suite e2e `node apps/website/e2e/V143-rewards.cjs` với fixture API, không DB thật; ảnh `V143-{admin-grant,avatar-picker,popup,notification}-{1440,390}-dark.png` tại `E:/WorkSpace/SignVoice/Image`.

## R1 — sửa đường dẫn ảnh và CRUD catalog (2026-12-06)

- Ảnh thưởng dùng `avatarKey` trong allowlist `avatar-01`…`avatar-24`; web dựng URL **cùng origin, tuyệt đối theo root** `/avatars/<avatarKey>.svg`. Không có URL HTTP/host ngoài trong định nghĩa. 24 SVG có sẵn trong `apps/website/public/avatars/`; Flutter dùng icon/gradient cục bộ cùng khóa, không tải SVG qua mạng.
- Express ingress chỉ proxy GET/HEAD của 24 đường dẫn SVG chính xác sang Next, theo ngân sách static assets; không mở cả thư mục hoặc loại file tùy ý. CSP `img-src 'self'` được giữ. Dockerfile Render ở checkout triển khai `SignVoice` đã copy `apps/website/public` vào Next standalone; không cần đổi Dockerfile. Không thêm ảnh/package/migration/index.
- Web dùng chung `AvatarPicture` cho picker/header/preview: ảnh lỗi hoặc khóa sai hiện vòng màu và chữ đầu; tên đầy đủ nằm trong `aria-label`, `img alt=""`. Picker 104×104px, ảnh 48px, tên một dòng, badge cấp, yêu cầu ở title/aria-label, khóa mờ và chọn có ring.
- `archivedAt: Date|null` là trường bổ sung tương thích document cũ (thiếu trường được coi như null). Archive loại khỏi catalog admin/học viên, next/preview và cấp mới; không xóa hoặc thu hồi grant, không xóa snapshot/trang bị. `active:false` chỉ tắt, có thể bật lại; archive không khôi phục qua PATCH.

Prefix dưới đây là `/api/v1`; tất cả cần phiên lâu dài, quyền vào khu quản trị, no-store và giới hạn admin 120/phút. Envelope thành công `{success:true,data:...}`.

| Method / path | Body / query | Quyền | Kết quả |
| --- | --- | --- | --- |
| `GET /admin/rewards` | `?kind=BADGE|TITLE|AVATAR_FRAME|AVATAR_PICTURE|GOAL|VOUCHER_CODE` tùy chọn | `rewards:read` | `{enabled,items}` không gồm archived/EMOJI/CUSTOM_TEXT; tối đa 500 |
| `POST /admin/rewards` | Định nghĩa bên dưới | `rewards:write` | 201, document đã tạo; audit CREATE |
| `PATCH /admin/rewards/:id` | Định nghĩa đầy đủ như hiện có | `rewards:write` | 200, document đã sửa; audit UPDATE |
| `PATCH /admin/rewards/:id` | Chỉ `{active:boolean}` | `rewards:write` | 200; audit ENABLE/DISABLE; client cũ gửi đầy đủ vẫn dùng được |
| `DELETE /admin/rewards/:id` | Không body hoặc `{}`, không query | `rewards:write` | 200 `{id,deleted:boolean,archived:boolean}`; audit DELETE/ARCHIVE cùng transaction |

Định nghĩa: `{name,kind,criteria:{type,threshold},description?,message?,icon?,frameStyle?,avatarKey?,active?,validFrom?,validTo?,maxGrants?,oncePerUser?}`. `name` 1–100 ký tự; description ≤500, message ≤160, icon ≤100; threshold nguyên dương; maxGrants null hoặc nguyên ≥0; ngày ISO8601 có offset hoặc null và từ ≤ đến; field dư bị từ chối. AVATAR_FRAME bắt buộc frameStyle thuộc allowlist; AVATAR_PICTURE bắt buộc avatarKey allowlist. Điều kiện ngoài STREAK_DAYS yêu cầu oncePerUser=true. Mặc định active/oncePerUser=true, mô tả/message rỗng, maxGrants/ngày=null. Sau khi đã cấp, kind/oncePerUser vẫn khóa như trước (409).

DELETE: định nghĩa tự tạo chưa từng cấp bị xóa cứng cùng kho mã chưa cấp. Nếu `grantedCount>0` hoặc có bất kỳ grant (kể cả REVOKED, kể cả bộ đếm cũ sai) thì archive bằng active=false + archivedAt; grant cũ tiếp tục xem và trang bị được. **Mục seed mặc định luôn archive**, kể cả chưa cấp, để `$setOnInsert` lúc restart không tạo lại mục vừa xóa. R2/R3 bỏ dòng khỏi danh sách sau cả hai kết quả; không cần tự thu hồi grant. DELETE archive lặp lại an toàn; ID đã xóa cứng trả 404. Audit lỗi rollback mọi thay đổi; write fence trên định nghĩa chống race với cấp/kho mã. PATCH/preview vào archived trả 404; bật lại bằng active=true không được.

Lỗi chung: 400 input/ID sai, 401 chưa đăng nhập, 403 thiếu quyền, 404 không tồn tại/đã archive khi sửa. Không đổi các endpoint cấp/thu hồi/trang bị hiện có.

Kiểm tra: `node backend/scripts/test-isolated.cjs R1-rewards V138-rewards V143-rewards next-public-proxy --no-file-parallelism`; website node rewards tests như V143 và `node apps/website/e2e/R1-avatars.cjs` (fixture thật của component; cần Playwright/Chrome đã cài, không DB); Flutter `flutter test --no-pub test/r1_avatar_fallback_test.dart test/v143_rewards_test.dart test/v138_rewards_test.dart test/v127_rewards_test.dart`.

Sau deploy Lead chạy `curl -i https://signvoice-test.onrender.com/avatars/avatar-01.svg`: phải HTTP 200 + `Content-Type: image/svg+xml`, nội dung SVG; rồi tải lại hồ sơ và kiểm tra header/preview/picker. Trước deploy R1 URL này đã tái hiện 404 JSON `Route GET /avatars/avatar-01.svg not found`; worker không deploy.

## Q1 — danh mục v2 và chúc mừng
- Danh mục mặc định 76 định nghĩa (`backend/src/services/reward-catalog.ts`), tên ảnh theo `<title>` avatar-NN, tên khung theo `public/rewards/manifest.json`; nâng cấp idempotent mỗi lần khởi động, bỏ qua dòng `editedByAdmin` hoặc đã đổi tên.
- GOAL bị archive (ẩn, không cấp mới, grant cũ giữ nguyên); không tạo mới được kind GOAL. `frameStyle` có 16 giá trị; thêm `tier` COMMON|RARE|EPIC|LEGEND.
- Chúc mừng: `GET /api/v1/rewards/unseen` (grant chưa xem trong 14 ngày, tối đa 10, message đã thay `{ten}`), `POST /:id/seen`, `POST /seen-all`.
- Proxy mở `/rewards/badges/badge-01..24.svg` và `/rewards/frames/<style>.svg`. Chi tiết: `Q1-report.md`.

