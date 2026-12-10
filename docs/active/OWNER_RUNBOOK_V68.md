# Runbook chủ dự án — V68 đến V95

## V130 — rewards index provisioning

Runtime không cần quyền DDL cho rewards: model tắt autoCreate/autoIndex ngoài test cô lập. Trước khi bật rewards trên DB mới, owner dùng môi trường đích đã xác minh, từ `backend/` chạy `npm run db:reward-indexes` (chỉ kiểm tra); sau review/backup chạy `npm run db:reward-indexes -- --apply` nếu thiếu. Apply chỉ tạo collection/index khai báo, không drop/sửa dữ liệu. Chạy lại kiểm tra trước startup. Thiếu index sẽ fail closed `REWARD_INDEXES_NOT_READY:<collection>`; không cấp quyền DDL cho tài khoản runtime. Có thể giữ `STREAK_REWARDS_ENABLED=false` trong lúc chuẩn bị.

Index bắt buộc ngoài `_id`: `reward_definitions`: unique sparse `seedKey`, `active+criteria.threshold`; `reward_grants`: unique `userId+definitionId+period`, `definitionId+grantedAt(desc)`, `userId+grantedAt(desc)`, `grantedAt(desc)`; `reward_vouchers`: unique `definitionId+codeHash`, `definitionId+allocatedTo`; `reward_evaluations`: unique `userId`, `evaluatedAt`. Xem [REWARDS.md](REWARDS.md) cho chính sách reset/expiry/checkpoint. Worker V130 chỉ thử provisioning trong Mongo cô lập.

Đối chiếu ngày 03/12/2026, `feature/learning` HEAD `3a503768`. Đây là hướng dẫn thao tác tương lai; V97 chỉ sửa docs, không deploy, chạy DB, gọi model hay phát hành. Các tên biến dưới đây không kèm giá trị bí mật. Test phải xong trước main; ghi SHA phát hành, cấu hình hiệu lực, kết quả smoke và người duyệt.

## 1. Biến môi trường: đặt ở đâu

**T** = Render service test → Environment; **M** = service main/production → Environment riêng, không dùng chung secret/DB với T; **L** = môi trường tiến trình local được owner quản lý; **B** = lúc build. Không dán file env, URI, token, cookie hoặc mật khẩu vào chat/log. Không đặt secret backend trong Next public hay APK. Bảng kiểm kê runtime backend/website, launcher Render và build mobile phục vụ đợt này; biến OS/toolchain ở bảng cuối. Các flag thử nghiệm không phải chỉ dẫn bật trên main.

| Tên biến | Mục đích | Nơi đặt T / M |
|---|---|---|
| `SIGNVOICE_CF_ACCOUNT_ID`, `SIGNVOICE_CF_API_TOKEN`, `SIGNVOICE_CF_MODEL` | Account, token Workers AI, model fallback learning text | T và M backend, tách token theo môi trường; không đưa sang website/APK |
| `SIGNVOICE_LM_STUDIO_URL`, `SIGNVOICE_LM_STUDIO_MODEL`, `SIGNVOICE_LM_STUDIO_API_KEY` | Primary OpenAI-compatible; key tùy chọn | L cho model local/eval; T/M chỉ khi có model endpoint thực sự truy cập được từ backend; loopback Render không trỏ về PC |
| `MONGODB_URI`, `TEST_ATLAS_CLUSTER_HOST` | DB và ghim cluster test | T: URI DB test và host test đã xác minh; M: URI main riêng, không dùng pin/launcher test |
| `NODE_ENV`, `DEPLOY_TARGET`, `SIGNVOICE_LOCAL_ATLAS` | Chế độ runtime và guard Atlas test | T: Docker/launcher quản lý; M: runtime production, không sao chép chế độ render-test/Atlas local |
| `SIGNVOICE_ENV_FILE` | Chọn file env backend local | L; launcher Render test từ chối biến này; M ưu tiên Environment có quản lý, không chọn file test |
| `PORT`, `NEXT_INTERNAL_PORT`, `RENDER_EXTERNAL_URL`, `RENDER_TEST_ALLOW_HTTP` | Cổng public, Next loopback, origin Render, ngoại lệ HTTP local | T: launcher/Render; HTTP exception chỉ L; M theo launcher production đã duyệt |
| `NEXT_PROXY_ENABLED`, `NEXT_PROXY_ORIGIN`, `API_INTERNAL_ORIGIN` | Backend ↔ Next nội bộ | T: launcher tính; M: origin loopback/cổng riêng theo topology thật |
| `PUBLIC_ORIGIN`, `WEB_ORIGIN`, `CORS_ALLOWED_ORIGINS`, `TRUST_PROXY` | Origin public, CORS, số hop/IP proxy tin cậy | T/M riêng theo domain/proxy; không dùng wildcard hoặc trust toàn bộ |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Ký và thời hạn phiên | T/M backend riêng; hai secret khác nhau, tối thiểu 32 ký tự |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | OAuth provider/callback | T/M backend riêng và provider console tương ứng; không cần thì giữ provider chưa cấu hình |
| `OAUTH_BACKEND_ORIGIN`, `OAUTH_FRONTEND_ORIGIN`, `OAUTH_STATE_TTL_SECONDS` | Redirect và hạn state | T launcher tính origins; M theo domain chính |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `PASSWORD_RESET_ORIGIN` | Gửi email/reset link | T/M backend với mail account/origin riêng; test chưa cấu hình SMTP thì không coi reset email đã nghiệm thu |
| `CAMERA_GATE_ENABLED`, `CAMERA_PASS_SCORE`, `CAMERA_QUALITY_THRESHOLD`, `CAMERA_SCORER_VERSION` | Policy camera server | T/M backend; xem mặc định hiện tại bên dưới, không dùng tên ngưỡng cũ |
| `CAMERA_TEMPLATE_DIR`, `CAMERA_TEMPLATE_STATUSES` | Thư mục registry và status được phục vụ | T: image assets; M: bộ assets đã duyệt, đọc-only; không mở rộng status chỉ để che thiếu template |
| `AI_PUBLIC_PROXY`, `AI_PROXY_TARGET`, `AI_SERVICE_URL` | Proxy Python nhận diện, khác learning text | T launcher tắt proxy; M chỉ bật với Python service loopback đã nghiệm thu; `AI_SERVICE_URL` còn là define mobile riêng |
| `ANDROID_APP_LINK_PACKAGE`, `ANDROID_APP_LINK_SHA256` | Android verified links | T/M backend theo đúng package/certificate của APK tương ứng |
| `SESSION_CHAIN_MODE`, `SESSION_CHAIN_CONTROL_DB`, `SESSION_CHAIN_CONTROL_COLLECTION` | Chế độ và namespace kiểm soát phiên | T launcher có compat/control DB test; M giữ cấu hình chuyển đổi đã duyệt, không tự đổi mode |
| `SESSION_CHAIN_TRANSITION_ID`, `SESSION_CHAIN_POLICY_VERSION`, `SESSION_CHAIN_DIGEST`, `SESSION_CHAIN_WINDOW_MS`, `SESSION_CHAIN_CLOCK_BUDGET_MS` | Danh tính/chính sách transition enforcement | T/M backend chỉ theo receipt/policy thật, không tự chế giá trị; xem OPERATIONS |
| `GUEST_LEDGER_DIRECTORY`, `GUEST_LEDGER_HMAC_KEY`, `GUEST_CLEANUP_ENABLED`, `GUEST_GRANTS_PAUSED`, `GUEST_SYNTHETIC_REGISTRY_FILE` | Ledger ngoài DB, cleanup, chặn grant phục hồi, synthetic exemption | T/M backend tách namespace; ledger cần storage bền vững/ACL; không bật cleanup trên đĩa tạm khi chưa có thiết kế vận hành |
| `FIREBASE_PROJECT_ID`, `GOOGLE_APPLICATION_CREDENTIALS` | FCM tùy cấu hình | Backend T/M nếu có hạ tầng đã duyệt; V68B không yêu cầu Firebase push |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SWAGGER_ENABLED`, `LOG_LEVEL`, `AUTH_RATE_LIMIT_ENFORCE_IN_TEST` | Bootstrap admin, Swagger, log, auth limit test | T/M backend; không bật Swagger production; launcher test ép auth limit, không seed admin tự động |
| `WEBSITE_CANONICAL_ORIGIN`, `WEBSITE_INDEXABLE`, `SUPPORT_EMAIL`, `PRIVACY_OPERATOR_NAME` | Metadata/robots và thông tin hỗ trợ/pháp lý | Website T/M; test không index, main theo quyết định owner; launcher test chỉ chuyển tiếp allowlist, không mặc định truyền mọi biến backend |
| `NEXT_PUBLIC_APP_VERSION`, `NEXT_OUTPUT`, `NEXT_TELEMETRY_DISABLED`, `NODE_OPTIONS`, `NODE_IMAGE` | Version feedback web, standalone build, telemetry, heap, image base | B/T/M theo Docker/build; `NODE_IMAGE` là Docker ARG, không phải secret; public version cần có tại build phù hợp |
| `API_BASE_URL`, `AI_SERVICE_URL`, `AI_SERVICE_TOKEN`, `FLUTTER_BUILD_NAME`, `FLUTTER_BUILD_NUMBER` | Define build APK; version metadata báo lỗi scoring | B riêng test/main; không nhúng token bí mật trong `AI_SERVICE_TOKEN`; version lấy từ build name/number |
| `CAMERA_DIAGNOSTICS`, `CAMERA_PHASE_PACING` | Define camera chẩn đoán/thử nghiệm mobile | B, mặc định false; không bật production để né kiểm thử |
| `TEMP`, `TMP`, `npm_config_cache`, `PUB_CACHE`, `GRADLE_USER_HOME`, `ANDROID_HOME`, `JAVA_TOOL_OPTIONS` | Scratch/cache E:, SDK Android, Java socket temp | L/B; không thêm vào Render Environment nếu không có nhu cầu thực tế |

Nguồn kiểm kê: `backend/src/config/env.ts`, các truy cập `process.env` trong `backend/src` và website, `lib/services/api/api_config.dart`, `lib/services/sign_ai/sign_ai_config.dart`, camera screen/report button. Cấu hình riêng deploy xem bằng `git show deploy/render-test:render.yaml`, `git show deploy/render-test:Dockerfile`, `git show deploy/render-test:backend/scripts/start-render-test.cjs`. Không đọc/in giá trị từ `.env*` để kiểm kê.

## 2. Flag và mặc định đang có

- **Supersede phần Camera lesson gate cũ trong OPERATIONS:** source `camera-practice.service.ts` hiện bật gate khi biến khác literal `false` (kể cả unset); `CAMERA_PASS_SCORE` mặc định **0.5**, quality **0.8**, version **landmark-dtw-v2** (v1 = trước bộ chấm tay đơn CAMHAND; client cũ gửi v1 nhận 409 `CAMERA_SCORER_MISMATCH` và phải tải lại). `CAMERA_SCORE_THRESHOLD` trong ghi chú cũ không được source hiện tại đọc. Chọn policy rõ ràng trên test/main, không coi ngưỡng này là chứng nhận độ chính xác. Sau restart, tài khoản QA đọc `GET /api/v1/learning/camera-policy` để đối chiếu hiệu lực.
- Template status mặc định **READY**, directory mặc định repo `.runtime/sign-templates`; image dùng `/app/.runtime/sign-templates`. `READY,NEEDS_REVIEW` là pilot owner quyết định, không tự bật. Exemption sáu video nằm trong source; không có env switch riêng.
- V68A feedback, V68B retention/reminder, V68D discovery, onboarding và offline Flutter không có flag runtime riêng trong bản này. Không tự thêm `OFFLINE_ENABLED`/flag teacher vào Render. Offline là thao tác tải của người dùng, mặc định Wi-Fi và cap media 500 MiB. Reminders chỉ sau opt-in/quyền OS; browser cần trang đang mở, không phải push khi đóng trang.
- V68E lớp học/teacher **chỉ thiết kế** (`E:/WorkSpace/SignVoice/V68-E-design.md`), chưa có route/schema/flag vận hành để bật; không tạo index classroom từ thiết kế.
- `GUEST_CLEANUP_ENABLED` chỉ literal true mới bật; `GUEST_GRANTS_PAUSED` unset/literal false mới mở grant (giá trị không hợp lệ đóng gate). Thay đổi cleanup/transition tuân theo runbook phục hồi trong OPERATIONS.
- LM Studio → Workers AI có credential → static caller text; không có flag bật chất lượng camera explainer. Python `/sign-ai` là hệ khác, bị tắt trên Render test Free.

## 3. LM Studio và Cloudflare Workers AI

1. LM Studio trên máy chạy backend local: load model dự định dùng, bật OpenAI-compatible server ở loopback; đặt URL có `/v1`, model ID đúng model đã load, key nếu server yêu cầu qua môi trường bảo mật của tiến trình. Code fallback mặc định URL `http://127.0.0.1:1235/v1`, model `qwen3-4b-instruct-2507`; UI LM Studio có thể dùng cổng khác nên phải đối chiếu. Không mở cổng PC công khai chỉ để Render gọi được.
2. Cloudflare dashboard → Workers AI → Use REST API → Create a Workers AI API Token; giới hạn đúng account. Token tùy chỉnh cần Workers AI Read và Edit. Lưu account/token/model bằng các tên ở bảng vào backend Environment T trước, M sau nghiệm thu; không cần deploy một Worker JS. [Hướng dẫn Cloudflare](https://developers.cloudflare.com/workers-ai/get-started/rest-api/).
3. Backend dùng OpenAI-compatible `/client/v4/accounts/{account}/ai/v1/chat/completions`, model mặc định source `@cf/qwen/qwen2.5-coder-32b-instruct`; kiểm model vẫn khả dụng trong account/catalog trước rollout. [API compatible](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/).
4. Verify trên test với tài khoản QA và dữ liệu học tổng hợp: mở gợi ý coach/phân tích, đối chiếu request học thành công và quota/usage phía Cloudflare. Primary deadline 3 giây, CF 8 giây, primary lỗi mở circuit 60 giây; khi cả hai không dùng được vẫn có static advice. `source: lm-studio` là nhãn legacy cho cả hai provider, **không chứng minh** provider nào đã chạy. Không dùng `/sign-ai/health` để kết luận learning text đã nối CF/LM Studio.
5. Kiểm lỗi provider/timeout bằng test cô lập sẵn có; không ngắt dịch vụ main để thử. Nếu cần tắt remote fallback, gỡ credential CF khỏi cấu hình tiến trình rồi restart qua quy trình deploy; static text còn hoạt động. Không log header/body lỗi chứa credential hoặc gửi learner PII để thử.

Verify LM Studio từ chính máy chạy backend/eval: sau khi nạp biến vào process, probe model IDs (không in key/header); nếu server không dùng key thì headers rỗng. Lệnh này chỉ gọi model server, không gọi DB:

```powershell
$headers = @{}
if ($env:SIGNVOICE_LM_STUDIO_API_KEY) { $headers.Authorization = 'Bearer ' + $env:SIGNVOICE_LM_STUDIO_API_KEY }
Invoke-RestMethod ($env:SIGNVOICE_LM_STUDIO_URL.TrimEnd('/') + '/models') -Headers $headers | Select-Object -ExpandProperty data | Select-Object id
```

Model ID phải khớp biến model đã cấu hình; probe thấy ID vẫn chưa chứng minh chất lượng generation. Eval model thật, từ `backend/`, với dependencies hiện có và ba biến LM Studio nạp vào **process** (runner không đọc env file):

```powershell
node --test scripts/ai-eval/checks.test.cjs scripts/ai-eval/runner.test.cjs
node scripts/ai-eval/index.cjs --mode real --out scripts/ai-eval/results-real
```

`real` fail nếu thiếu model hoặc raw automatic check fail. `auto` có thể rơi xuống stub nên không dùng làm bằng chứng model thật. Runner chỉ chấp nhận LM Studio HTTP loopback `/v1`, không gọi CF/DB; 40 synthetic cases, tuần tự. Đọc `report.json`/`report.md`, kiểm raw checks/fallback counts; người biết tiếng Việt/ngôn ngữ ký hiệu điền rubric grounding/actionability/Vietnamese/safety 0–2 với video gốc. Stub/reference fallback không được tính điểm model. Giữ `PENDING_HUMAN_REVIEW` đến khi duyệt; xem `backend/scripts/ai-eval/README.md`.

## 4. Atlas indexes — owner chạy, test trước main

Không thực thi DDL trong V97. Production và local Atlas tắt autoIndex; không dựa vào startup để tạo đủ index. Owner dùng Atlas Connect → Shell (nhập credential an toàn, không ghi URI vào lịch sử/chat), chọn đúng DB test trước. Main là DB được owner xác minh từ cấu hình/ready, không suy tên từ hostname.

Thứ tự: lưu `getIndexes()` hiện có → đối chiếu tên/keys/options → kiểm duplicate bằng group trên **đúng keys và partial filter** trước unique → tạo collection thiếu, rồi unique idempotency trước mở writes → index query → TTL sau khi duyệt retention. Duplicate/index conflict thì dừng, không xóa bản ghi hoặc drop index để ép pass. TTL có thể xóa dữ liệu; cần kiểm expiry hiện có trước tạo. DDL lần lượt từng collection, theo dõi tải/build rồi mới bước tiếp.

Trong mongosh đã kết nối đúng cluster (hoặc Atlas Data Explorer → database → collection → Indexes → Create Index với keys/options tương đương):

```javascript
// Chỉ test: lệnh chọn DB không tự xác minh cluster; kiểm host trong UI trước.
db = db.getSiblingDB('signvoice_test');
db.getName();
// ScoringReport dùng tên collection mặc định Mongoose: scoringreports (không có dấu _).
db.scoringreports.getIndexes();
db.collection_imports.getIndexes();
```

Các lệnh tạo dưới đây là catalog để chạy **từng lệnh còn thiếu sau kiểm tra**, không phải migration script để paste cả khối. Tên index không khai báo sẽ do Mongo sinh theo keys. Options `{}` nghĩa non-unique, không TTL/partial/sparse. Không thêm tên khác cho index tương đương đã tồn tại.

```javascript
// V68-A — quota/dedupe và admin feedback
db.scoringreports.createIndex({userId:1,entryId:1,templateHash:1,templateVersion:1,day:1},{unique:true});
db.scoringreports.createIndex({userId:1,day:1},{});
db.scoringreports.createIndex({resolvedAt:1,entryId:1,createdAt:-1},{});
// V68-D — counter collection phải có trước transaction import
// Nếu chưa có: db.createCollection('collection_imports');
db.collection_imports.createIndex({userId:1,collectionId:1},{unique:true,name:'collection_import_saver'});
db.collection_imports.createIndex({collectionId:1,createdAt:1},{name:'collection_import_window'});
db.learning_sign_collections.createIndex({discoverable:1,moderationState:1,publishedAt:-1,_id:1},{name:'discovery_visibility_time'});
// Dependency discovery có từ trước — giữ nguyên
db.learning_sign_collections.createIndex({discoverable:1,publishedAt:-1,_id:1},{});
db.learning_sign_collections.createIndex({userId:1,importedFrom:1},{unique:true,partialFilterExpression:{importedFrom:{$exists:true}}});
db.learning_sign_collections.createIndex({shareToken:1},{unique:true,sparse:true});
db.dictionary_entries.createIndex({categoryId:1,status:1,_id:1},{});
// V68-B — không có collection streak riêng; dùng settings/events/quiz/inbox hiện có
db.user_settings.createIndex({userId:1},{unique:true});
db.learning_events.createIndex({userId:1,createdAt:-1,_id:-1},{});
db.learning_events.createIndex({userId:1,entryId:1,createdAt:-1},{});
db.learning_events.createIndex({userId:1,entryId:1,topicId:1,kind:1,createdAt:-1,_id:-1},{});
db.learning_review_quizzes.createIndex({userId:1,status:1,completedAt:-1},{});
db.user_notifications.createIndex({userId:1,key:1},{unique:true});
db.user_notifications.createIndex({userId:1,createdAt:-1},{});
db.user_notifications.createIndex({expiresAt:1},{expireAfterSeconds:0});
db.notification_devices.createIndex({userId:1},{});
db.notification_devices.createIndex({checkedAt:1},{});
db.notification_devices.createIndex({expiresAt:1},{expireAfterSeconds:0});
// Offline replay dependencies — không bỏ ledger unique khi rollback UI
db.learning_events.createIndex({userId:1,'camera.attemptId':1},{unique:true,partialFilterExpression:{kind:'CAMERA'}});
db.learning_events.createIndex({userId:1,quizId:1,entryId:1},{unique:true,partialFilterExpression:{kind:'QUIZ_REVIEWED'}});
db.learning_events.createIndex({userId:1,practiceId:1,entryId:1},{unique:true,partialFilterExpression:{practiceId:{$type:'string'}}});
```

Nguồn: `ScoringReport.model.ts`, `CollectionImport.model.ts`, `SignCollection.model.ts`, `DictionaryEntry.model.ts`, `UserSettings.model.ts`, `LearningEvent.model.ts`, `ReviewQuiz.model.ts`, `Notification.model.ts` trong `backend/src/models`. Đây là index V68 và dependency liên quan, không thay catalog toàn DB/auth/sentence hiện hữu. Không chạy `syncIndexes()` hoặc `npm run db:indexes` trên Atlas như một bước thay thế có thể drop index ngoài phạm vi.

Check sau từng collection: `db.getCollection('collection_imports').getIndexes()` (đổi đúng collection), so sánh keys **đúng thứ tự**, unique/sparse/partial/expireAfterSeconds/name với catalog. Atlas UI Indexes phải thấy index hoàn tất, không chỉ job đang build; chạy thao tác QA import lặp không tăng counter, feedback lặp không nhân bản, retention/reminder đọc đúng. Có thể dùng `find(...).explain('executionStats')` với query QA đã biết để kiểm kế hoạch, không dump dữ liệu cá nhân.

Rollback: đóng writes/feature bị ảnh hưởng và quay về code tương thích trên **DB hiện tại**; giữ collection/counter/unique idempotency và dữ liệu đã ghi. Chỉ gỡ index query mới nếu có bằng chứng gây lỗi, owner đã duyệt và biết chính xác tên từ `getIndexes()` (`db.getCollection('collection_imports').dropIndex('<tên index đã xác minh>')` là mẫu, không chạy nguyên placeholder). Không dùng dropIndexes/drop collection/restore DB cũ; xóa TTL index không khôi phục dữ liệu đã hết hạn. Không có backfill popularity imports cũ; số đếm chỉ bắt đầu từ import mới.

## 5. Template reviewer và áp dụng quyết định

Công cụ ngoài Git ở `E:/WorkSpace/SignVoice/template-reviewer`, chưa nằm trong learning repo. Nếu đang chạy `http://127.0.0.1:55943`, dùng phiên đó; cổng không cố định. Khi chưa chạy, từ thư mục công cụ:

```powershell
node .\server.mjs
```

Mở URL loopback được in; server chọn cổng trống. Default assets là `E:/WorkSpace/SignVoice/SignVoice/deploy/sign-templates`, video runtime cùng project **SignVoice**, không phải learning. Kiểm đúng bộ manifest/video trước duyệt; không tự sửa hardcoded project để chuyển nguồn. Nếu thiếu tool/assets thì dừng, không coi đây là command có sẵn trong repo learning.

Lọc Cần duyệt, xem video/overlay chậm, các alias và quality; Đạt **A**, Không đạt **D** (ghi lý do), Bỏ qua **S**, Space phát/dừng, mũi tên tua/chuyển. Không kết luận đạt khi video/raw lỗi. Lịch sử ghi vào `decisions.json`; Undo thêm event, không tự đảo manifest đã apply. Công cụ không có nút HTTP apply.

Dừng extraction/deploy/manifest writer khác, sao lưu decisions và đối chiếu đúng templates. Từ thư mục công cụ, dry-run rồi chỉ owner áp dụng kết quả đã duyệt:

```powershell
node .\promote-ready.mjs --root E:/WorkSpace/SignVoice/template-reviewer --templates E:/WorkSpace/SignVoice/SignVoice/deploy/sign-templates
node .\promote-ready.mjs --root E:/WorkSpace/SignVoice/template-reviewer --templates E:/WorkSpace/SignVoice/SignVoice/deploy/sign-templates --apply
# Runtime riêng: kiểm dry-run riêng trước, thêm --apply sau duyệt
node .\promote-ready.mjs --templates E:/WorkSpace/SignVoice/SignVoice/.runtime/sign-templates
```

`--root` = decisions/backup, `--templates` = manifest/assets; không có `--dry-run` (không `--apply` là dry-run). Các cờ policy thật: `--trust-source QIPEDC`, `--trust-owner`, `--logo-audit <file>`, `--active-span-audit <file>`; chỉ **một** mode policy mỗi lần, không dùng chúng thay review cá nhân hoặc áp lại audit cũ. Chính sách activeSpan/38 owner/latest logo trong README công cụ ưu tiên hơn đoạn trust-source lịch sử. Task V98 chỉ worksheet gợi ý, không có quyền đổi decisions/manifest.

Apply có thay đổi tạo `manifest-backup-<timestamp>.json` rồi replace atomic. READY khôi phục link/hash đã kiểm; REJECT về NEEDS_REVIEW + REVIEW_REJECTED và gỡ link/hash nên không được phục vụ kể cả pilot. Không sửa JSON/gzip template, scoring math hay publish dictionary. Kiểm alias nhất quán, hash còn khớp, chạy lại dry-run phải no-op. Đồng bộ manifest + đúng assets sang image qua đợt deploy được duyệt, không chép runtime ngược vào learning tùy tiện. Rollback manifest backup chỉ khi đã dừng writer và đối chiếu quyết định mới sau backup; Undo UI không đủ. Nếu lock cũ còn, xác minh tất cả writer đã dừng trước xử lý theo README công cụ.

## 6. Render test trước, main sau

1. Review SHA/release, index và assets trước. Nhánh `feature/learning` **không có** Dockerfile/render.yaml test trong working tree; xem tài liệu thật bằng `git show deploy/render-test:docs/DEPLOY_RENDER_TEST.md`. Tích hợp code/manifest đã duyệt vào deployment branch là việc riêng do coordinator/owner, không deploy nguyên learning để mong có image assets.
2. Test service dùng `deploy/render-test` và Blueprint/Dockerfile tương ứng; `autoDeploy:false`. Environment: URI đúng `signvoice_test`, pin cluster đúng, quyền riêng trên test/control DB, JWT riêng; không sửa cluster/main DNS theo hướng dẫn test. Giữ `/health/live` làm health check Render; `/health/ready` là smoke DB. Bản image test ép mode test/Atlas guard, public listener, auth rate limit và tắt Python proxy.
3. Render service → Deploys → **Manual Deploy → Deploy a specific commit**, chọn SHA đã duyệt, hoặc Deploy latest commit khi SHA tip chính là bản duyệt. Chờ log build/start và status Live, không dùng Clear cache mặc định. Kiểm SHA thực tế trên dashboard; cập nhật Environment cần deploy/restart để tiến trình nhận cấu hình. [Render deploys](https://render.com/docs/deploys).
4. Main: mở **đúng service production**, kiểm connected branch/SHA, startup/container và domain hiện tại từ dashboard. Repo này chỉ xác minh launcher **render-test**, không có production Render launcher đã được chứng minh; không đổi `DEPLOY_TARGET` hay URI của image test sang main (guard sẽ từ chối). Nếu main đang dùng topology khác, cần release task riêng để chuẩn bị/duyệt production entrypoint, bind/proxy/storage/ledger rồi mới Manual Deploy cùng cách trên. Không coi tên nhánh `main` hoặc URL cũ là bằng chứng service production.
5. Ghi lại SHA/flags trước deploy để rollback code về bản đã chạy với cấu hình tương thích; giữ DB hiện tại và revocation mới. Dashboard Rollback không thay cho kiểm lại Environment/assets/index. [Render rollbacks](https://render.com/docs/rollbacks). Main lỗi auth/rò dữ liệu thì đóng ingress theo OPERATIONS; không restore DB cũ để rollback code.

Probe từ PowerShell, `$base` là origin vừa xác minh (bên dưới là **test**):

```powershell
$base = 'https://signvoice-test.onrender.com'
Invoke-RestMethod "$base/health/live"
Invoke-RestMethod "$base/health/ready"
```

Yêu cầu live 200 và ready 200/status ready, database.connected đúng, database.name **signvoice_test** cho T. Với M đối chiếu DB chính đã duyệt, không chụp URI. `/sign-ai/health` chỉ cần thành công khi service Python đã triển khai; Render test tắt proxy thì **503 AI_UNAVAILABLE là dự kiến**, camera practice landmarks local vẫn là luồng khác. Anonymous `GET /api/v1/auth/me` phải 401. Kiểm web/media thực tế, không kết luận deploy xong chỉ từ live.

## 7. Build APK và phát hành an toàn

Từ root learning, E: temp/cache, Flutter/Android SDK/dependencies đã cài. Không thêm package để build. V95 đã có test APK local; build lại từ SHA sắp phát hành khi có thay đổi:

```powershell
$env:TEMP=$env:TMP='E:\WorkSpace\SignVoice\tmp-review\V97'
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$env:PUB_CACHE='E:\WorkSpace\SignVoice\pub-cache-review'
$env:GRADLE_USER_HOME='E:\gradle-home'
$env:ANDROID_HOME='E:\Android\Sdk'
$env:JAVA_TOOL_OPTIONS='-Djdk.net.unixdomain.tmpdir=E:/WorkSpace/SignVoice/SignVoice-learning/.runtime/java-sockets'
New-Item -ItemType Directory -Force .runtime/java-sockets | Out-Null
flutter pub get --offline --enforce-lockfile
flutter build apk --release --target-platform android-arm64 --dart-define=API_BASE_URL=https://signvoice-test.onrender.com/api/v1 --dart-define=AI_SERVICE_URL=https://signvoice-test.onrender.com/sign-ai
powershell -NoProfile -File scripts/verify-android-apk.ps1 -ApkPath build/app/outputs/flutter-apk/app-release.apk -TargetPlatform android-arm64
Get-FileHash build/app/outputs/flutter-apk/app-release.apk -Algorithm SHA256
```

Đường dẫn cache/SDK trên là đường dẫn E: đã dùng ở V95; nếu thiếu thì kiểm môi trường, không tự tải về C:. Không dùng `--no-pub` để lặp lại lỗi registrant stale của V95. Kiểm `git diff`/lock sau pub get, không chấp nhận dependency đổi ngoài task. Kiểm APK bằng SDK aapt/apksigner: package/version/ABI/camera permission, non-debuggable, signer; xác nhận hai landmark model nằm trong assets và hash khớp source, compiled URL chỉ đến test. Cài test APK lên thiết bị QA, khởi động và smoke dưới đây trước phát hành; build thành công không chứng minh hardware camera.

**Release build hiện vẫn ký Android Debug** trong `android/app/build.gradle.kts`, package hiện `com.example.sign_voice`. Đây là APK test, chưa đủ production signing. Khi owner yêu cầu public release: task ký riêng với keystore bền vững/bảo mật, versionCode tăng, xác minh certificate/app links và bản main đã smoke; build với API/AI origins main đã duyệt bằng hai define thật ở trên, không đoán URL. Không nhúng backend/provider secret vào APK. Sau khi test đạt và owner yêu cầu phát hành, chỉ upload binary/checksum/release notes lên **GitHub Releases** của repo được owner chọn, kiểm artifact tải về có cùng SHA-256; không commit binary, không thêm link APK/EXE/ZIP vào README, không upload từ task V97. Kiểm trước commit/push sau này: `node scripts/check-readme-download-links.cjs`, và trước push thêm `node scripts/check-readme-download-links.cjs --ref HEAD`.

## 8. Smoke 10 phút sau deploy (QA identity, dữ liệu tổng hợp)

| Phút | Kiểm tra và tiêu chí |
|---|---|
| 0–2 | Dashboard đúng SHA, live/ready 200 và đúng DB; mở UI trên 390px và desktop, media ảnh/video phát; không có 5xx tăng. Cold start test phải chờ thức xong trước tính giờ. |
| 2–4 | Anonymous me 401; QA đăng nhập/refresh/logout, truy cập trang riêng sau logout bị chặn; không log cookie/token. |
| 4–6 | Topic học đúng video, lưu tiến độ/retention/goal; đọc camera-policy; camera allow/deny và bypass đúng policy, không coi fixture là accuracy QA; feedback lặp không nhân bản. |
| 6–8 | Discovery newest/popular/topic/load more; import QA lặp không tăng lượt; admin QA đọc/resolve feedback đúng quyền; user thường không xem admin. |
| 8–9 | Coach/analysis trả lời hoặc fallback rõ ràng, không treo; reminder opt-in/quiet hours; không đòi desktop alert khi trang đóng. |
| 9–10 | APK test: mở topic tải xong, airplane-mode xem media/practice, nối mạng sync không duplicate, đổi tài khoản/logout không thấy dữ liệu chủ cũ; kiểm log sanitized và ghi bước chưa đủ thời gian. |

Smoke 10 phút là triage, không thay soak 30 phút trong OPERATIONS, kiểm alarm qua reboot, crash recovery hay hiệu chuẩn camera. Auth fail/dữ liệu chéo account/DB sai là dừng rollout; quay code/config an toàn, không restore DB cũ. Checklist chưa chạy đủ phải ghi NOT_RUN, không tick PASS thay cho quan sát.

## 9. Giới hạn đã biết và nghiệm thu còn lại

- V68C qua nhiều vòng offline V70–V90; V91 review **đóng** lỗi durable logout journal của V89, full Flutter tại snapshot đó 1032 pass/1 skip, 19 kill/recovery và 11 race probes pass. Không giữ các finding cũ đã sửa như blocker hiện hành; đây là lịch sử kiểm thử, không phải V97 rerun.
- V68C/V91: Android thật về storage durability, suspend, VPN/IPv6 Wi-Fi, airplane-mode/camera và sync với backend thật chưa được chứng minh. Download foreground có thể gián đoạn; file đang tải restart, file hoàn tất resume. 500 MiB chỉ media; metadata/queue tách riêng. Checksum FNV phát hiện hỏng đĩa, không chứng thực nguồn mật mã. Không có offline PWA/web.
- Offline review REVIEW/REMEMBERED chỉ luyện; quiz online mới tính tiến độ/lịch ôn. Server là authority; queue conflict giữ để user retry/discard; không tự overwrite mastery. Điểm offline được tính theo ngày server acknowledge; xóa downloads không phải xóa queue. Logout purge không đồng nghĩa secure erase vật lý hay chắc chắn server đã revoke nếu request bị kill.
- V68B: alarm Android qua permission/reboot/quiet hours và completion trên thiết bị khác cần hardware QA; browser alert chỉ khi trang mở, không có FCM mới; minutes là phút có event, không phải thời lượng video. Timezone/weekly rules xem `V68B-retention.md`.
- V68F: real model chưa có quality acceptance; lexical guards không bắt hết injection/PII/ngữ nghĩa, không có production camera sign-error explainer đã tích hợp. Feedback V68A tự báo, không tự hiệu chỉnh scoring/template. Scoring client không phải attestation video.
- V82B/C, V91/V94: camera hardware, TalkBack/NVDA/audio output và manual reading order chưa nghiệm thu; CPU-throttled web E2E không phải low-end hardware. Video thiếu caption đáng tin còn cần editorial review, không chế lời mô tả.
- V95: APK build/ABI/assets/URL/certificate và emulator launch pass; chưa QA login/full flow/physical-device inference. Debug signing chưa phải public release readiness. Render test Python AI tắt, disk avatar tạm, SMTP chưa cấu hình; không suy từ local APK pass thành cloud main pass.

Nguồn báo cáo ngoài repo, owner giữ cùng hồ sơ release: `E:/WorkSpace/SignVoice/V68-{A,C,D,F}-report.md`, `V68B-report.md`, `V82-B-report.md`, `V82-C-report.md`, `V91-offline-report.md`, `V94-fix-report.md`, `V95-apk-report.md`. Mốc/số liệu là báo cáo lịch sử, không phải xác minh live ngày chạy runbook. Token telemetry V97 không được cung cấp, không ước lượng.
