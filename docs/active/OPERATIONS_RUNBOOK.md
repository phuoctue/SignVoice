# Operations runbook — SignVoice

Mốc **2026-12-09**. Trạng thái hạ tầng do owner/Lead cung cấp; chưa đo live trong task tài liệu. Checklist deploy và đầy đủ env/secret: [DEPLOY_RENDER_PROD](../DEPLOY_RENDER_PROD.md). Đây là hướng dẫn cho owner, không cho phép worker tự đổi Render/DNS/DB.

## Nhận diện môi trường và phát hành

- **Prod:** service `signvoice`, Blueprint `signvoice-production`, nhánh `dev`, `render.prod.yaml`, canonical `https://signvoice.id.vn`, Render hostname `signvoice-vdd0.onrender.com`; Atlas `cluster0.mkxvifd.mongodb.net/signvoice`.
- **Test:** `signvoice-test`, nhánh `deploy/render-test`, `render.yaml`, domain `test.signvoice.id.vn`, cluster riêng + `signvoice_test`. **Quay demo chỉ ở test**, không đưa cấu hình/demo test vào prod.
- Cả hai **Manual Deploy**, `autoDeploy: false`. Sau owner duyệt: push đúng nhánh → chọn đúng service → Manual Deploy đúng SHA → ghi SHA live, UTC, deploy ID và kết quả smoke.
- **Sync một chiều dev → deploy/render-test:** tích hợp thay đổi dev đã review vào test, giải quyết conflict để giữ config/guard/demo riêng của test, kiểm tra diff trước commit. Không merge cả nhánh test ngược dev; chức năng chung cần đưa về dev bằng task/diff riêng.
- **Blueprint Sync áp dụng env `value:` của YAML**, kể cả khi không autoDeploy. Soát diff cấu hình và Environment trước Apply; Dashboard mail/queue có thể bị YAML đưa về giá trị cũ. Secrets `sync:false` nhập riêng; không đưa secret vào YAML. Giữ JWT, TTL, session-chain và `PRODUCTION_REWARD_SEED=false`.

## Ngừng cấp tài khoản khách

Quyết định owner ngày 2026-12-09: đã gỡ `POST /api/v1/auth/guest`, `GET /api/v1/guest-trial/status`, `POST /api/v1/guest-trial/start`, `POST /api/v1/guest-data/discard` và logic cấp/thay lượt. Các route trả 404; không còn cờ `GUEST_GRANTS_PAUSED` hay device cookie mới. Ticket AI của tài khoản dùng `POST /api/v1/ai/stream-ticket`; giữ `/api/v1/guest-trial/ai-ticket` làm alias có cùng xác thực cho APK cũ của tài khoản thường, không phục hồi API guest khác. Web/Android bỏ phiên guest lưu cũ và đưa về đăng nhập, không tự gửi yêu cầu xóa dữ liệu máy chủ.

Giữ `POST /api/v1/auth/convert-guest` cho client legacy còn quyền và còn hạn retention: không có bằng chứng rằng mọi guest đang hoạt động đã được dọn; không truy vấn DB thật để suy đoán. Chuyển đổi giữ nguyên ID/dữ liệu, kiểm tra quyền và hạn máy chủ, thu hồi phiên rồi yêu cầu đăng nhập. UI mới không khôi phục guest. Không có purge/migration mới ở startup.

Giữ nguyên schema/dữ liệu `guest_trials`, ledger/outbox chỉ ghi thêm và exporter/verifier/replay để đáp ứng ngoại lệ DEL2; không xóa hoặc reset allowance cũ. Giữ cleanup có lease, pause/control, dry-run, activation retention, registry synthetic và durable media retry. Owner tiếp tục dùng quy trình cleanup có sẵn và chứng nhận tiến trình trước khi bỏ lease; GCLEAN không bật job, không chạy cleanup, không sửa index hoặc DB thật.

## DNS và thời lượng Free

Cloudflare quản lý zone: **CNAME `@` và `www` → `signvoice-vdd0.onrender.com`, DNS only**; apex flattening, www redirect apex trên Render. Giữ nguyên Brevo DKIM/DMARC/brand CNAMEs ở DNS only; TXT/MX/SPF/verification giữ đúng type/value đã xác minh. Không proxy CNAME xác thực, không tạo hai SPF cùng tên, không đổi DNS ở nhà đăng ký. [Cloudflare/Render](https://render.com/docs/configure-cloudflare-dns).

Free ngủ sau **15 phút** không có inbound traffic, thức lại khoảng một phút; **750 giờ/workspace/tháng chia cho mọi Free web service**. Tháng 12 có 744 giờ: prod luôn thức chỉ còn **6 giờ test**, hai service luôn thức cần 1488 giờ. Không chạy monitor ping cả hai 24/7. [Giới hạn Free](https://render.com/docs/free).

- Owner xem Usage hằng tuần và trước/sau demo; ghi tổng giờ, giờ prod/test, bandwidth/build minutes, SHA, restart/OOM và trạng thái cold/awake/suspended.
- Budget mục tiêu tổng ≤700h, prod ≤680h/test ≤20h; cảnh báo ở 650h, tại 700h suspend test và bỏ warm không cần thiết. Nếu actual prod gần744h, test phải ≤6h hoặc chạy local/owner chọn paid compute.
- Lịch gợi ý test 2 buổi ×2h/tuần ≈16h/tháng chỉ dùng khi actual prod còn đủ budget. **Resume test ngay trước buổi, Suspend ngay sau**, không chỉ đóng tab.
- Warm canonical trước demo theo cửa sổ đã định; dừng probe/warm sau phiên. Timers/cron khi ngủ không bảo đảm: web notification best-effort, Android local reminder là đường chính.

## Bật mail none → brevo

1. Xác nhận Brevo cho phép transactional send, domain `signvoice.id.vn` authenticated, DKIM/DMARC/brand records đúng trên Cloudflare và sender đã verify. Nếu account bị chặn, xử lý ở Brevo; DNS authenticated không chứng minh được quyền gửi.
2. Owner tạo **API key** (không phải SMTP key); Render Environment đặt `MAIL_PROVIDER=brevo`, secret `BREVO_API_KEY`, `MAIL_FROM_EMAIL=no-reply@signvoice.id.vn` (hoặc sender đã verify), `MAIL_FROM_NAME=SignVoice`, `PASSWORD_RESET_ORIGIN=https://signvoice.id.vn`. Không cần SMTP credentials.
3. Soát `render.prod.yaml` trước lần Blueprint Sync tiếp theo: mail hiện khai báo none, cần review đổi giá trị provider tương ứng nếu muốn giữ brevo. Save và Manual Deploy; không rotate JWT.
4. Dùng account owner kiểm soát để yêu cầu reset; kiểm inbox/spam, transactional logs đã che và reset link web/Android đúng canonical, token dùng một lần/hết hạn đúng. Không log key/token/body email.
5. Nếu lỗi/quota/provider unavailable: kiểm sender/key/account/quota trước; không retry hàng loạt. Có thể đưa provider về none rồi deploy để tắt gửi có chủ đích; cập nhật YAML nhất quán trước sync tiếp.

Với none, reset trả **503 chung** cho account tồn tại/không tồn tại. Với cấu hình provider hợp lệ nhưng giao thư lỗi, API vẫn giữ 200 chung và xóa reset token lỗi; **200 không chứng minh mail tới inbox**. Render Free chặn SMTP 25/465/587; Brevo dùng HTTPS, timeout 10s, không tự retry/fallback. [Brevo sender/domain](https://developers.brevo.com/docs/getting-started-with-senders-and-domains), [SMTP trên Render](https://render.com/articles/can-i-send-email-over-smtp-from-render).

## Google OAuth Testing → Production

1. Google Cloud → đúng project → Google Auth Platform: kiểm Branding (home/privacy/terms/support), domain `signvoice.id.vn` đã xác minh, Data Access chỉ scopes cần thiết. Tách project/client test và prod, giữ credentials test ở test.
2. Clients → web client production: JavaScript origin `https://signvoice.id.vn`, redirect URI **`https://signvoice.id.vn/api/v1/auth/oauth/google/callback`**. www redirect về apex trước login; không thêm onrender/localhost vào prod để né lỗi. Render ID/secret phải cùng web client.
3. Audience → **Testing**: quản lý Test users và dùng account thử. Thông thường External Testing có allowlist tối đa 100 người; **ngoại lệ khi chỉ yêu cầu openid/email/profile** không bắt allowlist và không áp dụng hạn refresh 7 ngày theo cơ chế Testing. Không dùng danh sách tester như cơ chế phân quyền app. [Google app states](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview).
4. Khi owner sẵn sàng mở công khai: Audience → **Publish app / In production**; hoàn thành brand/sensitive/restricted verification nếu Google yêu cầu. Publish không đồng nghĩa đã xác minh thương hiệu/scopes. Giữ Client ID/secret đang dùng nếu không có quyết định đổi.
5. Nghiệm thu account ngoài nhóm thử, cancel/error, callback, Secure cookie, refresh/logout trên canonical; không ghi token/code/state. `redirect_uri_mismatch`: so đúng URI ký tự; `access_denied`: kiểm Audience/scopes/Workspace policy. [Google production policy](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance).

## Script DB chỉ owner chạy

Chạy **cục bộ trong backend/** của checkout đúng nhánh, đã có dependencies. Env file do owner quản lý nằm ngoài Git; ví dụ dưới dùng `$opsEnvFile`, `$opsMediaDir`, `$opsOutFile`, `$opsManifest`, `$opsAdminId`, `$opsUserId`, `$opsEmail`, `$opsBackupDir` do owner đặt. Đường dẫn output mới nằm ngoài checkout; không paste URI/PII vào báo cáo. Không chạy từ Render Free/Shell hoặc Docker CMD.

Trước mutation: xác minh host/DB/target, backup **app DB + control DB và indexes/options**, thử restore trên namespace QA riêng, duyệt counts/diff. Dry-run có loại offline và loại đọc DB; không gọi chúng là tương đương. Không hạ guard hoặc đổi NODE_ENV để vượt pin.

| Script | Tác động và điều kiện |
| --- | --- |
| `create-prod-indexes.ts` / `db:create-indexes:prod` | Dry-run offline, không DNS/DB; apply tạo collection/index khai báo, không drop/replace/seed. Pin prod. Conflict/duplicate cần owner xử lý, exit 1 có thể đã tạo các index khác. |
| `check-prod-dictionary-media.ts` / `db:check-dictionary-media:prod` | Đọc DB prod + file media; `--out` bắt buộc. Exit 0 chỉ là xuất report, phải kiểm counts thiếu. Không xác minh codec/hash/HTTP. |
| `export-dictionary-words.ts` / `db:export-dictionary-words:prod` | Đọc toàn bộ dictionary mọi status, chỉ xuất word/status/categoryId đã lọc; pin prod qua media guard. File mới, từ chối ghi đè; không DDL/mutation. Không phải full DB backup. |
| `import-vsl400-words.ts` | Prod pin cluster0/signvoice; dry-run offline kiểm manifest/media/hash, apply kiểm ADMIN ACTIVE, word collision và category. Insert PUBLISHED qua setOnInsert; không sửa entry cũ, có cập nhật counter category trong transaction. |
| `import-vsl400-words-test.ts` | **Chỉ có ở nhánh deploy/render-test**; gọi importer target test, pin test host + signvoice_test. Dry-run offline; apply cần ADMIN test, resolve category bằng anchor/fallback theo tool test, không dùng ObjectId prod làm admin test. |
| `reset-user-learning.ts` / `db:reset-learning:prod`, `db:reset-learning:test` | Dry-run **đọc DB**, kiểm đúng userId + email, từ chối guest. Apply cần confirm DB + backup-dir trống; ghi backup BSON EJSON trước xóa học tập. Mặc định giữ reward grants, reset streak checkpoint; `--include-rewards` còn xóa grants/evaluations, cần duyệt riêng. |

Lệnh mẫu production (chỉ owner, **không chạy như checklist tự động**):

```powershell
npm run db:create-indexes:prod -- --env-file $opsEnvFile --dry-run
# Sau backup/review plan và duyệt DDL:
npm run db:create-indexes:prod -- --env-file $opsEnvFile --apply --confirm signvoice
npm run db:check-dictionary-media:prod -- --env-file $opsEnvFile --media-dir $opsMediaDir --out $opsOutFile
npm run db:export-dictionary-words:prod -- --env-file $opsEnvFile --out $opsOutFile
```

Mỗi output dùng tên file mới riêng. Media checker cần `missingVideo.entries=0`, `missingVideo.references=0`, `publishedMissingVideo.entries=0`; điều tra report nếu khác, không sửa DB để ép xanh.

Index model gồm **`learning_admin_backups`: `learning_admin_backup_ttl` trên `{expiresAt:1}`, `expireAfterSeconds:0`**, và `{userId:1,createdAt:-1}`. Admin learning reset fail closed khi TTL thiếu. TTL tự xóa snapshot hết hạn, không phải backup dài hạn. Cũng kiểm TTL auth/history/audit/sentence và unique reward/quiz; không drop legacy `userId_1_topicId_1` tự động. Image rollback không khôi phục dữ liệu TTL đã xóa.

Import chỉ sau **media + sidecar + manifest + script đã có trong image được deploy**. Manifest hoàn tất sau đối chiếu toàn bộ production export; giữ nguồn/quyền media theo [VSL400](../licenses/VSL400.md). Chạy một import trong cửa sổ không có writer thêm từ đồng thời; không có unique normalized-word index bảo vệ race.

```powershell
# Prod, từ backend/ trên dev; biến trỏ đúng manifest/media của commit đã deploy:
& '.\node_modules\.bin\tsx.cmd' scripts/import-vsl400-words.ts --env-file $opsEnvFile --manifest $opsManifest --media-dir $opsMediaDir --created-by $opsAdminId --dry-run
& '.\node_modules\.bin\tsx.cmd' scripts/import-vsl400-words.ts --env-file $opsEnvFile --manifest $opsManifest --media-dir $opsMediaDir --created-by $opsAdminId --apply --confirm signvoice
# Test, từ backend/ trên deploy/render-test; đổi toàn bộ biến sang env/admin/media TEST:
& '.\node_modules\.bin\tsx.cmd' scripts/import-vsl400-words-test.ts --env-file $opsEnvFile --manifest $opsManifest --media-dir $opsMediaDir --created-by $opsAdminId --dry-run
& '.\node_modules\.bin\tsx.cmd' scripts/import-vsl400-words-test.ts --env-file $opsEnvFile --manifest $opsManifest --media-dir $opsMediaDir --created-by $opsAdminId --apply --confirm signvoice_test
```

Ghi created/existing/manualReview và kiểm HTTP video/ảnh sau import; test thêm summary resolve category/collision. Rollback import là task dữ liệu riêng với danh sách ID thực sự được tạo và backup, không xóa hàng loạt theo tag/manifest vì có thể khớp entry có trước.

```powershell
npm run db:reset-learning:prod -- --env-file $opsEnvFile --user-id $opsUserId --email $opsEmail --dry-run
# Chỉ sau owner duyệt counts; thư mục backup mới, riêng tư, trống:
npm run db:reset-learning:prod -- --env-file $opsEnvFile --user-id $opsUserId --email $opsEmail --apply --confirm signvoice --backup-dir $opsBackupDir
# Test dùng db:reset-learning:test + env TEST và --confirm signvoice_test.
```

Reset nhiều collection không phải một transaction toàn cục. Nếu apply lỗi giữa chừng, giữ counts + backup.json, dừng retry và owner đối chiếu/restore BSON EJSON trên QA trước; không overwrite writes mới. Backup chứa dữ liệu cá nhân, phải bảo vệ/quản lý retention riêng.

## Owner bulk editorial approval — quyết định 2026-12-09

Từ `backend/`, chỉ owner chạy sau backup và duyệt dry-run. Script không tự chạy khi
deploy. Dùng ADMIN **ACTIVE trong chính DB đích**, ID 24 ký tự hex. Env file được
parse riêng, không lấy credentials từ process; production pin
`cluster0.mkxvifd.mongodb.net/signvoice`, test pin `TEST_ATLAS_CLUSTER_HOST` khác
production và DB `signvoice_test`. Không dùng URI local hay sửa guard để thử.

```powershell
# Các biến là đường dẫn env riêng và ADMIN của đúng môi trường.
npm run db:approve-all-editorial:test -- --env-file $opsTestEnvFile --reviewer-id $opsTestAdminId --dry-run
npm run db:approve-all-editorial:test -- --env-file $opsTestEnvFile --reviewer-id $opsTestAdminId --apply --confirm signvoice_test
npm run db:approve-all-editorial:prod -- --env-file $opsProdEnvFile --reviewer-id $opsProdAdminId --dry-run
npm run db:approve-all-editorial:prod -- --env-file $opsProdEnvFile --reviewer-id $opsProdAdminId --apply --confirm signvoice
```

Bỏ `--dry-run` vẫn chỉ đọc. Dry-run xác minh ADMIN, in `scanned`, `eligible`,
`modified=0`, `archived`, `alreadyApproved`, `byStatus` (publication),
`byReviewStatus` (editorial), `bySource` (nguồn gốc suy
theo REV1), và `skippedReportIds`; không ghi entry/audit hoặc tạo index. `--apply`
bắt buộc confirm đúng DB và không đi cùng `--dry-run`; lỗi exit 1, không in URI.

Apply chỉ xét PUBLISHED/DRAFT chưa APPROVED; ARCHIVED và APPROVED giữ nguyên.
Entry có báo sai active OPEN **hoặc IN_REVIEW** được bỏ qua và liệt kê ID để vẫn
ở queue. Chạy trong cửa sổ dừng các writer dictionary/report/reviewer: transaction
snapshot không bao gồm report được tạo sau snapshot. Không có writer đồng thời
cũng tránh tự duyệt nội dung vừa được sửa hoặc user vừa bị hạ quyền.

Mỗi entry đủ điều kiện được bổ sung provenance còn thiếu bằng quy tắc backfill
REV1, rồi tăng editorial version một lần (thiếu metadata bắt đầu từ 0), ghi ADMIN,
reviewedAt, bốn checklist true và note
`Duyệt hàng loạt theo quyết định chủ dự án 2026-12-09`. UNKNOWN rights trở thành
OWNER_APPROVED với `owner-decision-2026-12-09`; CLEARED/RESTRICTED/OWNER_APPROVED
đã có giữ nguyên. Đây là ngoại lệ owner cho bulk, có thể APPROVED dù rights còn
RESTRICTED hoặc thiếu video; không thay guard duyệt lẻ của API, không khẳng định
đã xác minh chuyên môn hay quyền pháp lý. Text, contentSource, contentReview cũ,
publication và timestamp nội dung giữ nguyên.

Cập nhật theo batch 50 trong một transaction snapshot/majority cùng **một**
AuditLog ENTRY_UPDATE tổng kết `APPROVE_ALL_EDITORIAL` có counts, reviewer và
decision; không có audit từng entry. Rerun không sửa entry nào đã APPROVED,
nhưng vẫn ghi một audit tổng kết với modified=0. Lỗi/version không hợp lệ/audit
không ghi được làm rollback toàn run; không commit từng phần. Tôn trọng giới hạn
transaction Atlas; nếu quá hạn, dừng và owner xem xét task vận hành riêng, không
tự chia run ngoài transaction. Sau apply đối chiếu modified với eligible và
skippedReportIds, chạy lại dry-run; nội dung mới/được sửa/bị báo sai về sau tiếp
tục theo queue hiện có. Không có lần chạy Atlas thật nào trong task BULKAPP.

## Queue, health và xử lý sự cố

Production: `NEXT_PROXY_MAX_ACTIVE=6`, `NEXT_PROXY_QUEUE_WAIT_MS=10000`, `NEXT_PROXY_QUEUE_MAX=32`: tối đa 6 request động active, 32 chờ FIFO tối đa 10s; chờ chưa mở kết nối Next, client hủy được gỡ queue. Đầy/hết hạn trả 503 + Retry-After: 1; static 32 và sitemap 1 slot riêng. Ngoài Blueprint mặc định 4 active, không chờ; một trong hai queue setting bằng 0 tắt chờ. Ranges active 1–16 / wait 0–30000 ms / queue 0–128, số nguyên. Queue không tăng deadline upstream/rate limit; không nâng queue/heap mù khi RAM 512 MB.

| Dấu hiệu | Checklist owner |
| --- | --- |
| `Public website is busy` / 503 | Ghi UTC, path, SHA, Retry-After, tần suất; kiểm Render status/suspend/Usage, restart/OOM/RSS, logs đã che. So `/health/live`, `/health/ready`, `/`, `/tu-dien`: API xanh không chứng minh Next khỏe. Nếu live/ready xanh mà HTML lỗi, kiểm Next process/SSR/queue/upstream; giảm burst/prefetch từ phiên demo trước chỉnh env. Không replay writes tự động. |
| `ORIGIN_NOT_ALLOWED` khi mở onrender | Mở **https://signvoice.id.vn**, kiểm Origin frontend/API và CORS/cookie. Production pin canonical; không thêm onrender vào CORS/PUBLIC_ORIGIN để né guard. Curl GET không Origin có thể qua, không chứng minh login browser hợp lệ. |
| Chậm sau idle / cold start | Kiểm service sleeping hay suspended/quota. Sleeping: mở canonical, đợi khoảng 1 phút, probe GET có hạn chờ rồi thử lại thủ công; warm trước demo. Suspended: owner resume hoặc xử lý quota; ping không sửa suspend/OOM. |
| live 200 / ready lỗi | Kiểm Atlas allowlist/credential/availability, session policy và missing/legacy indexes; không seed/reset/drop index để chữa nhanh. |
| `/sign-ai/health` 503 | `AI_UNAVAILABLE` dự kiến vì Python tắt, không restart backend theo probe này. |
| Mail không tới dù API 200 | Kiểm provider none/brevo, Blueprint sync, sender/key/quota và Brevo logs; kiểm inbox/spam. Không kết luận gửi thành công từ HTTP200. |

Probe uptime/readiness/HTML là GET, không kèm auth/PII; warm chỉ trong phiên demo đã có budget. Cảnh báo qua kênh owner độc lập app mail (monitor/heartbeat ngoài app), ghi last-success/stale; owner phải thử một lỗi giả và xác nhận nhận cảnh báo trước coi nghiệm thu. Task này chưa provision monitor hay thử cảnh báo thật.

## Rollback không ghi đè DB

1. **Diễn tập bàn giấy trước phát hành:** ghi deploy ID/SHA tốt trước, env không bí mật, bản export DNS+TTL, người thao tác và smoke dự kiến; kiểm artifact rollback còn khả dụng, không bấm rollback/restore DB trong diễn tập.
2. **Render:** service signvoice → Deploys → deploy thành công trước → Rollback → xác nhận đúng artifact/SHA. Free chỉ giữ rollback cho hai deploy trước gần nhất. Giữ autoDeploy false. Rollback dùng artifact và env service của deploy đích cho lần đó; không ghi đè cấu hình Dashboard hiện tại. Soát env/groups và YAML cho deploy chuẩn tiếp theo để không tái phát. [Render rollback](https://render.com/docs/rollbacks).
3. **DNS:** chỉ khi lỗi routing/cutover, restore chính xác A/AAAA/CNAME website và TTL đã lưu trong **Cloudflare**; giữ Brevo/MX/TXT không liên quan. Kiểm target cũ còn phục vụ TLS/DB/JWT/policy đúng và tránh hai instance chạy job chưa kiểm concurrency. Nếu chỉ lỗi code cùng service, Render rollback thường đủ; không tự chuyển về tunnel cũ.
4. Kiểm canonical TLS/www, live/ready/HTML, login/refresh, dictionary/media/learning và mail; ghi thời gian/SHA/kết quả, theo dõi lỗi sau rollback.
5. **Không restore snapshot đè DB production** để rollback code/DNS. Import/reset/seed/DDL/TTL cần reconciliation/restore riêng do owner duyệt; giữ backup, writes sau mốc và policy/session hiện tại.
