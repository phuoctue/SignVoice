# Bài câu — hợp đồng và index sau V26 Round 1

Giữ nguyên field, URL, status HTTP và mã lỗi cũ của sentence API. C2-b bổ sung metadata review/nguồn và nhãn ở web/Flutter theo quyết định mới bên dưới; payload cũ vẫn được decoder hỗ trợ.

Round-2-fix F6: server luôn trả signGloss không rỗng ở feedback đầu tiên, fallback `Chưa có mô tả ký hiệu.` nếu annotation rỗng/null/whitespace; replay vẫn có thể bỏ field tùy chọn như cũ. Hai decoder được bổ sung khả năng đọc gloss rỗng/null của server cũ và chuẩn hóa thành absent/null, nhưng vẫn từ chối số/object/array và không đổi validation bool/media/answer. Không đổi tên field hay mã lỗi hiện có.

- POST exercises vẫn trả HTTP 201 và `{exerciseId,unitId,contentVersion,type,videoUrl,options,expiresAt}`. Cùng user/unit/version/type đang có bài chưa nộp, chưa hết hạn thì trả lại đúng receipt, UUID, thứ tự và tập options cũ. Nộp xong hoặc hết 30 phút mới tạo receipt mới. Không thêm cờ buộc client xử lý.
- ARRANGE_SIGNS chỉ hỗ trợ constituentEntryIds duy nhất. Chuỗi có lặp ký hiệu không được quảng bá; gọi trực tiếp trả mã cũ `409 ORDER_NOT_APPROVED`. Unlock vẫn đếm tập từ duy nhất, không đếm số lần xuất hiện.
- firstTryCorrect là lịch sử tích lũy; meaningCorrect/orderCorrect là kết quả gần nhất. Lịch sử quyết định lần đầu nhớ: bước 4 → sai → đúng đi 4 → 2 → 3, không trở về 1 vì cờ kết quả vừa bị sai.
- Quyết định enrollment: bài câu cố ý không yêu cầu TopicEnrollment. Tiến độ từ có thể tích lũy từ các chủ đề trước; đủ từ vẫn mở được câu khi chưa enroll, và giữ bài đã mở sau khi rời topic. Đây là ngoại lệ so với word practice, không thay đổi quyền sở hữu, trial hoặc yêu cầu nội dung published theo chính sách hiển thị bên dưới. Không thêm NOT_ENROLLED vào lockReason/mã lỗi, giữ tương thích decoder cũ.

## Chính sách C2-b — quyết định mới của chủ dự án (2026-12-01)

Thay chính sách hiển thị cũ OWNER_APPROVED + MIT bằng: `status=PUBLISHED`, `reviewStatus` trong OWNER_APPROVED/NEEDS_EXPERT_REVIEW, `license` trong MIT/THIRD_PARTY_UNCLEARED/OWNER_RECORDED và videoUrl là chuỗi không trắng. DRAFT_NO_MEDIA, ARCHIVED, thiếu/null/rỗng/whitespace media và policy ngoài tập trên không vào danh sách, summary, distractor, unlock hoặc bài tập. Không đổi luật 80%, yêu cầu approval riêng cho ARRANGE_SIGNS, auth/trial, receipt hoặc chấm bài.

Mỗi unit trả thêm `reviewStatus`, `source`, `attribution` (kể cả khi khóa; source/attribution có thể rỗng), giữ nguyên field cũ. Nguồn là metadata ghi nhận kênh/tác giả và URL gốc nếu có; không phải lời xác nhận chuyên gia hoặc xác nhận quyền sử dụng. UI web/Flutter hiển thị **Nghĩa tham khảo, đang chờ biên tập** khi NEEDS_EXPERT_REVIEW và dòng **Nguồn:** ở chân nội dung. Decoder cũ không có các field mới vẫn được hỗ trợ; trường meaning/gloss/answer keys và media khóa vẫn không được đưa vào DTO trước submission/unlock tương ứng.

`GET /sign-media/<mediaId>.mp4` chấp nhận reference từ SentenceUnit theo cùng policy, khớp chính xác mediaId 64 hex và suffix videoUrl tương ứng. Không cấp quyền qua sentence cho JPG, MP4 có hậu tố -1..-5, mediaId khác URL hoặc unit chưa publish. Draft/archived/unpublished/unknown không cấp quyền phục vụ file, kể cả GET có Range, HEAD hoặc conditional request.

Quyết định C2c của chủ dự án: video câu PUBLISHED được công bố công khai như media từ điển, cho phép tải 200/206 không cần đăng nhập, kể cả học viên đang WORDS_REQUIRED. Ngưỡng 80% là ranh giới sư phạm cho bài tập/tiến độ, không phải kiểm soát truy cập MP4; video không chứa đáp án quiz và chủ dự án đã quyết định công bố nội dung. Việc giấu videoUrl trong DTO khóa không có nghĩa URL là riêng tư. Auth/trial/unlock và bảo vệ đáp án của API học câu vẫn áp dụng riêng.

Media được phục vụ qua reference sentence dùng `Cache-Control: public, max-age=300, must-revalidate`, giữ ETag, Last-Modified, conditional 304 và byte Range. Origin kiểm tra publication trước mọi lần trả file/304; sau thu hồi reference cuối cùng, request mới (kể cả validator cũ) trả 404. Cache tuân thủ header được tái dùng tối đa 5 phút trước khi bắt buộc xác thực lại, kể cả khi origin lỗi. Dictionary/template giữ cache hiện tại; nếu file vẫn có reference dictionary PUBLISHED hợp lệ, nó tiếp tục được phục vụ theo chính sách dictionary. Nhiều reference sentence cùng file cũng phải thu hồi hết reference hợp lệ để ngừng phục vụ.

Takedown `content/remove-uncleared-sentences.mjs` xóa unit THIRD_PARTY_UNCLEARED và chuyển file runtime/deploy sang trash theo journal; không chạy script này trong C2c. Mốc tối đa 5 phút áp dụng cho response nhận header mới; cache đã nhận header 24 giờ trước rollout cần purge tại cache/CDN do operator quản lý hoặc chờ TTL cũ hết (không thể rút ngắn từ origin). File đã tải xuống không thể thu hồi bằng cache header.

Code dùng chung cho Render và local; deploy phải có revision này cùng file MP4 ở `.runtime/sign-library-media` theo media-root hiện hữu (pipeline deploy đồng bộ từ `deploy/sign-library-media`). Task C2-b không tự import/copy media, không ghi DB, không deploy hoặc đổi dữ liệu seed. Phần Import portable bên dưới mô tả riêng importer V21 MIT-only, không phải chính sách runtime mới hoặc importer clip V31.

Ví dụ unit khóa (media và đáp án vẫn vắng):

```json
{"id":"750000000000000000000001","topicId":"650000000000000000001001","order":1,"title":"Bài học câu 1","type":"SENTENCE","contentVersion":1,"reviewStatus":"NEEDS_EXPERT_REVIEW","source":"https://example.org/original","attribution":"Kênh mẫu","license":"THIRD_PARTY_UNCLEARED","locked":true,"lockReason":"WORDS_REQUIRED","unlock":{"required":5,"remembered":0,"threshold":4},"availableExerciseTypes":[],"progress":null}
```

## Readiness và provision

Ba collection: sentence_units, sentence_progress, sentence_exercises. Model khai báo index không đồng nghĩa DB đã có index. Server đợi `ensureSentenceIndexes` trước khi tạo app/listener; Local Atlas chỉ kiểm tra, không tự sửa. `/health/ready` kiểm tra lại index, trả mã hiện hữu `503 SERVICE_UNAVAILABLE` nếu thiếu, kể cả Mongo vẫn kết nối. Health không thực hiện DDL.

Verifier so sánh key, unique, sparse, TTL và partial filter với schema, không phụ thuộc tên index. Bắt buộc có index topic/status/order, seedKey sparse unique, progress user/unit/version unique, receipt purgeAt TTL=0, ownership user/unit, và pending receipt user/unit/version/type/answeredAt/expiresAt. TTL là xóa bất đồng bộ; ứng dụng tự kiểm expiresAt trước khi chấm.

Operator dùng cấu hình backend rõ ràng và chạy từ backend:

```powershell
# Chỉ đọc, không tạo collection/index; cấu hình đích đã được chọn bằng env file.
node --import tsx scripts/sentence-indexes.ts
# Chỉ chạy sau review/ủy quyền ghi DDL cho đúng đích:
node --import tsx scripts/sentence-indexes.ts --apply
# Đọc TEST/MAIN bằng driver, không nạp model, không DDL:
node scripts/verify-sentence-targets.cjs --db both --output <report.json>
```

Verifier TEST/MAIN dùng backend/.env.test và .env.production.local theo các helper hiện hữu; không in URI, credentials hoặc host. Atlas metadata cần filter name dạng regex; dạng `$in` đã trả `8000 AtlasError: can't get regex from filter doc not a regex`. NamespaceNotFound/code 26 cho listIndexes của collection chưa tồn tại là kết quả xác minh absence, không phải lỗi xác thực. Không sửa quyền hoặc bật autoIndex/autoCreate toàn cục trên DB thật để né lỗi.

Provision chỉ tạo collection/index còn thiếu, không drop/syncIndexes, không ghi document. Index trùng key nhưng khác unique/TTL/partial filter sẽ gây lỗi cần operator review, không tự bỏ index cũ. Ở lượt sửa này chỉ kiểm tra thật bằng read-only: hai DB đều có đúng 25 H01–H25 OWNER_APPROVED/DRAFT_NO_MEDIA; chỉ có sentence_units với _id và seedKey index. Cần provision được duyệt trước khi đưa revision mới vào phục vụ Atlas. Không chạy `--apply` trên DB thật trong task này.

## Import portable

Canonical entry point đã version trong repo: `backend/scripts/import-sentences.mjs`; pure core và 25 candidate nằm trong scripts/sentences. `node backend/scripts/import-sentences.mjs --help` chạy từ checkout sạch, không cần dữ liệu riêng. npm test dùng candidate versioned và fixture byte tổng hợp tạm; không cần V21 nằm ngoài repo, video thật, recorder hay credentials production.

Integration operator có cấu hình tường minh:

```text
node backend/scripts/import-sentences.mjs --db test --source-root <SignConnect-dir> --output-dir <plan-backup-dir>
node backend/scripts/import-sentences.mjs --db test --source-root <SignConnect-dir> --output-dir <plan-backup-dir> --apply --project-root <project-dir> --recorder-core <sign-recorder/core.mjs>
```

Dry-run là mặc định, apply phải khớp planHash; backup trước insert; không sửa bản seed đã được biên tập sau đó. Media chỉ lấy 16 tên allowlist có hash ledger/MIT, không nhận YouTube. Recorder chỉ được nạp động ở apply media và phải trùng recipe. Wrapper cũ E:/WorkSpace/SignVoice/content/import-sentences.mjs giữ lệnh local cũ nhưng gọi logic canonical; không còn là dependency của test hoặc CI. Index provisioning là bước riêng cần review như trên.
