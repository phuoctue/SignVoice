# Chạy local

Cần Node.js 22.18+ (npm 10+), Flutter, Python 3.11, MongoDB và `mongosh`. Chạy các lệnh PowerShell từ thư mục gốc.

Mở một cửa sổ PowerShell và giữ MongoDB chạy trong lúc dùng SignVoice:

```powershell
New-Item -ItemType Directory -Force .runtime/mongo-local | Out-Null
mongod --bind_ip 127.0.0.1 --port 27017 --replSet rs0 --dbpath .runtime/mongo-local
```

Trong cửa sổ thứ hai, khởi tạo replica set một lần cho thư mục dữ liệu mới:

```powershell
mongosh "mongodb://127.0.0.1:27017/admin?directConnection=true" --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
```

Cấu hình URI loopback, hai khóa JWT phát triển và các biến `SESSION_CHAIN_*`
trong `backend/.env` theo [README](../README.md). Chuẩn bị AI và khởi động:

```powershell
.\scripts\setup-ai-service.ps1 -Python (py -3.11 -c "import sys; print(sys.executable)")
.\scripts\start-signvoice.ps1 Local
```

| URL | Chức năng |
| --- | --- |
| `http://127.0.0.1:3002/` | Trang giới thiệu Next.js |
| `http://127.0.0.1:3002/tu-dien` | Từ điển công khai |
| `http://127.0.0.1:3002/legacy-web#/home` | Đăng nhập và đồng ý dùng thử trong Flutter |
| `http://127.0.0.1:3002/api/v1/dictionary` | Express API |
| `http://127.0.0.1:3002/sign-ai/health` | AI qua Express (dịch vụ AI ở cổng 8001) |
| `http://127.0.0.1:3003/health` | Next.js nội bộ |

Các liên kết Flutter cũ như `/#S05` và liên kết đặt lại mật khẩu vẫn dùng được. Khi bật Next.js, `/app` được dành cho ứng dụng Vite sau này. Launcher build Next.js, Flutter Web và backend. Với `-SkipBuild`, launcher dùng kết quả build hiện có, hoặc dùng Next dev nếu chỉ thiếu bản build Next.js. Dùng `-WebsitePort 3013` để đổi cổng nội bộ Next.js và `-NoWebsite` để Express mở Flutter trực tiếp.

Để thêm dữ liệu minh hoạ, đặt cùng URI loopback của backend trong cửa sổ chạy lệnh seed. Chạy lại giữ nguyên các mục đã có.

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/signvoice?replicaSet=rs0&directConnection=true'
npm --prefix backend run db:seed:local-dictionary
```

Dừng Express và Next.js:

```powershell
.\scripts\stop-public-server.ps1 -Local
```

MongoDB dừng bằng Ctrl+C trong cửa sổ chạy `mongod`. AI dùng chung tiếp tục chạy ở cổng 8001.
