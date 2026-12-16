# AI host Oracle Always Free

Điều tra bổ sung ở [AI_HOST_ORACLE_INVESTIGATION.md](AI_HOST_ORACLE_INVESTIGATION.md): cùng pixel vẫn có sai khác Holistic ổn định giữa Windows/Linux, không mất môi/tay; cùng landmark Windows khôi phục đúng “chú ý”. Fresh extraction trên 36 clip Linux amd64 .18 cho feature byte-identical/cosine 1,0 ở phép kiểm core, **không thay thế gate WebSocket** hoặc fresh ARM native.

**BLOCKED: chưa triển khai, chưa được bật cloud-init hoặc proxy Render.** Linux amd64 với Holistic 0.10.21 và bản thử 0.10.18 đều đạt **28/36 top-1, 33/36 top-3**, thiếu một top-1 so với gate B. Clip “chú ý” ra “bà nội”, khác baseline Windows. Gate A trong ARM64 qua 37 cửa sổ từ landmark công khai đã cache: feature nguyên byte, cosine tối thiểu 1,0; chưa phải trích Holistic mới trên ≥10 clip ARM64. Không thay model/ngưỡng để vượt gate. Cần giải quyết sai khác này và review trước khi dùng các bước triển khai bên dưới; không suy ra hiệu năng Ampere từ QEMU.

Chủ dự án tự tạo tài khoản/VM; worker không tạo tài khoản, thay Render/DNS/database hay dùng dịch vụ trả phí. Gate yêu cầu feature nguyên byte + cosine ≥0,99 trên ≥10 clip và WebSocket ≥29/36 top-1, ≥33/36 top-3.

PyPI không có wheel Linux ARM64 cho MediaPipe 0.10.21/0.10.32. Image amd64 giữ hai pin gốc; image ARM64 thử Holistic **0.10.18** trong venv word và Tasks **1.0.0** trong venv chính. Các pin còn lại giữ theo hai lock, thêm `wheel==0.48.0` mà venv Windows có sẵn nhưng không ghi trong lock. Ngoại lệ Tasks chỉ nhận đúng manifest legacy có SHA256 đã pin; không sửa công thức feature, config Holistic, model hay nhãn. Xem [wheel .18](https://pypi.org/project/mediapipe/0.10.18/#files), [thiếu wheel .21](https://github.com/google-ai-edge/mediapipe/issues/5965). Chưa được coi thay phiên bản là đã nghiệm thu accuracy trên người ký thật.

## Tạo VM

1. Đăng ký Oracle Cloud Free Tier; chọn **home region** gần VN, ưu tiên Singapore hoặc Tokyo. Nếu báo hết capacity, thử availability domain khác hoặc thử lại sau; không chọn shape trả phí để vượt lỗi.
2. Chọn **VM.Standard.A1.Flex**, Ubuntu **22.04 hoặc 24.04 aarch64**, **2 OCPU / 12 GB** và nhãn Always Free. Không chọn AMD micro cho bộ AI này. Giữ tài khoản Free; không nâng Pay As You Go.
3. Dùng boot volume mặc định khoảng **50 GB**; tổng boot/block volume trong home region không vượt **200 GB**. Không thêm volume/backup vượt phần miễn phí hoặc chọn image có phí bản quyền. Kiểm chi phí dự kiến bằng 0 trước khi tạo.
4. Public subnet có Internet Gateway, public IPv4. Trong Security List/NSG, thêm ingress **TCP 80 và 443**, source `0.0.0.0/0`; không mở 8001/MongoDB. Giữ SSH quản trị hiện có, nên giới hạn theo IP của chủ dự án.

Hạn mức kiểm ngày 16/12/2026: 1.500 OCPU-giờ và 9.000 GB-giờ/tháng (tương đương 2 OCPU/12 GB). Kiểm lại [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) khi tạo; không dựa vào các bài cũ nói 4 OCPU/24 GB.

## Cloud-init một lần (chỉ sau khi bỏ được blocker)

Lead cần review, duyệt và **publish commit** chứa kit trước. Commit local chưa có trên GitHub thì cloud-init không tải được. Thay `REVIEWED_COMMIT_SHA` bằng SHA 40 ký tự đã publish; không dùng branch trôi nổi, không đặt token/SSH key của repo vào user-data. Repo clone công khai, chỉ đọc.

Paste vào mục cloud-init/initialization script khi tạo VM:

```yaml
#cloud-config
runcmd:
  - |
    set -eu
    ref=REVIEWED_COMMIT_SHA
    curl --fail --show-error --silent --location "https://raw.githubusercontent.com/phuoctue/SignVoice/$ref/deploy/ai-host/bootstrap.sh" -o /root/signvoice-ai-bootstrap.sh
    bash /root/signvoice-ai-bootstrap.sh https://github.com/phuoctue/SignVoice.git "$ref"
```

Script cài Docker theo [hướng dẫn Ubuntu chính thức](https://docs.docker.com/engine/install/ubuntu/), tạo secret ngẫu nhiên trong `/etc/signvoice-ai/host.env` (root, 0600), clone vào `/opt/signvoice-ai/source`, build và chạy compose. Chạy lại cùng lệnh giữ secret và cấu hình hiện có. Không có credential được commit. Firewall chỉ thêm cổng ứng dụng 80/443, giữ SSH hiện có; `DOCKER-USER` chặn publish cổng khác từ Internet.

Script lấy IPv4 công khai từ `api.ipify.org`, tạo hostname dạng `PUBLIC-IP-DAU-GACH.sslip.io`; có thể truyền hostname đã biết làm đối số thứ ba. Không mua tên miền, không sửa DNS. Caddy tự cấp/gia hạn HTTPS, chuyển WebSocket; phụ thuộc dịch vụ sslip.io/ACME và hạn mức cấp chứng chỉ. Nếu IP đổi, sửa `AI_HOSTNAME` trong file env rồi dùng cùng lệnh compose bên dưới với `up -d --force-recreate caddy` để nhận env mới; kiểm tra health rồi Lead cập nhật `AI_PROXY_TARGET` tương ứng.

Sau khi boot, SSH vào VM và kiểm tra:

```bash
sudo cloud-init status --wait
sudo docker compose --env-file /etc/signvoice-ai/host.env -f /opt/signvoice-ai/source/deploy/ai-host/compose.yaml ps
curl --fail https://PUBLIC-IP-DAU-GACH.sslip.io/health
```

Health công khai chỉ có `{"ready":true}`. Lỗi TLS: kiểm hostname resolve đúng IP, ingress 80/443 và cloud-init log; không bỏ xác minh TLS. Model được tải từ release cố định, kiểm SHA256 ZIP/từng file/manifest; model word đóng gói cũng kiểm SHA256 trước khi dùng. Container chạy non-root, root filesystem chỉ đọc; không publish cổng Python ra host.

## Render TEST: Lead tự đặt sau nghiệm thu

Kit chỉ chạy Python trên VM; Render vẫn chạy Node/Next Free. Cần bản backend chứa thay đổi AIHOST và đúng **ba** biến sau:

| Biến | Giá trị ví dụ |
|---|---|
| `AI_PUBLIC_PROXY` | `true` |
| `AI_PROXY_TARGET` | `https://PUBLIC-IP-DAU-GACH.sslip.io` (origin, không có path/query) |
| `AI_UPSTREAM_TOKEN` | cùng chuỗi 64 ký tự hex trong `/etc/signvoice-ai/host.env` |

Chủ dự án đọc secret riêng qua SSH và nhập trực tiếp vào secret env Render; không gửi vào chat/log/ticket/git. Không đưa token vào browser, URL, `NEXT_PUBLIC_*` hay `--dart-define`. Proxy thay header Authorization bằng secret máy chủ ở cả HTTP và WebSocket, bỏ cookie người dùng; VM từ chối credential thiếu/sai trước khi mở phiên nhận diện. CORS preflight giữ chính sách origin cũ, không trả dữ liệu endpoint. Ticket người dùng và quy tắc origin/CORS hiện có vẫn áp dụng ở backend. Tắt bằng `AI_PUBLIC_PROXY=false` nếu host lỗi; không đổi database hay DNS.

## Giám sát, cập nhật và rollback

Compose giới hạn Python 8 GB/1,75 CPU, Caddy 256 MB/0,25 CPU; log tối đa 3×10 MB/container. Đo amd64 với giới hạn 1,75 CPU: tổng RSS cây tiến trình peak khoảng 2,43 GiB (.21) / 2,60 GiB (.18), CPU trung bình 1,27 / 1,26 lõi; không phải phép đo Ampere. Vì CPU còn ít dư, chỉ cho một phiên nhận diện. Mailbox giữ frame mới nhất, tối đa tám kết nối upstream; request HTTP 4 MB, header 16 KB, timeout header 5 giây, WebSocket tối đa 15 phút. Đo lại trên VM trước khi tăng phiên; máy chủ cần RAM trống cho Ubuntu và lúc build.

```bash
sudo docker stats --no-stream
free -h
df -h /
sudo bash /opt/signvoice-ai/source/deploy/ai-host/update.sh NEW_REVIEWED_COMMIT_SHA
```

Update build image mới trước khi thay container, tạo lại cả Python và Caddy để nhận config mới, giữ image cũ và lưu `AI_IMAGE_TAG` vào env-file sau khi health đạt. Một VM có gián đoạn ngắn khi update. Rollback source/image: gọi update với SHA cũ đã publish. Rollback word engine: sửa `AI_WORD_GESTURESIGN=0` trong `/etc/signvoice-ai/host.env`, rồi chạy lệnh dưới; đặt lại `1` để dùng 208 từ. Fallback là engine 181 từ cũ, không phải đầy đủ 208 từ. Không sửa nóng model hoặc dùng `docker image prune -a` khi còn cần rollback.

```bash
sudo docker compose --env-file /etc/signvoice-ai/host.env -f /opt/signvoice-ai/source/deploy/ai-host/compose.yaml up -d --force-recreate ai
```

Theo dõi Cost Analysis/usage trong Console, CPU/RAM/đĩa, lỗi restart và health. Oracle có thể thu hồi VM ít dùng theo tiêu chí idle trong 7 ngày; không tạo tải giả để tránh chính sách. Khi dừng: compose `down` giữ volume chứng chỉ; muốn bỏ hẳn thì chủ dự án terminate VM trong Console và chọn xóa boot volume không còn cần. Chỉ stop VM vẫn giữ tài nguyên lưu trữ.

## Riêng tư và giới hạn

Camera gửi khung hình qua HTTPS tới **VM Oracle của chủ dự án**. `server.py` giải mã trong bộ nhớ; worker word truyền pixels qua pipe riêng, không ghi ảnh/video. `AI_TRACE_DIR` rỗng trong compose và root filesystem chỉ đọc. Các nhánh `VideoWriter` ở `model_runtime.py` là công cụ CLI ghi mẫu/chẩn đoán có opt-in; launcher Uvicorn không gọi các nhánh đó. Không bật công cụ ghi mẫu, diagnostic directory hay mount kho ảnh trong deployment này. TLS kết thúc tại Caddy trên VM; pixels giữa Caddy và Python ở mạng Docker riêng. Không dùng public clips để tuyên bố accuracy cho người ký thật.
