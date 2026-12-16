# AIHOST: điều tra sai khác Windows/Linux

**BLOCKED, chưa cho phép kích hoạt host.** Không sửa feature, cấu hình Holistic, sampling, model, nhãn hay ngưỡng để làm xanh gate. Kết quả này phục vụ quyết định của chủ dự án; không thay thế nghiệm thu ARM native và camera thật.

## Phạm vi và cách đo

Chỉ dùng hai thư mục tham chiếu được giao: `vsl200_toolkit/samples_small` (723 MP4) và `samples_for_drive` (600 MP4): 1.323 file có SHA256 khác nhau, 245 nhãn; 1.101 file thuộc từ vựng model, 222 ngoài từ vựng. Nguồn tạo tham chiếu chọn VSL400_front/VieSign10K và loại nguồn `signvoice`. Không đọc recordings/own_feats. Chưa xác minh train/test split hoặc tính độc lập giữa các bản encode của cùng một cảnh/người ký: đây là đo hồi quy ghép cặp, không phải accuracy tổng quát trên người ký mới.

`deploy/ai-host/investigate-public.py` kiểm checksum từng input và model, đối chiếu AST các tham số Holistic với source sản xuất; gọi nguyên `HolisticDetector.detect`, `WordStream` và `WordRecognizer`. Mỗi clip reset graph; lấy khung theo FPS metadata và lưới 8 fps, cạnh dài tối đa 640, JPEG quality 92, thêm 5 khung đen như verifier WebSocket hiện có. Đo top-3 tại lần publish đầu tiên; clip không publish/lỗi vẫn nằm trong mẫu số. Probe chạy cùng đường xử lý cửa sổ trong process, không đo đường truyền hay độ trễ WebSocket. Nhóm 36 clip kiểm soát tái hiện kết quả WebSocket riêng: Windows 29/33, hai Linux 28/33.

Ba biến thể dùng Python 3.11, NumPy 1.26.4, OpenCV 4.11.0, ORT 1.24.4: Windows native Holistic .21, Linux amd64 .21, Linux amd64 .18. Biến thể .18 thăm dò SDK ứng viên ARM bằng x64; không giả lập platform và không coi kết quả này là accuracy ARM native. Hai Linux ban đầu giới hạn 1,75 CPU/4 GiB; sau khi ghi 1.007 clip .21 và 779 clip .18, tăng quota batch lên 4 CPU, không restart hay đổi pipeline. Đây là lượt accuracy; số đo RSS/CPU/latency WebSocket ở guide dùng lượt riêng 1,75 CPU/8 GiB. Windows chia tám tập file độc lập sau chẩn đoán chung; giữ kết quả đã flush của lượt đầu và lúc đổi từ bốn sang tám tiến trình, không chọn lại theo accuracy. Tất cả phần đều chạy lại chẩn đoán cùng ảnh trước khi xử lý tập được chia.

Phần còn lại Linux được tiếp tục bằng hai tiến trình .21 và bốn tiến trình .18, mỗi tiến trình 2 CPU/4 GiB; giữ nguyên 1.055/817 kết quả đã ghi trước đó. Các thay đổi quota/chia tập chỉ phục vụ thời gian chạy batch, được ghi trong aggregate; không dùng thời gian batch để tuyên bố hiệu năng triển khai.

## Kết quả ghép cặp trên toàn bộ file

Cả ba hoàn tất **1.323/1.323 ID**, không trùng/thiếu và không lỗi đọc/xử lý clip; tất cả tiến trình cuối exit 0. Hash pixel BGR sau decode/JPEG và timestamp **giống nhau trên cả 1.323 clip** giữa Windows với từng Linux, nên không quan sát thấy sai khác input codec trong phép đo này.

| Runtime | Top-1 / 1.101 trong từ vựng | Top-3 / 1.101 | Không publish |
|---|---:|---:|---:|
| Windows .21 | 938 (85,20%) | 1.009 (91,64%) | 27 |
| Linux amd64 .21 | 936 (85,01%) | 1.014 (92,10%) | 26 |
| Linux amd64 .18 | 936 (85,01%) | 1.014 (92,10%) | 26 |

Trong 612 file small thuộc từ vựng, top-1 lần lượt 515/516/517; trong 489 file drive thuộc từ vựng là 423/420/419 (Windows/.21/.18). **222 file ngoài từ vựng** được báo riêng: cả ba đều publish nhãn đã biết trên 222/222 file, không có cơ chế từ chối OOV được bổ sung. Không dùng chúng để đánh giá accuracy của nhãn đã biết, không đổi ground truth thành từ đồng nghĩa.

Ghép cặp 1.101 file trong từ vựng: .21 có **11 Windows đúng/Linux sai**, **9 Windows sai/Linux đúng**, 34 file đổi top-1; .18 tương ứng **12/10**, 36 file đổi top-1. Hai Linux bằng tổng accuracy nhưng không giống từng dự đoán. Gate 36 clip vẫn **Windows 29/33, Linux 28/33**; tập lớn không tự thay tiêu chí nghiệm thu.

Bằng chứng: [summary.json](ai-host-investigation/summary.json), [đủ 1.323 dự đoán](ai-host-investigation/predictions.csv), [54 file có top-1 khác giữa các runtime, gồm OOV](ai-host-investigation/disagreements.csv). File JSON chứa môi trường, OpenCV build, hash model/graph/vendor, checksum manifest/kết quả và các lần đổi quota/chia tập. Không có video, frame, tọa độ landmark hoặc embedding thô trong các artifact này.

Backend full chạy đúng một lần cũng **FAIL**: 20/194 file, 11 test lỗi; 1.964 PASS/25 SKIP. Proxy của task PASS 23/23 trong full; nguyên nhân/baseline của lỗi ngoài phạm vi chưa được xác minh. Xem [tổng kết lỗi đã rút gọn](ai-host-investigation/backend-tests.json); không mở rộng task để sửa.

## “Chú ý”: khác tọa độ ổn định, không mất bộ phận

Lưu tạm toàn bộ landmark 543×3 theo từng khung và ảnh BGR sau decode/JPEG; không đưa dữ liệu thô vào Git hoặc cloud. Ba nền tảng dùng **cùng ảnh chuẩn Windows và cùng timestamp**, mỗi nền tảng lặp ba lần. Mỗi lần reset graph như production. Sau đó phát lại **cùng landmark Windows** qua phần cửa sổ/feature/ONNX trên cả ba nền tảng.

- Có 31 khung nguồn và 5 khung đen. Cả ba nền tảng có cùng mask hiện diện: face/left/pose đủ 31, right có 26 khung; lips không mất điểm so với Windows. Khác biệt hiện diện giữa các nền tảng là 0 điểm.
- Ba lần chạy cùng ảnh cho landmark **nguyên byte giống nhau trong từng nền tảng** (RMS nội bộ bằng 0). Windows publish “chú ý”; cả hai Linux publish “bà nội”. Khác biệt do OS/runtime lặp lại ổn định trong điều kiện đo, không phải nhiễu thay đổi giữa các lần chạy này.
- Cả 24 lượt canonical từ tám tiến trình Windows cũng khớp nguyên byte với landmark Windows ban đầu. Cùng landmark Windows cho đúng feature hash `46a9505b53e5598941d94830b16fd91392c8c6bf1f7e1df80687bf91f4505b18` và top-3 score giống hệt ở cả ba nền tảng; lần publish đầu đều ở sequence 24.
- Đổi quota lên 4 CPU không đổi landmark của ba lượt canonical hoặc top-3 score của cả năm chẩn đoán trên từng Linux. Sáu tiến trình Linux tiếp tục batch cũng có 18 lượt canonical khớp nguyên byte, cùng feature hash và cả năm top-3 score như lượt đầu trên cùng SDK.
- Trên 31 khung nguồn, RMS khoảng cách XY chuẩn hóa so với Windows: face `2,836e-5`, lips `3,271e-5`, pose `1,171e-3`; tay phải khoảng `1,687e-3`. Tay trái .21 `4,088e-5`, .18 `5,337e-5`. Không suy ra một phép hiệu chỉnh hay nguyên nhân chính xác ở tầng kernel từ các con số này.
- Cùng landmark Windows khôi phục “chú ý” ở cả hai Linux. Vì sai khác vẫn xuất hiện khi pixel giống nhau nhưng biến mất khi landmark giống nhau, đã khoanh vùng tầng Holistic/runtime trước feature; không thể quy toàn bộ cho codec. Chưa xác định cụ thể kernel, compiler hoặc instruction nào gây lệch.
- 22 tài nguyên `.tflite`/`.binarypb` có chung đường dẫn giữa ba SDK đều giống SHA256; năm file vendor feature giống nhau. .18 và .21 trên Linux không hoàn toàn giống landmark, dù cùng nhãn sai của clip này.

Thống kê từng khung chỉ giữ số điểm hiện diện và RMS trong `ai-host-investigation/chuy-per-frame.csv`; không chứa tọa độ hay hình ảnh.

## Tái lập cục bộ

Tạo venv word mới từ `ai_service/gesturesign_runtime/requirements-lock.txt`; không cài vào venv đang phục vụ. Trên Linux .18 dùng bản lock tạm chỉ thay đúng MediaPipe .21 → .18. Chỉ định hai thư mục public bằng đường dẫn tuyệt đối. Mọi output vào scratch riêng; raw diagnostic phải xóa sau khi lưu thống kê.

```text
python deploy/ai-host/investigate-public.py manifest --samples-small <samples_small> --samples-drive <samples_for_drive> --bench <GSIGN36.json> --output <scratch>/manifest.json
python deploy/ai-host/investigate-public.py run --samples-small <samples_small> --samples-drive <samples_for_drive> --manifest <scratch>/manifest.json --variant windows21 --output <scratch>/windows21.jsonl --diag-dir <scratch>/diagnostic --canonical <scratch>/canonical-chuy.npz
```

Chạy Windows trước để tạo ảnh/landmark chuẩn, rồi Linux với `--project /app`, `--variant linux21` hoặc `linux18`, cùng canonical và thư mục diagnostic. `--partition 0/8` đến `7/8` chia file sau bước chẩn đoán, `--resume` chỉ bỏ qua ID đã flush. Khi ghép phải xác nhận tập ID đúng manifest, không trùng/thiếu. Không chạy probe trên folder cá nhân hay bật ghi camera.

Chạy `analyze-chuy.py <scratch>` để tạo `chuy-summary.json` và `chuy-per-frame.csv` từ diagnostic tạm, rồi `summarize-public.py <scratch> <output>`. Bước tổng hợp chỉ xuất aggregate và dự đoán/nhãn/hash file public; yêu cầu đủ cùng 1.323 ID của cả ba biến thể. Dữ liệu raw chỉ được dùng cục bộ theo hạn chế nguồn VSL400; không phân phối lại video hoặc landmark.

Chủ dự án cần quyết định chấp nhận/điều tra thêm sai khác và mở feature task riêng nếu muốn sửa. Host kit vẫn giữ [trạng thái BLOCKED](AI_HOST_ORACLE.md).
