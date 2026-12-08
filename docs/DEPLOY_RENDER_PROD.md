# Deploy SignVoice production lên Render bằng Docker

Quyết định owner ngày 2026-12-08: service `signvoice`, nhánh `dev` sau khi Lead tích hợp, Singapore, **Free**, canonical **https://signvoice.id.vn**. Database duy nhất `signvoice` trên **cluster0.mkxvifd.mongodb.net**; launcher pin cả host và DB, không thể đổi pin để dùng cluster nxr34vk hoặc DB khác. Website Next standalone và Express dùng chung container; API nghe `0.0.0.0:$PORT`, Next chỉ loopback. Không chạy Python AI.

## 1. Điều kiện trước deploy

- Lead review diff và chủ dự án duyệt tay; Lead mới commit/push lên dev. Không dùng Blueprint test `render.yaml`; dùng `render.prod.yaml` và `Dockerfile.prod`.
- **Free 512 MB RAM khó đủ ổn định cho Next SSR + API này.** API dùng `NODE_OPTIONS=--max-old-space-size=192`; launcher truyền riêng `--max-old-space-size=128` cho Next, không truyền secrets backend. Đây là giới hạn old-space V8, không phải giới hạn RSS: native argon2/sharp, Buffer, Mongo pool, tải body 50 MB và SSR có thể vượt tổng 512 MB. Chưa đo RAM/runtime; không coi caps là bằng chứng fit.
- Nếu OOM: ưu tiên tách website sang service riêng hoặc cắt SSR/image optimization, giảm upload/body và concurrency trong task riêng; có thể tắt rewards job bằng `STREAK_REWARDS_ENABLED=false` nếu owner chấp nhận mất rewards, nhưng không bảo đảm đủ RAM. Không tăng heap để chữa OOM container. Muốn giữ toàn bộ chức năng ổn định có thể phải đổi compute, owner quyết định sau đo.
- Free ngủ sau **15 phút** không có inbound traffic, cold start chậm; timers reward/notification không bảo đảm lịch lúc ngủ. 750 giờ workspace/tháng, không có persistent disk/Shell/one-off jobs. [Render Free](https://render.com/docs/free), [compute](https://render.com/pricing).
- **Free chặn outbound SMTP 25/465/587.** Blueprint mặc định `MAIL_PROVIDER=none` để deploy khi chưa có Brevo key; không cần mail secrets, không gọi mạng để gửi thư. Yêu cầu quên mật khẩu trả cùng lỗi 503 “Chức năng gửi email tạm thời chưa khả dụng” cho mọi địa chỉ; lỗi giao thư khi cấu hình mail đã hợp lệ vẫn giữ phản hồi 200 chung và xóa token lỗi. Bật Brevo HTTPS sau theo mục 6.1. SMTP vẫn là mặc định của ứng dụng khi không đặt provider. [Render SMTP](https://render.com/articles/can-i-send-email-over-smtp-from-render).
- Backup dữ liệu/index, xác nhận admin đang có và nghiệm thu checklist bên dưới trước khi đổi DNS. Docker build/RSS/Render runtime chưa được xác minh nếu máy không có daemon; không dùng báo cáo static làm acceptance production.

## 2. Environment và secrets

Nguồn owner: `backend/.env.production.local` của checkout vận hành. RP1R chỉ đọc **tên biến**; có cả `ADMIN_EMAIL` và `ADMIN_PASSWORD`, không biết giá trị hay tài khoản có tồn tại trong DB. Không gửi file/giá trị vào chat, Git, build args hay log. `.dockerignore` loại `.env*`, tmp-work, secrets, service-account/credential files và private keys kể cả dưới media được include. Không đóng gói env hoặc secret file.

| Tên biến | Hành động owner trong Render |
| --- | --- |
| `MONGODB_URI` | Paste URI production hiện có, tự kiểm DB `signvoice`, SRV host `cluster0.mkxvifd.mongodb.net`, TLS; không thêm dbName/TLS/proxy override. Không in URI để kiểm. |
| `PROD_ATLAS_CLUSTER_HOST`, `PUBLIC_ORIGIN`, `CORS_ALLOWED_ORIGINS` | Blueprint đã đặt host trên, `https://signvoice.id.vn`, và hai origins apex/www. Launcher từ chối origin khác kể cả onrender. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | **GIỮ NGUYÊN giá trị production hiện có**, paste qua Add from .env; không generateValue, không rotate. Hai secret phải khác nhau và dài >=32 ký tự. Giữ TTL và session-chain/DB phiên để duy trì phiên. |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Giữ TTL production hiện có. |
| `WEB_ORIGIN`, `OAUTH_BACKEND_ORIGIN`, `OAUTH_FRONTEND_ORIGIN`, `PASSWORD_RESET_ORIGIN` | Cùng `https://signvoice.id.vn` hoặc để trống cho launcher điền; không giữ domain/localhost cũ. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cùng có hoặc cùng vắng; secret nhập riêng. |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_GRAPH_API_VERSION` | Cặp app credentials; cần Graph version dạng vN.N còn được app hỗ trợ. |
| `GOOGLE_CALLBACK_URL`, `FACEBOOK_CALLBACK_URL` | Đúng callback ở mục 6 hoặc trống để launcher điền. |
| `OAUTH_STATE_TTL_SECONDS` | Giữ policy 60–900 giây. |
| `MAIL_PROVIDER` | `none`, `smtp` hoặc `brevo`; mặc định ứng dụng `smtp`, Blueprint production chọn `none` và có thể sửa. Giá trị khác bị từ chối. |
| `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Với `none`: không cần key/sender. Với Brevo: bắt buộc API key và địa chỉ sender đã xác minh; tên hiển thị tùy chọn. Chỉ backend nhận key. Nếu thiếu MAIL_FROM_EMAIL, dùng SMTP_FROM dạng địa chỉ hoặc Name <địa chỉ>. Không cần SMTP credentials. |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_PORT`, `SMTP_SECURE` | Chỉ bắt buộc khi `MAIL_PROVIDER=smtp`; cần cổng được provider hỗ trợ và Render cho phép, giữ TLS. `none`/`brevo` không yêu cầu SMTP credentials. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Không tạo/upsert admin khi boot. Có thể bỏ hai biến nếu không dùng; password nếu đặt phải mạnh >=12 ký tự. Xem mục 4. |
| `SESSION_CHAIN_MODE`, `SESSION_CHAIN_CONTROL_DB`, `SESSION_CHAIN_CONTROL_COLLECTION` | Giữ policy hiện có. Default compat, control DB riêng `signvoice_prod_control`, collection `transitions`; không đổi sang compat nếu đang enforcement. |
| `SESSION_CHAIN_TRANSITION_ID`, `SESSION_CHAIN_POLICY_VERSION`, `SESSION_CHAIN_DIGEST`, `SESSION_CHAIN_WINDOW_MS`, `SESSION_CHAIN_CLOCK_BUDGET_MS` | Compat bỏ các biến này. Nếu enforcement đang hoạt động, thêm đủ giá trị hiện có trong Dashboard trước deploy; thiếu vẫn bị launcher từ chối. Không xóa/chèn policy để vượt guard. |
| `PRIVACY_OPERATOR_NAME`, `SUPPORT_EMAIL`, `LOG_LEVEL` | Giữ thông tin vận hành/pháp lý phù hợp; không log toàn bộ env. |
| `SIGNVOICE_CF_ACCOUNT_ID`, `SIGNVOICE_CF_API_TOKEN`, `SIGNVOICE_CF_MODEL` | Tùy chọn AI văn bản trực tiếp Cloudflare, độc lập Python; bỏ account/token dùng rules fallback. Token chỉ backend. |
| `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` | Không import đường dẫn service-account máy cũ. Mặc định không có FCM credential trong image; nếu cần push, owner provision Render Secret File riêng, không COPY JSON. |
| `NODE_ENV`, `PORT`, `DEPLOY_TARGET`, `NEXT_INTERNAL_PORT`, `CAMERA_TEMPLATE_DIR`, `NODE_OPTIONS` | Không import giá trị máy cũ: Docker/Render/Blueprint quản lý production, port và heap. |
| `SIGNVOICE_ENV_FILE`, `SIGNVOICE_LOCAL_ATLAS`, `AUTH_RATE_LIMIT_ENFORCE_IN_TEST`, `RENDER_TEST_ALLOW_HTTP` | Cấm trong container production, kể cả giá trị false; preflight dừng nếu hiện diện. |
| `SWAGGER_ENABLED`, `AI_PUBLIC_PROXY`, `NEXT_PROXY_ENABLED`, `NEXT_PROXY_ORIGIN` | Launcher cố định false, false, true và loopback. Direct server invocation cũng áp dụng guard/defaults trước khi tạo env. |
| `TRUST_PROXY` | Blueprint 1 hop; xác minh chain Render thực tế/client IP và rate limit. Không dùng true hoặc /0. |
| `NEXT_PROXY_MAX_ACTIVE`, `NEXT_PROXY_QUEUE_WAIT_MS`, `NEXT_PROXY_QUEUE_MAX` | Blueprint production đặt `6`, `10000`, `32`: tối đa 6 request động đang forward, 32 request chờ FIFO tối đa 10 giây. Request chờ chưa mở kết nối Next; client hủy sẽ được gỡ khỏi hàng đợi. Hàng đợi đầy/hết hạn trả 503 + Retry-After: 1. Static vẫn 32 slot, sitemap 1 slot riêng. |
| `PRODUCTION_REWARD_SEED` | Mặc định vắng/false. Chỉ true sau backup + review catalog để chủ động cho phép upgrade lúc boot, rồi bỏ flag và redeploy. |
| `TEST_DNS_SERVERS`, `TEST_ATLAS_CLUSTER_HOST` | Không import cấu hình test; host test deny-check tùy chọn không thay production pin. |

Owner tự mở Render → Environment → Add variable → **Import from .env / Add from .env**, paste chỉ dòng được phép từ nguồn tin cậy. Giữ đúng hai JWT production, xóa biến cấm/đường dẫn local trong bản nháp, giữ `MAIL_PROVIDER=none` khi chưa có Brevo key; **Save only** để review trước deploy. Không tạo bản sao env trong repo. `sync:false` prompt lúc tạo Blueprint, không có điều kiện theo provider/mode; vì vậy hai entry Brevo, ADMIN_EMAIL/PASSWORD và năm biến enforcement được comment trong YAML để không buộc nhập khi chạy none + compat. Khi cần, uncomment block `sync:false` trước tạo Blueprint hoặc thêm biến ở Dashboard cho service đã có; nếu enforcement đang hoạt động phải giữ đủ policy trước deploy, không chuyển compat để né form. Các entry khác giữ `sync:false`. [Render Blueprint](https://render.com/docs/blueprint-spec#setting-environment-variables), [Render environment](https://render.com/docs/configure-environment-variables).

Proxy mặc định ngoài Blueprint vẫn là 4 active, không chờ (`NEXT_PROXY_QUEUE_WAIT_MS=0`, `NEXT_PROXY_QUEUE_MAX=0`); đặt một trong hai giá trị hàng đợi bằng 0 sẽ tắt chờ. Launcher và backend từ chối cấu hình không phải số nguyên hoặc ngoài khoảng: active 1–16, thời gian chờ 0–30000 ms, số chờ 0–128. Queue không thay đổi deadline upstream hay HTML rate limit. Cấu hình production 6 active + 32 chờ chỉ hấp thụ burst RSC/prefetch ngắn; Next bị chậm quá 10 giây hoặc tải kéo dài vẫn có thể trả 503. Sau deploy, theo dõi RSS tổng API + Next, OOM/restart và tỷ lệ 503; heap cap không thay thế đo RSS thực tế.

## 3. Atlas, index và dữ liệu (chỉ owner thao tác)

1. Snapshot/export **signvoice trên cluster0.mkxvifd.mongodb.net** và control DB, lưu `getIndexes()` của collections và kế hoạch restore đã thử. Snapshot Atlas có sẵn hay không phụ thuộc tier; nếu không có, dùng backup được owner quản lý, không đợi deploy mới chuẩn bị.
2. Network Access: allowlist các outbound CIDR của **đúng service Singapore**, lấy trong Connect → Outbound. Không bắt buộc `0.0.0.0/0`; chỉ mở rộng nếu owner chấp nhận rồi thu hẹp. User runtime quyền tối thiểu trên DB app và chỉ đọc control; provisioning dùng principal riêng. [Render outbound IP](https://render.com/docs/outbound-ip-addresses).
3. So sánh dữ liệu/index trên bản sao trước. Không chạy seed/reset/cleanup/import tùy tiện trên DB hiện có. Runtime production đã đặt `autoIndex:false,autoCreate:false` và không tự provision sentence indexes.
4. Bảy index hiệu năng/Q2 dưới đây **chưa phải toàn bộ schema**; xem [Q2 indexes](active/Q2_LEARNING_ADMIN_INDEXES.md), `ReviewQuiz.model.ts`, reward/sentence models và scripts. Bảo toàn unique/TTL auth/practice hiện có.

```javascript
// Chỉ owner, trong đúng DB signvoice sau backup và kiểm index hiện có.
db.learning_word_progress.createIndex({userId:1,stage:1,nextReviewAt:1},{name:'learning_review_due'})
db.learning_word_progress.createIndex({stage:1,userId:1},{name:'admin_learning_stage_user'})
db.learning_word_progress.createIndex({topicId:1,stage:1,userId:1},{name:'admin_learning_topic_stage_user'})
db.learning_word_progress.createIndex({userId:1},{name:'admin_learning_camera_attempted',partialFilterExpression:{'camera.attempts':{$gt:0}}})
db.learning_events.createIndex({createdAt:-1},{name:'admin_learning_events_recent'})
db.learning_events.createIndex({topicId:1,kind:1,entryId:1,createdAt:-1},{name:'admin_learning_topic_attempts'})
db.learning_review_quizzes.createIndex({userId:1,reviewScope:1},{name:'draft_review_queue_scope',unique:true,partialFilterExpression:{status:'DRAFT',reviewScope:{$exists:true}}})
```

Từ checkout quản trị đã cài dependencies, với env production qua cơ chế bí mật được owner quản lý, `DEPLOY_TARGET` vắng (có thể dùng `SIGNVOICE_ENV_FILE` chỉ trên máy quản trị):

```powershell
npm run db:indexes
npm run db:reward-indexes
npx --no-install tsx scripts/sentence-indexes.ts
# Chỉ sau dry-run, backup, kiểm dữ liệu trùng/TTL và duyệt tay:
npm run db:indexes -- --apply
npm run db:reward-indexes -- --apply
npx --no-install tsx scripts/sentence-indexes.ts --apply
```

- `db:indexes --apply` có thể drop text index DictionaryEntry cũ và TTL SearchHistory/AuditLog cũ rồi tạo schema indexes; không xóa documents trực tiếp nhưng TTL **có thể tự xóa history quá 90 ngày/audit quá 365 ngày** sau khi áp dụng. Backup dữ liệu thật, không chỉ definition index; image rollback không hoàn tác TTL deletion.
- Sentence provision tạo unique progress `(userId,unitId,contentVersion)`, TTL `sentence_exercises.purgeAt` (expireAfterSeconds:0), các query indexes theo model. TTL có thể purge receipt đã hết hạn; duplicate làm unique build thất bại, không tự xóa duplicate để vượt lỗi.
- Reward indexes: unique sparse `seedKey`, unique grant `(userId,definitionId,period)`, voucher `(definitionId,codeHash)` và query indexes theo models. Startup chỉ verify, thiếu thì fail closed.
- **Legacy quiz**: nếu còn chính xác index `userId_1_topicId_1` unique partial `{status:'DRAFT'}`, production dừng với `LEARNING_LEGACY_INDEX_REQUIRES_OWNER_MIGRATION`, không drop. Owner backup, kiểm duplicates rồi tạo **draft_topic_scope** `(userId,topicId)` unique partial `{status:'DRAFT',topicId:{$exists:true}}` và **draft_collection_scope** `(userId,collectionId)` unique partial `{status:'DRAFT',collectionId:{$exists:true}}`, cùng `draft_review_queue_scope`. Xác minh đủ replacements/options rồi owner mới drop đúng legacy index; không dùng syncIndexes/drop toàn bộ. Script db:indexes không tự retire legacy này.

## 4. Boot writes, admin, seed và assets

| Giai đoạn production | Tác động trên DB đã có dữ liệu |
| --- | --- |
| Launcher, Next standalone, env validation | Không kết nối AI, không seed/migration; chuẩn bị DNS và health Next trước API. Next không nhận backend secrets. |
| connectDatabase + loadChainTransition | Kết nối; đọc control record, không sửa policy; tắt automatic create/index. |
| ensureLearningIndexes | init models không DDL với options production; đọc quiz indexes; gặp legacy index thì dừng, không drop/backup local. |
| ensureSentenceIndexes + readiness | Chỉ đọc metadata và verify đủ schema indexes; không create collection/index production. |
| initializeRewards mặc định | Verify reward indexes; **không seed/update/archive catalog**. |
| PRODUCTION_REWARD_SEED=true | Backfill message EMOJI thiếu; archive/deactivate mọi GOAL chưa archive (kể cả admin-defined); upsert defaults theo seedKey; refresh name/message/tier/icon/frameStyle của seed rows chưa editedByAdmin với tên phù hợp. Không sửa grants/stock/users, không delete documents; vẫn là mutation cần backup và owner duyệt. |
| createApp + warmup | Mount routes, warm anonymous shells; warm dictionary sau API có thể ghi cache local. Không gọi generic seed/migration. |
| Production jobs sau listen | Notification delivery chạy tick ngay: nếu pushConfigured thì lease/check thiết bị, refresh/upsert notification, cập nhật deliveredAt/release lease và gửi FCM; có thể xóa device registration không hợp lệ/UNREGISTERED; mặc định thiếu FCM config nên không vào batch; rewards job chạy ngay và mỗi phút: có thể cấp grant, trừ stock, cập nhật user dataVersion/checkpoint và thêm audit/notification. Ledger mặc định thiếu external directory/key nên tắt, recovery degraded; nếu owner bật sẽ tạo outbox/counter/barrier và export/checkpoint. Guest cleanup mặc định tắt; chỉ enabled + control gate mới xóa guest hết retention ở tick sau 15 phút. Không import cleanup/ledger flags từ máy cũ. |

Không thể tuyên bố mọi migration/seed/TTL đều không xóa dữ liệu người dùng: scripts được chỉ định không gọi delete user trực tiếp, nhưng TTL và guest cleanup có đường xóa đã nêu. Không chạy bất kỳ lệnh quản trị nào tự động trong Docker CMD. Job writes là business behavior hiện có, không phải migration; owner kiểm tra trên bản sao trước cutover.

`ADMIN_EMAIL`/`ADMIN_PASSWORD` chỉ cấu hình/validation; startup không lookup/upsert admin, không chứng minh tài khoản tồn tại. Owner đăng nhập admin hiện có hoặc tự kiểm tra users bằng công cụ quản trị tin cậy, không gửi password/hash/token vào báo cáo. Nếu chưa có production admin: cần task provision production riêng được duyệt, không đổi NODE_ENV để vượt guard.

`db:create-admin` đã bỏ hardcoded credentials và không in credentials: luôn từ chối production/DEPLOY_TARGET; test DB cần ADMIN_EMAIL/PASSWORD explicit >=12 ký tự. Dev local `signvoice` chỉ được dùng `NODE_ENV=development`, URI loopback và `npm run db:create-admin -- --allow-local-dev`. Không đổi password/promote account đã có. `db:seed` trước trỏ file mất; nay stub fail closed exit 1, không kết nối hay seed. `db:seed:local-dictionary` giữ guard local-only riêng. Không dùng `db:create-test-accounts`/`db:clean` trên production; đây là tool cũ ngoài luồng deploy, không có trong runtime image.

Media/templates giữ như test, gồm **THIRD_PARTY_UNCLEARED** theo owner chấp nhận; không tuyên bố đã clear giấy phép. DB dictionary mapping/hash/URL phải khớp file bake. Template và media root-owned read-only, process USER node; chỉ cache/uploads writable. Template NEEDS_REVIEW/calibrated:false không tự thành READY. File upload/cache mới mất khi redeploy/restart; media bake giữ theo image. Helper Next vẫn WEBSITE_INDEXABLE=false (noindex), SEO follow-up riêng. FCM không có service-account mặc định; Cloudflare text AI tùy env.

### 4.1. Tạo index production một lần (owner chạy cục bộ)

Trong `backend/` của checkout đã tích hợp IDX1, giữ URI trong file riêng
`.env.production.local` (không đưa vào terminal/log). Mặc định script đọc file này bên cạnh backend;
`--env-file <path>` chọn file đã tồn tại ở đường dẫn tuyệt đối hoặc tương đối với thư mục chạy lệnh,
không in đường dẫn trong lỗi. Script chỉ đọc file được chọn, không nạp `.env` hay ghi đè từ shell;
pin cứng SRV/TLS `cluster0.mkxvifd.mongodb.net` + DB `signvoice`, từ chối test/target khác.
Chấp nhận `NODE_ENV` unset/development/production và localhost origins trong file chạy cục bộ;
guard dựa vào target DB, vẫn từ chối `DEPLOY_TARGET` khác `render-prod` và `SIGNVOICE_LOCAL_ATLAS`.
Không chạy script này trong Docker CMD hoặc startup. Sau backup và duyệt plan:

```powershell
cd backend
npm run db:create-indexes:prod -- --env-file "E:\WorkSpace\SignVoice\SignVoice\backend\.env.production.local" --dry-run
npm run db:create-indexes:prod -- --env-file "E:\WorkSpace\SignVoice\SignVoice\backend\.env.production.local" --apply --confirm signvoice
```

Không có cờ cũng là dry-run **offline**, không kết nối/DNS, không đọc metadata và không
tạo collection/index. Plan in `collection index_name planned`; apply in `created`,
`exists` hoặc `conflict REASON` cho từng index (kể cả `_id_`). Ví dụ:

```text
learning_word_progress learning_review_due created
learning_review_quizzes draft_review_queue_scope created
reward_grants userId_1_definitionId_1_period_1 created
Production indexes: complete.
```

Lần hai trả `exists`. Apply tạo collection thiếu và mọi index model ứng dụng khai báo,
gồm sentence/rewards/user/learning/admin, dùng `createIndexes()`; không seed dữ liệu,
không drop/replace/sync index hay collection, không sửa control DB phiên riêng.
Index TTL đã khai báo có thể khiến MongoDB tự hết hạn dữ liệu cũ; owner xem plan/backup trước apply.
Nếu trùng dữ liệu/spec/tên, chỉ in mã chung `DUPLICATE_DATA`/`INDEX_SPEC`/`INDEX_BUILD_FAILED`,
giữ index/dữ liệu cũ và tiếp tục các index khác; kết thúc exit 1, owner xử lý riêng rồi chạy lại.
Index quiz legacy `userId_1_topicId_1` unique partial `{status:'DRAFT'}` được giữ và báo
`conflict LEARNING_LEGACY_INDEX_REQUIRES_OWNER_MIGRATION` kể cả khi Mongo cho tạo index mới song song.
Không dùng script repair cũ để tự gỡ conflict; dry-run chỉ là plan schema, không chứng minh DB sạch.
URI/credentials và nội dung lỗi driver không được in.

Fallback mongosh: owner kết nối bằng công cụ tin cậy, tự xác nhận host production và
`db.getName() === 'signvoice'` trước **7 lệnh learning/admin** sau. Đây chỉ là fallback
cho nhóm này; sentence/reward và index model khác vẫn cần script trên. Conflict dừng
để owner đối chiếu, không drop index để ép khớp.

```javascript
db.learning_word_progress.createIndex({userId:1,stage:1,nextReviewAt:1},{name:'learning_review_due'})
db.learning_word_progress.createIndex({stage:1,userId:1},{name:'admin_learning_stage_user'})
db.learning_word_progress.createIndex({topicId:1,stage:1,userId:1},{name:'admin_learning_topic_stage_user'})
db.learning_word_progress.createIndex({userId:1},{name:'admin_learning_camera_attempted',partialFilterExpression:{'camera.attempts':{$gt:0}}})
db.learning_events.createIndex({createdAt:-1},{name:'admin_learning_events_recent'})
db.learning_events.createIndex({topicId:1,kind:1,entryId:1,createdAt:-1},{name:'admin_learning_topic_attempts'})
db.learning_review_quizzes.createIndex({userId:1,reviewScope:1},{name:'draft_review_queue_scope',unique:true,partialFilterExpression:{status:'DRAFT',reviewScope:{$exists:true}}})
```

### 4.2. Đối chiếu dictionary production với media bake (DICT1, chỉ owner chạy)

Từ `backend/` của checkout có dependencies và đúng bộ media dùng để build image:

```powershell
Set-Location "E:\WorkSpace\SignVoice\SignVoice-dict\backend"
npm run db:check-dictionary-media:prod -- --env-file "E:\WorkSpace\SignVoice\SignVoice\backend\.env.production.local" --media-dir "E:\WorkSpace\SignVoice\SignVoice-media2\deploy\sign-library-media" --out "E:\WorkSpace\SignVoice\MEDIA2-media-summary.json"
```

MEDIA2 dùng checker trong checkout `SignVoice-dict` đã có dependencies để kiểm tra đúng
thư mục bake của worktree `SignVoice-media2` trước khi tích hợp/build. Bộ bake thêm 2.636 file
(437 MP4, 2.199 JPG) chỉ có ở runtime local và khớp tên route; 20.728 file trùng tên khớp SHA-256,
không ghi đè file cũ. Hai file giấy phép local-only ngoài mẫu tên không được sao chép;
36 file chỉ có trong bộ bake vẫn được giữ. Tổng bộ bake sau đồng bộ: 23.400 file.
Kết quả owner cần xác nhận: `missingVideo.entries = 0`, `missingVideo.references = 0` và
`publishedMissingVideo.entries = 0`; `total = 3684` nếu DB không đổi từ lần DICT1.
Đây là kỳ vọng nghiệm thu, chưa phải kết quả đo production: MEDIA2 chỉ chạy checker với cursor
dữ liệu tổng hợp trong bộ nhớ, không kết nối DB thật. Nếu vẫn thiếu, giữ báo cáo để đối chiếu
URL không hợp lệ hoặc tham chiếu ngoài bộ runtime local; không sửa DB để ép kết quả.

Script chỉ đọc file env được chọn (mặc định `backend/.env.production.local`, không trộn shell/`.env`),
pin SRV/TLS cluster production + DB `signvoice` như IDX1; chỉ `find` với projection, batch 50,
không ghi DB/tạo index/collection và không in URI/lỗi driver. `--out` bắt buộc; đường dẫn tương đối
tính từ thư mục chạy. Không có `--media-dir` thì dùng `<repo>/.runtime/sign-library-media` như server;
checkout dùng `deploy/sign-library-media` qua override trên. Console và JSON cùng thống kê,
mỗi nhóm thiếu media liệt kê tối đa 50 từ; `references` là số tham chiếu thiếu, `entries` là số entry ảnh hưởng.
Video trống/URL không hợp lệ/ngoài `/sign-media/` tính là thiếu; thumbnail vắng và imageUrls vắng/rỗng
là tùy chọn. Không tải URL ngoài; URL có query/hash không khớp đường dẫn server được tính là thiếu.
`publishedMissingVideo` dùng điều kiện PUBLISHED theo yêu cầu kiểm tra, chưa kiểm category/quyền khác.
Exit 0 nghĩa là đã xuất báo cáo (vẫn có thể thiếu media); exit 1 là lỗi guard/đọc DB/media/ghi file.
Đây là kiểm tra tồn tại file, không xác minh nội dung/hash/codec hay nghiệm thu HTTP production;
xem [DICT1-report.md](../DICT1-report.md) về URL localhost và điều kiện phục vụ.

### 4.3. VSL400: thêm từ mới PUBLISHED, owner chạy

Chỉ dùng manifest `backend/scripts/vsl400-words.manifest.json` sau khi đã so sánh
với **toàn bộ** export production do owner cung cấp; manifest tạm, chưa hoàn tất
hoặc thiếu nghĩa/ví dụ/category bị script từ chối. Theo cập nhật owner 2026-12-08,
từ đủ nghĩa và đạt chất lượng được xuất bản tự động, không qua hàng chờ duyệt.
Xem [nguồn và thay đổi media](licenses/VSL400.md). Thứ tự bắt buộc:
owner duyệt và tích hợp/push **media + sidecar + manifest + script** vào `dev` →
Render **Manual Deploy** đúng commit để media có trong image → chạy import.
Không chạy import trước khi build media hoàn tất. Worker không push/deploy/kết nối DB.

Owner chạy tại máy có checkout và dependencies, bằng tài khoản DB được cấp quyền:

```powershell
Set-Location 'E:\WorkSpace\SignVoice\SignVoice-vsl1\backend'
$vslOwnerId = Read-Host 'ObjectId của tài khoản ADMIN đang ACTIVE chịu trách nhiệm xuất bản'
$vslImportArgs = @('--env-file', 'E:\WorkSpace\SignVoice\SignVoice\backend\.env.production.local', '--manifest', 'E:\WorkSpace\SignVoice\SignVoice-vsl1\backend\scripts\vsl400-words.manifest.json', '--media-dir', 'E:\WorkSpace\SignVoice\SignVoice-vsl1\deploy\sign-library-media', '--created-by', $vslOwnerId)
& '.\node_modules\.bin\tsx.cmd' '.\scripts\import-vsl400-words.ts' @vslImportArgs --dry-run
# Sau khi dry-run exit 0 và Render image đã có media đúng commit:
& '.\node_modules\.bin\tsx.cmd' '.\scripts\import-vsl400-words.ts' @vslImportArgs --apply --confirm signvoice
```

Dry-run chỉ kiểm manifest/hash/file, hoàn toàn offline và không ghi DB. Apply pin
SRV/TLS `cluster0.mkxvifd.mongodb.net`, DB `signvoice`, chỉ đọc file env đã chọn,
không in URI/lỗi driver. Apply kiểm lại toàn bộ từ ở mọi status theo NFC/lowercase,
trim/collapse whitespace, `_` thành space; trùng chính xác bỏ qua, trùng chỉ sau
bỏ dấu bỏ qua vì mơ hồ. Chỉ `$setOnInsert`, không sửa/xóa entry có sẵn. Mỗi mục từ
có nghĩa tiếng Việt, ví dụ, tags, aliases khi phù hợp, difficulty, notes nguồn;
status PUBLISHED, contentSource AI_DRAFT, publishedAt và needsReview=false. Gloss
mơ hồ/không chắc nghĩa nằm trong `VSL1-needs-meaning.csv`, không nằm trong manifest.
Category có sẵn được chọn theo từ liên quan trong export (`categoryAnchor`);
apply xác minh anchor/categoryId còn khớp và category ACTIVE. Không cần tạo category
mới cho batch này. Tạo entry và cập nhật `wordCount`/`mutationVersion` category trong
cùng transaction; lỗi category làm rollback entry đó. Chạy một import tại một thời
điểm trong cửa sổ không có thao tác thêm từ đồng thời: schema hiện không có unique
index theo normalized word; script không tự thêm index hay thay schema.

Ghi lại số `created/existing/manualReview` (manualReview là số bị bỏ qua do trùng
không dấu, không tạo hàng chờ); chạy lại an toàn với cùng manifest. Vì entry được
publish ngay, kiểm tra HTTP video/thumbnail/5 ảnh sau apply; route không đổi.

Rollback dữ liệu do owner thực hiện thủ công trong phiên mongosh **đã xác minh
đúng production**, sau khi backup và duyệt danh sách. Đọc manifest cùng phiên bản
đã import (đổi đường dẫn nếu shell chạy trên máy khác), preview trước, rồi mới xóa:

```javascript
const vslManifest = JSON.parse(require('fs').readFileSync('E:/WorkSpace/SignVoice/SignVoice-vsl1/backend/scripts/vsl400-words.manifest.json', 'utf8'));
if (db.getName() !== 'signvoice' || vslManifest.comparison !== 'PRODUCTION_EXPORT' || !vslManifest.entries.length) throw new Error('Rollback target/manifest refused');
const vslRollback = {tags: 'vsl400', status: 'PUBLISHED', contentSource: 'AI_DRAFT', $expr: {$eq: ['$createdAt', '$updatedAt']}, $or: vslManifest.entries.map(row => ({word: row.word, definition: row.definition, usageExample: row.usageExample, categoryId: ObjectId(row.categoryId), videoUrl: '/sign-media/' + row.mediaId + '.mp4'}))};
db.dictionary_entries.find(vslRollback, {_id: 1, word: 1, status: 1}).toArray();
// Owner kiểm tra danh sách trên rồi mới chạy transaction sau:
const vslSession = db.getMongo().startSession();
try {
  await vslSession.withTransaction(async () => {
    const vslDb = vslSession.getDatabase('signvoice');
    const vslCategories = await vslDb.dictionary_entries.distinct('categoryId', vslRollback);
    await vslDb.dictionary_entries.deleteMany(vslRollback);
    for (const id of vslCategories) {
      const count = await vslDb.dictionary_entries.countDocuments({categoryId: id, status: 'PUBLISHED'});
      await vslDb.categories.updateOne({_id: id}, {$set: {wordCount: count, updatedAt: new Date()}, $inc: {mutationVersion: 1}});
    }
  });
} finally { await vslSession.endSession(); }
```

Entry đã chỉnh sửa sau import phải được owner xử lý riêng, không mở rộng filter để xóa
hàng loạt. Giữ media trong image khi còn entry tham chiếu; rollback image không tự
rollback DB. Không xóa category nếu còn entry. Script import không có chế độ xóa.

## 5. Tạo service và nghiệm thu trước DNS

1. Render New Blueprint → repo GitLab nhánh **dev**, path **render.prod.yaml**. Review chỉ service **signvoice**, Dockerfile.prod, Singapore, **plan free**, domain signvoice.id.vn, autoDeploy:false, health `/health/live`. Apex tự thêm www redirect về apex; không tạo service trùng với test.
2. Import env như mục 2, provision indexes/admin/backup bằng owner như mục 3–4. Không tạo database Render; không ghi đè Docker Command.
3. Apply có thể deploy ngay lần đầu dù autoDeploy false. Chỉ Apply khi owner duyệt; về sau Manual Deploy đúng commit đã được Lead tích hợp. Không thêm secrets vào build args/layers.
4. Log chỉ tên biến/lỗi đã redacted. Health live chỉ chứng minh listener; health ready cần DB và sentence indexes. Chạy Docker build/UID/perms/layers và RSS/cold-start smoke trên môi trường owner kiểm soát trước acceptance.

## 6. DNS Cloudflare, OAuth và email

1. Ghi lại/export zone cũ và TTL; hạ TTL từ sớm. Trong Render thêm **signvoice.id.vn** làm canonical, www tự redirect về apex. Copy chính xác hostname `<service>.onrender.com` được Dashboard cấp, không suy ra từ service name.
2. DNS được quản lý trên **Cloudflare**, không phải VinaHost: **xóa bản ghi Cloudflare Tunnel cũ trỏ tới `signvoice-production`**, thay bằng **CNAME `@` → `<service>.onrender.com`** đúng hostname Dashboard cấp; đặt **DNS only** trước để verify domain/TLS. Cloudflare flatten CNAME apex. Thêm **CNAME `www` → `<service>.onrender.com`**, cũng DNS only; bỏ A/AAAA/CNAME cũ xung đột ở apex/www. Giữ MX/SPF/DKIM/DMARC/TXT verification, CNAME xác thực Brevo (DNS only) và record test không liên quan. [DNS Render](https://render.com/docs/configure-cloudflare-dns).
3. Verify Custom Domain và TLS, kiểm apex 200 và www redirect HTTPS apex trước chuyển toàn bộ traffic. Không cho onrender vào CORS để né cấu hình domain. [Custom domains](https://render.com/docs/custom-domains).
4. Google Cloud Console → OAuth web client: Authorized JavaScript origins **https://signvoice.id.vn**; thêm **https://www.signvoice.id.vn** nếu có entry flow tại www (thông thường redirect trước). Authorized redirect URI **https://signvoice.id.vn/api/v1/auth/oauth/google/callback**. Giữ callback cũ trong cửa sổ rollback; cập nhật Authorized Domains/consent app signvoice.id.vn và trạng thái publish/test users.
5. Facebook Developers → Facebook Login: Valid OAuth Redirect URI **https://signvoice.id.vn/api/v1/auth/oauth/facebook/callback**; App Domains `signvoice.id.vn`, Website URL https://signvoice.id.vn/, kiểm Live mode, permissions, privacy/deletion URLs, Graph version. Không thêm wildcard hoặc callback www khi launcher canonical apex.
6. Khi `MAIL_PROVIDER=none`, kiểm yêu cầu quên mật khẩu trả 503 chung cho địa chỉ có/không có tài khoản và dịch vụ vẫn hoạt động. Sau khi bật Brevo theo mục 6.1, kiểm email đặt lại mật khẩu thực nhận và liên kết Android/web. Preflight chỉ kiểm cấu hình, không chứng minh thư đã tới inbox.

### 6.1. Bật mail sau

1. Domain Brevo **signvoice.id.vn đã authenticated**; các CNAME xác thực đã đặt **DNS only trên Cloudflare**. Giữ nguyên chúng khi chuyển website sang Render, không tạo lại zone/record xác thực hay SPF thứ hai. [Hướng dẫn DNS Brevo](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC).
2. Thêm và verify sender, ví dụ `no-reply@signvoice.id.vn`, tên SignVoice. Tạo **API key**, không dùng SMTP key. [Sender/domain](https://developers.brevo.com/docs/getting-started-with-senders-and-domains).
3. Render Environment: đổi **`MAIL_PROVIDER=brevo`**, thêm **`BREVO_API_KEY`** bí mật và **`MAIL_FROM_EMAIL=no-reply@signvoice.id.vn`**, giữ `MAIL_FROM_NAME=SignVoice` và `PASSWORD_RESET_ORIGIN=https://signvoice.id.vn`; Save rồi **Manual Deploy**. Hai entry secrets được giữ mẫu `sync:false` trong comment YAML; thêm trực tiếp ở Dashboard khi service đã có. Không cần SMTP_USER/PASS/HOST. API POST `/v3/smtp/email`, timeout 10 giây, không tự retry/fallback; lỗi giữ hành vi reset hiện có, không log key/body. [API Brevo](https://developers.brevo.com/reference/send-transac-email).
4. Thử reset bằng tài khoản kiểm soát, kiểm inbox/spam, hai liên kết và Brevo transactional logs. Free có **300 email/ngày**; hết quota không retry hàng loạt. [Giới hạn Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan). Chưa nghiệm thu thư thật trong MAIL2.

## 7. Smoke, cutover và rollback

- [ ] Docker build được; USER không root, media/template đọc được và không sửa được bởi node; image/layers không có env, private key, service-account, tmp-work hoặc secret test.
- [ ] `/health/live` 200; `/health/ready` 200; log không lộ URI/credential; sai host/DB/origin/JWT/proxy/session policy phải dừng trước mở ingress.
- [ ] Apex `/`, `/tu-dien`, `/dang-nhap`, `/app` tải Next; www redirect apex; sign-media clip/template hợp mapping. Noindex là hành vi hiện tại.
- [ ] Đăng nhập USER/ADMIN, quyền admin, refresh/logout và token trước cutover; cookies Secure/HttpOnly/SameSite, CORS từ origin ngoài bị chặn, client IP/rate-limit đúng qua proxy.
- [ ] Google/Facebook callback và cancel/error; khi mail none, reset trả 503 chung và app tiếp tục hoạt động; sau bật Brevo mới nghiệm thu email thực nhận; không đưa token/ticket vào URL/log.
- [ ] `/sign-ai/health` trả **503 AI_UNAVAILABLE ngay**, không đợi upstream; WebSocket không attach AI proxy khi tắt. Web client chuyển offline/error và có deadline 10 giây nếu handshake không trả; nút thử lại thủ công, không chờ AI để boot hoặc login. Luyện từ điển/template cục bộ vẫn theo capability hiện có; không hứa camera AI nhận diện.
- [ ] Kiểm catalog/reward stock/grants trước/sau, sentence readiness, dictionary/search/media/learning; không seed/reset để chữa lỗi.
- [ ] Cold start sau >15 phút và tải đồng thời SSR + login/argon2 + upload: ghi RSS tổng hai process, OOM/restart, latency. 512 MB chưa có bằng chứng fit; dừng cutover nếu không ổn định.
- [ ] Giữ host cũ hoạt động trong cửa sổ rollback, cùng DB/policy/JWT; tránh hai instance chạy jobs cùng lúc nếu chưa nghiệm thu concurrency. Chỉ đổi DNS sau smoke/owner approval, theo dõi lỗi và email.
- [ ] Rollback: restore DNS A/CNAME/AAAA đã lưu và env/image commit trước; giữ JWT/policy cũ. Không tự restore snapshot đè writes mới. Nếu seed/TTL/DDL đã chạy, owner reconciliation/restore có kế hoạch riêng, image rollback không hoàn tác dữ liệu đã đổi/xóa.

Báo cáo RP1R ghi rõ giới hạn local-only; chưa có production acceptance cho tới khi owner thực hiện các mục phụ thuộc hạ tầng trên.
