# Nghiệm thu camera với người học thật — Y1

Trạng thái: **BLOCKED_DATA**. Hai bản ghi owner (`chào`, `bạn khỏe không`) và fixture tổng hợp chỉ kiểm chứng công cụ; không chứng minh recall của người học hoặc độ công bằng. Không bật cổng web, đổi scorer/ngưỡng, ghi DB hay gửi dữ liệu lên dịch vụ từ công cụ này. Consent form và recording protocol bên dưới: **Owner approved 2026-12-11 (chat)**; chưa phải consent đã được người tham gia ký.

## Đồng ý và quản lý dữ liệu

Giải thích bằng ngôn ngữ người tham gia hiểu, có hỗ trợ ký hiệu nếu cần. Cho xem thông tin trước khi đồng ý; không gắn tham gia với điểm học tập hay quyền dùng ứng dụng. Chỉ thu người trưởng thành trong đợt này. Owner chỉ định người giữ dữ liệu và kênh liên hệ/xóa trước buổi thu; chưa chốt thì chưa thu.

Mẫu xác nhận riêng tư (lưu ngoài Git, không đưa chữ ký vào manifest):

> Tôi tự nguyện cho phép nhóm SignVoice xử lý chuyển động tay và tư thế dưới dạng landmarks để kiểm tra tính đúng và công bằng của tính năng luyện camera. Tôi hiểu landmarks vẫn có thể nhạy cảm và sẽ được lưu cục bộ với mã ngẫu nhiên; báo cáo chỉ dùng mã và số liệu. Tôi có thể bỏ qua một lượt hoặc dừng mà không ảnh hưởng việc học. Tôi có thể yêu cầu xóa bằng mã tham gia qua người phụ trách đã thông báo. Tôi đồng ý cho dùng landmarks và kết quả tổng hợp cho đợt nghiệm thu này; việc chia sẻ ra ngoài nhóm, công bố hay dùng huấn luyện cần xin phép riêng.

Xác nhận riêng từng mục: hiểu mục đích; đồng ý landmarks; hiểu ai truy cập/thời hạn/xóa; không đồng ý pixel mặc định. Nếu cần video để trích xuất: xin phép riêng, giữ trên máy được kiểm soát, trích xuất offline rồi xóa pixel trong 24 giờ. Không đưa pixel, âm thanh, tên, email, chữ ký, token, khuôn mặt hay bản đồ mã→danh tính vào repo hoặc báo cáo. Pose có điểm mũi theo hợp đồng extractor hiện tại; không thu face mesh. Landmarks không phải dữ liệu vô danh tuyệt đối.

Mặc định giữ landmarks tối đa 30 ngày sau buổi thu, rồi xóa; gia hạn phải xin phép lại. Giữ bảng consent/mã→liên hệ riêng có kiểm soát truy cập; chỉ người phụ trách truy cập. Rút consent: xóa clip/landmarks theo mã, loại khỏi manifest, xóa báo cáo có hàng theo mã và chạy lại số liệu; thông báo người đang giữ bản sao. Không cam kết thu hồi được báo cáo tổng hợp đã công bố: đợt này chưa cho phép công bố. Không thu khi consent thiếu hoặc đang chờ duyệt. `consent: "granted"` là xác nhận của người giữ dữ liệu, không thay bản đồng ý.

## Thu tối thiểu và tránh rò dữ liệu giữa người ký

1. Ít nhất **5 người khác nhau × cùng 5 ký hiệu tĩnh** do giáo viên chọn, tối thiểu một lượt hợp lệ mỗi ô (25 lượt). Nên 3 lượt/ô để thấy biến thiên; vẫn chỉ là 5 người, không phải 75 người độc lập. Ghi đủ cả lượt không đạt, không chỉ giữ lượt tốt.
2. Thêm ký hiệu động một tay và hai tay, mỗi người thử; có người thuận trái và phải. Người ký thật bằng tay trái/phải; clip phản chiếu chỉ là `synthetic`, không tăng số người.
3. Điều kiện: ánh sáng bình thường/yếu/ngược sáng; khoảng cách gần/ngồi/xa; cả vai đầy đủ và mất một phần vai. Thử mất vai hoàn toàn riêng để quan sát cảnh báo/không chấm được. Thu clip gần mép và đưa tay về nghỉ; ghi đúng nhãn, không suy diễn genuine từ điểm.
4. Giữ thứ tự, mốc thời gian tăng, aspect camera, anatomical hand slots đúng extractor. Preview CSS mirror không phản chiếu tọa độ. Giữ nguyên landmarks, không chỉnh hình dạng/tốc độ để làm đạt. Xuất JSON theo fixture `owner-*-landmarks.json` (`aspect`, `frames`: `timestampMs`, `hands` hai slot 21×XYZ hoặc null, `pose` 33×XYZ+visibility); extractor nhận 2–160 frame, dùng cùng chọn active span như app trước khi lưu. Không chia một clip thành nhiều người/lượt độc lập.
5. Đóng băng template và nhãn ký hiệu trước khi xem kết quả. `signerId` template phải là mã người tạo; `null` chỉ khi đã xác minh nguồn tham chiếu độc lập với toàn bộ người tham gia. Cùng người phải dùng cùng mã xuyên phiên. Không đặt `null` cho người chưa biết để né held-out. Không dùng clip thử để chọn template tốt nhất hoặc điều chỉnh ngưỡng.
6. Chạy held-out theo người: script bỏ template có cùng `signerId` với clip. Không còn template đúng ký hiệu thì ghi `NO_HELD_OUT_REFERENCE`, không đưa lượt đó vào mẫu đã chấm; xem danh sách excluded trước quyết định. Đây là đánh giá trên template cố định, không phải huấn luyện cross-validation. Nếu nhiều template cho một ký hiệu, một lượt đạt nếu ít nhất một template độc lập đạt; quyết định bộ template trước buổi thu.

## Manifest và chạy offline

Yêu cầu Node 24 hiện có; không cần server, DB, camera trực tiếp hay package mới. Dữ liệu và output đặt **ngoài repository**. Thư mục có `qualification.json` và các file landmarks/template JSON. Đường dẫn file tương đối nằm trong cùng thư mục, kể cả sau khi resolve symlink. Chỉ dùng mã ký hiệu tùy ý, mã template/lượt chữ thường `a-z0-9-` bắt đầu bằng chữ (tối đa 32 ký tự), người `p001`…`p999999`. Không dùng tên trong mã hoặc tên file.

```json
{
  "version": 1,
  "templates": [{
    "id": "t01", "signId": "s01", "signerId": null,
    "file": "template-01.json", "motion": "dynamic",
    "dominantHand": "right", "hands": 1
  }],
  "recordings": [{
    "id": "r01", "signId": "s01", "signerId": "p001",
    "file": "clip-01.json", "motion": "dynamic", "dominantHand": "left",
    "hands": 1, "lighting": "normal", "distance": "seated",
    "shoulders": "partial", "source": "learner", "consent": "granted"
  }]
}
```

Template dùng D1 packed JSON như `chao.json`; review options lấy từ nhãn manifest, không biến consent thành manual QC. `motion`: static/dynamic; `hands`: số tay ký hiệu cần (1/2), không phải số tay nhìn thấy. `dominantHand` recording là tay ký thực tế; extractor dùng coordinate convention của template như capture app, matcher quyết định mirror theo chính sách template. `lighting`: normal/dim/backlit; `distance`: near/seated/far; `shoulders`: full/partial/missing; `source`: learner/owner/synthetic. Người thu xác minh nhãn với giáo viên; script không suy ra tính đúng của ký hiệu từ landmarks.

Định dạng thay thế: JSON từ `test/camera_practice/export_camscore_vectors.mjs` chứa `queries`; thêm `"query": "owner"` (hoặc tên query khác) vào recording. Features null chỉ được xem là thiếu khi mask tương ứng bằng 0; dùng observedMask nếu có. Không trộn query ở hệ tọa độ khác với template. Query đã chuẩn hóa không có tọa độ camera để đo chips: `chips: null`, không giả là không cảnh báo. Các query tổng hợp/exporter phải gắn đúng source; owner và synthetic luôn tách khỏi recall người học.

```powershell
node apps/website/scripts/camera-qualification.mjs --directory E:/private-camera-session --output E:/private-camera-results.json
node apps/website/scripts/camera-lookalike.mjs --output E:/private-lookalike.json
node apps/website/scripts/camera-qualification.mjs --directory E:/private-camera-session --lookalike E:/private-lookalike.json --output E:/private-camera-results.json
node --test apps/website/scripts/camera-qualification.test.mjs
```

`--lookalike` nhận JSON có `threshold: 0.5`, `matrix.metrics.impostor.accepted/total` từ `camera-lookalike.mjs`; chỉ nhập số đếm và hash SHA256 báo cáo. Không cộng impostor template replay vào recall người thật. Script cũng chấm từng recording với các template khác signId/người ký để báo impostor cục bộ; không đặt hai signId cho cùng ký hiệu/alias vì sẽ đếm sai impostor. Lệnh lỗi CLI chỉ in thông báo chung để tránh lộ metadata/path.

## Đọc báo cáo và quyết định ngưỡng

Output có source commit, hash manifest, từng lượt đạt/không đạt và nhóm theo người, ký hiệu, tĩnh/động, một/hai tay, tay chính, nguồn, ánh sáng, khoảng cách và vai. `genuine` gồm tất cả nguồn để kiểm tra harness; **`learnerGenuine` mới là lượt người học**. Mỗi metric có accepted/total/rate và Wilson 95%; n=0 trả null. Các lượt cùng người có tương quan, nên khoảng Wilson chỉ mô tả mẫu, không chứng minh độ tin cậy quần thể. Báo cả excluded và số người, không chỉ phần trăm.

| Quyết định cần owner duyệt | Giá trị hiện tại | n cần đọc | Quy tắc |
| --- | --- | --- | --- |
| ONE_HAND_STATIC_SHAPE | .80 | Lượt learner tĩnh một tay đã chấm; xem thêm số người và ký hiệu | Giữ nguyên; chưa có số liệu để đề xuất đổi |
| Chip tay gần mép | .02 tọa độ ảnh | Lượt learner raw có thể đo chips; flagged nếu có frame cảnh báo | Dùng `liveHints` hiện tại, chỉ hướng dẫn, không chấm điểm |
| Chip vai | .5 visibility của từng vai, kèm vai trong khung | Như trên; flagged nếu có frame không đủ vai | Không nhầm với tỷ lệ frame thấy vai hay visibility .4 trong extractor |

`thresholds` kèm n, số flagged và genuine trong nhóm flagged. Không đo được false-warning rate nếu chưa có nhãn framing do người xem xác nhận; flagged không tự chứng minh chip đúng/sai. Không sweep ngưỡng trong task này. Template replay/lookalike, owner và noise không thay genuine recall; hai clip owner có n=2, một người, không có static learners.

`BLOCKED_DATA` giữ tới khi tối thiểu 5 người có ≥5 ký hiệu tĩnh/người, có động một/hai tay, trái/phải và mất một phần vai. `DATA_AVAILABLE_REVIEW_REQUIRED` chỉ là checklist dữ liệu sơ bộ, chưa phải PASS: owner phải kiểm tra cùng bộ 5 ký hiệu, mọi người/điều kiện, consent, label, held-out leakage, excluded, n và lỗi theo nhóm. Chưa đặt mục tiêu recall chấp nhận; owner/giáo viên phải chốt tiêu chí trước khi xem dữ liệu. Mọi thay đổi scorer/ngưỡng và bật cổng web là task riêng sau review.
