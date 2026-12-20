# SignVoice

SignVoice là ứng dụng học và giao tiếp bằng ngôn ngữ ký hiệu Việt Nam. Ứng dụng dùng chung một API cho Web và Android, hỗ trợ tra cứu ký hiệu công khai, học/ôn tập, giao tiếp ký hiệu–giọng nói, tài khoản cá nhân và quản trị nội dung.

## Kiến trúc

```text
SignVoice/
├─ lib/                         Ứng dụng di động Flutter (Android)
│  ├─ app.dart                  Khởi tạo ứng dụng và route
│  ├─ core/                     Theme, navigation, link/deep-link
│  ├─ features/                 Màn hình theo nghiệp vụ
│  ├─ providers/                Trạng thái phiên và tài khoản
│  ├─ services/                 HTTP client và các service nghiệp vụ
│  └─ widgets/                  Component dùng chung và access gate
├─ apps/website/                Ứng dụng web Next.js
├─ android/                     Native Android, Firebase và MediaPipe
├─ backend/                     Node.js + Express + TypeScript
│  ├─ src/routes/               Định tuyến API
│  ├─ src/controllers/          Nhận request và trả response
│  ├─ src/services/             Auth, mail, dữ liệu người dùng và nghiệp vụ
│  ├─ src/models/               Mô hình MongoDB
│  └─ src/config/               Cấu hình môi trường, database, Swagger
├─ ai_service/                  Python service nhận diện ký hiệu
├─ test/                        Flutter widget/regression tests
├─ backend/tests/               API tests
└─ scripts/                     Lệnh chạy, build và kiểm tra local
```

Luồng chính:

```text
Trình duyệt ──> Express ──> Next.js (cổng nội bộ)

Next.js / Flutter Android ──HTTP──> Backend API ──> MongoDB
         │                                │
         └─────────── /sign-ai ───────────┴──> AI service Python
```

Backend là nguồn quyết định cuối cùng cho xác thực, quyền truy cập, phiên khách, dữ liệu học tập và giới hạn thời gian. Client chỉ giữ trạng thái hiển thị và gọi API hiện có.

## Yêu cầu môi trường

- Flutter SDK tương thích với `pubspec.yaml`.
- Dart SDK đi kèm Flutter.
- Node.js và npm.
- MongoDB Community Server cho môi trường phát triển.
- Python 3.11 và môi trường ảo của `ai_service` nếu cần nhận diện camera.
- Android Studio, Android SDK và một Android Emulator nếu chạy Android.

Kiểm tra nhanh:

```powershell
flutter doctor
node --version
npm --version
```

## Cấu hình local

Không commit secret hoặc file credential vào Git.

### Backend

Tạo `backend/.env` từ `backend/.env.example` và điền ba biến cho Local:

- `MONGODB_URI` trỏ tới MongoDB loopback và cơ sở dữ liệu phát triển, với replica set `rs0`.
- `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` dùng hai khóa phát triển khác nhau, mỗi khóa ít nhất 32 ký tự.

Khi chạy Local với MongoDB loopback, launcher bổ sung các biến còn thiếu cho tiến trình backend với giá trị `SESSION_CHAIN_MODE=compat`, `SESSION_CHAIN_CONTROL_DB=signvoice_local_control` và `SESSION_CHAIN_CONTROL_COLLECTION=transitions`. Tệp `backend/.env` được giữ nguyên. Cấu hình Public/production phải khai báo các biến phiên tường minh.

Các tính năng email, OAuth, Firebase và reset mật khẩu cần thêm biến môi trường tương ứng. `GOOGLE_APPLICATION_CREDENTIALS` phải trỏ tới file Firebase Admin JSON được lưu ngoài repository, ví dụ:

```env
GOOGLE_APPLICATION_CREDENTIALS=C:/Users/<user>/.signvoice/firebase/firebase-adminsdk.json
```

`android/app/google-services.json` là cấu hình client Android của Firebase. Nếu tạo package hoặc fingerprint Android khác, tải lại cấu hình từ Firebase Console.

### Flutter

Flutter chỉ dùng cho ứng dụng di động. Khi chạy trên Android Emulator, máy host được truy cập qua `10.0.2.2`.

## Chạy local

### Next.js + Backend + AI

[Cài dịch vụ camera](docs/active/SETUP_AI.md) để nhận dạng từ tiếng Việt bằng GestureSign 208 và nhận dạng chữ, số. ASL chạy trong trình duyệt.

Sau khi [cấu hình môi trường local](docs/LOCAL_DEVELOPMENT.md), vào thư mục gốc của repo. Ví dụ từ thư mục cha:

```powershell
cd .\SignVoice
.\scripts\start-signvoice.ps1 Local
```

Launcher dùng Atlas từ `backend/.env` nếu cấu hình URI Atlas SRV. Với MongoDB loopback, launcher khởi động replica set `rs0` khi cần và hỗ trợ `-Seed` để thêm 30 mục từ mẫu vào từ điển trống.

Mở trang giới thiệu Next.js tại `http://127.0.0.1:3002/`, từ điển tại
`http://127.0.0.1:3002/tu-dien` và đăng nhập hoặc dùng thử tại
`http://127.0.0.1:3002/dang-nhap`. Next.js chạy nội bộ ở cổng `3003`,
Express ở `3002` và AI ở `8001`.

Khởi động lại với `-SkipBuild` sau khi đã build. Dùng `-WebsitePort 3013`
để đổi cổng nội bộ của Next.js.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-signvoice.ps1 Local -SkipBuild
```

Dừng môi trường local:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/stop-public-server.ps1 -Local
```

Lệnh dừng MongoDB do launcher Local khởi động nếu môi trường test đang không dùng tiến trình đó. Dữ liệu ở cổng mặc định được giữ trong `.runtime/mongo-local`.

### Chạy backend riêng

```powershell
cd backend
npm ci
npm run dev
```

### Chạy Android trên máy tính

Khởi động emulator từ Android Studio hoặc:

```powershell
emulator -avd Medium_Phone
```

Sau khi `adb devices` hiển thị emulator ở trạng thái `device`:

```powershell
flutter pub get
flutter run -d emulator-5554 `
  --dart-define=API_BASE_URL=http://10.0.2.2:3002/api/v1 `
  --dart-define=AI_SERVICE_URL=http://10.0.2.2:3002/sign-ai
```

ID emulator có thể khác `emulator-5554`; dùng `flutter devices` để lấy ID chính xác. Với điện thoại thật, dùng địa chỉ LAN của máy chạy backend hoặc cấu hình `adb reverse` thay cho `10.0.2.2`.

## Route chính

Web dùng ứng dụng Next.js:

| Route | Mục đích |
| --- | --- |
| `/` | Trang giới thiệu Next.js |
| `/tu-dien` | Từ điển công khai Next.js |
| `/dang-nhap` | Đăng nhập và dùng thử |
| `/dang-ky` | Tạo tài khoản |
| `/app` | Tổng quan sau đăng nhập |
| `/app/tu-dien` | Thư viện ký hiệu |
| `/app/ho-so` | Hồ sơ và cài đặt |

Liên kết hash cũ của Flutter được chuyển sang màn hình Next.js tương ứng.

## Kiểm thử và kiểm tra chất lượng

### Workspace Next.js

Chạy từ thư mục gốc với Node.js 22.18+ và npm 10+.

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

Để mở website cùng Express qua một origin, dùng launcher ở phần **Chạy local**.

### Kiểm tra Flutter và backend

Flutter:

```powershell
flutter analyze
flutter test
```

Backend:

```powershell
cd backend
npm run build
npm test
```

Kiểm tra README trước khi commit hoặc push:

```powershell
node scripts/check-readme-download-links.cjs
node scripts/check-readme-download-links.cjs --ref HEAD
```

Widget test chỉ xác nhận render, tương tác, route, trạng thái lỗi/loading và responsive. Browser test phải chạy riêng trên Chrome/Playwright; không dùng widget test để kết luận FPS hoặc hiệu năng thiết bị thật.

## Bảo mật và phát hành

> **CẢNH BÁO PHÁT HÀNH.** Từ commit `f0748aa`, Express không còn phục vụ giao diện Flutter. Production hiện chạy bản R7 với Flutter ở `/`. Nếu deploy từ mã này khi Next chưa chạy và chưa đặt `NEXT_PROXY_ENABLED=true` cùng `NEXT_PROXY_ORIGIN`, các trang web, kể cả `/`, trả **404**. Next là **điều kiện bắt buộc** trước khi phát hành. Đường lui: tag `pre-flutter-web-removal`.

- Không commit `backend/.env`, `.env.test`, Firebase Admin private key, OAuth client secret, token hoặc dữ liệu database.
- Không đặt credential trong `lib/`, `android/` hoặc README.
- Không đưa liên kết tải binary, file cài đặt hoặc tunnel tạm vào README.
- Binary chỉ được phát hành qua GitHub Releases khi chủ dự án yêu cầu rõ ràng.
- Backend phải kiểm tra quyền và dữ liệu; không tin role hoặc entitlement do client gửi lên.
- Khi thay đổi schema/API, cập nhật OpenAPI và test tương ứng.

## Đóng góp

1. Tạo branch từ `dev`.
2. Giữ thay đổi nhỏ, không sửa API hoặc business logic ngoài phạm vi.
3. Chạy các kiểm tra phù hợp và README guard.
4. Commit mô tả đúng thay đổi.
5. Push branch và mở pull request.

Đơn vị vận hành: **SignVoice**. Người phụ trách: **Phạm Phước Tuệ**.
