# Deploy môi trường TEST lên Render (Docker, gói Free)

Chỉ dành cho môi trường test (Atlas `signvoice_test`, tên miền `test.signvoice.id.vn`). Không dùng cho production, không trỏ vào dữ liệu thật. Mọi bí mật nhập trên Render dashboard; repo không chứa giá trị bí mật.

## Kiến trúc

- Một container (`Dockerfile` ở gốc repo, Node 22 Alpine, chạy user `node`, không root):
  - `backend/scripts/start-render-test.cjs` kiểm tra cấu hình, khởi động Next.js standalone tại `127.0.0.1:3004`, rồi backend Express tại `$PORT` (10000). Backend proxy trang web sang Next như môi trường test cục bộ.
  - `HEALTHCHECK` và `healthCheckPath` dùng `/health/live`. Không dùng `/health/ready` vì endpoint này phụ thuộc DB: khi Atlas chập chờn, Render sẽ khởi động lại container liên tục.
- `render.yaml` (Blueprint): 1 web service `signvoice-test`, `runtime: docker`, `plan: free`, `autoDeploy: false`, domain `test.signvoice.id.vn`.
- Next chỉ build standalone khi có `NEXT_OUTPUT=standalone`, biến này chỉ được đặt trong Dockerfile. `next start` cục bộ không đổi.

## Giới hạn của bản test cloud

| Hạng mục | Trạng thái |
|---|---|
| Nhận diện ký hiệu qua camera (AI Python) | **Tắt**. Dịch vụ `ai_service` (~1,4 GB, 480–670 MB RAM) không chạy được trên 512 MB. `/sign-ai/*` trả `503 AI_UNAVAILABLE` kèm thông báo tiếng Việt. Trang camera vẫn mở được, nhưng không nhận diện được. |
| Video/ảnh từ điển | **Có trong image** (nhánh `deploy/render-test`): 20.543 file, ~507 MB trong `deploy/sign-library-media/`, chép vào `/app/.runtime/sign-library-media` (root, chỉ đọc). Chỉ gồm file mà DB test tham chiếu. Backend vẫn chỉ phục vụ file thuộc mục PUBLISHED. |
| Ảnh đại diện tải lên | Lưu trên đĩa tạm của container và mất khi container khởi động lại hoặc deploy lại. |
| Email (quên mật khẩu) | Chưa cấu hình SMTP nên không gửi được mail. |
| Gói Free | Service ngủ sau 15 phút không có truy cập. Request đầu tiên sau đó đánh thức service, mất khoảng 1–2 phút (khởi động ~45–80 giây, cộng vài giây render trang đầu). |
| Tải đồng thời | Proxy Next chỉ cho tối đa 4 trang render cùng lúc. Vượt mức thì trả `503` kèm `Retry-After`, đủ cho vài người xem demo. |

Đo trên máy (container giới hạn `--memory=512m --cpus=0.1`, gần với gói Free):

- Image ~1,37 GB khi giải nén (~0,5 GB là media; bản không media ~325 MB). Build cục bộ khi cache lạnh ~100 giây. Đã kiểm `/sign-media/*` (jpg 200, mp4 200 và 206 với Range, tên lạ 404).
- RAM khi chạy 105–165 MiB (162 MiB sau khi phục vụ media), sau khi đăng nhập và tải trang song song.
- `/health/live` sẵn sàng sau 46–80 giây.
- Trang `/`, `/tu-dien`, `/dang-nhap` mất 1–7 giây sau bước làm nóng.

### Media trong image

- Thư mục `deploy/sign-library-media/` chỉ tồn tại trên nhánh `deploy/render-test`; `.gitignore` mở riêng `*.mp4` cho thư mục này. Không merge vào `dev`.
- Repo phình ~0,5 GB (nhiều commit nhỏ để push HTTPS không timeout); clone và build image chậm hơn, image lớn hơn ~0,5 GB.
- Cập nhật: lấy danh sách file từ `/api/v1/dictionary` của DB test (mọi `videoUrl`/`thumbnailUrl`/`imageUrls` dạng `/sign-media/<file>`), chép đúng các file đó từ `.runtime/sign-library-media` vào `deploy/sign-library-media/`, commit thành nhiều phần nhỏ.
- Hướng khác nếu repo quá nặng: object storage (R2/S3) và đổi URL trong DB test (task riêng).

## Thay đổi guard (giữ nguyên guard production)

- `DEPLOY_TARGET=render-test` chỉ được đọc từ process env (Dockerfile đặt). Giá trị này trong file env bị bỏ qua.
- Backend chỉ chấp nhận `DEPLOY_TARGET=render-test` khi đủ cả ba điều kiện: `NODE_ENV=test`, cờ Atlas do launcher bật, và cờ này đi qua guard. Mọi giá trị khác, hoặc khi đang ở production/development, đều làm backend dừng.
- Database phải đúng `signvoice_test` (mongodb+srv, `*.mongodb.net`, TLS, không proxy). Launcher dùng chung hàm `assertTestAtlasUri` với launcher test cục bộ.
- Image không có `backend/.env` hay `.env.production.local`, nên việc so khớp với các file đó được thay bằng **ghim cluster**: host SRV trong `MONGODB_URI` phải trùng chính xác `TEST_ATLAS_CLUSTER_HOST`. Thiếu, để trống hoặc sai đều dừng (fail-closed).
- Chỉ chế độ này mới lắng nghe `0.0.0.0` (Render cần như vậy). Các chế độ Atlas khác vẫn chỉ lắng nghe loopback.
- JWT phải ≥ 32 ký tự và hai secret phải khác nhau, dù `NODE_ENV=test`.
- Rate limit đăng nhập giữ mức production (`AUTH_RATE_LIMIT_ENFORCE_IN_TEST=true`). Swagger tắt.
- Log che URI MongoDB và mật khẩu (dùng chung `redactConsole` với launcher cục bộ).

## Các bước chủ dự án làm

### 1. Atlas (project SignVoice_Testing, Cluster0)

1. **Database Access → Add New Database User**: tạo user riêng cho Render (ví dụ `render-test`), mật khẩu mạnh, tự sinh.
   - Specific privileges: `readWrite` trên `signvoice_test` và `signvoice_test_control` (backend có thể ghi chuỗi phiên ở DB điều khiển; chỉ cấp `read` thì có thể báo lỗi khi chạy).
   - Không cấp quyền admin, không cấp quyền trên DB khác.
2. **Network Access → Add IP Address**: gói Free của Render không có IP tĩnh, nên phải thêm `0.0.0.0/0`.
   - Chỉ làm việc này trên cluster test. Không bao giờ làm trên cluster chính.
   - Cluster test vẫn được bảo vệ bởi user riêng có quyền tối thiểu.
3. Lấy connection string SRV của user mới, thêm `/signvoice_test` vào sau host. Không dán chuỗi này vào chat, tài liệu hay commit.

### 2. Render

1. Tạo tài khoản Render, kết nối GitLab (Account Settings → Git providers) và cấp quyền repo SignVoice.
2. **New → Blueprint**, chọn repo và nhánh muốn deploy. Render đọc `render.yaml`.
3. Điền các biến `sync: false`:
   - `MONGODB_URI`: chuỗi ở bước 1.3.
   - `TEST_ATLAS_CLUSTER_HOST`: phần host của chuỗi đó (dạng `cluster0.xxxxx.mongodb.net`, không có user/mật khẩu).
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: để trống nếu demo không cần đăng nhập Google.
4. Các biến khác đã có sẵn:
   - `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`: Render tự sinh (`generateValue`), khác hẳn secret ở máy.
   - `PUBLIC_ORIGIN=https://test.signvoice.id.vn`.
   - `TRUST_PROXY=1`.
   - `NODE_OPTIONS`.
5. **Apply**. Vì `autoDeploy: false`, lần sau muốn cập nhật thì bấm **Manual Deploy** sau khi code đã được duyệt và merge.
6. Xem log deploy. Khởi động đúng sẽ có các dòng `Database: signvoice_test`, `Host: [redacted]`, `Server is running`.

### 3. Tên miền `test.signvoice.id.vn` (VinaHost)

1. Render: service → **Settings → Custom Domains**. Blueprint đã khai báo `test.signvoice.id.vn`; nếu chưa có thì bấm Add và nhập tên này.
2. VinaHost → quản lý DNS của `signvoice.id.vn`: **thêm một bản ghi**:
   - Loại `CNAME`, tên `test`, giá trị `signvoice-test.onrender.com` (đúng tên host Render hiển thị), TTL mặc định.
   - **Không sửa hoặc xóa** bản ghi hiện có của domain gốc (`@`, `www`, MX…).
3. Bấm **Verify** trên Render. Sau khi DNS lan truyền (vài phút đến vài giờ), Render tự cấp chứng chỉ TLS (Let's Encrypt).
4. Trong lúc chờ DNS, địa chỉ `*.onrender.com` vẫn đăng nhập được: launcher thêm nó vào CORS. Riêng cookie, OAuth và link đặt lại mật khẩu luôn dùng `PUBLIC_ORIGIN`.

### 4. Google OAuth (tùy chọn)

- Muốn bỏ: để trống hai biến Google. Đăng nhập Google khi đó không khả dụng (backend trả `OAUTH_DISABLED`); đăng nhập email/mật khẩu không bị ảnh hưởng.
- Muốn dùng: nên tạo OAuth client riêng cho test trong Google Cloud Console, rồi khai báo:
  - Authorized JavaScript origin: `https://test.signvoice.id.vn`
  - Authorized redirect URI: `https://test.signvoice.id.vn/api/v1/auth/oauth/google/callback`
  - Sau đó điền client id/secret vào Render và deploy lại.

### 5. Kiểm tra `TRUST_PROXY` sau deploy

Render chuyển tiếp qua proxy và **nối thêm** vào `X-Forwarded-For` chứ không xóa header của client. Với `TRUST_PROXY=1`, backend lấy địa chỉ do proxy cuối cùng ghi vào, nên client không giả được.

Cách kiểm tra: đăng nhập sai liên tục từ hai mạng khác nhau. Mạng thứ hai không được bị chặn vì lượt sai của mạng thứ nhất. Nếu bị chặn, nghĩa là mọi request đang dùng chung một IP proxy; khi đó báo Lead để điều chỉnh, **không** dùng `true`.

## Ngủ/thức (cold start)

- Sau 15 phút không truy cập, Render cho service ngủ. Request kế tiếp thấy trang chờ của Render khoảng 1–2 phút.
- Khi khởi động, launcher tự làm nóng `/` và `/tu-dien` sau khi mở cổng, nên trang đầu tiên không bị quá hạn.
- Trước buổi demo, mở trang trước vài phút. Có thể đặt một monitor ping `/health/live` mỗi 10 phút để giữ service thức, nhưng việc này tiêu giờ chạy miễn phí hằng tháng của Render; chỉ bật trong thời gian demo.

## Rollback và tắt

- **Rollback:** service → **Events** → chọn deploy trước đó → **Rollback**.
- **Tạm tắt:** **Settings → Suspend Web Service**. Bật lại bằng Resume.
- **Gỡ hẳn:**
  1. Xóa service trên Render.
  2. Xóa CNAME `test` ở VinaHost.
  3. Trên Atlas, xóa user `render-test` và bỏ `0.0.0.0/0` khỏi Network Access.
- **Nghi lộ bí mật:**
  1. Đổi mật khẩu user Atlas rồi cập nhật `MONGODB_URI` trên Render.
  2. Bấm Generate lại hai JWT secret (mọi phiên đăng nhập sẽ bị đăng xuất).
  3. Deploy lại.

## Chạy thử image trên máy

```powershell
docker build -t signvoice-render-test:local .
# Nạp biến vào môi trường của tiến trình (không ghi file, không in ra), rồi chuyển tiếp bằng -e TÊN (không kèm giá trị):
docker run --rm -p 10000:10000 --memory=512m --cpus=0.1 `
  -e MONGODB_URI -e TEST_ATLAS_CLUSTER_HOST -e JWT_ACCESS_SECRET -e JWT_REFRESH_SECRET `
  -e RENDER_EXTERNAL_URL=http://localhost:10000 -e RENDER_TEST_ALLOW_HTTP=true signvoice-render-test:local
```

`RENDER_TEST_ALLOW_HTTP=true` chỉ cho phép origin HTTP loopback khi chạy trên máy. Không đặt biến này trên Render.

### Template luyện camera (V8, chưa duyệt thủ công)

- `deploy/sign-templates/` chứa manifest đã lọc FAILED và 3.667 template JSON được kiểm schema/mask/features/SHA-256; 3.668 entry dùng chung 3.667 media. Tổng 42.360.934 byte (~40,40 MiB), chưa có `.json.gz`; không kèm raw/input/progress/lock.
- Stage `sign-template-assets` dùng `node:22-bookworm-slim`, tạo `/templates` kể cả khi nguồn vắng, đặt file 0444/thư mục 0555 rồi chép vào `/app/.runtime/sign-templates`; `CAMERA_TEMPLATE_DIR` trỏ tới đây. Runtime vẫn user `node`, asset root-owned; không mount volume writable đè thư mục này.
- `.dockerignore` chỉ mở JSON/gzip của thư mục curate; giữ allowlist video/ảnh từ điển hiện có bằng rule mở lại riêng sau `deploy/**`. Không đặt file khác vào thư mục curate vì glob JSON không tự kiểm tên hash.
- Tất cả vẫn `NEEDS_REVIEW`, `calibrated:false`, không tự bật `CAMERA_TEMPLATE_STATUSES`: mặc định READY sẽ chặn toàn bộ gói này. Chỉ owner mới quyết định pilot và nghiệm thu/manual QC/calibration; phân loại tự động không thay thế READY.
- Kiểm V8: 16/16 test sign-template/sign-media PASS với Mongo tạm cô lập. Docker daemon không sẵn sàng nên chưa xác minh build khi có/vắng assets, quyền runtime thực tế hoặc HTTP từ image; kiểm tĩnh được ghi trong `E:\WorkSpace\SignVoice\V8-template-qc-report.md`.
