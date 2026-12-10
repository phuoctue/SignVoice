# Gateway local và accessibility — W13

Phạm vi: source `gitlab/dev` 329aaa97, fixture trên máy local. Đây không phải chứng nhận WCAG hoặc bằng chứng deploy/thiết bị thật. Giữ nguyên các báo cáo lịch sử; hợp đồng hiện hành xem [snapshot](CONTRACT_SNAPSHOT_20261210.md).

## Một origin cho trình duyệt

Luồng đúng: browser → Express → legal handler **hoặc** Next public proxy → Next. Next có cổng loopback riêng cho upstream, không phải origin người dùng mở. `/privacy` và `/data-deletion` ở Next standalone có thể404; không dùng kết quả đó để kết luận legal links ở production hỏng.

Express cần `NEXT_PROXY_ENABLED=true`, `NEXT_PROXY_ORIGIN=http://127.0.0.1:<next-port>`, origin/CORS trỏ về cổng Express. Next dùng `API_INTERNAL_ORIGIN` trỏ lại Express. Legal pages cần `PRIVACY_OPERATOR_NAME` không rỗng và `SUPPORT_EMAIL` hợp lệ; thiếu cấu hình cố ý trả503. Không sao chép secrets production vào fixture.

## Chạy lại

Trong worktree có dependencies riêng, chạy `npm ci` ở root và backend, rồi:

```powershell
npm run build
npm run build --prefix backend
$env:W3_PLAYWRIGHT = '<absolute path to installed playwright module>'
$env:W3_OUTPUT_DIR = '<local artifact directory>'
node apps/website/e2e/resume-acceptance.cjs --w13
```

Chrome mặc định ở `C:/Program Files/Google/Chrome/Application/chrome.exe`; override bằng `W3_CHROME`. Axe lấy từ npm cache, hoặc `W3_AXE` trỏ tới `axe.min.js`. Module Playwright/axe phải có sẵn, không thêm package vào application lockfile để chạy QA. Mongo7.0.24 phải có sẵn trong cache; runtime download bị tắt. Runner dùng empty env file, tự tạo Mongo replica set loopback và dữ liệu QA, không dùng DB thật; đóng browser, Next, Mongo và gỡ media fixture khi kết thúc. Chế độ `--w13` kết thúc trước Flutter acceptance; chạy lệnh không có flag để nghiệm thu resume web/Flutter riêng.

## Ma trận kiểm tra

| Nhóm | Bằng chứng tự động |
| --- | --- |
| Gateway | Cùng Express origin: `/privacy`, `/data-deletion`, `/`, bốn trang đăng nhập/đăng ký/quên/đặt mật khẩu, dictionary list/detail, `/app`, topic, topic/câu, Today, quiz và robots200; auth/private giữ no-store và metadata noindex; robots disallow khi public index flag false. |
| Cursor | API thật lưu/resume page20, chỉ một target-page read; writer khác đổi vị trí gây409, không overwrite; Tab/Enter chọn vị trí server, focus về heading. |
| Media | Browser error event trên video thật, Tab/Enter retry phát lại MP4 local, focus về video. Đây là lỗi media mô phỏng, không đánh giá chất lượng ký hiệu/camera. |
| Today | API fixture503 → keyboard retry → hàng đợi câu → empty sentence/back; kiểm focus sau điều hướng. Fixture không chứng minh chấm điểm hoặc giao dịch ôn từ/câu. |
| Dictionary | Đóng driver Mongo tạm của runner; API dictionary5xx; gateway trả trang lỗi có link retry hoạt động bằng keyboard. Đóng driver sinh MongoNotConnectedError500, không dùng fixture này để chứng minh outage mạng được map503. |
| Accessibility | Axe WCAG2/2.1/2.2 AA tags, 360px đồng thời text200%, không overflow ngang, screenshot cho trạng thái cursor/error/recovered/Today/câu/legal/dictionary. |

Artifacts `results.json` có `complete`, checks và requests; log/ảnh lưu ở `W3_OUTPUT_DIR`. Chỉ coi đạt khi process exit0 và `complete:true`; kiểm failure log trước khi kết luận lỗi sản phẩm. TalkBack, thiết bị thật, camera permissions, video signing/caption quality, toàn bộ keyboard order/contrast và viewport khác cần QA riêng; axe không thay các bước này. Intro/login và onboarding đang có lane riêng: chỉ smoke route/headers, không sửa hay chứng nhận UX của chúng.
