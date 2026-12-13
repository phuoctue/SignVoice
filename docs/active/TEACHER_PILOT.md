# Bộ hướng dẫn thử nghiệm giáo viên — Pha 0

Ngày soạn: 2026-12-11. Dành cho 2–3 giáo viên thật nói tiếng Việt, dùng giao diện tiếng Việt tại [website thử nghiệm SignVoice](https://signvoice-test.onrender.com). Chỉ dùng tài khoản và nội dung thử nghiệm; không dùng production, tài khoản cá nhân hay dữ liệu học sinh thật.

Cập nhật P4 ngày 2026-12-13, đối chiếu `dev` tại `bf6e7a56`: **lớp và thành viên đã có code R4C; bài giao, bảng tiến độ và CSV tiến độ chưa triển khai**. Kịch bản, ngày soạn và hai ảnh Pha 0 bên dưới được giữ riêng; không dùng ảnh đó để chứng minh mã lớp hay bản TEST đã sẵn sàng. P4 chỉ đối chiếu source/test, không tổ chức pilot hoặc chạy nghiệm thu Render.

## Mục tiêu và giới hạn

Kiểm tra giáo viên có thể tự chia sẻ một bộ ký hiệu, trình chiếu cho cả lớp, tổ chức lượt đoán với đáp án ẩn và tìm hướng dẫn khi cần. Thu phản hồi về tính dễ dùng, khả năng nhìn rõ trên màn chiếu, chất lượng nội dung và nhu cầu lớp/bài tập trước khi quyết định đầu tư Pha 1.

Theo TEACH-DESIGN §7/§13/§17, Pha 0 gồm nâng trình chiếu: video lớn, lặp và tắt tiếng; chữ lớn, tương phản cao; Trước/Sau, vị trí hiện tại, ẩn/hiện đáp án; mã bộ/QR chia sẻ và trang hướng dẫn giáo viên; có cảnh báo nội dung `NEEDS_EXPERT_REVIEW`. T2 đã kiểm tra hành trình chuẩn bị trên bản build local bằng dữ liệu giả; **chưa xác nhận bản T2 đã được tích hợp lên website test**. QR thuộc T6, chỉ thử khi bản tích hợp thực sự có nút QR. Người điều phối cần đối chiếu nhãn/vị trí nút trên test trước buổi thử.

**Phạm vi pilot Pha 0:** chia sẻ bộ, trình chiếu và đoán trực tiếp; không đo luồng lớp/thành viên dù các luồng đó nay đã có code. Bài giao, bảng tiến độ, lưu “từ khó của lớp” và CSV tiến độ vẫn chưa triển khai; pilot này cũng không nghiệm thu quiz live. Mã/QR trong kịch bản Pha 0 chia sẻ **bộ ký hiệu**, không đăng ký lớp. Luồng mã lớp R4C dùng `/app/lop-cua-toi?code=…` để mở màn xem trước/đồng ý, không phải `?class=<id>` của wireframe cũ. Hoạt động đoán vẫn diễn ra giữa giáo viên và người điều phối, không chấm điểm tự động hoặc ghi camera. Nguồn phần lớp: [backend/src/routes/class.routes.ts](../../backend/src/routes/class.routes.ts), [apps/website/components/student-classes.tsx](../../apps/website/components/student-classes.tsx), [apps/website/e2e/classroom.cjs](../../apps/website/e2e/classroom.cjs).

## Luồng lớp R4C — tách khỏi Pha 0

Phần này hướng dẫn phân biệt tính năng hiện có để chuẩn bị lượt thử lớp riêng; không cộng kết quả vào kịch bản 30–45 phút hay ảnh Pha 0. Trước khi thực hiện, cần chủ dự án chốt người tham gia, buổi thử, SHA TEST và bản TEST có mã lớp hoạt động. Chỉ dùng người lớn đã đồng ý cùng tài khoản/dữ liệu giả; không tự tạo dữ liệu trên TEST trong task tài liệu này.

| Đã có trong code | Cách phân biệt khi thử riêng | Nguồn |
|---|---|---|
| Giáo viên tạo/quản lý lớp, đổi/tắt mã và mời thành viên | Mã/QR **lớp** mở màn đồng ý tham gia; mã/QR **bộ** chỉ chia sẻ nội dung bộ. Cờ hướng dẫn lưu theo tài khoản. | [class.routes.ts](../../backend/src/routes/class.routes.ts), [classroom.cjs](../../apps/website/e2e/classroom.cjs) |
| Người học xem trước, từ chối hoặc đồng ý | Mở QR/nhập mã chỉ xem trước. Người học đọc thông tin chia sẻ, đặt bí danh, xác nhận “Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.” rồi bấm **Đồng ý và tham gia**. Lời mời cũng cần đồng ý; có thể từ chối. `APPROVE` chờ duyệt, `OPEN` vào sau đồng ý. | [student-classes.tsx](../../apps/website/components/student-classes.tsx), [class-policy.ts](../../backend/src/services/class-policy.ts), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts) |
| Người học rời lớp/hủy yêu cầu | **Rời lớp** có hộp xác nhận, rút đồng ý và ngừng hiện thông tin thành viên; dữ liệu học cá nhân vẫn giữ. Ghi riêng lượt xem trước, từ chối, đồng ý và rời, không tính xem QR là vào lớp thành công. | [student-classes.tsx](../../apps/website/components/student-classes.tsx), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts), [classroom.cjs](../../apps/website/e2e/classroom.cjs) |
| Danh sách thành viên và ghi chú riêng của giáo viên | Có tên trong lớp, trạng thái, ngày tham gia và tên/ghi chú riêng của giáo viên; không có email trả từ roster, thời gian hoạt động học, video/điểm camera hay tiến độ cá nhân. Email giáo viên tự nhập để mời không phải email được hệ thống tiết lộ trong roster. | [class-membership.service.ts](../../backend/src/services/class-membership.service.ts) (`memberDto`), [class.routes.ts](../../backend/src/routes/class.routes.ts) |

**Phần chưa triển khai:** không yêu cầu giáo viên giao bài, mở bảng tiến độ, tải CSV tiến độ hay xem từ khó của lớp. Màn đồng ý và `classConsent.shows` hiện có lời văn về tiến độ bài giao, việc tự học cùng mục và CSV cho phạm vi tương lai; UI đồng thời ghi hiện tại chỉ quản lý thành viên. Lời văn đó không chứng minh tính năng đã có. `GET /me/classes/export` xuất dữ liệu chính chủ, không phải CSV tiến độ giáo viên. Xem [CLASSROOM_API — hiện trạng](CLASSROOM_API.md#hiện-trạng-đã-đối-chiếu), [class-policy.ts](../../backend/src/services/class-policy.ts), [messages/vi/classroom.ts](../../apps/website/messages/vi/classroom.ts) và [class.routes.ts](../../backend/src/routes/class.routes.ts).

**Điều kiện trước lượt thử mã lớp:** backend cần `CLASS_JOIN_CODE_PEPPER` riêng ít nhất **32 ký tự**; thiếu/ngắn hơn thì tạo hash mã trả `503 CLASSROOM_NOT_READY`. Người phụ trách xác nhận trạng thái cấu hình qua kênh riêng; không ghi giá trị bí mật, token hay mã lớp vào phiếu. P4 chưa kiểm cấu hình TEST. Nguồn: [backend/src/services/class-policy.ts](../../backend/src/services/class-policy.ts).

[apps/website/e2e/classroom.cjs](../../apps/website/e2e/classroom.cjs) có fixture local cho consent, mời lại và rời lớp; đọc script không phải kết quả chạy hay nghiệm thu backend thật. Chưa có người tham gia thì giữ kết quả **CHƯA ĐO**. Phần còn lại của tài liệu vẫn là pilot Pha 0 gốc.

## Đường đi và ảnh minh họa thật

Ảnh chụp ngày 2026-12-11 từ build T2 local, giao diện VI, dữ liệu giả được chặn bằng fixture ngay trong trình duyệt; không truy cập tài khoản hay DB thật. Đây là bằng chứng giao diện, chưa phải kết quả thử với giáo viên hoặc nghiệm thu Render.

1. Từ Học tập hoặc trang bộ, chọn **Dạy cùng SignVoice** để mở hướng dẫn và mục **Chuẩn bị trong 5 phút**.
2. Trong bộ, chọn **Chia sẻ bộ → Trình chiếu** (hai thao tác). Có thể trình chiếu bộ của mình mà chưa bật chia sẻ; bộ rỗng cần thêm ít nhất một ký hiệu thư viện. Từ riêng không dùng để chia sẻ/trình chiếu.
3. Khi muốn học viên cùng mở, chọn **Bật chia sẻ**, rồi sao chép liên kết hoặc mã bộ hiện sẵn. Bất kỳ ai có liên kết/mã đều xem được ký hiệu thư viện; tắt chia sẻ khi không còn cần. Liên kết dùng đúng host đang mở và giữ ngôn ngữ VI/EN.
4. Trong trình chiếu, thử **Ẩn đáp án → Hiện đáp án**, kiểm video có chữ hay không trước khi dạy. Ảnh và nghiệm thu chế độ trình chiếu do T1 cung cấp riêng; không coi ảnh hộp chia sẻ là bằng chứng đáp án đã được ẩn.

![Hộp chia sẻ: mã hiện sẵn, Trình chiếu và Hướng dẫn cho giáo viên](images/T2-VI-share-detail.png)

![Hướng dẫn thực tế: checklist 5 phút, đường trình chiếu và lưu ý ngôn ngữ](images/T2-VI-1440-light-guide.png)

Ký hiệu có thể khác theo vùng/trường; không dạy ngữ pháp ký hiệu bằng cách ghép theo trật tự từ tiếng Việt. Theo quyết định owner Q10, mời giáo viên/cộng tác viên Điếc và chuyên gia VSL cùng chọn và kiểm nội dung trước pilot. Không có nhãn cảnh báo không đồng nghĩa với đã được chuyên gia duyệt.

## Chuẩn bị trước buổi thử

- [ ] Mời 2–3 giáo viên nói tiếng Việt; thông báo đây là bản thử, họ có thể dừng hoặc bỏ câu hỏi. Mỗi giáo viên một phiên 30–45 phút, cùng kịch bản.
- [ ] Cấp sẵn tài khoản test bằng kênh riêng; không chép mật khẩu, email hoặc token vào phiếu. Dùng mã phiên GV01–GV03, không lập bảng nối mã với danh tính trong báo cáo.
- [ ] Người điều phối mở website test, chọn giao diện tiếng Việt; xác nhận đúng môi trường, ghi ngày và mã bản build/commit do Lead cung cấp, trình duyệt, loại thiết bị và màn chiếu (không số sê-ri/IP).
- [ ] Chuẩn bị một bộ test 5–10 ký hiệu, liên kết chia sẻ chỉ dẫn tới test và thiết bị thứ hai để mở liên kết/quét QR. Không nhập tên trường, danh sách học sinh hay bộ chứa dữ liệu cá nhân.
- [ ] Chạy thử chia sẻ, trình chiếu, ẩn/hiện đáp án và mở hướng dẫn; kiểm video, tương phản, phím điều hướng và cảnh báo nội dung chưa duyệt. Không dùng nội dung chưa duyệt làm mẫu chuẩn ngôn ngữ.
- [ ] Kiểm tra từ cuối lớp có đọc rõ chữ, xem trọn video; bố trí trao đổi bằng chữ khi cần, không phụ thuộc âm thanh. Cho phép bàn phím và nhu cầu trợ năng do giáo viên tự nêu mà không ghi chẩn đoán.
- [ ] Nếu chức năng còn thiếu/hỏng: ghi CHƯA SẴN SÀNG và hoãn bước đó. Có thể lấy ý kiến trên mô tả thiết kế nhưng ghi riêng, không tính là hoàn thành thao tác thực tế.
- [ ] Chỉ giáo viên và người điều phối đóng vai người học bằng dữ liệu giả. Không mời học sinh dưới16; [consent lớp học](CLASSROOM_API.md#43-tham-gia-bằng-mã-kèm-đồng-ý) đã được owner duyệt nhưng tư vấn pháp lý trước mọi sử dụng dưới16 vẫn là cổng phát hành.

## Kịch bản 30–45 phút

Tổng phần chính 30 phút; dùng tối đa 15 phút thêm ở các chỗ có vướng mắc. Người điều phối đọc yêu cầu, để giáo viên thử trước; ghi có cần gợi ý hay làm hộ, không hướng dẫn ngay từng cú bấm.

| Thời gian | Yêu cầu dành cho giáo viên | Quan sát cần ghi |
|---|---|---|
| 0–4 phút | “Hãy hình dung một buổi dạy ký hiệu bằng tiếng Việt. Hôm nay ta chỉ dùng dữ liệu giả trên bản test.” Xác nhận đồng ý tham gia và không ghi âm/quay màn hình. | Mục tiêu buổi dạy, nhu cầu tự nêu; ghi ý đã khử định danh. |
| 4–10 phút | “Mở bộ test và chia sẻ để tôi xem trên thiết bị khác.” Dùng liên kết/mã/QR theo bản có sẵn; kiểm nội dung mở đúng bộ, đúng host test. | Tìm nút mất bao lâu, có hiểu quyền chia sẻ, mở được không, cần mấy gợi ý. |
| 10–17 phút | “Trình chiếu bộ này như khi dạy cả lớp; chuyển tới/lùi một mục và phát lại video.” | Khả năng tìm chế độ lớp học, chữ/video từ xa, tương phản, điều khiển bằng chuột/bàn phím, trạng thái tải/lỗi. |
| 17–22 phút | “Tổ chức ba lượt đoán: ẩn đáp án, cho tôi đoán, rồi hiện đáp án để đối chiếu và sang mục tiếp.” | Có lộ đáp án qua chữ/nghĩa trước khi hiện không; chuyển slide có rõ trạng thái ẩn không; giáo viên có điều khiển được nhịp dạy. Không lưu đúng/sai của cá nhân. |
| 22–26 phút | “Tìm trang hướng dẫn giáo viên, tra cách chia sẻ/ẩn đáp án và giải thích cảnh báo nội dung chưa duyệt.” | Tìm thấy hướng dẫn, hiểu cảnh báo, quay về bộ đang dạy; chỗ cần giải thích thêm. |
| 26–30 phút | Điền phiếu bên dưới, hỏi nhu cầu lớp/bài tập; nhắc luồng lớp R4C có lượt thử riêng, bài giao/tiến độ/CSV chưa triển khai. | Điểm số, lý do và ưu tiên sửa; không coi ý định sử dụng là hành vi sử dụng thật. |
| Thêm 0–15 phút | Thử lại bước vướng, đổi thiết bị/màn chiếu hoặc bàn phím theo nhu cầu, hỏi sâu về công việc giao bài hiện tại. | Phân biệt lần đầu và sau hỗ trợ; không thay kết quả lần đầu bằng lần thử lại. |

Khi tải lỗi/mạng chậm, ghi bước và thông báo đã che dữ liệu; thử lại một lần nếu phù hợp. Không tự đổi môi trường, tạo lớp hay bật camera để vượt lỗi. Kết thúc: đăng xuất trên thiết bị dùng chung, đóng trang chia sẻ; nhờ Lead xử lý bộ/tài khoản test theo quy trình hiện có, không xóa dữ liệu thật.

## Phiếu phản hồi ngắn

Mã phiên: ___ · Ngày: ___ · Bản test: ___ · Thiết bị/trình duyệt: ___

Thang 1–5: 1 = rất khó/hoàn toàn không đồng ý, 5 = rất dễ/hoàn toàn đồng ý; 2–4 là mức trung gian. Chọn “chưa thử/không áp dụng” nếu không đánh giá được, không đổi thành điểm 0.

| Câu hỏi | Điểm 1–5 hoặc chưa thử/không áp dụng |
|---|---|
| Tôi có thể tự chia sẻ bộ cho người khác. | ___ |
| Tôi dễ điều khiển trình chiếu và chuyển mục. | ___ |
| Chữ và video đủ rõ để dạy trên màn chiếu. | ___ |
| Ẩn/hiện đáp án giúp tôi tổ chức lượt đoán. | ___ |
| Hướng dẫn giáo viên giúp tôi tự giải quyết vướng mắc. | ___ |
| Tôi hiểu nội dung có cảnh báo chưa được chuyên gia duyệt. | ___ |
| Tôi muốn dùng lại công cụ Pha 0 trong một buổi dạy. | ___ |
| Tôi muốn dùng luồng lớp hiện có và tính năng giao bài nếu được bổ sung. | ___ |

1. Bước nào khó nhất? Bạn mong nút hoặc hướng dẫn làm gì?
2. Công cụ này phù hợp hoạt động dạy nào? Điều gì khiến bạn chưa muốn dùng lại?
3. Bạn có dùng tính năng **lớp/bài tập** không? Có / Không / Chưa rõ. Vì sao; bạn cần giao loại nội dung nào, tần suất nào, xem kết quả gì? Không nêu tên hoặc dữ liệu học viên.
4. Nếu chỉ sửa một việc trước lần thử tiếp theo, bạn chọn việc gì?
5. Nội dung ký hiệu, tiếng Việt hoặc trợ năng nào cần chuyên gia/người dùng thực tế kiểm tra thêm?

## Ghi kết quả không có dữ liệu cá nhân

Mỗi dòng quan sát chỉ gồm `mã phiên | bản test | bước | hoàn thành tự làm/có gợi ý/không hoàn thành/chưa sẵn sàng | thời lượng | số gợi ý | vấn đề | mức cản trở | đề xuất`. Ghi phút/giây thực đo nếu có; không đo thì để trống. Với phản hồi chỉ lưu điểm và ý đã diễn đạt lại, loại tên người/trường, địa chỉ, email, số điện thoại, tài khoản, mã chia sẻ, URL có token và chi tiết có thể nhận diện.

Không ghi âm, ghi hình, video camera, danh sách học sinh, nhật ký học hay ảnh màn hình có danh tính. Ảnh minh họa chỉ chụp trên tài khoản/bộ giả, sau khi che thông tin. Người điều phối giữ ghi chú đã khử định danh trong nơi dự án giới hạn truy cập, chuyển bản tổng hợp cho Lead; không đưa thông tin liên hệ tuyển người tham gia vào repo. Hủy bản nháp theo lịch lưu giữ được chủ dự án chốt trước buổi thử; chưa có lịch thì chỉ ghi trực tiếp bản tổng hợp đã khử định danh.

Báo cáo cuối ghi số giáo viên thực sự tham gia trên 2–3 người dự kiến, số người hoàn thành từng bước, có/không hỗ trợ, điểm từng câu kèm số người trả lời hợp lệ, vấn đề lặp lại và ý kiến trái chiều. Mẫu nhỏ nên dùng số đếm (ví dụ 2/3), không suy rộng ra mọi giáo viên; chưa có buổi thử thì để CHƯA ĐO, không điền dữ liệu minh họa như kết quả thật.

## Quyết định sau pilot và phần Pha 1 còn chờ

**Mốc lịch sử 2026-12-11:** TEACH-DESIGN §17 và quyết định owner §22 yêu cầu 2–3 giáo viên thật thử Pha 0 và phản hồi định tính trước khi code Pha 1. Nay R4C đã có lớp/thành viên trong source; điều đó không xác nhận pilot đã diễn ra hoặc tính năng bài giao/CSV đã được phép mở. Lead trình kết quả Pha 0, kết quả luồng lớp riêng (nếu được giao), lỗi cản trở và nhu cầu còn lại. Chủ dự án quyết định lập task tiếp theo / sửa rồi thử lại / tạm dừng; hoàn tất tài liệu không tự cho phép phát hành.

Các chỉ số từ TEACH-DESIGN §19 để owner chốt kế hoạch đo và tiêu chí Pha 1:

| Chỉ số thiết kế | Cách dùng sau pilot Pha 0 |
|---|---|
| Kích hoạt: ≥ N giáo viên được duyệt tạo ≥1 lớp trong 4 tuần; tỷ lệ học sinh nhập mã thành công. | R4C dùng trạng thái `APPROVED` (không phải `VERIFIED` trong thiết kế cũ), xem [class-access.service.ts](../../backend/src/services/class-access.service.ts). Owner đặt N/ngưỡng; pilot Pha 0 không đo luồng lớp, lượt thử lớp riêng không thay cho dữ liệu 4 tuần. |
| Dùng thật: ≥60% lớp giao ≥1 bài/tuần trong 4 tuần liên tiếp; ≥50% học sinh mở bài trước hạn. | Giữ làm mục tiêu thiết kế dự kiến, cần owner xác nhận trên dữ liệu nền; phiếu ý định không thay cho 4 tuần sử dụng thực. |
| Hiệu quả học: tỷ lệ đạt REMEMBERED ở mục được giao so với tự học cùng chủ đề, có kiểm soát, chỉ mang tính chỉ báo. | Cần thiết kế so sánh riêng sau khi có bài tập; lượt đoán ba mục không chứng minh hiệu quả học. |
| Chất lượng/tin cậy: 0 sự cố lộ chéo lớp; 100% yêu cầu xóa hoàn tất trong hạn; p95 bảng tiến độ <1 giây với 60 học sinh. | Là điều kiện kiểm chứng cho Pha 1, cần chốt hạn xóa; không có bảng tiến độ ở Pha 0, không báo PASS dựa trên pilot này. |
| Trợ năng: mọi luồng giáo viên/học sinh được kiểm bàn phím, trình đọc màn hình và người Điếc thật trước Pha 2. | Ghi trở ngại Pha 0 và lập kế hoạch nghiệm thu đầy đủ; một lượt thử bàn phím không chứng minh đạt toàn bộ yêu cầu. |

§19 lưu ý các mốc cụ thể (N, ngưỡng %) chưa có dữ liệu nền để đặt; các mức 60%/50% ở trên là mục tiêu thiết kế cần owner chốt, không phải ngưỡng mới áp đặt cho mẫu 2–3 giáo viên. Trước phần Pha 1 tiếp theo, ghi quyết định owner, nhu cầu thực tế mà pilot xác nhận, vấn đề cần sửa, N/ngưỡng hoặc mục còn chờ chốt và kế hoạch đo bốn tuần. Consent được duyệt không thay cho cổng tư vấn pháp lý trước sử dụng dưới16 hay việc nghiệm thu quyền riêng tư/trợ năng.
