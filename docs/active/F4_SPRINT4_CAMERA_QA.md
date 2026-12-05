# Sprint 4: học và luyện tập khi máy QA không có camera

Chỉ chạy trên stack F4 cách ly: backend `127.0.0.1:4241`, Next `127.0.0.1:3241`, database `signvoice_test_sprint4_f4`. Không dùng Render, Atlas hoặc dữ liệu thật. Không đổi `CAMERA_GATE_ENABLED`, ngưỡng điểm hoặc ghi trực tiếp tiến độ/điểm để vượt khóa.

## Camera giả hiện có thực sự làm gì?

`apps/website/e2e/camera-practice.cjs` dùng mock getUserMedia/Worker và API bị chặn trong browser để kiểm tra giao diện. Nhánh `V49_TEMPLATE` dùng Chrome `--use-fake-device-for-media-stream` / `--use-fake-ui-for-media-stream`; bài kiểm tra yêu cầu hình thử mặc định đạt **0 điểm**, không tự tạo PASS. Kết quả mock không phải minh chứng hoàn thành bài trên server thật. Không có cờ ứng dụng cho phép cho điểm PASS giả trong production; F4 không thêm cờ như vậy.

## Hoàn thành hợp lệ trên web không có webcam

1. Chạy bản development/test trên stack cách ly. Từ `apps/website`, trong PowerShell:
   ```powershell
   $env:NODE_ENV='development'
   $env:TEMP='E:\WorkSpace\SignVoice\tmp-work\F4'
   $env:TMP=$env:TEMP
   node scripts/qa-camera.cjs 'E:\QA\matching-sign.y4m'
   ```
   Đường dẫn Y4M phải là bản ghi người thực hiện **đúng ký hiệu**, được phép sử dụng cho QA. Helper chỉ mở Chrome với đầu vào camera từ file, không giả worker, không giả API, không sửa score. Bỏ tham số file chỉ tạo hình thử để kiểm tra cấp quyền/preview/lỗi, không để nghiệm thu PASS.
2. Đăng nhập tài khoản QA, mở bài có mẫu, chọn Thực hành camera, ghi hình từ nguồn trên. Chỉ chuyển tiếp khi bộ chấm thật đạt điểm từ 50% và quality theo policy (mặc định 80%). Nếu clip không đạt thì ghi CHƯA ĐẠT/BỊ CHẶN; không sửa kết quả. F4 chưa có clip signer Y4M phù hợp để nghiệm thu nhánh này.
3. Sau các bài trong trang, chọn Sang luyện tập; chọn hoặc kéo video vào đáp án, phát video trong ô, gửi và xem phản hồi. Hoàn tất session; đọc lại `/learning/history` và `/learning/topics/:id`, rồi tải lại trang để đối chiếu tiến độ.
4. Bài **thật sự không có template** được đi tiếp theo chính policy `NO_TEMPLATE` hiện có. Có thể dùng chủ đề QA không template để kiểm tra session/đáp án/lịch sử mà không cần camera. Đây không chứng minh camera PASS và không thay thế ca US-033 trên bài có template. Không xóa template của bài thật để tạo đường tắt.

Helper từ chối `NODE_ENV=production`, mode thiếu và mọi origin ngoài `http://127.0.0.1:4241`; guard có unit test `scripts/qa-camera.test.mjs`. Script chỉ nằm trong công cụ QA, không được gọi từ UI sản phẩm. Chrome flags là tính năng của trình duyệt: ứng dụng không thể ngăn người tự mở Chrome với flags, nhưng F4 không cung cấp đường vượt điểm/khóa trong bất kỳ build nào.

## Android / Flutter / LDPlayer

- Nhãn bằng chứng phải là **LDPlayer (Android emulator)**. Không thay cấu hình instance LDPlayer của chủ dự án. Không giả định LDPlayer có lựa chọn Y4M/virtual camera: F4 chưa xác minh tính năng này trên phiên bản đang cài. Nếu camera của instance không nhận nguồn hợp lệ, ghi BỊ CHẶN và dùng thiết bị có camera hoặc AVD riêng.
- Android Emulator của Android Studio (khác LDPlayer) hỗ trợ `emulator -webcam-list`, `emulator @QA_AVD -camera-front webcam0 -camera-back emulated`. `webcam0` dùng thiết bị host; `emulated`/virtual scene không có người thực hiện ký hiệu nên chỉ kiểm tra preview, không đảm bảo điểm đạt. Tài liệu chính thức: [Android Emulator command line](https://developer.android.com/studio/run/emulator-commandline).
- Chạy Flutter debug với API local theo cấu hình QA hiện có; AVD thường truy cập host qua `10.0.2.2`. Không đưa IP này vào production và không đổi URL toàn cục. Nếu host có nguồn camera video phù hợp mà emulator nhận được, bộ chấm vẫn chạy thật và phải đạt ngưỡng; khả năng LDPlayer nhận nguồn này cần kiểm tra riêng.
- `test/camera_practice/controller_test.dart` có `FakeLandmarkSource` dùng trong widget/unit tests. Nguồn giả này chỉ nằm trong `test/`, không tích hợp vào app/release. Có thể dùng để kiểm tra UI, không ghi là nghiệm thu thiết bị/camera thật.

## Ghi chú cho người nhập bảng Sprint 4

US-030: thử 503 và timeout có kiểm soát, cả tải đầu và Làm mới; giữ danh sách cũ, thấy thông báo/nút Thử lại, bấm lại phục hồi. Đi nhanh qua Từ điển/Học tập rồi Back và kiểm tra chỉ một màn hình.

US-034_WEB_009: chủ đề QA đã có `learningGoal`, `socialUse`, `instructionText`; mục rỗng phải ẩn heading. Kiểm tra 390px, dark, video/frames. Video màu fixture chỉ chứng minh trình phát, không chứng minh đúng động tác ký hiệu.

US-034_WEB_010, US-035_WEB_011 và US-033_WEB_008: ghi riêng đường không-template với đường camera-template; chỉ đánh ĐẠT camera khi thật sự có clip/người thực hiện đạt điểm. Không chuyển kết quả lịch sử Render dựa trên minh chứng local.
