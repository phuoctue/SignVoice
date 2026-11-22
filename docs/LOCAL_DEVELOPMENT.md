# Chạy local

Cần Node.js 22.18+ (npm 10+), Flutter và Python 3.11.

Tạo `backend/.env` từ `backend/.env.example`. Điền URI Atlas dạng `mongodb+srv` vào `MONGODB_URI`. Backend chọn database `signvoice` kể cả khi URI không có tên database. Đặt `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` là hai khóa phát triển khác nhau, mỗi khóa ít nhất 32 ký tự.

Launcher Local bổ sung các biến còn thiếu cho tiến trình backend với giá trị `SESSION_CHAIN_MODE=compat`, `SESSION_CHAIN_CONTROL_DB=signvoice_local_control` và `SESSION_CHAIN_CONTROL_COLLECTION=transitions`. Tài khoản MongoDB Atlas cần quyền đọc và ghi trên cả `signvoice` và `signvoice_local_control`. Launcher giữ nguyên tệp cấu hình và từ chối chạy Local nếu `NODE_ENV=production`. Public/production yêu cầu khai báo các biến phiên tường minh.

Backend Local không khởi chạy tác vụ gửi thông báo, xuất guest ledger (gồm giám sát độ trễ) hoặc dọn dữ liệu khách. Khi dùng Atlas, Express chỉ lắng nghe trên loopback và bỏ qua việc tạo collection hoặc cập nhật chỉ mục lúc khởi động. Đăng nhập, tạo khách và các thao tác ghi qua API vẫn ghi vào cơ sở dữ liệu đã cấu hình. Giữ cấu hình production tách khỏi `backend/.env`.

Từ thư mục cha của repo, vào thư mục gốc, chuẩn bị AI một lần rồi chạy launcher:

```powershell
cd .\SignVoice
.\scripts\setup-ai-service.ps1 -Python (py -3.11 -c "import sys; print(sys.executable)")
.\scripts\start-signvoice.ps1 Local
```

Những lần sau chỉ cần chạy `.\scripts\start-signvoice.ps1 Local`. Với Atlas, launcher kết nối trực tiếp để tra từ điển và bỏ qua bước khởi động `mongod` trên máy. Ảnh và video có URL `/sign-media/...` vẫn cần gói media đã cài trên máy.

| URL | Chức năng |
| --- | --- |
| `http://127.0.0.1:3002/` | Trang giới thiệu Next.js |
| `http://127.0.0.1:3002/tu-dien` | Từ điển công khai |
| `http://127.0.0.1:3002/dang-nhap` | Đăng nhập Next.js |
| `http://127.0.0.1:3002/legacy-web#/home` | Đăng nhập và đồng ý dùng thử trong Flutter |
| `http://127.0.0.1:3002/api/v1/dictionary` | Express API |
| `http://127.0.0.1:3002/sign-ai/health` | AI qua Express (dịch vụ AI ở cổng 8001) |
| `http://127.0.0.1:3003/health` | Next.js nội bộ |

Các liên kết Flutter cũ như `/#S05` và liên kết đặt lại mật khẩu vẫn dùng được. Các màn hình học sau đăng nhập sẽ chuyển lần lượt từ `/legacy-web` sang ứng dụng Next.js hiện có. Phương án dành `/app` cho SPA React + Vite đã được thay thế theo [quyết định về web học tập](decisions/ADR-next-learning-app.md).

Launcher build Next.js, Flutter Web và backend. Với `-SkipBuild`, launcher dùng kết quả build hiện có, hoặc dùng Next dev nếu chỉ thiếu bản build Next.js. Dùng `-WebsitePort 3013` để đổi cổng nội bộ Next.js và `-NoWebsite` để Express mở Flutter trực tiếp.

Dừng Express, Next.js, MongoDB và AI do launcher Local quản lý:

```powershell
.\scripts\stop-public-server.ps1 -Local
```

## MongoDB loopback và dữ liệu mẫu

Cài MongoDB Community Server và dùng tệp cấu hình riêng có `MONGODB_URI` trỏ đến loopback. Chạy các lệnh sau từ thư mục gốc để launcher tự khởi động `mongod` và khởi tạo replica set `rs0` khi cần.

```powershell
$localConfig = Join-Path (Get-Location) 'backend\.env.loopback.local'
.\scripts\start-signvoice.ps1 Local -LocalConfigFile $localConfig
```

Chỉ cấu hình loopback mới chấp nhận `-Seed` và `-RefreshSeed`. `-Seed` thêm 30 mục khi từ điển trống. Thêm cả `-Seed -RefreshSeed` để cập nhật tên, nghĩa và ghi chú của các mục seed nhận diện được, giữ nguyên ID và mục từ ngoài bộ seed.

Dữ liệu ở cổng 27017 được giữ trong `.runtime/mongo-local`. Cổng khác dùng `.runtime/mongo-local-<cổng>`. Lệnh dừng Local giữ các thư mục dữ liệu và các dịch vụ MongoDB hoặc AI do tiến trình khác khởi động.

Môi trường test dùng database `signvoice_test` trong project Atlas `SignVoice_Testing`. Launcher test cần Internet và IP được cấp quyền trong **Database & Network Access > IP Access List**. URI test phải dùng một host Atlas qua `mongodb+srv://` và TLS, với cluster riêng và không có SOCKS proxy. Xem [cách khởi động và các kiểm tra an toàn](active/LOCAL_TEST_ENVIRONMENT.md).

## Khôi phục từ điển thật trên Windows

Bản sao lưu `daily-20261118T151311Z` có 3.424 mục từ công khai thuộc 19 chủ đề. Cần bản sao lưu đã mã hóa, hai tệp khóa do chủ dự án quản lý, MongoDB Database Tools và OpenSSL. Nếu các công cụ chưa có trong `PATH`, truyền đường dẫn bằng `--mongorestore` và `--openssl`.

1. Giải nén gói `E:\WorkSpace\SignVoice\SignVoice-Media-20261024.zip` vào thư mục tạm. Trỏ `$mediaBundle` đến thư mục con chứa `manifest.json`. Cài các tệp đã xác minh bằng trình cài đặt hiện có.

   ```powershell
   node scripts/install-sign-library-media.cjs --project . --bundle $mediaBundle
   ```

2. Trỏ `$localConfig` đến tệp cấu hình phát triển riêng dùng MongoDB loopback với replica set một thành viên `rs0`. Đặt `$backupDirectory`, `$passphraseFile` và `$macKeyFile` thành đường dẫn tới bản sao lưu và tệp khóa. Dừng ứng dụng đang ghi dữ liệu từ điển trước khi nhập.

   ```powershell
   $localConfig = Join-Path (Get-Location) 'backend\.env.loopback.local'
   npm --prefix backend ci
   npm --prefix backend run build
   .\scripts\start-local-mongo.ps1 -ConfigFile $localConfig
   npm --prefix backend run db:restore-dictionary-local -- --config $localConfig --backup-dir $backupDirectory --passphrase-file $passphraseFile --mac-key-file $macKeyFile
   .\scripts\start-signvoice.ps1 Local -LocalConfigFile $localConfig
   ```

   Lệnh nhập chỉ chấp nhận một đích loopback với tên cơ sở dữ liệu `signvoice`, `signvoice_local` hoặc tên bắt đầu bằng `signvoice_local_`. Lệnh xác minh SHA-256 và HMAC trước khi giải mã vào thư mục riêng trên ổ E:. Nó đọc hai collection `categories` và `dictionary_entries` từ bản sao lưu vào database tạm trên chính MongoDB local, rồi nhập mục từ công khai và chủ đề đang hoạt động trong một giao dịch. Bản sao local chỉ có các trường từ điển được cho phép và đường dẫn media cùng origin.

   Lần chạy lại giữ ID và mục từ đã có, bao gồm dữ liệu mẫu. Dùng một database local mới để xem đúng số lượng của bản sao lưu. Lệnh báo số mục đã thêm và số tệp media còn thiếu, rồi dọn database và thư mục giải mã tạm. Nếu chưa có gói media, có thể nhập mục từ trước, rồi cài media khi có gói. Dùng `Local -LocalConfigFile $localConfig -Seed` nếu chỉ cần bộ 30 mục từ nhẹ.

3. Mở `/tu-dien`, tra một từ, lọc theo chủ đề và mở video. Với URL video `/sign-media/...` trên cùng origin, yêu cầu `Range: bytes=0-99` trả về HTTP 206 khi tệp đã được cài.

## Chỉ định mongod.exe thủ công

Nếu launcher không tìm thấy `mongod.exe`, tải MongoDB Community Server 8.0 (Windows x64, ZIP) và giải nén. Đặt đường dẫn đầy đủ đến `mongod.exe` bằng biến `SIGNVOICE_MONGOD` rồi chạy lại từ thư mục gốc của repo. Dưới đây là ví dụ cho bản cài đặt ở vị trí mặc định:

```powershell
$env:SIGNVOICE_MONGOD = 'C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe'
$localConfig = Join-Path (Get-Location) 'backend\.env.loopback.local'
.\scripts\start-signvoice.ps1 Local -LocalConfigFile $localConfig -Seed
```

Launcher ưu tiên đường dẫn `SIGNVOICE_MONGOD` hợp lệ, sau đó mới tìm trong `PATH` và bộ nhớ đệm MongoDB trên máy.

[Hướng dẫn cài MongoDB Community Server bằng ZIP](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-windows-zip/).
