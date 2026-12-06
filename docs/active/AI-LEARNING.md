# AI hỗ trợ học tập (V140)

> Ghi chú lịch sử V140. Tutor/provider/quota đã được Z1 thay thế; xem [hành vi và env hiện tại](Z1-LEARNING.md), gồm addendum hội thoại và sửa câu hỏi không dấu C8. Phần mô tả auth, nhãn nguồn và coach dựa trên số đo bên dưới vẫn là bối cảnh lịch sử.

Hai endpoint POST yêu cầu đăng nhập và phiên dùng thử còn hiệu lực:
- `/api/v1/learning/support/coach`: `{word, reasons, bestScore?, speedRatio?, phase?, hand?}`. Tối đa 12 reason enum; score 0..1, speedRatio là thời lượng lượt/thời lượng mẫu (0.05..20), phase start/middle/end, hand left/right/both. Không chấp nhận trường khác, video, ảnh hay landmarks.
- `/api/v1/learning/support/entries/:id/tutor`: `{suggested: difference|example|memory|usage}` hoặc `{question}` (1..200 ký tự). Chỉ đọc entry PUBLISHED và category ACTIVE, tối đa 3 từ cùng chủ đề. Response `{success:true,data:{text,source:'ai'|'rules'}}`; lỗi input 400, thiếu auth 401, không có entry/topic 404, burst limit 429.

AI chỉ chọn/ghép nguyên văn câu từ các lời khuyên dựa trên số đo hoặc câu từ definition/usageExample đã kiểm tra an toàn. Không tạo mô tả hình tay/chuyển động mới; thiếu dữ liệu trả “Mình chưa có thông tin về phần này, bạn hãy xem video mẫu”. Điểm và đạt/trượt vẫn do hệ thống camera quyết định. Phía UI hiện gửi word, reasons và bestScore, không tự suy đoán phase/hand/speed khi kết quả hiện tại chưa cung cấp chúng.

Cấu hình lại provider sẵn có: `SIGNVOICE_LM_STUDIO_URL` (tùy chọn `SIGNVOICE_LM_STUDIO_MODEL`, `SIGNVOICE_LM_STUDIO_API_KEY`) hoặc `SIGNVOICE_CF_ACCOUNT_ID` + `SIGNVOICE_CF_API_TOKEN` (tùy chọn `SIGNVOICE_CF_MODEL`). Nhắc vận hành: **set 3 Render env vars** `SIGNVOICE_CF_ACCOUNT_ID`, `SIGNVOICE_CF_API_TOKEN`, `SIGNVOICE_CF_MODEL`; không lưu token vào source/log. Không cần AI config để dùng câu gợi ý có sẵn.

Ngân sách sinh văn bản chung coach/tutor: 20 lần/người/ngày UTC, 200 lần/giờ toàn tiến trình; cache được kiểm tra trước ngân sách. Burst: 30 request/phút/người và 120 request/phút toàn tiến trình. Câu coach cache 1 giờ; câu hỏi gợi ý cache 7 ngày theo fingerprint dữ liệu từ điển và câu hỏi; không lưu câu hỏi tự do, không cache provider failure. Cache tối đa 512 đáp án và tối đa 10.000 bộ đếm người/ngày. Giới hạn/cache hiện nằm trong tiến trình; dùng shared store trước khi chạy nhiều replica.

Provider dùng tối đa 220 token/response và chung deadline 6 giây cho cả chuỗi provider; chế độ strict không sửa markup thành output được chấp nhận. Hết quota, thiếu provider, provider lỗi, output sai hoặc quá 6 giây: trả fallback theo cùng dữ liệu. Hỏi tự do chưa bật AI: “Tính năng hỏi tự do chưa bật”. Câu hỏi ngoài chủ đề/injection bị chặn trước gọi provider. Không log câu hỏi; chỉ gửi dictionary context và câu hỏi đã giới hạn cho provider, không gửi user id. Output tối đa 2 câu coach / 3 câu tutor, mỗi câu 180 ký tự, có dấu tiếng Việt, không markup/link, chẩn đoán/pháp lý, chứng nhận hoặc prompt leakage.

Web và Flutter: khối Lời khuyên có nhãn nguồn, loading riêng không khóa Thử lại; tutor có 4 gợi ý, ô hỏi 200 ký tự, đóng được, aria-live/liveRegion và nút tối thiểu 44/48 px. HTTP lỗi có fallback UI. Không thay đổi rewards, scoring math, auth hay schema.
