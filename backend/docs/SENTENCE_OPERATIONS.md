# Bài câu — hợp đồng và index sau V26 Round 1

Giữ nguyên tất cả field, URL, status HTTP và mã lỗi trong sentence API hiện tại; client web `apps/website/lib/sentence-api.ts` và Flutter không cần đổi decoder.

Round-2-fix F6: server luôn trả signGloss không rỗng ở feedback đầu tiên, fallback `Chưa có mô tả ký hiệu.` nếu annotation rỗng/null/whitespace; replay vẫn có thể bỏ field tùy chọn như cũ. Hai decoder được bổ sung khả năng đọc gloss rỗng/null của server cũ và chuẩn hóa thành absent/null, nhưng vẫn từ chối số/object/array và không đổi validation bool/media/answer. Không đổi tên field hay mã lỗi hiện có.

- POST exercises vẫn trả HTTP 201 và `{exerciseId,unitId,contentVersion,type,videoUrl,options,expiresAt}`. Cùng user/unit/version/type đang có bài chưa nộp, chưa hết hạn thì trả lại đúng receipt, UUID, thứ tự và tập options cũ. Nộp xong hoặc hết 30 phút mới tạo receipt mới. Không thêm cờ buộc client xử lý.
- ARRANGE_SIGNS chỉ hỗ trợ constituentEntryIds duy nhất. Chuỗi có lặp ký hiệu không được quảng bá; gọi trực tiếp trả mã cũ `409 ORDER_NOT_APPROVED`. Unlock vẫn đếm tập từ duy nhất, không đếm số lần xuất hiện.
- firstTryCorrect là lịch sử tích lũy; meaningCorrect/orderCorrect là kết quả gần nhất. Lịch sử quyết định lần đầu nhớ: bước 4 → sai → đúng đi 4 → 2 → 3, không trở về 1 vì cờ kết quả vừa bị sai.
- Quyết định enrollment: bài câu cố ý không yêu cầu TopicEnrollment. Tiến độ từ có thể tích lũy từ các chủ đề trước; đủ từ vẫn mở được câu khi chưa enroll, và giữ bài đã mở sau khi rời topic. Đây là ngoại lệ so với word practice, không thay đổi quyền sở hữu, trial hoặc yêu cầu nội dung published/approved. Không thêm NOT_ENROLLED vào lockReason/mã lỗi, giữ tương thích decoder cũ.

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
