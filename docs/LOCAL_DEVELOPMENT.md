# Chạy local

Cần Node.js 22.18+ (npm 10+), Flutter, Python 3.11 và MongoDB Community Server.

Cấu hình URI loopback, hai khóa JWT phát triển và các biến `SESSION_CHAIN_*`
trong `backend/.env` theo [README](../README.md). Ví dụ từ thư mục cha của repo, vào thư mục gốc, chuẩn bị AI một lần rồi chạy launcher:

```powershell
cd .\SignVoice
.\scripts\setup-ai-service.ps1 -Python (py -3.11 -c "import sys; print(sys.executable)")
.\scripts\start-signvoice.ps1 Local -Seed
```

Những lần sau chỉ cần `.\scripts\start-signvoice.ps1 Local -Seed`. Launcher khởi động `mongod` ở `127.0.0.1:27017` khi cần và tự khởi tạo replica set `rs0` bằng driver MongoDB của backend. `-Seed` thêm 30 mục từ mẫu nếu từ điển local đang trống. Khi bỏ `-Seed`, launcher in lệnh thêm dữ liệu mẫu nếu từ điển trống.

| URL | Chức năng |
| --- | --- |
| `http://127.0.0.1:3002/` | Trang giới thiệu Next.js |
| `http://127.0.0.1:3002/tu-dien` | Từ điển công khai |
| `http://127.0.0.1:3002/legacy-web#/home` | Đăng nhập và đồng ý dùng thử trong Flutter |
| `http://127.0.0.1:3002/api/v1/dictionary` | Express API |
| `http://127.0.0.1:3002/sign-ai/health` | AI qua Express (dịch vụ AI ở cổng 8001) |
| `http://127.0.0.1:3003/health` | Next.js nội bộ |

Các liên kết Flutter cũ như `/#S05` và liên kết đặt lại mật khẩu vẫn dùng được. Khi bật Next.js, `/app` được dành cho ứng dụng Vite sau này. Launcher build Next.js, Flutter Web và backend. Với `-SkipBuild`, launcher dùng kết quả build hiện có, hoặc dùng Next dev nếu chỉ thiếu bản build Next.js. Dùng `-WebsitePort 3013` để đổi cổng nội bộ Next.js và `-NoWebsite` để Express mở Flutter trực tiếp.

Dừng Express, Next.js và MongoDB do launcher Local quản lý:

```powershell
.\scripts\stop-public-server.ps1 -Local
```

Dữ liệu ở cổng 27017 được giữ trong `.runtime/mongo-local`. Cổng khác dùng `.runtime/mongo-local-<cổng>`. MongoDB của môi trường test, MongoDB đang được môi trường test sử dụng, MongoDB đã chạy từ trước và AI dùng chung ở cổng 8001 tiếp tục chạy.

Sau khi dừng các ứng dụng đang dùng MongoDB của môi trường test, có thể dừng tiến trình đó bằng `.\scripts\start-local-mongo.ps1 -Stop -TestEnvironment`.

## Chỉ định mongod.exe thủ công

Nếu launcher không tìm thấy `mongod.exe`, tải MongoDB Community Server 8.0 (Windows x64, ZIP) và giải nén. Đặt đường dẫn đầy đủ đến `mongod.exe` bằng biến `SIGNVOICE_MONGOD` rồi chạy lại từ thư mục gốc của repo. Dưới đây là ví dụ cho bản cài đặt ở vị trí mặc định:

```powershell
$env:SIGNVOICE_MONGOD = 'C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe'
.\scripts\start-signvoice.ps1 Local -Seed
```

Launcher ưu tiên đường dẫn `SIGNVOICE_MONGOD` hợp lệ, sau đó mới tìm trong `PATH` và bộ nhớ đệm MongoDB trên máy.

[Hướng dẫn cài MongoDB Community Server bằng ZIP](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-windows-zip/).
