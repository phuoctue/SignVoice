# Deploy SignVoice production trên Render

Mốc vận hành **2026-12-09**, theo owner/Lead; đây không phải bằng chứng kiểm tra live. Sự cố, quota, script DB và rollback: [Operations runbook](active/OPERATIONS_RUNBOOK.md). Chỉ owner thay đổi hạ tầng/dữ liệu sau review.

## 1. Cấu hình đang dùng

| Thành phần | Production | Test |
| --- | --- | --- |
| Render service | `signvoice`, Blueprint **`signvoice-production`** | `signvoice-test` |
| Nhánh / Docker / Blueprint | `dev` / `Dockerfile.prod` / `render.prod.yaml` | `deploy/render-test` / `Dockerfile` / `render.yaml` |
| Domain | `https://signvoice.id.vn`, www redirect apex; Render **`signvoice-vdd0.onrender.com`** | `https://test.signvoice.id.vn` |
| Atlas | Host pin `cluster0.mkxvifd.mongodb.net`, DB `signvoice` | Cluster test riêng, DB `signvoice_test`; không dùng URI production |
| Deploy | `autoDeploy: false`, **Manual Deploy** sau push `dev` | Manual Deploy; **Quay demo chỉ ở test** |

Singapore, Free 512 MB; Next standalone + Express chung container, Next chỉ loopback, API `0.0.0.0:$PORT`. Không chạy Python AI. Không tạo service production trùng hoặc dùng Blueprint test cho production.

Free ngủ sau **15 phút** không có inbound traffic, thức lại khoảng một phút; **750 giờ/workspace/tháng dùng chung các Free web service**. Suspend test khi không dùng, không ping cả hai 24/7. Không có persistent disk/Shell/one-off jobs; uploads/cache mới có thể mất khi restart/redeploy. [Render Free](https://render.com/docs/free).

Heap API 192 MiB, Next 128 MiB chỉ giới hạn V8 old-space, không chứng minh tổng RSS vừa 512 MB. Theo dõi RSS/OOM/restart khi SSR + login/upload đồng thời; không tăng heap để chữa OOM container. Timers/cron reward và notification không bảo đảm lịch khi ngủ; thông báo web best-effort, Android local là đường nhắc chính.

## 2. Environment và secrets

Owner nhập qua Render Environment từ nguồn bí mật tin cậy; không đưa `.env`, URI, key, token vào Git/chat/log/build args/image. Giữ nguyên JWT, TTL và session-chain để bảo toàn phiên.

| Biến | Giá trị / cách quản lý |
| --- | --- |
| **Secret:** `MONGODB_URI` | URI SRV/TLS production đúng host pin và `/signvoice`; không dbName/TLS/proxy override. Test dùng credential/cluster/DB riêng. |
| **Secret:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Giữ giá trị production hiện có; khác nhau, mỗi giá trị ≥32 ký tự. Không generateValue/rotate khi deploy. |
| **Secret:** `GOOGLE_CLIENT_SECRET`, `FACEBOOK_APP_SECRET` | Chỉ backend; ID/secret phải cùng có hoặc cùng vắng. Facebook hiện tắt; chỉ bật sau owner duyệt. |
| **Secret:** `BREVO_API_KEY`, `SMTP_PASS`, `SIGNVOICE_CF_API_TOKEN`, `SIGNVOICE_LM_STUDIO_API_KEY` | Chỉ nhập khi dùng provider tương ứng, không truyền cho Next/client. |
| **Secret:** `ADMIN_PASSWORD`, FCM service-account JSON | Password legacy nếu đặt phải mạnh ≥12 ký tự, không tạo/reset admin lúc boot. FCM dùng Secret File riêng, không COPY JSON/đường dẫn máy cũ. |
| `PROD_ATLAS_CLUSTER_HOST` | `cluster0.mkxvifd.mongodb.net`, Blueprint quản lý. |
| `PUBLIC_ORIGIN`, `CORS_ALLOWED_ORIGINS` | Canonical `https://signvoice.id.vn`; CORS gồm apex và `https://www.signvoice.id.vn`, không thêm onrender host. |
| `WEB_ORIGIN`, `OAUTH_BACKEND_ORIGIN`, `OAUTH_FRONTEND_ORIGIN`, `PASSWORD_RESET_ORIGIN` | Cùng canonical apex hoặc trống cho launcher điền; không localhost/domain cũ. |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Giữ TTL production hiện có. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CALLBACK_URL` | ID không phải secret; callback `https://signvoice.id.vn/api/v1/auth/oauth/google/callback` hoặc trống cho launcher điền. |
| `FACEBOOK_APP_ID`, `FACEBOOK_CALLBACK_URL`, `FACEBOOK_GRAPH_API_VERSION` | Chỉ nếu bật Facebook; callback apex `/api/v1/auth/oauth/facebook/callback`, version từ app dashboard. |
| `OAUTH_STATE_TTL_SECONDS` | Giữ policy hiện có, 60–900 giây. |
| `MAIL_PROVIDER`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Blueprint hiện `none`; bật `brevo` với sender đã verify, tên SignVoice. Mặc định ứng dụng nếu bỏ provider là `smtp`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_FROM` | Chỉ dùng với smtp; username/address giữ riêng. Render Free chặn SMTP 25/465/587; dùng Brevo HTTPS theo runbook. |
| `SESSION_CHAIN_MODE`, `SESSION_CHAIN_CONTROL_DB`, `SESSION_CHAIN_CONTROL_COLLECTION` | Giữ policy; mặc định compat / `signvoice_prod_control` / `transitions`. Không chuyển enforcement sang compat để né guard. |
| `SESSION_CHAIN_TRANSITION_ID`, `SESSION_CHAIN_POLICY_VERSION`, `SESSION_CHAIN_DIGEST`, `SESSION_CHAIN_WINDOW_MS`, `SESSION_CHAIN_CLOCK_BUDGET_MS` | Enforcement giữ đủ giá trị hiện có; compat bỏ. Cấu hình nội bộ, không công khai log/báo cáo. |
| `PRIVACY_OPERATOR_NAME`, `SUPPORT_EMAIL`, `LOG_LEVEL` | Thông tin pháp lý/hỗ trợ đã duyệt và mức log phù hợp. |
| `ADMIN_EMAIL` | Tùy chọn legacy, không phải secret đăng nhập; không tạo/upsert admin lúc boot. Giữ riêng như thông tin tài khoản. |
| `SIGNVOICE_CF_ACCOUNT_ID`, `SIGNVOICE_CF_MODEL` | AI văn bản Cloudflare tùy chọn; thiếu cặp account/token dùng rules fallback. Độc lập Python AI. |
| `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` | FCM tùy chọn, đường dẫn Secret File Render; image không có credential mặc định. |
| `TRUST_PROXY` | Blueprint `1`; xác minh forwarding/client IP trước khi dựa vào rate limit. Không true hoặc /0. |
| `NEXT_PROXY_MAX_ACTIVE`, `NEXT_PROXY_QUEUE_WAIT_MS`, `NEXT_PROXY_QUEUE_MAX` | Blueprint **`6`, `10000`, `32`**; chi tiết queue trong runbook. |
| `PRODUCTION_REWARD_SEED` | Giữ **false**: owner đã seed catalog một lần ngày 08/12. Bật lại là mutation cần backup/review riêng. |
| `NODE_ENV`, `PORT`, `DEPLOY_TARGET`, `NEXT_INTERNAL_PORT`, `CAMERA_TEMPLATE_DIR`, `NODE_OPTIONS` | Docker/Render/launcher quản lý; không nhập giá trị máy cũ. |
| `SWAGGER_ENABLED`, `AI_PUBLIC_PROXY`, `NEXT_PROXY_ENABLED`, `NEXT_PROXY_ORIGIN` | Launcher cố định false / false / true / loopback. |
| `SIGNVOICE_ENV_FILE`, `SIGNVOICE_LOCAL_ATLAS`, `AUTH_RATE_LIMIT_ENFORCE_IN_TEST`, `RENDER_TEST_ALLOW_HTTP` | **Cấm trong container production**, kể cả false. |
| `TEST_DNS_SERVERS`, `TEST_ATLAS_CLUSTER_HOST` | Không import cấu hình test; test host deny-check không thay pin production. |

Biến `sync: false` lấy từ Dashboard; một số provider/enforcement được comment trong YAML để không bắt nhập khi không dùng. **Blueprint Sync áp dụng lại `value:` trong `render.prod.yaml`**, gồm mail, queue và seed flag. Nếu Dashboard đã bật mail nhưng YAML vẫn `MAIL_PROVIDER=none`, sync có thể đưa mail về none: đối chiếu trước sync, cập nhật giá trị không bí mật trong YAML qua review; key vẫn nhập riêng. `autoDeploy: false` không chặn áp dụng cấu hình Blueprint. [Blueprint env](https://render.com/docs/blueprint-spec#setting-environment-variables).

## 3. Deploy thủ công và dữ liệu

1. Review/owner duyệt; Lead tích hợp và push `dev`. Ghi SHA dự kiến và deploy tốt trước đó. Chỉ sync **dev → test**, giữ thay đổi chỉ dành test ở nhánh test; không merge test ngược dev.
2. Blueprint đã có `signvoice-production`: kiểm repo, nhánh dev, path render.prod.yaml, service signvoice, Free/Singapore, autoDeploy false, health `/health/live`. Không tạo lại. Tạo Blueprint/Sync cấu hình có thể dẫn đến deploy; owner xem thay đổi trước Apply.
3. Soát env, backup app DB + control DB, index và admin hiện có. Atlas allowlist outbound CIDR đúng service; không mở `0.0.0.0/0` mặc định. DDL/import/reset chỉ owner chạy cục bộ theo [runbook](active/OPERATIONS_RUNBOOK.md#script-db-chỉ-owner-chạy).
4. Render service → **Manual Deploy** → chọn commit đã duyệt, hoặc Deploy latest commit sau đối chiếu SHA. Push đơn thuần không phát hành production. Theo dõi build/deploy logs, commit live và health; không ghi đè Docker Command.
5. Media/templates phải có trong image trước import DB tham chiếu chúng. Giữ root-owned read-only; chỉ cache/uploads writable. Media có nguồn **THIRD_PARTY_UNCLEARED**, không tuyên bố đã clear quyền. Giữ `WEBSITE_INDEXABLE=false` đến quality gate riêng.

Production tắt autoIndex/autoCreate. Startup verify sentence/reward/quiz indexes; legacy quiz conflict phải xử lý riêng sau backup, không drop/syncIndexes để vượt lỗi. Boot không tạo admin; `db:create-admin` từ chối production, không đổi NODE_ENV để vượt guard. Không chạy seed/cleanup/test-account tool trên production.

Job reward/notification đang bật vẫn có thể ghi DB/gửi FCM khi đủ cấu hình; guest cleanup/ledger chỉ theo policy đã duyệt. TTL tự hết hạn dữ liệu cũ; rollback image không hoàn tác DDL/import/reset/TTL. Xem [vận hành chuyên sâu](OPERATIONS.md) trước khi đổi policy/job.

## 4. Cloudflare, OAuth và mail

DNS do **Cloudflare** quản lý. Lưu/export records + TTL trước thay đổi; không thao tác DNS ở nhà đăng ký.

| Record hiện tại | Target / chế độ |
| --- | --- |
| `CNAME @` | `signvoice-vdd0.onrender.com`, **DNS only**, apex flattening |
| `CNAME www` | `signvoice-vdd0.onrender.com`, **DNS only**; Render redirect apex |
| Brevo DKIM/DMARC/brand CNAMEs | Giữ tên/type/target đã xác minh; **DNS only với CNAME**. Không đổi TXT DMARC thành CNAME hoặc tạo SPF thứ hai. |

Giữ MX/SPF/TXT verification và record test; bỏ A/AAAA/CNAME website cũ xung đột chỉ sau lưu bản rollback. Render Custom Domains verify apex/www và TLS trước nghiệm thu. Không đổi target theo tên service suy đoán. [Cloudflare DNS trên Render](https://render.com/docs/configure-cloudflare-dns).

Google dùng canonical apex cho JavaScript origin và callback ở bảng env; authorized domain `signvoice.id.vn`. Quy trình **Testing → Production** và bật mail **none → brevo** nằm trong [runbook](active/OPERATIONS_RUNBOOK.md). Facebook hiện tắt; nếu owner bật, kiểm Live mode, privacy/deletion URLs và Graph version.

## 5. Nghiệm thu sau deploy

- [ ] Image USER không root; media/templates đọc được nhưng không ghi được; layers không chứa env, key, service-account hoặc secret test. Guard host/DB/origin/JWT/proxy sai phải dừng trước ingress.
- [ ] `/health/live` và `/health/ready` 200; thêm `/` và `/tu-dien` trả HTML Next đúng commit. Liveness không thay readiness/website smoke.
- [ ] Apex hoạt động, www redirect apex, TLS đúng; video/thumbnail/5 ảnh khớp DB; noindex đúng policy.
- [ ] USER/ADMIN login, quyền, refresh/logout; JWT/policy giữ nguyên, cookie Secure/HttpOnly/SameSite, client IP/CORS đúng. Google callback/cancel/error; Facebook chỉ nếu owner bật.
- [ ] Mail none trả 503 chung cho reset account có/không tồn tại; chỉ nghiệm thu Brevo sau thư và reset link thực nhận hoạt động.
- [ ] Dictionary/search/learning/review/reward/sentence smoke không seed/reset. `/sign-ai/health` 503 `AI_UNAVAILABLE` là dự kiến, không phải readiness failure.
- [ ] Đo cold start, RSS tổng/OOM/503 dưới tải đã duyệt; ghi SHA, thời gian, quota và kết quả. Dừng nghiệm thu nếu container không ổn định.
- [ ] Đã chọn được deploy trước để rollback và có bản DNS cũ; rollback ứng dụng không restore DB. Chi tiết trong runbook.
