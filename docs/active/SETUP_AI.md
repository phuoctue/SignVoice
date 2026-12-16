# Chạy SignVoice và AI trên máy khác

Host Linux ARM64 trên Oracle Always Free: [AI_HOST_ORACLE.md](AI_HOST_ORACLE.md), gồm cloud-init, HTTPS và biến môi trường proxy. Đây là kit ứng viên cần gate container/review trước khi bật.

> **Ứng viên GSIGN chờ review:** A/B/E đã đạt; C được Lead chấp nhận **không có lỗi mới** vì bốn lỗi Flutter tái hiện trên base sạch `876cb88f`. D **PROVISIONAL PASS** theo năm cặp đo cùng host có tải (370 ms so với toolkit 1.985 ms), còn chờ xác nhận khi máy rảnh. Chỉ dùng trong môi trường kiểm thử riêng cho đến khi được duyệt; chưa merge/deploy và Render TEST chưa có tiến trình AI.

## 1. Chuẩn bị

- Windows x64, Git, Python **3.11 x64**, Flutter **3.47.6 stable / Dart 3.13.5** (phiên bản đã kiểm thử) trên PATH, Chrome và Node.js **20+ / npm 10+**. `pubspec.yaml` yêu cầu Dart từ 3.13.2. Chạy `flutter doctor` và xử lý các mục của nền tảng muốn dùng. Python/TensorFlow chạy CPU, không bắt buộc NVIDIA/CUDA.
- Android: cài Android Studio, Android SDK, Flutter/Dart plugin; khai báo `ANDROID_HOME` tới SDK của chính máy bạn. Không sao chép `android/local.properties` hoặc `.venv` từ máy khác.
- Chuẩn bị vài GB ổ trống cho Python/TensorFlow, Flutter/Gradle và model. Lần đầu tải thư viện cần Internet; model runtime ZIP khoảng **67.8 MiB**, không phải dataset TRAIN 46 GB.

```powershell
git clone --branch dev https://github.com/phuoctue/SignVoice.git
cd SignVoice
flutter pub get
.\scripts\setup-ai-service.ps1
```

Nếu `python` mặc định không phải 3.11, truyền đường dẫn của bạn:

```powershell
.\scripts\setup-ai-service.ps1 -Python 'C:\duong-dan-python311\python.exe'
```

Script tạo môi trường Python riêng và tải [model release 181 từ](https://github.com/phuoctue/SignVoice/releases/tag/models-181-camera640-v1). ZIP, từng file và manifest đều được kiểm tra checksum trước khi cài. Tải gián đoạn: chạy lại lệnh setup để tiếp tục. Có ZIP từ đúng release thì dùng `-ModelArchive 'D:\Downloads\SignVoice_Runtime_181_camera640.zip'`. Không trộn file từ các lần train khác nhau.

Model nằm trong `ai_service/models/runtime_181_camera640`. Lựa chọn cục bộ nằm trong `.runtime/ai-model-selection.json` và dùng đường dẫn tương đối. Nếu máy đã có lựa chọn riêng, setup giữ nguyên; chỉ chạy `python -m ai_service.install_model --activate` bằng Python trong `.venv` khi muốn chủ động thay lựa chọn. Khởi động lại service sau khi chủ động đổi model; setup không thay tiến trình đang chạy.

### Word mode 208 từ và môi trường tách biệt

Setup đồng thời gọi `scripts/setup-gesturesign.ps1`: tạo `ai_service/.venv-gesturesign`, cài MediaPipe legacy Holistic **0.10.21**, NumPy **1.26.4**, OpenCV contrib **4.11.0.86**, ONNX Runtime CPU **1.24.4** theo requirements/lock riêng trong `ai_service/gesturesign_runtime/`. Không cài các pin này vào `.venv` chính: protobuf <5 của Holistic xung đột protobuf >=6.31.1 của TensorFlow 2.21. Engine Tasks 0.10.32 và bộ model 181 cũ vẫn cần cho chữ, số, `all` và fallback.

Hai file word model đã đóng gói ở `ai_service/models/gesturesign_208/`; setup kiểm SHA256/bytes trong `ai_service/gesturesign_bundle.json`. Không cần dữ liệu quay riêng, toolkit, Colab hoặc train trên máy. Có thể chỉ dựng word venv bằng `.\scripts\setup-gesturesign.ps1 -Python <python311.exe>`.

Mặc định `AI_WORD_GESTURESIGN=1` nhận dạng **208 từ**. Muốn quay về word engine cũ, đặt `$env:AI_WORD_GESTURESIGN='0'` trước khi khởi động tiến trình do bạn quản lý. Đặt lại `1` để dùng model mới. Không đổi tiến trình của người khác; cờ không thay engine đã nằm trong RAM. `AI_GESTURESIGN_PYTHON` cho phép chọn Python word venv khác; `AI_GESTURESIGN_MODEL_DIR` cho phép chọn bản sao model khác đã kiểm checksum. Đổi model/labels cần cập nhật descriptor và chạy lại gate A–E, giữ 208 nhãn cùng thứ tự từ điển; xem [hợp đồng và giới hạn](CAMERA_AI_SERVICE.md#gesturesign-208-gsign-16122026).

Giới hạn: 8 fps, cửa sổ 3 giây, tối đa 25 landmark frames; hạ tay sau ký hiệu để bắt đầu lượt kế tiếp. Worker được làm nóng trước khi health sẵn sàng, tái dùng nhưng reset Holistic/buffer/event trước mỗi client; khởi động lạnh có thể chậm khi máy đang tải cao. Mặc định tối đa một phiên (`AI_MAX_SESSIONS=1`, cho phép 1–2). Model chỉ trả 208 từ đã học, score chưa hiệu chuẩn; chữ/số đi qua engine cũ. Render TEST Free vẫn không chạy AI; không bật trả phí hay sửa Docker trong thay đổi này.

GestureSign: MIT, **Copyright (c) 2026 Shashank Yadav**, [nguồn upstream](https://github.com/shashank11yadav/GestureSign), commit `26e8fa4aabb238e4ae54483ed49a0b37b1388d34`; bản feature/resample nguyên gốc và LICENSE ở `ai_service/vendor/gesturesign/`.

### Đo lại gate D trên máy rảnh

Chạy một AI service kiểm thử riêng ở `127.0.0.1:8011`, với flag 1 và hai venv đã setup. Chuẩn bị toolkit gốc của chủ dự án (gồm `tools/profile_http.py`, `tools/bench_live_results.json`, `source_runtime` và model/public samples). Từ root project, khi máy rảnh chạy một lệnh, thay đường dẫn toolkit theo máy:

```powershell
.\ai_service\.venv\Scripts\python.exe -m ai_service.verify_gesturesign_latency --toolkit 'E:\WorkSpace\SignVoice\vsl200_toolkit' --word-python '.\ai_service\.venv-gesturesign\Scripts\python.exe' --service-url http://127.0.0.1:8011 --reference-port 5341 --pairs 5 --output "$env:TEMP\signvoice-gsign\quiet-latency.json"
```

Script Windows đo CPU host một giây trước mỗi lượt, đổi thứ tự hai route giữa các cặp, ghi median sau ký và từng công đoạn. Nó tự mở/dừng reference riêng ở 5341 với kho cá nhân trống trong TEMP; không dừng server khác và từ chối cổng chủ dự án 8001/5340. Public clip “giây” được gửi 8 Hz trong ba giây; WebSocket thêm tám khung đen để kết thúc ký. `idle_host_confirmed` chỉ là chỉ báo CPU trước mọi lượt <15%; cần xem tải thực tế và kết quả, không tự coi đây là nghiệm thu. Python chạy script là venv chính có websockets; `--word-python` dành cho reference Holistic 0.10.21.

## 2. Chạy AI độc lập

Terminal 1, tại thư mục project:

```powershell
.\scripts\start-ai-service.ps1
```

Giữ terminal mở. Terminal khác:

```powershell
Invoke-RestMethod http://localhost:8001/health
.\ai_service\.venv\Scripts\python.exe -m ai_service.verify_install
```

Kết quả mặc định: `ready=true`, `word_classes=208`, `word_engine=gesturesign_208`. Khi `AI_WORD_GESTURESIGN=0`: `word_classes=181`, `word_engine=probability_ensemble`. Manifest legacy vẫn là `af23aa8892a736db57dedf4ac0e688cdc22da1fbe160dfbcd937e05da2f8609b`; word ONNX mới có SHA256 `16e16c78c156455e3e8b15a06993d12534dc38746ac8937e45a4fdab626792dc`. `verify_install` gửi ảnh đen qua WebSocket của cả bốn chế độ để kiểm tra đường truyền/bộ dò; không mở webcam, không cần video riêng và không đo accuracy. Không cần LM Studio, GPU hoặc Google Drive. Service có thể warm up TensorFlow/Holistic vài giây.

## 3. Backend cho đăng nhập và dùng thử

AI không cần MongoDB, nhưng giao diện đầy đủ (kể cả **Dùng thử không cần tài khoản**) cần backend. Máy khác phải tự cấu hình database và secrets; repo không chứa tài khoản hay `.env` của máy phát triển.

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

Sửa `.env`: nhập **hai** giá trị ngẫu nhiên khác nhau vào `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (mỗi giá trị ít nhất 32 ký tự). Sinh mỗi giá trị bằng lệnh sau, chạy hai lần:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Dùng MongoDB replica set riêng. Với Docker Desktop, cấu hình local có sẵn:

```powershell
docker compose up -d --wait
npm run dev
```

Compose mở MongoDB **chỉ trên 127.0.0.1:27017**, tự tạo replica set `rs0`; URI mẫu đã khớp cấu hình này. Đây là database phát triển local, không dùng cấu hình không xác thực này cho máy chủ public. Nếu đã có MongoDB trên cổng 27017, dùng instance replica set đang có và sửa URI; không chạy thêm container trùng cổng. MongoDB Atlas cũng dùng được khi điền URI riêng và cho phép IP máy của bạn.

Kiểm tra `http://localhost:3000/api-docs`. SMTP và Google OAuth là tùy chọn; cần thông tin riêng nếu bật các chức năng đó. Không commit `.env`.

## 4. Web Next.js

Chạy từ thư mục project (launcher tự bật backend và dùng lại AI đang chạy):

```powershell
.\scripts\start-signvoice.ps1 Local
```

Mở `http://127.0.0.1:3002/dang-nhap`; Next chạy nội bộ ở cổng 3003 và AI ở cổng **8001**. Chọn Dùng thử/đăng nhập, mở Ký hiệu → Giọng nói và bấm cấp quyền camera. Quyền camera thật do trình duyệt/OS quyết định; nếu trước đó đã cấp, trình duyệt có thể không hỏi lại. Mở cài đặt website để thu hồi/cấp lại.

Cổng Next bận: dùng `-WebsitePort 3013`. Tránh mở hai ứng dụng cùng chiếm webcam. TTS phụ thuộc giọng tiếng Việt được cài trên thiết bị/trình duyệt.

## 5. Android emulator và điện thoại

- **Medium Phone:** bật AVD trong Android Studio, rồi `./scripts/run-ai-emulator.ps1 -AvdName Medium_Phone`. Script dò Flutter trên PATH và SDK qua `ANDROID_HOME`, `ANDROID_SDK_ROOT` hoặc thư mục SDK mặc định. Có thể truyền `-SdkPath` và `-FlutterPath` nếu cài chỗ khác. Emulator dùng `10.0.2.2:8001` cho AI, `10.0.2.2:3000/api/v1` cho backend; localhost trong emulator không phải PC. Cấu hình camera AVD thành Webcam nếu cần xem tay thật. FPS máy ảo không đại diện cho điện thoại thật.
- **Điện thoại qua USB:** bật USB debugging, chạy `./scripts/connect-android-usb.ps1`; script thiết lập adb reverse cho cổng backend/AI. Dùng đúng device ID từ `flutter devices`, chạy `flutter run --profile -d <ID> --dart-define=API_BASE_URL=http://127.0.0.1:3000/api/v1 --dart-define=AI_SERVICE_URL=http://127.0.0.1:8001`.
- **APK qua Wi-Fi:** AI vẫn chạy trên PC/server, không được nhúng toàn bộ TensorFlow vào APK. Chạy service với `-ListenHost 0.0.0.0`, mở firewall đúng mạng riêng và dùng IP LAN của PC cho hai URL. Build bằng `scripts/build-ai-android.ps1 -ApiBaseUrl http://IP-PC:3000/api/v1 -AiServiceUrl http://IP-PC:8001`. Máy phải cùng mạng. Không dùng URL `10.0.2.2` trên điện thoại thật.
- **Web trên điện thoại:** cần HTTPS cho quyền camera; xem [PUBLIC_AI_CONVEYOR.md](../active/PUBLIC_AI_CONVEYOR.md). Cài Conveyor và cấu hình tài khoản tunnel riêng; `.tools` và tài khoản tunnel của máy phát triển không được đưa lên Git. `scripts/start-public-server.ps1` chạy frontend/backend/proxy AI, sau khi dependencies/backend/model đã cài. URL tunnel mỗi máy có thể khác.

## Kiểm tra và giới hạn

```powershell
.\ai_service\.venv\Scripts\python.exe -m unittest discover -s ai_service -t . -p 'test_*.py'
flutter test
```

Chỉ kiểm thử camera sau khi health báo ready; nhãn đang hỗ trợ đọc từ model, không dựa vào từ điển demo trong app. Chế độ từ/cụm từ còn cần dữ liệu đa dạng và kiểm thử webcam độc lập; không dùng accuracy TRAIN/VAL để cam kết accuracy trên người mới. Model này nhằm tái lập đúng phiên bản đang sử dụng, không phải tuyên bố nhận đúng mọi từ hay mọi thiết bị. Các nguồn dữ liệu huấn luyện được ghi trong báo cáo; kiểm tra điều khoản của từng nguồn trước khi tái sử dụng thương mại/phân phối tiếp.
