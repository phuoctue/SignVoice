# Chạy SignVoice local và public

> **CẢNH BÁO PHÁT HÀNH.** Từ commit `f0748aa`, Express không còn phục vụ giao diện Flutter. Production hiện chạy bản R7 với Flutter ở `/`. Nếu deploy từ mã này khi Next chưa chạy và chưa đặt `NEXT_PROXY_ENABLED=true` cùng `NEXT_PROXY_ORIGIN`, các trang web, kể cả `/`, trả **404**. Next là **điều kiện bắt buộc** trước khi phát hành. Đường lui: tag `pre-flutter-web-removal`.

Mở PowerShell tại `E:\WorkSpace\SignVoice\SignVoice`. Yêu cầu đã cài dependencies
backend/Next.js và model AI bằng hướng dẫn setup hiện có.

## Một lệnh mỗi chế độ

```powershell
.\scripts\start-signvoice.ps1 Local
```

Mở `http://localhost:3002`: giao diện release + backend và media cùng origin,
AI chạy riêng cổng8001. Không cần Conveyor hoặc mở thêm terminal. Vẫn cần mạng
cho MongoDB cloud và dịch vụ nhận giọng nói khi thiết bị yêu cầu.

```powershell
.\scripts\start-signvoice.ps1 Public -TrustProxy loopback
```

Conveyor chuyển truy cập HTTPS vào Express (3001). Express phục vụ API và
proxy giao diện Next production trên `127.0.0.1:3005`, với AI ở cổng 8001.
Mở `/dang-nhap` trên URL HTTPS được in ra. Có thể đặt cổng Next riêng bằng
`-WebsitePort <cổng>`. `backend/start-3001.js` dùng Next ở cổng 3006 để không trùng cổng 3005 này.
Lệnh trực tiếp là `.\scripts\start-public-server.ps1 -TrustProxy loopback`.

Đã có build và chỉ muốn bật lại server, không lấy thay đổi source mới:

```powershell
.\scripts\start-signvoice.ps1 Local -SkipBuild
.\scripts\start-signvoice.ps1 Public -SkipBuild -TrustProxy loopback
```

Public cần bản build Next production. Chế độ Public và `backend/start-3001.js` luôn đặt
`WEBSITE_INDEXABLE=false`: đúng cho URL tunnel tạm. Khi phát hành trên tên miền chính thức,
tiến trình Next ở đó phải tự đặt `WEBSITE_INDEXABLE=true` cùng `WEBSITE_CANONICAL_ORIGIN`,
nếu không công cụ tìm kiếm sẽ không lập chỉ mục trang web.
Muốn cập nhật source, chạy lại lệnh không có `-SkipBuild`, rồi tải lại trang.
Nếu đồng thời build cả hai chế độ, hãy chạy tuần tự để tránh ghi cùng thư mục build.

## Dừng

```powershell
.\scripts\stop-public-server.ps1 -Local
```

Dừng server local3002, giữ AI để không ảnh hưởng chế độ khác.

```powershell
.\scripts\stop-public-server.ps1 -KeepServices
```

Dừng Express và Next của Public, giữ AI và tunnel. Muốn dừng cả các dịch vụ do script
public quản lý, dùng `.\scripts\stop-public-server.ps1` khi không có app khác dùng AI.
Script không tự dừng AI/tunnel do người dùng mở riêng.

## Debug ứng dụng Android, r/R

Chạy riêng ba terminal khi cần debugger/hot restart trên máy ảo Android:

Terminal 1, tại thư mục dự án:

```powershell
cd backend
npm run dev
```

Terminal 2, tại thư mục dự án:

```powershell
.\scripts\start-ai-service.ps1
```

Nếu AI8001 đã sẵn sàng, không cần mở thêm bản thứ hai.

Terminal 3, tại thư mục dự án:

```powershell
flutter run -d emulator-5554 --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1 --dart-define=AI_SERVICE_URL=http://10.0.2.2:8001
```

Nhấn `R` trong terminal Flutter để hot restart. Giao diện release từ lệnh gộp không có r/R.

## Ảnh/video mẫu

Giữ `.runtime/sign-library-media` trên máy backend. Flutter resolve URL media nội bộ
theo API đang cấu hình, nên luồng văn bản → ký hiệu không phụ thuộc link Conveyor
cũ đã lưu trong từ điển. Máy khác phải có kho media này, không chỉ model AI.
URL từ điển cũ dùng trực tiếp ngoài luồng này có thể vẫn cần chạy lại importer
nếu muốn thay hostname đã lưu. Không cần import lại để chuyển local/public ở màn
văn bản → ký hiệu.
