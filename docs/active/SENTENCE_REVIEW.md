# Ôn tập câu theo lịch giãn cách

## W2 — mục tiêu mềm và hoạt động ôn câu (10/12/2026)

Quyết định chủ dự án: câu không có hard cap theo ngày. Mục tiêu ôn mặc định 10 là gợi ý chung từ/câu; planner có thể phân bổ phần còn lại, nhưng đạt mục tiêu không khóa câu tiếp theo hoặc đợt tiếp theo. Batch câu vẫn tối đa 30 trên hai client; start/answer và limiter giữ nguyên. Phần ghi chú N4 bên dưới về UI dừng ở remaining0 đã được thay thế bởi W2.

- Một lượt mục tiêu = một entryId từ trong quiz COMPLETED có result.source sign-ai-camera/video-choice/video-recall hoặc một unitId câu REVIEW đã được máy chủ chấm trong ngày địa phương. Đúng và sai đều tính; cùng câu, kể cả version/type khác, chỉ tính một lần/ngày. Không tính LEARN, xem video, camera tự báo cáo, phiên nháp, submission bị từ chối hoặc hoạt động tương lai. Timezone lấy settings, fallback Asia/Ho_Chi_Minh; đổi timezone tính lại từ timestamp gốc.
- Queue dùng cùng nguồn quiz từ như retention/insights, nên quiz camera lịch sử hợp lệ cũng giảm remaining và ngân sách quiz từ TODAY hiện hữu. Không thêm cap riêng cho camera hoặc validator daily-cap cho câu; owner/reviewer cần kiểm tra thay đổi phép đếm này khi tích hợp.
- REVIEW answer ghi event bền vững `LearningEvent.kind=SENTENCE_REVIEWED`, `entryId:null`, `unitId`, `contentVersion`, `score:0|10`, topicId/topicName và createdAt máy chủ, trong cùng userTransaction với progress/receipt. Replay, kể cả hai thiết bị nộp đồng thời, không ghi lần hai. Không thay WordProgress hay SRS từ thành phần. Không thêm index/migration/backfill.
- Today, insights và retention.today.reviewed cùng cộng câu; chuỗi động lực và ngày active của admin cũng tính câu. Mục tiêu `newWords` và weekly unit `words` vẫn chỉ tính từ. Weekly `minutes` gộp phút UTC có hoạt động từ/câu, không cộng hai lần cùng phút. Learning assistant dùng cùng định nghĩa phút; dữ liệu từ và gợi ý mastery vẫn chỉ là từ.
- **Rewards và voucher vẫn chỉ dựa trên từ.** Reward history, rewardStreaks và learningGoalMetrics loại câu; voucher vẫn cần bằng chứng từ được server chấm. Chuỗi động lực hiển thị có thể dài hơn chuỗi đủ điều kiện nhận thưởng; hai client giải thích điều này trong Chi tiết mục tiêu tuần.
- Event chỉ có từ lúc W2 được triển khai; không dựng lịch sử bền vững từ receipts TTL 7 ngày. Queue giữ receipt fallback cho lượt câu đã trả lời trước W2 trong ngày chuyển đổi, union với event rồi dedupe unitId, nên không mất ngân sách ngày khi receipt hết hạn. Trên ngày chuyển đổi có thể có queue count cũ lớn hơn insights/retention; không backfill hay hứa khôi phục lịch sử cũ.
- Lịch sử từ và chi tiết từ theo ngày không liệt kê event câu như một “từ đã gỡ”. Chart/tổng mục tiêu ghi từ/câu và giải thích chi tiết chỉ liệt kê từ. Export learningHistory giữ unitId/contentVersion để người dùng nhận biết câu, không thêm answer key. ALL reset/purge/xóa tài khoản xóa event; admin TOPIC reset chỉ xóa dữ liệu từ như hợp đồng cũ, giữ sentence progress lẫn sentence events; backup/restore giữ nguyên event/version/owner.

### Audit mọi reader LearningEvent

| Reader | Quyết định W2 / kiểm chứng |
| --- | --- |
| retention, insights/today, review queue | Include câu như trên; `w2-sentence-goals.test.ts` kiểm đúng/sai/replay/expiry/version/owner/ngày. |
| reward-history, rewards/voucher | Exclude theo kind và entryId hiện hữu; test reward history/goal metrics/voucher stock không đổi trong W2. |
| learning-history, learningDayWords | Exclude câu; W2 kiểm không trả null-entry như từ. |
| admin-learning overview/list/detail | Include active/lastActive và chuỗi động lực, giữ số từ/camera; W2 reader matrix. |
| admin-learning-v2 hard words/funnel/export | Word-only qua entryId/kind/WordProgress; W2 hard-word assertion, full admin suites. |
| dashboard-stats | Include active learner, exclude camera count/mastery; W2 reader matrix. |
| learning-assistant | Include phút câu/last activity, exclude word count/mastery; W2 reader matrix. |
| learning-mistakes, content-review-queue | Word-only qua kind PRACTICE/entry join; W2 reader matrix. |
| practice-session, learning-practice, camera-practice, learning-attempt-guards, queue stubborn-word lookup | Exclude câu bằng kind và entryId của từ; W2 guard/practice tests và suites hiện hữu. Không dùng score câu làm receipt camera hay promotion. |
| user-export | Include với metadata/version, owner-only; W2 export test. |
| user-data, account-deletion-request, guest purge, reset-user-learning script | Delete all owned events bằng userId/collection, không phân kind; W2 clearOwnedData với cả reset/account-delete mode, admin reset/restore và sentence-cleanup suites. |
| guest-cleanup-report | Include document count, không lộ nội dung; fixture câu null-entry trong `guest-cleanup-operator.test.ts`. |
| admin-learning-manage | ALL include, TOPIC exclude để đồng bộ với tiến độ câu được giữ; W2 test reset/restore/owner. |
| learning routes, review-quiz, practice/camera writers | Chỉ ghi kind của chúng; không nhận kind/unitId câu từ client. Full route suites và W2 xác nhận không đổi mastery từ. |
| repair-indexes, create-prod-indexes, backup scripts | Quản lý index/collection, không đọc/phân loại event; W2 không thêm index, backup collection hiện hữu bao gồm event. |

> **Cập nhật N4/N13 — 10/12/2026.** [Home/Ôn hôm nay hiện hành](CONTRACT_SNAPSHOT_20261210.md#home-và-ôn-hôm-nay-n1n4n7) supersedes câu “chưa có luồng từ/câu” trong ghi chú client bên dưới. Today nối hai bước, không tạo mixed server receipt; planner chia chung ngân sách review mặc định10 (1–200) với từ, batch câu tối đa30. Màn câu vẫn gọi due default30 và dùng queue để dừng ở remaining0; server sentence start/answer không có hard daily-cap validator. Guest trial đã retire cho cấp mới, các guard legacy còn giữ; xem [runbook](OPERATIONS_RUNBOOK.md#ngừng-cấp-tài-khoản-khách). SRS/API câu bên dưới vẫn dùng tại SHA dbea8731.

Câu dùng SentenceProgress và SentenceExercise hiện có; không đưa unitId vào WordProgress hay tạo hệ thống lịch thứ hai. Dùng learning-schedule.service.ts với bậc ngày [1,3,7,14,30], lần đầu nhớ ở bậc 1 (+3 ngày).

- Đúng một submission đầu tiên của lượt LEARN: firstTryCorrect > 0 xác nhận đã đạt; stage REMEMBERED, reviewStep=1 và nextReviewAt. Chỉ xem video hoặc trả lời sai khi chưa từng đạt không đưa câu vào hàng ôn.
- LEARN sau khi đã đạt vẫn cập nhật kết quả/counters, giữ nguyên lịch; không tăng bậc bằng luyện lại trước hạn. REVIEW chỉ được bắt đầu khi câu đã đạt và đến hạn theo giờ server.
- REVIEW đúng: tăng một bậc, tối đa 4; sai: giảm hai bậc, tối thiểu 0, stage REVIEW và nextReviewAt=null để tiếp tục cần ôn như từ. Đúng sau sai khôi phục từ bậc hiện tại (4 → 2 → 3), không về bậc đầu.
- firstTryCorrect lịch sử là dấu mốc đạt, không dùng boolean kết quả mới nhất. Bản ghi cũ đã có success được nhận diện mà không migration/backfill. ContentVersion mới vẫn phải học lại, không dùng lịch của version cũ.

## API bổ sung

`GET /api/v1/learning/sentences/review-due?limit=30&topicId=<ObjectId>`: auth + active-trial + no-store; limit 1–100, topicId tùy chọn, query strict. Trả `{units, summary:{due}, limit}`. Count trước limit; units theo nextReviewAt rồi progress _id. DTO unit giống danh sách câu hiện có: title trung tính, metadata nguồn, unlock, availableExerciseTypes, tiến độ, video; không nghĩa/gloss/answer key. Chỉ PUBLISHED theo policy C2-b hiện hành, đúng version, topic ACTIVE và đủ mọi từ thành phần PUBLISHED. Không thêm điều kiện enrollment hoặc thay ngưỡng mở lần đầu.

`GET /learning/progress`: thêm `summary.sentenceReview`, độc lập pagination/enrollment của từ, dùng cùng truy vấn due. Summary câu từng chủ đề thêm `due`; progress từng unit thêm stage (suy ra REVIEW khi đến hạn) và reviewStep. Các trường cũ giữ nguyên.

`POST /learning/sentences/:id/exercises`: thêm `mode: LEARN | REVIEW`, mặc định LEARN. REVIEW chưa đến hạn trả 409 SENTENCE_NOT_DUE. Pending receipt/options vẫn dùng chung giữa hai mode để không lộ đáp án bằng giao nhiều tập distractor; chuyển mode hoặc resume sau thay đổi tiến độ giữ nguyên options. Receipt REVIEW lưu progressAttempts; submission cũ không thể tăng lịch sau khi tiến độ đã đổi. Start/resume kiểm lại due và cập nhật revision, answer kiểm owner/version/publication/unlock/expiry/revision trong userTransaction. Retry giống payload trả receipt cũ, không cập nhật lịch lần nữa.

Due GET dùng chung giới hạn 30 request/phút/user với start/answer. Các quy tắc lựa chọn đáp án, approved ordering, expiry 30 phút và TTL 7 ngày giữ nguyên. Xóa/reset/guest cleanup tiếp tục xóa toàn bộ SentenceProgress/SentenceExercise gồm các trường mới; không cần hook collection khác hoặc index mới. Truy vấn bắt đầu bằng userId, dùng prefix của index progress hiện có; chưa benchmark tải lớn.

## Client

### Sổ lỗi câu (W3)

`GET /api/v1/learning/mistakes/sentences?page=1&pageSize=20` bổ sung phần **Lỗi câu · 7 ngày** trên web/Flutter, giữ nguyên sổ từ 90 ngày. Đây là projection chỉ đọc của receipts server-graded chưa purge: không thêm history/schema và không nhận camera self-report. Nhóm unit/version, khắc phục khi mọi dạng bài từng sai trong cửa sổ có đáp án cuối đúng. Counts luyện tập loại mục unavailable; pagination vẫn gồm các mục này. Reset/export tiếp tục dùng cleanup/export SentenceExercise hiện có, không có kho dữ liệu phụ.

Version cũ, archived/ngừng xuất bản, thiếu từ thành phần hay progress đã reset hiện “Không còn khả dụng” và lý do, không nút luyện. Câu khả dụng đúng version hiển thị nghĩa tiếng Việt (tối đa2 dòng), tên chủ đề và các dạng từng sai (Hiểu nghĩa / Sắp xếp), phiên bản là thông tin phụ. Lookup theo batch trong cùng aggregation1500ms, không đọc N+1. Mục không khả dụng giữ nhãn trung tính; receipts không lưu bản text cũ nên không lấy nghĩa version mới gắn cho version cũ, cũng không trả nội dung đã rút. Không trả gloss/đáp án exercise/options. Luyện lại dùng LEARN hiện có, không cần đợi lịch due và không cấp thưởng từ projection. Web deep link `.../cau?unit=<id>&version=<n>`; Flutter truyền initialUnitId/initialContentVersion. Hai client kiểm đúng unit/version trước chọn bài và khi nhận exercise, không fallback sang câu khác khi stale. Cửa sổ hiển thị không phải lịch sử đầy đủ: TTL7 ngày tính từ receipt có thể làm dữ liệu biến mất trước answeredAt+7 ngày.

Web: thẻ ôn trang chủ đọc sentenceReview, link `/app/tu-dien/on-tap/cau`; thẻ câu chủ đề có badge `N câu cần ôn` dẫn `.../cau?review=1`. Tách component sentence-unit-screen.tsx để hai route tái sử dụng. Flutter: learning hub tab tiến độ có nút ôn câu; thẻ câu chủ đề dẫn chế độ review khi có due; route `/learn/sentence-review` hoặc `/learn/topic/:id?sentences=1&review=1` dùng SentenceUnitScreen. Nhãn và lỗi bằng tiếng Việt.

Mỗi phiên lấy tối đa 30 câu; giữ batch và feedback sau chấm, lưu feedback câu đã ôn trong phiên để không tự khởi tạo lại khi chọn về câu cũ. Nút làm lại sau câu review đúng bị vô hiệu hóa; sai có thể tạo lượt mới. Kết thúc chọn học lại sẽ tải batch due tiếp theo, kể cả câu còn sai. Làm mới và xung đột tiến độ tải danh sách authoritative mới. Tổng due có thể lớn hơn batch; chưa thêm cursor hoặc quiz trộn câu/từ ngoài yêu cầu tối thiểu.

Không gọi AI, thêm package, chạm dữ liệu thật hoặc thay auth/media publication policy. Review độc lập và chủ dự án duyệt thay đổi dữ liệu vẫn do Lead thực hiện.
