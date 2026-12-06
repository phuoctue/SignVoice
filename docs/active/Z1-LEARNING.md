# Trợ lý học ký hiệu — Z1 (2026-12-06)

Tài liệu này thay thế hành vi tutor, provider và quota của ghi chú V140 `AI-LEARNING.md`. Hai endpoint support, auth/trial và `no-store` giữ nguyên. Không đổi schema, điểm camera, layout hoặc package.

Tutor diễn đạt tự nhiên từ nghĩa, ví dụ đã lưu, chủ đề, ghi chú và từ liên quan; không còn yêu cầu sao chép nguyên văn. JSON chỉ là dữ liệu, không phải chỉ dẫn. Văn bản AI tối đa ba câu, mỗi câu 180 ký tự, tổng 350 ký tự, tiếng Việt, không URL/markdown, số/điểm, cam kết đạt/thành thạo hoặc mô tả hình tay/chuyển động. Bộ lọc dựa trên từ vựng và liên hệ với dữ liệu; không phải chứng minh ngữ nghĩa tuyệt đối. Coach sau camera vẫn chỉ chọn câu từ số đo đã được máy chủ tạo, tối đa hai câu, deadline sáu giây; không thay điểm/đạt/trượt.

“Ký hiệu này”, “từ này”, “nghĩa là gì” (kể cả không dấu) luôn dùng từ đang học. Câu hỏi nêu từ khác tra cùng collection `DictionaryEntry`: chỉ PUBLISHED thuộc category ACTIVE, không phân biệt dấu trong từ/alias, xếp exact → prefix → contains → cụm con, tối đa ba kết quả. Đưa nghĩa/ví dụ/chủ đề/category/usage công khai vào grounding; không lấy mô tả động tác. Mỗi truy vấn Mongo mới có `maxTimeMS:1500`, không thêm index/schema. Lỗi tra cứu không khẳng định từ không tồn tại.

Tìm thấy từ: ưu tiên nghĩa, ví dụ nếu đã lưu và chủ đề chứa từ. Thiếu từ: thông báo chưa có trong từ điển, gợi ý tối đa hai từ cùng chủ đề. Lời chào/cảm ơn/tạm biệt/hỏi danh tính/nhờ giúp: persona “Trợ lý học ký hiệu SignVoice”, mời tiếp tục học, có ba mẫu fallback/intent chọn theo hash. Nếu lời chào cũng khớp từ điển, ưu tiên dữ liệu từ. Ngoài phạm vi/injection: từ chối và chuyển về học ký hiệu trước lookup/provider. Sáu `suggested` là difference/example/memory/usage/related/quick, mỗi intent có hướng dẫn và fallback riêng.

## Env và giới hạn

- `SIGNVOICE_CF_ACCOUNT_ID`: account ID Cloudflare (chữ/số).
- `SIGNVOICE_CF_API_TOKEN`: Workers AI token, chỉ đặt secret env trong Render; không đưa vào source/báo cáo/log.
- `SIGNVOICE_CF_MODEL`: tùy chọn, bỏ trống dùng `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
- `SIGNVOICE_LM_STUDIO_URL`: tùy chọn, Render không dùng thì để trống; bỏ hẳn probe localhost khi trống. Nếu đặt, LM Studio được thử trước, tối đa ba giây, circuit breaker 60 giây. `SIGNVOICE_LM_STUDIO_MODEL` / `SIGNVOICE_LM_STUDIO_API_KEY` vẫn được hỗ trợ.

Tutor có deadline chuỗi provider 12 giây, tối đa 220 output token. Cloudflare thử lại một lần khi 5xx/timeout, mỗi lượt tối đa sáu giây, chia cùng deadline. Tutor không retry 400/401/403/404/429. Caller legacy 450 token giữ retry tương thích 400 bằng cách bỏ optional fields. Khi provider lỗi/chậm vẫn trả rules. Flutter/web hiện đã ánh xạ `source==='ai'` thành “Nguồn: AI”, còn lại “Nguồn: từ điển”; không cần sửa nhãn/layout.

Quota chung coach/tutor: 60 lần/người/ngày UTC, 200 lần/giờ toàn tiến trình; tối đa bốn chuỗi provider đồng thời. Retry có thể tăng số request tính phí. Burst giữ 30 request/phút/người, 120 request/phút/toàn tiến trình. Cache kiểm tra trước quota: coach một giờ, suggested bảy ngày, câu hỏi tự do năm phút theo hash dữ liệu + đúng câu hỏi; key không giữ raw question. Không cache provider failure. Tối đa 512 đáp án/10.000 bộ đếm/ngày. Quota/cache process-local: restart xóa chúng, nhiều replica cần shared store.

## Render Logs

Lọc `learning_ai_attempt`: mỗi attempt một JSON line với provider, model, `httpStatus` hoặc class trong `reason`, `elapsedMs`, `outcome:accepted|rejected`, `reason`, mã lỗi số `errorCode` nếu có. Không prompt, câu hỏi, response text, URL hay token. Ví dụ:

```json
{"event":"learning_ai_attempt","provider":"cloudflare","model":"@cf/meta/llama-3.3-70b-instruct-fp8-fast","httpStatus":200,"elapsedMs":1800,"outcome":"accepted","reason":"ok"}
```

Lỗi: `http_400/401/403/404/429/5xx`, `provider_error` (JSON lỗi dù HTTP 200), `timeout`, `network_error`, `invalid_json`, `invalid_shape`, `truncated`, `format_or_language`, `unsafe_claim`, `sign_description`, `missing_dictionary_facts`, `wrong_lesson_word`, `question_mismatch`, `smalltalk_drift`, `ungrounded_topic`. `learning_support_fallback` báo `quota`, `unconfigured`, `dictionary_unavailable`, `blocked_question`. Cache hit không tạo attempt mới.

## Ước tính neuron

Không phải telemetry: model có giá 26.668 neuron/triệu input token và 204.805 neuron/triệu output token. Giả sử 1.500 input + 220 output → khoảng 85 neuron/lượt; 60 lượt → khoảng 5.104 neuron/ngày/người; retry hai lượt có thể gấp đôi. Mức miễn phí 10.000 neuron/ngày dùng chung account, quota ứng dụng không bảo đảm không vượt mức này. Prompt dài/ba từ tìm thấy tăng input; đo thật ở Cloudflare dashboard. Nguồn đối chiếu 2026-12-06: [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [model](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/).
