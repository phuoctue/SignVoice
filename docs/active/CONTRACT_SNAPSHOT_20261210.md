# Hợp đồng hiện hành — 10/12/2026 (N13)

Đối chiếu source tại `dbea87310bc5c920607525b0a5c780af47004659` (`gitlab/dev`). Đây là trạng thái code, không phải xác nhận deploy hoặc nghiệm thu thiết bị/production. Khi ghi chú lịch sử bên dưới các tài liệu cũ khác với snapshot này, dùng snapshot và các hợp đồng chuyên biệt được liên kết ở đây. Không sửa lại kết quả kiểm thử lịch sử thành kết quả mới.

## Phân trang và lịch ôn

| Endpoint/phạm vi | Mặc định và giới hạn tại SHA |
| --- | --- |
| `GET /api/v1/learning/progress/summary` | Mặc định **25 chủ đề**, service chặn đầu ra ở **50**; DTO trả `pagination.pageSize` và `maxPageSize:50`. Query schema vẫn nhận `pageSize` 1–200, rồi service clamp về 50; giá trị trên 200 bị từ chối. Client dùng pagination trả về, không giả định request100 sẽ nhận100. `page` 1–10000. |
| `GET /api/v1/learning/topics/:id` | **20 từ/trang**, kể cả `stage=UNSEEN`; thứ tự mở khóa, `studyPage` và cursor dùng trang20. Tham số `pageSize` không cấu hình kích thước này. |
| `GET /api/v1/learning/topics`, `/learning/progress`, `/learning/my-words` | **10 mục/trang**; đây là danh sách chủ đề/từ cá nhân, không phải kích thước bài học. |
| `GET /api/v1/learning/history` | Mặc định10, chỉ chấp nhận `pageSize` 10/20/50; cursor xem [PERF1](PERF1-day-and-query-contract.md). |
| `GET /api/v1/learning/sentences/review-due` | `limit` mặc định30, 1–100; tổng `summary.due` tính trước giới hạn batch. |
| `GET /api/v1/admin/dictionary/content-review` | `pageSize` 1–50 ưu tiên hơn legacy `limit` (mặc định20, tối đa50), không dùng mặc định25 của summary. |

Nguồn: [learning routes](../../backend/src/routes/learning.routes.ts), [learning service](../../backend/src/services/learning.service.ts), [summary service](../../backend/src/services/learning-progress-summary.service.ts), [sentence routes](../../backend/src/routes/sentence-learning.routes.ts), [editorial schema](../../backend/src/validation/admin.validation.ts). Trang10 lưu bởi client cũ phải được chuyển theo vị trí từ sang trang20, không tái sử dụng trực tiếp số trang; xem [cursor/resume](CROSS_DEVICE_RESUME.md).

SRS dùng chung cho từ/câu: **1–3–7–14–30 ngày**, chỉ số `reviewStep` 0–4. Lần đầu nhớ bắt đầu ở step1 (**+3 ngày**); đúng tăng một bậc, tối đa4; sai giảm hai bậc, tối thiểu0. Ngày1 là bậc0, không phải lịch mặc định của lần đầu nhớ. Với câu, REVIEW sai giữ stage REVIEW và `nextReviewAt:null`; học lại LEARN sau khi đã đạt không tăng lịch. Không coi xem video/lưu cursor là mastery. Nguồn: [schedule service](../../backend/src/services/learning-schedule.service.ts), [sentence contract](SENTENCE_REVIEW.md). Các mô tả cũ “mọi lượt đúng đều +3 ngày” hoặc “tự đánh giá lại luôn đặt lịch mới” đã superseded; REMEMBERED chưa đến hạn gửi lại là idempotent, từ đến hạn cần quiz theo gate hiện hữu.

## Home và Ôn hôm nay (N1/N4/N7)

Home giữ `sentenceReview:null` là **chưa biết**, không đổi thành0. Khi tổng due đã biết lớn hơn0, mode là `due`; khi không có due đã biết nhưng progress degraded hoặc số câu chưa biết, mode là `unknown`, không hiện đã ôn xong. Home phát core payload trước khi đợi enrichment cursor/insights bổ sung. Hai hook progress và queue vẫn khởi tạo độc lập; không tuyên bố đã loại bỏ mọi overlap aggregate câu cùng user. Nguồn: [Home model](../../apps/website/lib/learning-today.ts), [Home hooks](../../apps/website/app/%28app%29/app/page.tsx).

`GET /api/v1/learning/review/queue` không nhận filter. Trả `items` có `type:WORD|SENTENCE`, counts `{words,sentences,total,reviewedToday,remaining}`, `dailyLimit,timeZone,date,estimatedMinutes,degraded,message`; số chưa biết là null. Word selection chỉ lấy từ PUBLISHED, topic ACTIVE đã enrollment; ưu tiên từ hay sai (ít nhất3 sự kiện PRACTICE/QUIZ_REVIEWED score0), sau đó hạn ôn. Đầu vào nội bộ tối đa200 từ và200 câu, danh sách gộp cắt theo ngân sách còn lại; tổng due có thể lớn hơn items.

Mục tiêu mặc định **5 từ mới / 10 lượt ôn**, chỉnh từ mới1–100 và ôn1–200. Ngân sách Ôn hôm nay lấy `learningGoals.reviewWords` (mặc định10, clamp1–200). `reviewedToday` là số entryId khác nhau trong quiz COMPLETED loại VIDEO_CHOICE/VIDEO_RECALL cộng số unitId khác nhau trong SentenceExercise mode REVIEW đã answer hôm nay, gồm cả sai. Quiz nháp/camera không thuộc phép đếm này. Ngày theo `studyReminder.timezone`, fallback `Asia/Ho_Chi_Minh`, từ nửa đêm địa phương tới giờ server, loại hoạt động tương lai. `remaining=max(0,dailyLimit-reviewedToday)`; giới hạn áp dụng chung từ/câu, không cấp riêng10 cho mỗi loại. Mục tiêu từ mới là mục tiêu theo dõi, không phải hard cap cấm học thêm.

`POST /api/v1/learning/review/start` nhận chính xác `{format:"VIDEO_CHOICE"|"RECALL",minutes:5|10|15}`; tạo quiz **chỉ chứa từ**, tối đa `min(20,minutes*2,remaining,số từ khả dụng)`, không tạo mixed receipt. Hết từ/ngân sách trả409 `EMPTY_REVIEW`. Quiz scope TODAY kiểm lại budget khi nộp: trùng từ đã ôn/ngày hoặc vượt budget trả409 `REVIEW_DAILY_LIMIT`; client tải lại queue thay vì replay mù.

Web `/app/tu-dien/on-tap/hom-nay` nối bước từ → câu qua `source=today`, tải queue mới sau hoàn tất. Planner chia wordStep trước, sentenceStep dùng phần còn lại (tối đa30); số dự kiến khi mở câu trực tiếp từ Today cũng lấy min(30,remaining,pool). Đây là số phân bổ của planner, không phải số receipt server đặt chỗ. Màn câu vẫn tải batch review-due mặc định30 và kiểm remaining từ queue để dừng khi đã đạt mục tiêu; sentence start/answer hiện **không có hard daily-cap validator** tương đương TODAY quiz. Không mô tả đây là một giao dịch mixed quiz hoặc cap bắt buộc cho mọi đường học câu. Nguồn: [queue service](../../backend/src/services/learning-review-queue.service.ts), [quiz service](../../backend/src/services/review-quiz.service.ts), [web planner](../../apps/website/lib/learning-review-queue.ts), [màn câu](../../apps/website/app/%28app%29/app/tu-dien/chu-de/%5Bid%5D/cau/sentence-unit-screen.tsx).

Queue GET60/phút/user và start15/phút/user có bộ đếm riêng theo tiến trình; JSON429 + Retry-After. Queue lỗi một phần vẫn200 `degraded:true`, giữ phần dùng được và null phần chưa biết. Start lỗi chọn queue trả503 `REVIEW_QUEUE_UNAVAILABLE`; các phase DB có budget1500ms, không phải deadline HTTP tổng1500ms. Mongo lỗi tạm thời được map503 `DATABASE_UNAVAILABLE`, Retry-After1; duplicate vẫn409 kể cả thiếu keyPattern. Chi tiết/giới hạn phép đo: [N7](REVIEW_QUEUE_BUDGETS.md).

## Video, tải bài và hiển thị (N5/N10/INTRO1)

`SignVideo` báo lỗi phát/tải và có nút “Thử tải lại”; gọi load/play lại đúng video hiện tại, giữ phân loại lỗi media khi play bị từ chối, bỏ kết quả retry cũ sau đổi nguồn. Retry thành công trả focus về video, thất bại về nút retry; không đổi đáp án/điểm hoặc tự coi bài đã đạt. Nguồn: [SignVideo](../../apps/website/components/ui/sign-video.tsx).

Trang chủ đề tách `TopicStudy` và `WordPreview` bằng Next dynamic import `ssr:false`; study có loading status. Đây là seam tải JS, không đổi page20/gate/cursor và không tự chứng minh mức giảm15% hay hiệu năng thiết bị. Nguồn: [topic page](../../apps/website/app/%28app%29/app/tu-dien/chu-de/%5Bid%5D/page.tsx).

Brand intro chỉ `/` và `/dang-nhap`, mỗi scope một lần trong sessionStorage; giảm chuyển động hoặc storage không dùng được thì bỏ intro. Escape/cài đặt giảm chuyển động kết thúc intro. Popover hiển thị hỗ trợ theme light/dark/auto, cỡ chữ16/18, contrast standard/high, motion auto/reduce; default auto/16/standard/auto, lưu preference trình duyệt. Đây không phải màn cấu hình provider hay đổi auth. Nguồn: [intro session](../../apps/website/lib/intro-session.ts), [display preferences](../../apps/website/lib/display-prefs.ts), [popover](../../apps/website/components/ui/display-settings.tsx).

## Ops, dữ liệu và editorial

- [Backup watchdog N8](BACKUP_WATCHDOG.md): checker local độc lập, quá26h là stale, lỗi auth/provider là unknown; fixture sink có dedupe/recovery. Chưa bật scheduler/collector hay xác nhận gửi cảnh báo thật; không gọi app mail/DB và không ping Render24/7. [Backup/restore](DB_BACKUP.md) vẫn cần owner kích hoạt và drill.
- [Export v2 N9](USER_DATA_EXPORT.md): `GET /api/v1/users/data/export`, giữ JSON envelope/keys cũ, thêm version2 và sentenceProgress/sentenceExercises theo allowlist; không secret/answer keys. Cursor batch10, backpressure, DB budget5s, tổng60s; trước stream lỗi503, sau khi đã gửi byte phải ngắt transport và client từ chối JSON thiếu. Best-effort, không atomic snapshot; client vẫn buffer JSON (web65s, Flutter30s).
- Runtime lock dùng Mongoose9.13.3, Zod4.6.7, MongoDB driver7.9.1. Không lấy typecheck chạy bằng shared dependencies Mongoose8/Zod3 làm bằng chứng source đúng/sai. Nguồn: [backend package](../../backend/package.json), [lock](../../backend/package-lock.json). Snapshot docs không chạy lại suite backend.
- [Editorial review](CONTENT_REVIEW_API.md): provenance/mediaRights/version/checklist và conflict409 đã có; bulk approval là **owner-run script** có dry-run/apply guard, không phải HTTP bulk endpoint hay bằng chứng chuyên gia đã duyệt toàn kho. Publication quality gate/grandfather policy vẫn chờ owner, không tự unpublish.

## Các hướng dẫn đã superseded và trạng thái sản phẩm

- **Guest trial đã ngừng cấp**: các route grant/status/start/discard trả404; convert-guest cho legacy và alias AI ticket tài khoản thường vẫn còn. Không hứa đã purge mọi guest. [Policy lịch sử](GUEST_TRIAL_POLICY_20261024.md) và các nhắc guest trong tài liệu cũ đã được thay thế bởi [runbook ngừng guest](OPERATIONS_RUNBOOK.md#ngừng-cấp-tài-khoản-khách).
- **Facebook setup cũ được superseded cho hướng dẫn vận hành** bởi [Google OAuth hiện hành](OPERATIONS_RUNBOOK.md#google-oauth-testing--production). Tuy nhiên SHA này **vẫn có** provider `facebook`, route OAuth generic, availability boolean và UI nút theo availability; không thể ghi “Facebook endpoint đã gỡ” hay “chỉ Google” theo code. Việc retire Facebook hoàn toàn cần task source riêng; [OAuth setup lịch sử](OAUTH_SETUP.md) giữ để đối chiếu, không phải lệnh bật provider. Nguồn: [OAuth config](../../backend/src/config/oauth.ts), [auth routes](../../backend/src/routes/auth.routes.ts), [auth shell](../../apps/website/components/auth-shell.tsx).
- **SMTP guide cũ là lịch sử vận hành**, xem [none → brevo](OPERATIONS_RUNBOOK.md#bật-mail-none--brevo). Blueprint [render.prod.yaml](../../render.prod.yaml) giữ `MAIL_PROVIDER=none`, không chứng minh mail đã bật. Backend vẫn hỗ trợ none/smtp/brevo, env fallback smtp; none trả503 chung khi yêu cầu reset. Có provider hợp lệ nhưng delivery fail vẫn200 chung và xóa token lỗi; 200 không chứng minh thư tới inbox. Resend trong kế hoạch là đề xuất, chưa có adapter ở SHA. Không tự đổi DNS/provider. [SMTP cũ](SMTP_PASSWORD_RESET.md).
- **VI-first/noindex giữ nguyên**: root HTML `lang=vi`, metadata `vi_VN`; private app luôn noindex/nofollow. Public chỉ index khi `WEBSITE_INDEXABLE === "true"`, mặc định robots disallow `/`; không bật SEO chỉ vì đã có intro/editorial workflow. Nguồn: [metadata](../../apps/website/lib/site-metadata.ts), [private layout](../../apps/website/app/%28app%29/layout.tsx), [root layout](../../apps/website/app/layout.tsx).

## Cập nhật FBX — 2026-12-10

Sau snapshot lịch sử ở trên, FBX gỡ provider/Graph API/env/nút Facebook trên web và Flutter; start/callback Facebook trả 404, discovery chỉ còn `google`. Các trường `FACEBOOK`/`facebookProvider` legacy được giữ để không mất dữ liệu. Tài khoản chỉ dùng Facebook nhận hướng dẫn hỗ trợ xác minh quyền sở hữu; xem [hợp đồng hiện hành](OAUTH_SETUP.md#facebook-retirement-and-legacy-accounts-2026-12-10). Không suy ra đã deploy hoặc đã nghiệm thu provider thật từ cập nhật source này.
