# Public SignVoice bằng một lệnh

> **CẢNH BÁO PHÁT HÀNH.** Từ commit `f0748aa`, Express không còn phục vụ giao diện Flutter. Production hiện chạy bản R7 với Flutter ở `/`. Nếu deploy từ mã này khi Next chưa chạy và chưa đặt `NEXT_PROXY_ENABLED=true` cùng `NEXT_PROXY_ORIGIN`, các trang web, kể cả `/`, trả **404**. Next là **điều kiện bắt buộc** trước khi phát hành. Đường lui: tag `pre-flutter-web-removal`.

Tại `E:\WorkSpace\SignVoice\SignVoice`:

```powershell
.\scripts\start-public-server.ps1 -TrustProxy loopback
```

Script build Next production và backend, kiểm tra model AI và dùng lại AI hoặc Conveyor nếu đã sẵn sàng. Express (3001) proxy sang Next (`127.0.0.1:3005`) và AI (`127.0.0.1:8001`). Next nhận các thiết lập website qua danh sách biến môi trường cho phép. Dùng `-WebsitePort <cổng>` để chọn cổng Next riêng. Giữ `-TrustProxy loopback` cho chuỗi Conveyor loopback đã xác minh. Lần đầu trên máy chưa đăng nhập Conveyor, chạy `.\.tools\conveyor\conveyorcli.exe config -s` một lần.

Mở `/dang-nhap` trên URL HTTPS được in ra. Trong màn nhận diện trên điện thoại, chấp nhận yêu cầu quyền camera. Địa chỉ AI là `https://TEN.conveyor.cloud/sign-ai`. Chỉ dùng `-SkipBuild` khi đã có bản build Next production và backend. `-NoTunnel` dùng để kiểm thử cục bộ.

Dừng các tiến trình do script quản lý:

```powershell
.\scripts\stop-public-server.ps1
```

Lệnh dừng đóng Express và Next do launcher quản lý. Dùng `-KeepServices` để giữ AI và tunnel. Các tiến trình AI và Conveyor bật thủ công được dùng lại. Nếu script chưa biết URL của tunnel đã mở, truyền `-PublicOrigin https://TEN.conveyor.cloud` một lần.

## Kiến trúc

Điện thoại → HTTPS/WSS Conveyor → Node 3001 → HTTP/WebSocket loopback Python 8001. Node chỉ proxy, không nạp model. Python và backend vẫn là hai service riêng. Public proxy chỉ cho phép GET `/sign-ai/health`, POST `/sign-ai/v1/compose` và WebSocket `/sign-ai/v1/stream`; không proxy tùy ý sang host khác. Kiểm tra Origin ở edge, giữ xác thực token của AI nếu đã cấu hình. Origin của kết nối nội bộ được bỏ sau khi edge kiểm tra, nên service AI không cần thay danh sách Origin hay restart chỉ để dùng tunnel. URL public là đường dùng thử đang hoạt động, không phải APK hay triển khai server độc lập; máy tính cần bật và có mạng. Origin không thay thế đăng nhập hoặc bảo vệ URL khỏi người biết đường dẫn.

Conveyor CLI 3.10 gọi Console.Clear nên không chạy được với stdout redirect thông thường (`The handle is invalid`). Helper `scripts/conveyor-tunnel.py` dùng pywinpty 3.1.0 để cấp PTY và đọc URL; script tự cài dependency từ `scripts/requirements-public.txt` nếu thiếu. Không ghi tài khoản/mật khẩu vào mã. Trạng thái nằm trong `.runtime/public-server.json`, URL đã lưu ở `.runtime/public-settings.json`, log tunnel `.runtime/conveyor.log`, backend `public-server*.log`, AI do script mở `public-ai*.log`.

## Kiểm chứng 19/10/2026

- Build TypeScript thành công và web release thành công (148,5 giây). JS release chứa `/sign-ai`; hash model MediaPipe khớp bản nguồn.
- 10 kiểm thử Flutter qua; URL tương đối `/sign-ai` tạo WSS theo origin hiện tại, không giữ localhost của máy tính.
- 5 kiểm thử proxy qua, gồm HTTP/JSON, WebSocket đầu tiên, binary giữ nguyên, từ chối Origin lạ/host upstream ngoài loopback, và absolute-form URL do Conveyor chuyển tiếp. 4 kiểm thử web hosting qua trước đó.
- AI thật qua local proxy 3001: ready, 181 từ, ACK và result cho ảnh đen kiểm thử. Không gọi camera hoặc dùng ảnh người dùng.
- Đã kiểm tra tự khởi động AI ở cổng 8002 và dừng đúng tiến trình do script mở; AI 8001 đang chạy được giữ lại.
- Sau khi sửa absolute-form request, kiểm thử qua `https://lastaquatree3.conveyor.cloud/sign-ai/health` và WSS `/sign-ai/v1/stream` nhận ready/ACK/result thành công. URL này là tunnel của phiên thử hiện tại, không đảm bảo giữ nguyên sau khi tunnel được tạo lại.
- Đã thử khởi động lại launcher với `-SkipBuild`, dùng lại tunnel/AI và khởi động lại Node có quản lý. Chưa kiểm thử camera vật lý từ trình duyệt điện thoại; không tuyên bố FPS hay accuracy từ kiểm thử mạng.
