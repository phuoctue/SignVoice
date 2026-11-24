# Kế hoạch gỡ Flutter Web

## Trạng thái (2026-11-24)

| Bước | Trạng thái | Commit |
| --- | --- | --- |
| 0 | Xong. Tag đường lui `pre-flutter-web-removal` | `9df429b` |
| 1 | Xong. Model tay ở `android/app/hand-model` | `bb49600` |
| 2 | Xong. 404 thay cho Flutter fallback | `f0748aa` |
| 3 | Xong. Script Local/Test/Public bắt buộc Next | `ac437a7` |
| 4 | Xong. Backend bỏ phục vụ Flutter Web | `a87140b` |
| 5 | Xong trong working tree, chờ commit. Xóa `web/`, test và script chỉ-web, mục `web` trong `.metadata` | – |
| 6 | Xong trong working tree, chờ commit. Tài liệu và README | – |
| 7 | Xong trong working tree, chờ commit. Dọn mã chỉ-web trong `lib/` và `test/` | – |

Ghi chú bước 7: xóa 11 file `lib/services/**` (9 bản `*_web.dart`, `video_source_stub`, `media_file_store_stub`) và đơn giản hóa import có điều kiện. Gấp các nhánh `kIsWeb` rõ ràng (app, main, ui, guest_data_panel, learning_*, profile_*, speech, notification/google/speech_output, sign_video_source, device_permission_page); bỏ test `skip: !kIsWeb` và hai biểu thức `kIsWeb` trong test. Gỡ phụ thuộc trực tiếp `web` khỏi `pubspec.yaml` (vẫn là transitive, cùng phiên bản). Kết quả: analyze chỉ còn 1 info cũ, `flutter test` 674 đạt/1 bỏ qua, build APK debug và release OK, `hand_landmarker.task` đúng SHA-256, danh sách `.so` không đổi. **Còn giữ vì chưa chứng minh được là chết hoặc cần viết lại UI:** `kIsWeb` trong `secure_token_storage`, `api_client` (`useRefreshCookie`), `auth_service.startOAuth`, `sign_ai_config`, `notification_service.webInbox` (tham số được test tiêm), nhánh desktop trong `auth_screens`, `home_screen`, `admin_management_screens`, `device_permission_page` (animate); `webRouting`/`go_router` và các widget `web_*` (test VM dùng).

Ghi chú bước 5: `app-icon.svg` chuyển tới `assets/brand/`. Harness `tcn180_camera_main.dart` chuyển từ `test_browser/` sang `test/` vì test mobile `camera_diagnostic_screen_test.dart` dùng nó. Gói `web` trong `pubspec.yaml` giữ lại vì `lib/**/*_web.dart` còn dùng. `test_js/install_sign_library_media.test.cjs` giữ lại.

Còn lại:

- `scripts/start-tcn180-camera-test.ps1` chạy `flutter run -d web-server` nên không còn chạy được. Cần hỏi nhóm AI trước khi xóa (mục 4.3).
- Dòng cuối `android/app/hand-model/README.txt` còn nhắc bản sao `web/mediapipe`.
- `build/web` trên máy không nằm trong git, có thể xóa tay.
- Nhận diện tay trên thiết bị sau khi xóa: NOT_RUN.

> **CẢNH BÁO PHÁT HÀNH.** Từ commit `f0748aa`, Express không còn phục vụ giao diện Flutter. Production hiện chạy bản R7 với Flutter ở `/`. Nếu deploy từ mã này khi Next chưa chạy và chưa đặt `NEXT_PROXY_ENABLED=true` cùng `NEXT_PROXY_ORIGIN`, các trang web, kể cả `/`, trả **404**. Next là **điều kiện bắt buộc** trước khi phát hành. Đường lui: tag `pre-flutter-web-removal`.

Các mục dưới đây là kế hoạch ban đầu, giữ để đối chiếu.

Kiểm kê ban đầu tại `4e75802` (2026-11-24); số dòng trong các mục 3 và 4 theo mốc đó. Từ đó NEXT-PORT-14 đã commit (`11e83f0`) và NEXT-PORT-16 đã commit, review độc lập PASS (`11e83f0`, `2eda2ff`, `7f3e275`); mục 6 theo HEAD `7f3e275` cộng commit kế tiếp (che mã chia sẻ trong log). Tài liệu này chỉ lập kế hoạch, chưa xóa gì. "Gỡ Flutter Web" là bỏ bản build web và cách phục vụ nó; **ứng dụng Android vẫn là Flutter và phải giữ nguyên hoạt động**.

## 1. Điều kiện phải chốt trước khi xóa

| # | Vấn đề | Vì sao chặn | Đề xuất |
| --- | --- | --- | --- |
| G1 | **Chế độ Public (Conveyor) chỉ có Flutter Web.** `start-public-server.ps1:46` từ chối `WebsitePort` khi không phải `-NoTunnel`, `start-signvoice.ps1:23` không truyền cổng Next. | Xóa `build/web` thì Public không còn giao diện. | Cho Public khởi động Next qua proxy như Local (task riêng, cần review bảo mật vì là bản công khai), hoặc chủ dự án tuyên bố bỏ chế độ này. |
| G2 | **Môi trường test :3003 phục vụ Flutter Web** (`start-test-environment.ps1:27` build web; `check-test-environment.cjs:24-27` so `main.dart.js`). | Giảng viên xem môi trường này bằng trình duyệt. | Chuyển sang Next + proxy trước khi xóa; đổi kiểm tra thành `/health` của Next và một trang `/dang-nhap`. |
| G3 | **Production hiện là bản R7, công tắc website đang tắt** (Flutter ở `/`). | Không deploy từ commit đã gỡ khi Next chưa bật trên production. | Ghi rõ trong ghi chú phát hành: bật Next là điều kiện bắt buộc. Không đụng production trong việc gỡ. |
| G4 | **APK lấy model từ thư mục web**: `android/app/build.gradle.kts:80` sao chép `../../web/mediapipe/hand_landmarker.task` vào APK; `NativeHandTracker.kt:53` đọc file đó. | Xóa `web/` làm hỏng nhận diện tay trên Android (task `Copy` của Gradle có thể không báo lỗi khi nguồn mất). | Chuyển file **trước tiên**, giữ nguyên byte (mục 3). |
| G5 | **Link chia sẻ khi chưa đăng nhập.** Flutter cho xem không cần tài khoản. | Trang xem link chia sẻ đã có trên Next (NEXT-PORT-16). Trang khám phá bộ công khai trên Next vẫn cần đăng nhập. | Chủ dự án chốt: chấp nhận khám phá cần đăng nhập, hoặc mở task riêng. Xem mục 6. |
| G6 | Cổng e2e: `node apps/website/e2e/run-all.cjs` đạt toàn bộ. | Lưới an toàn duy nhất sau khi mất Flutter Web. | `auth-ui` còn đỏ vì CLS; kết quả lặp `e2e-local` ở mục 8. |
| G7 | NEXT-PORT-14 (gỡ link `/legacy-web`) đã commit (`11e83f0`). | Nếu không, Next vẫn chuyển người dùng sang `/legacy-web`. | Xong phần commit; xác nhận trạng thái review bảo mật với Lead trước bước 1. |

## 2. Thứ tự commit đề xuất

Tạo và đẩy tag `pre-flutter-web-removal` tại HEAD ngay trước bước 1. Mỗi bước là một commit riêng, đạt kiểm tra rồi mới sang bước kế.

| Bước | Nội dung | Kiểm tra bắt buộc | Lùi lại |
| --- | --- | --- | --- |
| 0 | Chốt G1, G2 và phần khám phá của G5; tag. NEXT-PORT-14 đã commit (`11e83f0`). | Toàn bộ mục 7 | – |
| 1 | Chuyển `hand_landmarker.task` và giấy phép sang Android; sửa Gradle. Chưa xóa bản cũ trong `web/`. | SHA-256 của file trong APK; build APK; nhận diện tay trên máy | `git revert` |
| 2 | Backend: bỏ điều kiện "phải có bản build Flutter" khi bật Next proxy; thay SPA fallback bằng trang 404 hoặc chuyển hướng có danh sách. | `npm test` backend, e2e | `git revert` |
| 3 | Script Local, Test, Public: bỏ `flutter build web`, bật Next. | `test-local-launcher.ps1`, khởi động thật Local và Test | `git revert` |
| 4 | Backend: bỏ `SERVE_WEB`, phục vụ tĩnh, `detector-assets`, `web-startup-assets` và test. Giữ service worker tự hủy (mục 4). | `npm test` backend, e2e, CSP | `git revert` |
| 5 | Xóa `web/`, test và script chỉ-web, mục `web` trong `.metadata`. | `flutter analyze`, `flutter test`, build APK | khôi phục từ tag |
| 6 | Tài liệu và README. | README guard | `git revert` |
| 7 | (Để sau, tùy chọn) dọn mã chỉ-web trong `lib/`. | Toàn bộ kiểm thử mobile và kiểm tra trên máy | `git revert` từng commit |

Lý do thứ tự: bước 1 gỡ phụ thuộc của Android; bước 2–3 làm hệ thống chạy được khi không có `build/web`; chỉ sau đó mới xóa.

## 3. Phải giữ cho Android

| Mục | Vị trí | Ghi chú |
| --- | --- | --- |
| Model tay | `web/mediapipe/hand_landmarker.task` (bản duy nhất trong git, SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`) | Chuyển tới ví dụ `android/app/hand-model/`, kèm `LICENSE` (Apache-2.0) và phần nguồn gốc trong `README.txt`. Dịch vụ AI đối chiếu hash này (`ai_service/engine.py:54,105`). Thêm kiểm tra hash hoặc `inputs.file` trong Gradle để thiếu file là build lỗi. |
| Toàn bộ `lib/`, `test/`, `android/`, `ios/`, `pubspec.*` | – | Giữ nguyên tới bước 7. Import có điều kiện nên Android không biên dịch file `*_web.dart`. |
| Gói `web: ^1.1.1` trong `pubspec.yaml` | 8 file `lib/**/*_web.dart` | Giữ khi còn các file này, nếu không `flutter analyze` lỗi. |
| `/api/v1/*`, `/sign-media`, `/user-media/avatars`, `/sign-ai` (HTTP và WebSocket) | backend | Android dùng trực tiếp. |
| `/.well-known/assetlinks.json`, `/auth/reset-password`, `signvoice://reset-password` | `password-reset-links.ts`, `AndroidManifest.xml:40,48` | Trang chọn mở app/trình duyệt. Nhánh trình duyệt dẫn tới `/#/reset-password`, do `legacy-root.ts` chuyển sang `/dat-lai-mat-khau`. |
| `/#/collections/shared/<mã>` | `collection_screens.dart:1254` (Android tạo link), hộp nhập mã của Android | Giữ dạng link này; `legacy-root.ts` chuyển sang Next. |
| `/privacy`, `/data-deletion` | `public-information.ts`; `profile_screens.dart:851,859` | Express phục vụ, không phụ thuộc Flutter. `/data-deletion` trỏ `/#S05`, đã được chuyển sang đăng nhập Next. |
| OAuth web `…/#/oauth-complete` | `backend/src/config/oauth.ts:34` | Next dùng; Android dùng Google native nên không qua đây. |
| `scripts/test-android-local.ps1`, `build-ai-android.ps1`, `run-ai-emulator.ps1`, `verify-android-apk.ps1`, `connect-android-usb.ps1`, `configure-test-app-links.ps1`, `Chay_App_Medium_Phone.bat`, `Chay_AI_Service.bat` | – | Giữ. `test-android-local.ps1` cần backend test :3003 nên phụ thuộc G2. |

## 4. Kiểm kê và hành động

### 4.1 Thư mục `web/` và `build/web`

| Mục | Dùng ở đâu | Hành động | Rủi ro / kiểm chứng |
| --- | --- | --- | --- |
| `mediapipe/hand_landmarker.task`, `LICENSE`, `README.txt` | Android (Gradle) và worker web | **Chuyển** (bước 1) | Hash trong APK |
| `mediapipe/vision_bundle.js`, `wasm/*` | chỉ worker web Flutter | Xóa (bước 5) | Camera Next gửi khung hình JPEG, không dùng MediaPipe trong trình duyệt: `git grep mediapipe apps/website` không có kết quả |
| `signvoice_hand_worker.js`, `signvoice_hand_verifier.js` | `local_hand_tracker_web.dart`, `test_js/signvoice_hand_worker.test.cjs` | Xóa cùng test | `node --test test_js` chỉ còn `install_sign_library_media.test.cjs` |
| `session-history.js` | `web/index.html`, `apps/website/scripts/session-history.test.mjs:6` | Xóa cùng test | `npm test` của website (test này đọc file trong `web/`) |
| `index.html`, `manifest.json`, `favicon.png`, `icons/*` | Flutter Web; `backend/tests/web-startup-assets.test.ts:42` đọc `index.html` | Xóa cùng test | `npm test` backend |
| `app-icon.svg` | chỉ `web/index.html:10` | Chuyển sang `docs/assets/` nếu chủ dự án muốn giữ bản vector gốc; không thì xóa | Icon Android nằm trong `android/app/src/main/res`; icon web là `signvoice-mark.svg` |
| `build/web` | backend, script | Không nằm trong git; xóa tay sau bước 5 | Không ảnh hưởng `build/app` (APK) |

Service worker: `flutter_service_worker.js` hiện là bản tự hủy đăng ký. Trình duyệt từng cài bản cũ có thể tiếp tục mở bản Flutter lưu sẵn. Ở bước 4, để Express trả đúng nội dung tự hủy đó tại `/flutter_service_worker.js` (no-store) trong ít nhất vài tháng, kèm một test.

### 4.2 Backend

| Mục | Hành động | Rủi ro / kiểm chứng |
| --- | --- | --- |
| `config/env.ts:57-58,131-140`: `SERVE_WEB`, `WEB_BUILD_DIR`, `flutterWebRoot`, hai lỗi "requires … Flutter web build" | Bước 2: bỏ điều kiện trong `validateNextProxyConfig`, **giữ** kiểm tra origin loopback và cổng riêng. Bước 4: bỏ biến | `env-production.test.ts:49-55`, `next-public-proxy.test.ts` (nhóm "refuses to enable the proxy…") phải đổi theo |
| `app.ts:161-181`: phục vụ tĩnh và SPA fallback | Bước 4: xóa. Trước đó (bước 2) mọi đường chưa biết phải trả 404 | Đường không hash cũ (`/login`, `/profile`, `/home`, `/oauth-complete`…) hiện trả Flutter. Đề xuất 302 về `/` cho danh sách neo cố định, còn lại 404; review bảo mật |
| `app.ts:164`: chặn `/app` lạ khi development | Giữ ý nghĩa: đường `/app/*` ngoài danh sách phải 404 ở **mọi** môi trường | Test âm hiện chấp nhận "Flutter shell"; đổi thành 404 |
| `app.ts:43`: CSP `wasm-unsafe-eval`, `cdn.jsdelivr.net` khi `SERVE_WEB` | Bước 4: bỏ; rà luôn `fonts.googleapis.com` / `fonts.gstatic.com` | Next dùng CSP riêng trong proxy; kiểm tra Swagger, `/privacy`, `/auth/reset-password` còn chạy |
| `detector-assets.ts`, `web-startup-assets.ts` | Xóa ở bước 4 | Cùng `web-hosting.test.ts`, `web-startup-assets.test.ts` |
| `next-public-proxy.ts` | Giữ. Không còn nhắc `/legacy-web` sau NEXT-PORT-14 | Chưa chạy lại test khi viết kế hoạch (cần `TEST_MONGODB_URI`); các test mong "Flutter shell" (dòng 143, 144, 213, 224, 247, 279, 322, 349, 464, 465, 500, 574) và lỗi khởi động ở dòng 474 đổi theo hành vi mới (404) |
| `WEB_ORIGIN` | **Giữ** (đặt lại mật khẩu, nhập thư viện ký hiệu); chỉ đổi mặc định `localhost:8080` | `env.ts:71,83`, `import-sign-library.ts:136` |
| `scripts/check-test-environment.cjs:24-27` | Sửa (G2) | – |
| `scripts/qa-local.cjs:12`, `start-3001.js:7` | Sửa hoặc bỏ nếu không còn dùng; `qa:local` còn trong `backend/package.json:17` | Hỏi chủ dự án |
| `.env.example:6` `SERVE_WEB` | Xóa dòng ở bước 4. `.env`, `.env.test`, `.env.production.local` do chủ dự án giữ: biến thừa vô hại | Không mở hay ghi file bí mật |

### 4.3 Script và file chạy

| Mục | Hành động | Rủi ro / kiểm chứng |
| --- | --- | --- |
| `start-public-server.ps1` (46, 127, 138, 229-233) | Bỏ build Flutter và `SERVE_WEB`; Next bắt buộc | Local chạy thật; Public theo G1 |
| `start-signvoice.ps1` (`-NoWebsite`) | Bỏ tùy chọn "Express mở thẳng Flutter" | Tài liệu nhắc tùy chọn này |
| `start-test-environment.ps1:24-30` | Build Next thay cho Flutter Web (G2) | `test-local-launcher.ps1:108-146` giả lập `flutter.bat` và đòi thứ tự `Web,backend`: phải sửa cùng commit |
| `local-website-process.ps1`, `stop-public-server.ps1` | Giữ | – |
| `run-ai-web.ps1`, `Chay_App_AI_Web.bat` | Xóa (bước 5) | Chỉ chạy `flutter run -d chrome` |
| `start-tcn180-camera-test.ps1`, `test_browser/tcn180_camera_main.dart` | Xóa hoặc lưu trữ; hỏi nhóm AI | Trang thử camera bằng Flutter Web |
| `integration_test/chrome_canvaskit_redirect.cjs` | Xóa | Chỉ phục vụ test Flutter trên Chrome |
| `check.ps1` | Giữ | Chạy `flutter analyze`, `flutter test` cho mobile |

### 4.4 `apps/website`

| Mục | Hành động |
| --- | --- |
| `app/legacy-root.ts`, `lib/legacy-routes.ts` | **Giữ lâu dài**: link Android, email đặt lại mật khẩu, OAuth và bookmark cũ đi qua đây |
| `lib/auth-session.ts` khóa `flutter.*` trong localStorage | **Giữ**: đang là hint phiên của Next; đổi tên sẽ đăng xuất người dùng |
| `components/auth-shell.tsx` `signvoice.collection-return` | Có thể bỏ sau khi Flutter Web mất |
| `public/website-assets/flutter-dictionary-*.webp` | Không có file nguồn nào trong `apps/website` nhắc tên ảnh này; xác nhận với chủ dự án rồi mới xóa, ngoài phạm vi bắt buộc |
| `e2e/auth-ui.cjs:21,920`, `e2e/library.cjs:18,706`, các `WEB_BUILD_DIR` trong `e2e/*.cjs` (gồm `stack.cjs`) | Bỏ nhánh chép `build/web`; `port9b-flutter-shots.cjs` xóa |
| `legacy-root.test.ts` (whitelist `backend/src/config/env.ts`) | Bỏ whitelist sau bước 2 |

### 4.5 Flutter `lib/` và `test/` (chưa đề nghị xóa)

| Nhóm | File | Nhận định |
| --- | --- | --- |
| Chỉ biên dịch khi có JS interop | `http_client_web`, `collection_return_route_web`, `video_source_web`, `page_visibility_web`, `session_history_web`, `camera_capture_web`, `local_hand_tracker_web`, `diagnostic_export_web`, `data_export_web` | Android dùng bản `_native`, `_io` hoặc `_stub`. Xóa được ở bước 7, phải sửa file chọn import cùng lúc |
| Widget bố cục desktop/web dùng chung | `web_auth_layout`, `web_dashboard`, `web_account_menu`, `web_history_table`, `web_workspace`, `public_catalog_page` | **Chưa chắc an toàn**: `ui.dart`, `collection_widgets.dart`, `library_screens.dart` nhập trực tiếp và `WebWorkspaceScope`/bề rộng màn hình có thể bật trên máy tính bảng. Giữ |
| Nhánh `kIsWeb` | 46 chỗ trong 22 file | Luôn `false` trên Android; để nguyên, dọn dần |
| `go_router` / `webRouting` | `app.dart:82-168` | Test VM bật `webRouting: true` (các file `web_*_test`, `auth_test`, `public_catalog_revision_test`, `sign_collections_test`, `learning_ui_test`, `guest_review_r1_test`…). Giữ tới bước 7 |
| Test chỉ-web | `web_account_navigation`, `web_auth_animation`, `web_desktop_delivery`, `web_library_navigation`, `web_ux_regression`, `web_workspace` | Giữ cùng widget |

### 4.6 Tài liệu, CI, hook

- Không có CI trong repo (`.github` không tồn tại). Hook duy nhất `.githooks/pre-push` chạy README guard: không phụ thuộc Flutter Web, giữ. Guard cấm link tới `.wasm`/`.task`: không ghi link tải model trong README.
- `.gitattributes` (`*.wasm`, `*.task` binary): giữ `*.task`.
- `.metadata` mục `platform: web`: bỏ ở bước 5. `analysis_options.yaml` loại trừ `web/**`: vô hại, dọn cùng bước.
- Sửa: `README.md` (32, 83…), `docs/LOCAL_DEVELOPMENT.md`, `docs/SPEC.md:5`, `docs/TASKS.md` (W10), ADR `ADR-next-learning-app.md` (ghi đã hoàn tất bước 8), `docs/architecture/SYSTEM_ARCHITECTURE.md`, `docs/active/` gồm `RUN_LOCAL_PUBLIC`, `SETUP_AI`, `SETUP_MAY_KHAC_LMSTUDIO`, `OAUTH_SETUP`, `ANDROID_STUDIO_VSCODE_SETUP`, `CAMERA_AI_SERVICE`, `CONVEYOR_PUBLISHING`, `PUBLIC_AI_CONVEYOR`, `LOCAL_TEST_ENVIRONMENT`, `GUEST_TRIAL_POLICY_20261024`. `docs/archive/` giữ nguyên làm lịch sử.

## 5. Rủi ro chính

1. Android mất model tay mà build vẫn xanh (G4): bước 1 phải kiểm nội dung APK, không chỉ build.
2. Public, Test hoặc production mất giao diện (G1–G3).
3. Đường dẫn không hash cũ từ 200 thành 404, kể cả `/oauth-complete`.
4. Service worker cũ giữ người dùng ở bản Flutter lưu sẵn.
5. Bề mặt bảo mật đổi ở backend (CSP, fallback, điều kiện proxy): cần reviewer độc lập cho bước 2 và 4.

## 6. Link chia sẻ khi chưa đăng nhập (G5)

Đã làm ở NEXT-PORT-16 theo phương án A, review độc lập PASS. Trang khám phá bộ công khai (`/collections/discover` của Flutter) không thuộc phần này: trên Next vẫn là `/app/tu-dien/bo-suu-tap/kham-pha`, cần đăng nhập.

| Phương án | Tác động | Trạng thái / rủi ro |
| --- | --- | --- |
| **A. Trang công khai chỉ đọc trên Next**: `/bo-suu-tap/chia-se/<mã 32 hex>`. Trình duyệt đọc API công khai, không gửi cookie hay Bearer. "Đăng nhập để lưu bản sao" và "Đăng nhập để báo cáo bộ này" kèm `returnTo` về `/app/tu-dien/bo-suu-tap/chia-se/<mã>`. | Giữ việc xem link chia sẻ không cần tài khoản. `/#/collections/shared/<mã>` (Android tạo, `legacy-root.ts`) và `/collections/shared/<mã>` (proxy, 308) mở trang này. Người đã đăng nhập bấm một lần để vào màn trong app. | **Đã làm.** Proxy chỉ nhận mã đúng 32 hex thường, GET/HEAD, và tính vào giới hạn 60 trang HTML/phút/IP (`sharedCollectionPath` và `limitHtml` trong `backend/src/next-public-proxy.ts`). API có giới hạn riêng 60 lượt/phút/IP (`backend/src/routes/sign-collection.routes.ts:61`), nên dữ liệu được gọi từ trình duyệt, không gọi từ Next server. |
| B. Chỉ đăng nhập hoặc dùng thử kèm `returnTo` | Phải có tài khoản hoặc tốn lượt thử 10 phút chỉ để xem. | Không chọn. |
| C. Chuyển tới `/tu-dien` | Link chia sẻ coi như hỏng. | Không chọn. |

Mã chia sẻ là URL cấp quyền đọc, nên:

- `robots.txt` **chủ ý** Disallow trang này (không nằm trong danh sách Allow của `apps/website/app/robots.ts`): không cho bot đọc nội dung. `noindex` (meta và `X-Robots-Tag`) chỉ là lớp phụ cho bot vẫn tải trang. Hệ quả chấp nhận: nếu ai đó đăng link công khai, công cụ tìm kiếm có thể biết URL nhưng không đọc được nội dung.
- Trang trả `no-store`, `Referrer-Policy: no-referrer`; tên bộ không có trong HTML ban đầu và metadata.
- Log của proxy và API che mã thành `[code]` (`redactShareCodes` trong `backend/src/common/middlewares/requestLogger.ts`).

## 7. Kiểm chứng cho mỗi bước

- Mobile: `flutter analyze`; `flutter test`; `flutter build apk --debug`; `scripts/test-android-local.ps1` trên máy hoặc máy ảo (cần :3003). Kiểm tra trong APK: `assets/hand_landmarker.task` tồn tại và đúng SHA-256; mở camera nhận diện; mở link đặt lại mật khẩu; tạo và mở link chia sẻ. Không có thiết bị thì ghi NOT_RUN kèm lý do.
- Backend: `npm run typecheck`, `npm run lint`, `npm test`.
- Website: `npx tsc --noEmit`, `npm run lint` (0 cảnh báo), `npm test`.
- E2E: `node apps/website/e2e/run-all.cjs` (không cần `build/web`).
- Khởi động thật: `start-signvoice.ps1 Local -WebsitePort 3004` và môi trường test; kiểm `/`, `/app`, `/auth/reset-password`, `/.well-known/assetlinks.json`, `/sign-ai/health`.
- README: `node scripts/check-readme-download-links.cjs`.

## 8. Kết quả lặp `e2e-local` (NEXT-PORT-15)

8 lượt liên tiếp trên cùng một bản build: 7 đạt, 1 hỏng (lượt 7: `landing CLS 0.0016 at 390 light`). Log từng lượt: `%TEMP%\signvoice-e2e-local-loop
un-N*`. Không có lượt nào hỏng ở Back, guard, phiên hay OAuth.

**Nguyên nhân là sản phẩm, không phải harness.** Trình duyệt vẽ header khi mới nhận một phần HTML. Lúc đó `.mast-actions` chưa đủ nút (hoặc chưa có), rồi phần còn lại tới và flex `space-between` đẩy các phần khác sang vị trí mới.

- `apps/website/app/globals.css:33-37` (`.mast` là flex `space-between`) và `:48` (`.mast-actions` rộng theo nội dung). Phần tử dịch: `nav.desktop-navigation` (768: x 327 → 168, CLS 0.0049), `details.mobile-navigation` (390: 303 → 185, CLS 0.0016), `div.mast-actions` (1440: rộng 46 → 185, CLS 0.0006). Cũng thấy `div.hero-copy` ở 768 tối (0.056, một lần, khi giảm tốc CPU).
- Font không phải nguyên nhân ở các lần ghi được: `document.fonts` ở trạng thái đã tải và `font-display: optional`.
- Tái hiện: mở `/` 25 vòng ở 1440/768/390, `Emulation.setCPUThrottlingRate` = 4: nhiều lượt dịch, dừng sớm vì trình duyệt hủy một lần tải. CPU bình thường: 4/210 lượt (đều ở 768). Log: `probe-cpu4.txt`, `probe-cpu1.txt`.
- Đề xuất (chưa kiểm chứng, thuộc phạm vi người sửa giao diện): `<link rel="expect" href="#<id phần tử cuối header>" blocking="render">` để Chrome không vẽ header dở; hoặc giữ chỗ cố định cho `.mast-actions`. Ngưỡng CLS bằng 0 của bộ kiểm tra giữ nguyên; nếu chủ dự án muốn nới, đó là quyết định riêng (mọi giá trị đo được ở header đều dưới ngưỡng "tốt" 0,1).

Thay đổi trong `e2e/` (chỉ test): `e2e.cjs` ghi phần tử, tọa độ và thời điểm dịch vào thông báo CLS; `stack.cjs` làm nóng `/`, `/app`, `/tu-dien` qua proxy trước khi chạy suite. Lý do thứ hai: khi CPU bị chiếm quá tải (thử nghiệm của tôi, kết quả không tính vào thống kê) lần tải lạnh `/app` vượt 2 giây và proxy trả 503 (`next-public-proxy.ts:134`). Sau sửa: `e2e-local`, `auth`, `app-shell` đạt 3/3.

Giới hạn: lần hỏng `0ef6a68e2cf4c61e` trước đây không lưu log nên chỉ phù hợp, chưa chứng minh được cùng nguyên nhân. `--skip-build` dùng lại bản build lượt 1 dù fingerprint in ra đổi khi worker khác sửa mã.
