# Quay demo — kiểm chứng và phạm vi review

Thực hiện trong `feature/quay-demo`, worktree `SignVoice-quaydemo`; không push/merge, không cài package, không thay junction node_modules, không tạo tài khoản hay truy cập database thật. Các bài backend dùng MongoDB tạm do `test-isolated.cjs` tạo.

## Lệnh kiểm tra

| Thư mục | Lệnh | Kết quả |
| --- | --- | --- |
| `backend` | `npm run typecheck` | PASS |
| `backend` | `npm run lint` | FAIL có sẵn: `src/controllers/admin.controller.ts:361`, `no-inner-declarations` |
| `backend` | `node scripts/test-isolated.cjs tests/demo-recordings.test.ts` | PASS 5/5: mapping, quyền GET/POST/DELETE, email chưa có thư mục, validation, lưu/đếm/xóa và lỗi Drive |
| `apps/website` | `npm run typecheck` | PASS |
| `apps/website` | `npm test` | FAIL có sẵn: 522/523 PASS, chỉ V118 vượt ngưỡng 30 giây (41,7 giây); V119 PASS trong lượt cuối |
| `apps/website` | `npm run lint -- --max-diagnostics=200` | FAIL có sẵn: `topic-study.tsx:181` (`useExhaustiveDependencies`) và `:1387` (`noRedundantRoles`); không sửa file này |
| `apps/website` | `npm run build` | FAIL do Turbopack không resolve Next qua junction bên ngoài workspace root |
| `apps/website` | `npm run build -- --webpack` | PASS, bao gồm `/app/quay-demo` |
| `apps/website` | `node --conditions=react-server --test app/app-session.test.ts app/guest.test.ts app/demo-recording.test.ts` | PASS 72/72 |
| repo root | `node --test docs/quay-demo/apps-script.test.cjs` | PASS 3/3: secret sai, thư mục đích đúng, chặn trash ngoài root |
| repo root | `node scripts/check-readme-download-links.cjs` | PASS |
| repo root | `git diff --check` | PASS |

Đã chạy `npm test` toàn website; kết quả cuối được ghi trong báo cáo worker. Benchmark V118 có assertion dưới 30 giây và đã tái hiện lỗi thời gian trên bản `deploy/render-test` (`71ffe53e`) trích xuất vào thư mục tạm bên trong worktree. V119 cũng có lúc vượt 30 giây khi chạy đồng thời build; lượt không chạy build đồng thời đã qua. Hai lỗi lint website và lỗi lint backend cũng được chạy lại trên đúng file của `deploy/render-test` và tái hiện; không đổi mã nguồn liên quan.

## File liên quan auth/quyền đã sửa

- `backend/src/models/Role.model.ts`: thêm permission `demo:record` vào catalog/enum hiện có; không migration dữ liệu.
- `backend/src/config/env.ts`: ánh xạ email → thư mục server-side, chuẩn hóa email.
- `backend/src/routes/demo-recording.routes.ts`: middleware quyền + account chính thức + email có ánh xạ, trước mọi endpoint.
- `apps/website/lib/app-session.ts`: lấy permissions từ `/auth/me` đã xác minh; guest luôn không có quyền.
- `apps/website/components/app-session-guard.tsx`: truyền permissions qua context account.
- `apps/website/lib/app-routes.ts`: lọc sidebar theo permission, không thêm bottom bar mobile.
- `apps/website/lib/auth-rules.ts`: cho phép return URL của route Quay demo, không thay logic xác thực.
- `apps/website/components/app-shell.tsx`: hiện sidebar theo quyền đã xác minh.
- `apps/website/components/app-session-preview.tsx`: không hiện Quay demo khi session chưa được xác minh.
- `apps/website/app/(app)/app/quan-tri/quan-tri-data.ts`: label/nhóm quyền Quay demo trong bộ chọn role hiện có.
- `apps/website/app/(app)/app/quay-demo/page.tsx`: chặn URL trực tiếp trước khi mở camera hoặc gọi API nếu thiếu quyền.
- Test liên quan: `backend/tests/demo-recordings.test.ts`, `apps/website/app/app-session.test.ts`, `apps/website/app/guest.test.ts`.

## File chức năng/cấu hình khác

`backend/src/app.ts`, `backend/src/config/demo-vocab.json`, `backend/src/models/DemoRecording.model.ts`; `apps/website/lib/demo-recording.ts`, `apps/website/app/demo-recording.test.ts`, CSS của trang Quay demo; `render.yaml`; `docs/quay-demo/README.md`, `apps-script.gs`, `apps-script.test.cjs`, báo cáo này. Bao gồm phần backend có sẵn chưa commit khi nhận task, đã giữ và mở rộng đúng phạm vi.

## Còn kiểm tra vận hành

Chưa có kiểm thử webcam/trình duyệt tương tác hoặc Drive/Apps Script thật. Sau deploy cần kiểm tra camera/landmark trên máy của ba người, video gốc không lật, xem lại và phím tắt, lưu lỗi/thử lại/tải về, xóa vào thùng rác và camera tắt khi rời trang. Chủ dự án phải cấu hình secret/root/Render và tạo role **Quay demo** qua hai bước trong README rồi tạo/gán ba tài khoản; không có seed role tự động do repo chưa có cơ chế seed role mặc định. Quyền được tải khi xác minh phiên; đăng nhập lại sau khi thay role, backend luôn kiểm tra lại quyền ở mỗi request. Lỗi mạng sau khi Drive đã lưu có thể dẫn tới bản trùng khi thử lại; README hướng dẫn kiểm tra Drive trước khi thử lại nếu kết quả không rõ. Token telemetry không được cung cấp.
