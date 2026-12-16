# Camera và service AI SignVoice

Kit host Oracle ARM64 miễn phí và điều kiện nghiệm thu: [AI_HOST_ORACLE.md](AI_HOST_ORACLE.md). Chỉ triển khai sau khi gate container và review đạt; không thay cấu hình Render từ tài liệu này.

> **GSIGN là bản ứng viên chờ review:** A và B đã đạt (WebSocket 29/36 top-1, 33/36 top-3); E đã chạy engine cũ thật. C được Lead chấp nhận là **không có lỗi mới** sau khi cả bốn lỗi Flutter tái hiện trên base sạch `876cb88f`; full suite đã dừng ở teardown nên không có kết luận hoàn tất. D là **PROVISIONAL PASS** theo quyết định Lead: median sau ký 370 ms so với toolkit 1.985 ms trong năm cặp dưới tải cao; vẫn cần xác nhận khi máy rảnh. Chưa merge/deploy hay nghiệm thu bởi chủ dự án; Render chưa chạy model này.

> Cách cài/chạy hiện hành trên máy khác: [SETUP_AI.md](SETUP_AI.md). Word mode mặc định dùng GestureSign 208 từ; chữ/số và chế độ `all` giữ engine cũ. Không dùng LM Studio trong nhận diện camera. Từ mục **Chạy trên máy này** trở xuống là nhật ký triển khai cũ, gồm giai đoạn 144/234 từ và LM Vision.

## GestureSign 208 (GSIGN, 16/12/2026)

- Word mode dùng MediaPipe **0.10.21 legacy Holistic**, `model_complexity=1`, detection/tracking **0.5/0.5**, nguyên bản GestureSign `FEATURE_VERSION=2`, `hands_pose_lips`, 460 số/khung. Resample về 30 fps rồi fit tối đa 64 khung; không đổi chuẩn hóa, handedness, lips hay velocity.
- ONNX Runtime CPU **1.24.4**, intra-op 2, inter-op 1. Nhận JPEG/pixels theo giao thức hiện có; bỏ hand-only browser observations ở word mode vì thiếu pose/lips. Trả `confirmed`, `events`, `candidates` top-3 và score softmax qua interface Flutter hiện có; score chưa được hiệu chuẩn.
- Bộ dò/ONNX chạy trong tiến trình riêng với venv riêng. Một worker được làm nóng trước khi health sẵn sàng, tái dùng giữa các kết nối; reset Holistic và toàn bộ buffer/event trước mỗi client, không chia tracking đang hoạt động. MediaPipe 0.10.21 cần NumPy <2/protobuf <5; TensorFlow 2.21 cần protobuf >=6.31.1. Venv chính giữ MediaPipe Tasks **0.10.32**, NumPy 2.1.3 và TensorFlow 2.21, bao gồm detector và engine chữ/số cũ. `all` cũng giữ engine cũ, không đại diện cho bộ 208 từ. Khởi động lạnh có thể chậm trên máy đang tải cao; không gọi độ trễ khởi động là độ trễ sau ký.
- Lấy mẫu theo lưới **125 ms** (mục tiêu 8 fps), bỏ slot bị lỡ, không lấy bù thành đợt; cửa sổ tối đa **3 giây**, buffer tối đa **25 landmark frames**. Chốt sau ít nhất tám khung nhận và 375 ms không thấy tay hoặc đủ cửa sổ; bỏ đuôi hoàn toàn không có landmark trước inference, giữ khung thiếu ở giữa và khung còn pose/face. Sau khi chốt một ký hiệu dài, cần hạ tay để bắt đầu ký hiệu khác. Camera vẫn gửi liên tục; server giữ một khung đang xử lý và một khung chờ mới nhất, loại khung chờ cũ khi quá tải. `AI_MAX_SESSIONS=1` mặc định, chỉ cho phép 1 hoặc 2; mỗi phiên word có bộ dò riêng.
- `AI_WORD_GESTURESIGN=0` quay về nguyên engine word TCN/GRU/ensemble cũ; mặc định `1`. Cờ có hiệu lực khi khởi động tiến trình. Không xóa code, model hay backup cũ. `AI_GESTURESIGN_PYTHON` chọn Python của venv word; `AI_GESTURESIGN_MODEL_DIR` chọn thư mục model word đã được kiểm checksum.
- Model đóng gói ở `ai_service/models/gesturesign_208/`; SHA256/bytes trong `ai_service/gesturesign_bundle.json`. Nhãn khớp **208/208**, cùng thứ tự với `backend/src/config/demo-vocab.json` và toolkit `vocab.csv`; không thêm/bớt từ từ điển. Không truy cập DB thật để xác nhận dữ liệu đã import.
- Đổi model: giữ bản cũ qua git, thay bản sao ONNX/labels và cập nhật đúng SHA256/bytes trong descriptor; giữ shape `[1,T,460]`, `T<=64`, logits 208/embedding 128 và cùng 208 nhãn. Chạy lại toàn bộ gate A–E trước khi kích hoạt; không sửa bản gốc toolkit.
- Nguồn: [GestureSign](https://github.com/shashank11yadav/GestureSign), commit `26e8fa4aabb238e4ae54483ed49a0b37b1388d34`, MIT, **Copyright (c) 2026 Shashank Yadav**. Năm file feature/resample/landmark/type được sao chép nguyên byte; giấy phép và ghi nguồn tại `ai_service/vendor/gesturesign/`.
- Giới hạn: chỉ 208 từ đã huấn luyện, cần thấy tay đủ lâu (>=8 khung nhận, >=3 khung có tay), không thay nhận dạng chữ/số, không dùng prototype cá nhân hay language model để nâng điểm. Không bảo đảm độ chính xác cho người lạ, camera/WAN/CPU khác; benchmark clip không thay nghiệm thu người ký thật.

Render TEST vẫn **không chạy AI**. Blueprint/Docker chỉ chạy Next/Node trên Free 512 MB/0.1 CPU; không thêm Python vào image và không bật dịch vụ trả phí trong GSIGN. Muốn có AI cloud cần một Python service riêng có đủ CPU/RAM, cấu hình kết nối/token/origin cho backend và nghiệm thu tải riêng sau khi chủ dự án duyệt chi phí; xem [giới hạn TEST](../DEPLOY_RENDER_TEST.md).

Kiểm chứng mã cuối: Python **162 PASS**; A có 37 cửa sổ từ 36 clip công khai, feature sai khác tối đa 0 và embedding cosine tối thiểu 1.0. Catalog offline 3.425 tên khớp model ở 108 tên trực tiếp và bốn alias hiện có; 96 nhãn model chưa ánh xạ, 3.313 tên catalog không khớp model/alias. Đây là đối chiếu chuỗi trên snapshot, chưa xác minh DB sống, không thêm/bớt từ điển. E nhận thật “tôi” và “không biết” khi flag 0; không suy ra accuracy toàn bộ fallback. Cách đo lại D nằm trong [SETUP_AI.md](SETUP_AI.md#đo-lại-gate-d-trên-máy-rảnh).

Đo cục bộ dưới tải: service và worker đạt RSS quan sát **838.96 MiB** trong 20 mẫu/14.03 giây, vượt Free 512 MB; chưa kiểm Linux/Render. [Giá Render kiểm ngày 16/12/2026](https://render.com/pricing): 1 CPU/2 GB **25 USD/tháng**, 2 CPU/4 GB **85 USD/tháng** cho dịch vụ riêng, chưa tính chi phí khác. RAM 2 GB có dư so với mẫu cục bộ; chưa chứng minh 1 CPU đạt 8 fps. Không bật gói nào trong task này.

## Camera web trên Next.js

- Mở **Giao tiếp → Ký hiệu thành giọng nói** ở `/app/giao-tiep/ky-hieu-thanh-giong-noi`. Quyền camera được cấp cho đúng tài liệu Next này. Vào/rời màn dùng tải tài liệu đầy đủ. Chỉ nút **Cho phép camera** mới mở thiết bị. Preview vẫn chạy khi AI mất kết nối. Dừng camera, rời màn, ẩn tab hoặc hết phiên sẽ đóng luồng.
- Web gửi JPEG toàn khung 640 × 480 khoảng 10 FPS, tối đa một khung chờ ACK `frame_received` của giao thức v2. Theo cấu hình mặc định, SignVoice xử lý khung trong bộ nhớ và không chuyển ảnh ra dịch vụ bên ngoài.
- Lấy ticket từ `POST /api/v1/guest-trial/ai-ticket` bằng phiên hợp lệ. Next mở `/sign-ai/v1/stream` cùng origin, dùng WSS trên HTTPS và gửi `Sec-WebSocket-Protocol: signvoice-ai.v2, ticket.<JWT>`. Gateway chỉ trả `signvoice-ai.v2` và loại thông tin xác thực trước khi chuyển tiếp sang Python. Client Flutter cũ vẫn dùng `?ticket=<JWT>`. Gửi cả hai cách trong một yêu cầu bị từ chối. Ticket dùng lại được trong 30 giây khi phiên còn hợp lệ.

Việc 4 còn đo độ chính xác với ký hiệu thật, QA điện thoại/WAN/tải đồng thời, review bảo mật và cứng hóa ticket. [Spike camera web](CAMERA_WEB_SPIKE.md)

## Chạy trên máy này

Trong thiết lập cũ dưới đây, Flutter gửi ảnh trực tiếp đến Python/FastAPI cổng **8001**. Node cổng **3000** quản lý tài khoản, từ điển và lịch sử.

1. Bật backend và database như trước: trong `backend`, chạy `npm run dev`.
2. Trong LM Studio, nạp **Qwen2.5 VL 7B Instruct**, bật Local Server cổng **1234**. Model Coder/embedding không thay được model Vision.
3. Chạy `Chay_AI_Service.bat`. Model mặc định ở thư mục cha `E:\WorkSpace\SignVoice`. Nếu service còn chạy mã cũ, dừng cửa sổ service và mở lại.
4. Trên web, chạy `.\scripts\start-signvoice.ps1 Local` và mở `http://127.0.0.1:3002`. Flutter Web đã được gỡ ngày 2026-11-24; các ghi chú về cổng 8080 bên dưới chỉ là lịch sử.

5. Mở **Ký hiệu → Giọng nói**. Màn hình giải thích quyền hiện trước; chỉ bấm **Cho phép camera** mới mở thiết bị và kết nối AI. Có thể chọn **Để sau** để quay lại. Nút đổi camera nằm trên khung ảnh. Màn hình chỉ có một kết quả, **Thêm vào câu**, nút đọc tiếng Việt và **Thử lại**.
6. Cài đặt góc phải chứa địa chỉ AI, chế độ Từ/Chữ/Số, đối chiếu ảnh LM Studio, lớp vẽ OpenCV và tự đọc. Đổi chế độ/camera tạo phiên mới để không trộn buffer cũ.

Flutter đang mở bản trước cần dừng và chạy lại. Không cần train Colab lại cho thay đổi giao diện, truyền ảnh và đối chiếu này.

## Quyền camera và microphone (sửa ngày 18/10)

- Camera và microphone có **màn hình giải thích xin quyền riêng**, với **Cho phép** và **Để sau**. Mỗi lần vào tính năng đều đi qua màn hình này, kể cả quyền trình duyệt đã được cấp trước đó. Nút thao tác luôn nằm ở chân trang; nội dung giải thích có thể cuộn trên màn hình nhỏ. App không gọi thiết bị khi vừa mở màn hình hoặc chọn Để sau.
- App gọi thiết bị và xin quyền trước khi kết nối AI. AI chưa chạy thì preview vẫn giữ và báo riêng **Chưa kết nối AI**. Không gộp lỗi quyền với lỗi nhận diện ký hiệu. Khi rời app rồi quay lại, camera không tự bật lại: cần bấm đồng ý trên màn xin quyền.
- **8080 là giao diện Flutter; 8001 là service AI riêng.** App chặn địa chỉ AI trỏ về gốc giao diện và giải thích cách sửa. `--dart-define=AI_SERVICE_URL=...` được ưu tiên hơn địa chỉ cũ lưu trong trình duyệt lúc khởi động; vẫn có thể chỉnh địa chỉ cho phiên hiện tại trong cài đặt.
- Trình duyệt hiển thị thông báo quyền thật khi cần. Nếu quyền đã được cho phép, sẽ không hỏi lại. Nếu đã bị chặn, mở biểu tượng bên trái thanh địa chỉ → Cài đặt trang web → Camera/Microphone → Cho phép, rồi tải lại. Dùng localhost hoặc HTTPS; app không tự đổi quyền trong trình duyệt.
- **Giọng nói → Văn bản** đã dùng `speech_to_text` để xin quyền và nhận giọng nói tiếng Việt của trình duyệt/thiết bị. Nút cũ chỉ đổi biến quyền và chèn câu demo đã được thay. Chỉ đánh dấu quyền sau khi engine thực sự bắt đầu nghe; không tự thu lúc mở trang.
- Đọc kết quả tiếng Việt dùng loa/TTS, không xin microphone. Nhận dạng lời nói có thể cần Internet/dịch vụ của thiết bị. Chưa kiểm thử microphone hoặc camera vật lý trong lần sửa này.
- Sau khi thêm plugin microphone, cần dừng phiên Flutter và chạy lại hoàn toàn; hot reload không đủ để đăng ký plugin mới.

Kiểm chứng lần sửa màn xin quyền: **100 kiểm thử Flutter qua**, gồm không bỏ qua màn đồng ý bằng cờ quyền cũ, Để sau không mở thiết bị, chặn URL nhầm cổng Flutter, xin camera trước AI, giữ preview khi AI offline, không gọi AI khi camera bị từ chối, chờ engine thật bắt đầu nghe trước khi đánh dấu quyền microphone, và không chèn câu demo. Kết nối thật từ origin `http://localhost:8080` đến `http://localhost:8001` đã qua health/CORS, WebSocket ready, ACK và kết quả của một khung đen. Không bật camera/microphone vật lý trong kiểm tra này.

Theo yêu cầu hiện tại, **không nạp model 234 từ** và **không khởi động lại service**. Service đang chạy vẫn báo **144 từ**; các file export mới trong thư mục cha được giữ nguyên.

Tham khảo: [quyền getUserMedia và HTTPS](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [speech_to_text](https://pub.dev/packages/speech_to_text).

## LM Studio tham gia nhận diện

### Chữ số/chữ cái không chờ đối chiếu ảnh (18/10)

Chế độ **Chữ số** và **Chữ cái** gửi `vision=false` và trả kết quả từ classifier đang chạy. Công tắc đối chiếu bị vô hiệu hóa ở hai chế độ này, có lời giải thích trong cài đặt. Chế độ từ/cụm từ và Tất cả vẫn giữ tùy chọn đối chiếu. App lưu chế độ đã chọn, không tự quay lại `words` khi mở lại màn hình.

Video `Recording 2026-10-18 170041.mp4` cho thấy landmark và trạng thái chờ đối chiếu rồi lỗi đối chiếu. Lúc kiểm tra, AI 8001 hoạt động nhưng LM 1234 không phản hồi. Luồng cũ bật vision cả cho digits nên kết quả Colab có thể bị giữ lại ở bước sau. Bản sửa không đổi model/ngưỡng hoặc khởi động lại service.

Kiểm chứng: **104 kiểm thử Flutter qua**, gồm hello digits/letters gửi đúng `vision=false`, words giữ đối chiếu khi bật, và kết quả phản hồi được hiển thị. Replay ảnh từ quay màn hình chỉ phục vụ chẩn đoán, có overlay và không thay thế đánh giá accuracy trên video camera gốc. Để áp dụng: chạy lại Flutter, chọn **Chữ số**, lưu rồi thử 1–5. Không cần train Colab cho thay đổi này.

Khi model Colab xác nhận ký hiệu theo ngưỡng của bộ model, worker riêng gửi bảng ảnh gồm chuỗi camera và các mẫu tham chiếu đến Qwen VL bằng `image_url`. Mẫu phải có ID trong danh sách **TRAIN ghi trong cấu hình model**, đúng nhãn, không thuộc TEST/VAL; loại video đuôi B của từ điển gốc và skeleton mã số. Video kiểm thử người dùng không được dùng làm mẫu.

Qwen chọn mẫu phù hợp hoặc trả về chưa chắc chắn. Chỉ khi Qwen và Colab đồng ý trên cùng nhãn của chế độ hiện tại, service mới phát sự kiện xác nhận. Không đổi thành từ khác mà Colab chưa xác nhận. Các ứng viên đối chiếu chỉ dùng nội bộ, không hiển thị top 1/2/3.

Đây là chức năng thử nghiệm: Qwen VL chưa được kiểm định là bộ nhận diện VSL chuyên dụng. Thiếu mẫu TRAIN hoặc bị Qwen từ chối thì chưa chốt. Bật đối chiếu có thể giảm số kết quả được nhận và tăng độ trễ; chưa có bằng chứng accuracy webcam tăng. Có thể tắt **Đối chiếu ảnh bằng LM Studio** để dùng kết quả Colab theo ngưỡng gốc.

Lượt thử ảnh thực tế đã thành công với `qwen2.5-vl-7b-instruct`: khoảng **13,4 giây**, Qwen trả về chưa chắc chắn. Đây là độ trễ đối chiếu, không phải độ trễ landmark. Worker ảnh không chặn vòng dò tay, timeout 45 giây. Khi LM tắt hoặc thiếu mẫu, ứng dụng báo chưa đối chiếu được và không tạo kết quả giả.

Endpoint `/v1/compose` vẫn hỗ trợ ngắt câu với kiểm tra không thay từ/thứ tự/phủ định. Luồng camera chính dùng LM để **đối chiếu ảnh**. TTS tiếng Việt của thiết bị đọc kết quả.

## Tốc độ và OpenCV

- Preview độc lập với suy luận. Web gửi tối đa khoảng 20 khung/giây, lấy timestamp trước khi encode JPEG. Native dùng image stream của thiết bị.
- WebSocket v2 gửi `frame_received` ngay sau nhận/kiểm tra header. Một khung đang xử lý và tối đa một khung mới đang chờ; khung mới thay khung chờ cũ. Kết quả cũ không mở khóa nhầm gói mới.
- Định vị mặt và phân loại chuỗi chạy ở worker riêng. Adapter detector lấy từ bản desktop, có giới hạn tìm lại tay mỗi khung; feature/classifier vẫn ghim theo Colab.
- OpenCV giải mã JPEG/YUV420/BGRA, xoay, resize, đổi màu; LK optical flow bám texture, hướng dẫn detector tìm lại vùng mất dấu. Không tạo landmark giả. Hull/ROI vẽ vùng tay; đo sáng/nhòe chỉ đưa cảnh báo.
- **Hiện phân tích OpenCV** chỉ bật/tắt lớp vẽ; xử lý OpenCV vẫn hoạt động.

Trên cùng **80 khung hình** từ các đoạn một/hai tay của bản quay màn hình 17/10: median **128,5 → 89,2 ms**, p90 **277,8 → 129,6 ms**; khung dò được hai tay **14 → 17**. Video có overlay sẵn và không có nhãn từng khung đã xác minh: đây chỉ là kiểm tra hiệu năng/tracking, không phải accuracy hay FPS webcam.

Burst socket thật: nhận đủ ACK cho 40 khung, xử lý 2, bỏ 38 khung chờ cũ, kết quả cuối sequence 39.

## Model và cấu hình

Model hiện có **144 từ đã train**, không phải số nhãn chỉ mới chọn trên Colab. Service kiểm tra SHA256/schema. Khi train mới, thay cả bộ file cùng lần xuất rồi khởi động lại. Feature/classifier trong `ai_service/model_runtime.py` giữ hash ở `runtime_provenance.json`; adapter detector riêng ở `realtime_detector.py`. Không lấy cách trộn điểm chưa có validation trong camera sửa tay thay classifier.

| Biến môi trường | Ý nghĩa |
| --- | --- |
| `SIGNVOICE_MODEL_DIR` | Thư mục bộ model, mặc định thư mục cha dự án |
| `LM_STUDIO_URL` | Mặc định `http://127.0.0.1:1234/v1` |
| `LM_STUDIO_VISION_MODEL` | Mặc định `qwen2.5-vl-7b-instruct` |
| `LM_STUDIO_MODEL` | Model chat cho endpoint ngắt câu |
| `LM_STUDIO_API_KEY` | Khóa nếu LM bật xác thực; chỉ đặt ở service |
| `AI_ALLOWED_ORIGINS` | Các origin app được phép kết nối |
| `AI_SERVICE_TOKEN` | Khóa tùy chọn cho triển khai cá nhân |

ZIP `SignVoice_Dataset_ToanBo_MoRong_2026-10-16.zip` cần ở thư mục model để đọc ảnh TRAIN tham chiếu. Service chỉ đọc clip cần dùng, không giải nén cả ZIP 46 GB. Ảnh camera giữ ngắn trong RAM, không ghi vào TRAIN. Dataset/model gốc không thay trong lần tối ưu camera.

## Điện thoại và camera trước/sau

- Camera trước chỉ lật preview; pixel suy luận không lật. Android v8 xử lý YUV420/stride/góc sensor-device tại thiết bị, đo MediaPipe GPU/CPU và gửi JPEG + XYZ cùng khung; có đường YUV service CPU dự phòng. iOS gửi BGRA; web v8 đo tay trước bước nén JPEG.
- Native máy thật: cùng mạng, chạy `powershell -File scripts/start-ai-service.ps1 -ListenHost 0.0.0.0`, nhập `http://IP-MAY-TINH:8001` trong cài đặt camera. Android emulator dùng `10.0.2.2`. Cho phép cổng trên mạng riêng nếu firewall chặn.
- Web điện thoại cần HTTPS cho cả app và AI/WSS. HTTP LAN thông thường không được cấp camera. Dùng reverse proxy HTTPS hoặc `-SslCert`/`-SslKey` với chứng chỉ thiết bị tin cậy. Khai báo origin app trong `AI_ALLOWED_ORIGINS`; backend phục vụ web cần CSP cho phép origin AI.
- Chưa kiểm thử camera trước/sau và tiếng đọc trên điện thoại vật lý. Đã chuẩn bị Android SDK và kiểm tra build Android v8; chưa build iOS. Chi tiết build và giới hạn đo thực tế tại [báo cáo v8](../archive/CAMERA_LANDMARK_V8_20261019.md).

## Kiểm chứng

- Flutter: **104 tests** qua, Dart phần camera/microphone sạch, JavaScript web build ở `build/ai-web`; chưa publish.
- Python: **16 tests** qua: pixels/stride/rotation, OpenCV, hàng chờ mới nhất, nhãn đúng chế độ, nguồn TRAIN, worker ảnh, chống kết quả cũ và chống hủy lặp review chậm.
- Replay socket thật giữ timestamp, từ chối gói đảo thứ tự, tách phiên mới, có vùng tay và optical flow.
- Báo cáo ở `ai_service/reports/camera_20261017/`: `latency_comparison.json`, `backpressure_smoke.json`, `vision_smoke.json`. Tổng hợp ở `ai_service/integration_verification.json`.

```powershell
ai_service\.venv\Scripts\python -m unittest discover -s ai_service -p "test_*.py"
ai_service\.venv\Scripts\python -m ai_service.smoke_stream
ai_service\.venv\Scripts\python -m ai_service.smoke_backpressure
flutter test
```

Model vẫn nhận diện từ vựng đã train. Tối ưu camera và thêm VLM không thay dữ liệu TRAIN đa dạng và không biến model hiện tại thành bộ dịch câu ký hiệu liên tục đã kiểm định.

Tham khảo: [camera](https://pub.dev/packages/camera), [flutter_tts](https://pub.dev/packages/flutter_tts), [LM Studio structured output](https://lmstudio.ai/docs/developer/openai-compat/structured-output).
