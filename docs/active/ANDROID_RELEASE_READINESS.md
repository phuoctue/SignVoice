# Checklist nghiệm thu Android — bản TEST (N6)

Ngày lập: 13/12/2026. Đối chiếu tài liệu tại `5249ebf03df89d9d6c122ef27cc3fe38c8882388` (`gitlab/dev`). Đây là checklist để chạy, chưa phải biên bản nghiệm thu: **mọi ca bên dưới CHƯA CHẠY**, chưa có ảnh hoặc APK được xác minh trong N6. Không suy từ build, health check hay widget test thành kết quả trên máy thật.

## 1. Hồ sơ bản cài và điều kiện bắt đầu

Điền trước khi thử; thiếu bản TEST hoặc thiết bị phù hợp thì ghi **BỊ CHẶN** cùng lý do, không đoán giá trị:

| Trường | Giá trị cần ghi |
| --- | --- |
| APK | Tên tệp, thời điểm build, SHA Git nguồn, working tree sạch/bẩn và thay đổi đi kèm |
| Định danh APK | SHA-256 **tệp APK**, versionName, versionCode, applicationId, ABI, debuggable, chứng chỉ ký và SHA-256 chứng chỉ (khác hash tệp) |
| Thiết bị | Model, Android/API, máy thật hay emulator, ABI, launcher/phiên bản, cỡ chữ, TalkBack/phiên bản |
| Bản đối chiếu web/API | SHA triển khai TEST, origin web/API/AI thực tế và thời điểm xác minh; không lấy SHA tài liệu làm SHA live |
| Dữ liệu QA | Bí danh tài khoản QA, chủ đề/từ/câu khả dụng, trạng thái ban đầu, quyền camera/thông báo; không ghi mật khẩu/token |
| Kết quả | Mỗi ca: PASS/FAIL/BỊ CHẶN/CHƯA CHẠY, thời gian, kỳ vọng/thực tế, ảnh và giới hạn |

Theo [runbook, mục 7](OWNER_RUNBOOK_V68.md#7-build-apk-và-phát-hành-an-toàn), dùng SDK `aapt`/`apksigner` để đọc package/version/ABI/quyền camera/debuggable/signer, xác minh assets/model và compiled URL. Ghi đầu ra đã che dữ liệu vào hồ sơ QA; không thay bằng version trong source. Ví dụ lệnh đọc APK đã có, chạy từ root checkout:

```powershell
git rev-parse HEAD
git status --short
Get-FileHash build/app/outputs/flutter-apk/app-release.apk -Algorithm SHA256
powershell -NoProfile -File scripts/verify-android-apk.ps1 -ApkPath build/app/outputs/flutter-apk/app-release.apk -TargetPlatform android-arm64
adb devices
```

Thay target bằng `android-x64` nếu APK/emulator x86_64; không cài arm64 lên LDPlayer x86_64 để nghiệm thu camera. Nguồn: [Android emulator](ANDROID_EMULATOR_TESTING.md). Các lệnh trên là hướng dẫn, N6 chưa chạy build/verify/cài APK.

## 2. Cài và xác minh origin TEST

1. Chọn thiết bị QA, đối chiếu ABI, hash và signer của đúng APK. Ghi bản đã cài và dữ liệu cần giữ trước khi cài. Package hiện dùng chung với ứng dụng cũ, không có sandbox/icon riêng.
2. Cài APK đã xác minh bằng `adb -s <device-id> install -r <duong-dan-apk>`, mở SignVoice từ launcher. `-r` chỉ cập nhật/giữ dữ liệu khi chữ ký tương thích; lỗi chữ ký thì ghi BỊ CHẶN, không tự gỡ ứng dụng/xóa dữ liệu để vượt lỗi. Quy tắc cập nhật và lựa chọn script local: [môi trường TEST](LOCAL_TEST_ENVIRONMENT.md).
3. Ghi version/package sau cài, mở đăng nhập và đăng nhập bằng tài khoản QA. Không dùng khách mới: các API cấp khách đã retire theo [runbook vận hành](OPERATIONS_RUNBOOK.md).
4. Với APK Render TEST, đối chiếu compiled `API_BASE_URL=https://signvoice-test.onrender.com/api/v1`, `AI_SERVICE_URL=https://signvoice-test.onrender.com/sign-ai` theo [runbook](OWNER_RUNBOOK_V68.md). Xác nhận web cũng là origin TEST được giao và ghi SHA live từ hồ sơ triển khai; không đoán SHA qua màn hình hoạt động.
5. Khi có quyền QA môi trường: kiểm `/health/live`, `/health/ready` trên TEST; kỳ vọng live/ready 200, ready và database.name `signvoice_test`. Ghi bằng chứng đã che URI/secret, đối chiếu request thực tế từ app khi có công cụ QA. Không gọi DB trực tiếp. Nếu Python proxy TEST tắt, `/sign-ai/health` trả `503 AI_UNAVAILABLE` là giới hạn dự kiến, không đồng nhất với camera landmarks local. Sai origin/DB: dừng các ca ghi dữ liệu.

Ảnh: `Image\APK-00-version.png`, `Image\APK-01-test-origin.png`; kèm hồ sơ hash/URL/SHA vì ảnh UI một mình không chứng minh origin. Nếu dùng local TEST, ghi rõ biến thể: `http://127.0.0.1:3003/api/v1`, `/sign-ai`, `adb reverse tcp:3003 tcp:3003` theo [LOCAL_TEST_ENVIRONMENT.md](LOCAL_TEST_ENVIRONMENT.md); không trộn kết quả local với Render. N6 không chạy probe hoặc thay cấu hình môi trường.

## 3. Các ca chức năng và trợ năng

Ảnh dưới đây là **tên dự kiến**, lưu thực tế tại `E:\WorkSpace\SignVoice\Image`; che dữ liệu cá nhân, không chụp secret. Thêm hậu tố thiết bị/lần chạy khi cần, không ghi đè bằng chứng cũ. Mỗi ca cần ghi bước, kết quả thực tế và trạng thái trong hồ sơ QA.

| Ca | Bước thực hiện trên TEST | Kỳ vọng cần đối chiếu | Ảnh dự kiến và nguồn |
| --- | --- | --- | --- |
| Video | Mở từ/chủ đề QA có video, phát, tạm dừng, phát lại; đổi từ rồi quay lại. Đối chiếu cùng nội dung trên web. | Đúng video hiện tại, điều khiển dùng được; xem/phát lại không tự coi là đạt bài. Ghi riêng chất lượng video/ký hiệu, không dùng clip fixture để kết luận nội dung đúng. | `Image\APK-02-video.png`; [snapshot — Video](CONTRACT_SNAPSHOT_20261210.md), [TASKS — WEB-TOPIC-STUDY](../TASKS.md), [F4 QA](F4_SPRINT4_CAMERA_QA.md) |
| Học tiếp web → app | Cùng tài khoản QA đã đăng ký chủ đề, trên web chọn một từ có thể truy cập và chờ lưu thành công; ghi entryId/vị trí/version. Mở lại chủ đề trong app. Thử thêm vị trí offline chưa gửi và xung đột nếu có dữ liệu QA phù hợp. | App mở đúng định danh/vị trí server, không suy từ số trang cũ (topic hiện 20 từ/trang). Xung đột cho chọn vị trí server hoặc tiếp tục local; lưu lỗi giữ trạng thái để thử lại, không ghi đè mù hoặc tự tăng mastery. Thiếu dữ liệu nhánh phụ thì ghi chưa chạy riêng. | `Image\APK-03-resume-web.png`, `Image\APK-04-resume-app.png`, `Image\APK-04-resume-conflict.png`; [cursor liên thiết bị](CROSS_DEVICE_RESUME.md) |
| Ôn từ → câu | Dùng tài khoản có cả từ và câu đến hạn; mở Ôn hôm nay, hoàn thành bước từ, sang câu và tải lại sau nộp. Ghi queue/count ban đầu và sau từng bước. | Hai bước nối tiếp, không phải một receipt trộn. Queue được tải lại, không đếm trùng khi mở lại/nộp lại. W2: câu có mục tiêu mềm, đạt mục tiêu không khóa ôn câu tiếp; batch câu tối đa 30. Xem video/LEARN không tự tính lượt REVIEW câu. Không đủ cả hai loại: BỊ CHẶN ca chuyển tiếp, không dùng empty để đánh dấu PASS. | `Image\APK-05-review-word.png`, `Image\APK-06-review-sentence.png`; [snapshot — Home](CONTRACT_SNAPSHOT_20261210.md), [W2 superseding](SENTENCE_REVIEW.md) |
| Tải lại khi lỗi | Ghi dữ liệu đang hiển thị; ngắt mạng thiết bị QA khi tải/làm mới rồi nối lại, dùng nút thử lại. Kiểm riêng lỗi media và lỗi tải danh sách; so với web. Chỉ dùng fixture 503/timeout đã có trong stack QA cách ly. | Thông báo lỗi và thao tác phục hồi dùng được, loading kết thúc; không biến lỗi thành rỗng/đã hoàn tất, không làm mất danh sách cũ khi refresh lỗi. Sau phục hồi đúng video/dữ liệu; không tự replay mutation chưa biết kết quả. Hợp đồng focus/nút “Thử tải lại” của SignVideo là web, phải ghi riêng hành vi Android quan sát được. | `Image\APK-07-error.png`, `Image\APK-08-reloaded.png`; [F4 US-030](F4_SPRINT4_CAMERA_QA.md), [gateway/media retry](GATEWAY_A11Y_ACCEPTANCE.md), [ngân sách/reconcile](REVIEW_QUEUE_BUDGETS.md) |
| TalkBack + chữ 200% | Ghi cỡ chữ ban đầu; bật TalkBack và đặt chữ hệ thống 200% trên máy hỗ trợ, ghi hệ số thực tế. Duyệt đăng nhập, chủ đề/video, Ôn hôm nay/từ/câu, lỗi/thử lại và quyền camera/thông báo. Sau thử trả cài đặt thiết bị về ban đầu. | Nhãn/trạng thái được đọc hiểu được, thứ tự focus hợp lý; nút có thể tìm và kích hoạt, chữ không che/cắt mất thao tác. Không coi web axe/zoom hay cỡ chữ web 18px là Android 200%. Thiết bị không đạt hệ số yêu cầu: ghi BỊ CHẶN, không đánh dấu PASS thay thế. | `Image\APK-09-font-200.png`, `Image\APK-10-talkback-focus.png`; kèm ghi nhận lời đọc/thứ tự focus vì ảnh không chứng minh TalkBack; [TASKS — ma trận UI](../TASKS.md), [giới hạn gateway](GATEWAY_A11Y_ACCEPTANCE.md) |
| “Chào hỏi 1” khi người dùng tự bật camera | Xác nhận đúng chủ đề/bài TEST được giao; chụp trạng thái trước bật. Người thử tự chọn bật camera, thử từ chối rồi cho phép theo UI, xem preview và thực hiện theo video thật; rời màn và quay lại, ghi hành vi quyền/stream. Không bật camera thay người thử. | Ghi đúng tên bài, quyền và preview thực tế, thông báo quyền/lỗi rõ ràng; không có camera thì ghi BỊ CHẶN. Không đổi gate/ngưỡng, không dựng PASS/điểm bằng fake landmarks. Độ chính xác ký hiệu cần người ký thật và tiêu chí qualification riêng. | `Image\APK-11-chao-hoi-1-before.png`, `Image\APK-12-chao-hoi-1-camera.png`, `Image\APK-13-camera-denied.png`; [QA Android F4](F4_SPRINT4_CAMERA_QA.md), [snapshot camera](CONTRACT_SNAPSHOT_20261210.md) |

“Chào hỏi 1” là tên ca do brief N6 yêu cầu; các tài liệu nguồn đã đối chiếu không xác nhận ID, nội dung hay sự hiện diện của bài này trên TEST. QA phải ghi ID/tên thực tế; thiếu bài thì BỊ CHẶN, không tự tạo dữ liệu hoặc suy ra động tác. Không dùng hợp đồng camera dịch ở màn khác để khẳng định camera bài học có cùng vòng đời.

## 4. Thông báo ngoài app và badge launcher

Đây là **ca nghiệm thu yêu cầu**, chưa có bằng chứng tính năng push/badge hiện hành đạt trên nhánh nền. [Môi trường TEST](LOCAL_TEST_ENVIRONMENT.md) ghi FCM cần cấu hình/quyền tương ứng, health không chứng minh giao thông báo; [V68B](V68B-retention.md) chỉ bổ sung nhắc học local, không thêm FCM. Web mới có hộp thông báo trong app. Không dùng notification trong app hoặc alarm local làm bằng chứng FCM.

Trước thử: chủ môi trường cung cấp nguồn gửi thông báo QA đã được phép, loại thông báo thực sự hỗ trợ push, thời gian gửi/mã đối chiếu đã che, đích điều hướng, trạng thái đọc/chưa đọc và cấu hình FCM TEST. N6 không gửi push, đổi Firebase hay tạo dữ liệu thật. Thiếu cấu hình/nguồn gửi: BỊ CHẶN. Thông báo lớp chỉ in-app, bị loại khỏi push batch theo [CLASSROOM_API.md](CLASSROOM_API.md), không dùng làm mẫu push. Ghi riêng quyền OS, channel, notificationsEnabled/opt-in, quiet hours và chính sách pin; nhắc học local phải đối chiếu V68B riêng.

| Ca | Bước thử khi được cấp điều kiện QA | Kỳ vọng nghiệm thu / bằng chứng phải ghi | Ảnh dự kiến |
| --- | --- | --- | --- |
| Android 13+ | Trên thiết bị QA Android 13+, ghi trạng thái quyền ban đầu, thao tác yêu cầu quyền trong app; thử từ chối, sau đó cho phép qua luồng/cài đặt được hỗ trợ. | Ghi prompt thực tế, lựa chọn và kết quả từng nhánh; từ chối không gây crash/treo, vẫn dùng app. Chỉ kiểm nhận khi quyền/channel hợp lệ; không gỡ app/xóa dữ liệu chỉ để ép prompt. | `Image\APK-14-notification-permission.png`, `Image\APK-15-notification-denied.png` |
| Ngoài app | Sau opt-in/quyền hợp lệ, đưa app về nền/màn hình chính, gửi một thông báo QA từ nguồn được phép; chạm thông báo rồi mở lại app. | Kiểm notification shade ngoài app, thời gian gửi/nhận, nội dung và đích đúng thông báo, không nhân đôi. Ghi cả badge launcher trước/sau và unread tương ứng; không lấy badge trong app thay badge launcher. | `Image\APK-16-push-background.png`, `Image\APK-17-launcher-badge.png` |
| App bị kết thúc | Ghi chính xác cách đóng: vuốt khỏi Recent/process bị OS kết thúc; thử nhận rồi chạm notification khi app khởi động lại. Nếu thử Force stop trong Settings thì tách thành ca riêng, ghi mở lại app trước ca kế tiếp. | Ghi nhận được/không nhận, độ trễ, cold-start/đích và badge; không gộp Force stop với vuốt Recent, không hứa giao khi mọi trạng thái đóng. Từng biến thể cần kết quả riêng, thiếu bằng chứng giữ CHƯA CHẠY. | `Image\APK-18-push-killed.png`, `Image\APK-19-push-cold-start.png` |
| Doze / pin | Trên thiết bị QA, ghi Android/OEM, chế độ tiết kiệm pin, màn hình tắt và cách xác nhận Doze; gửi mẫu QA rồi đánh thức thiết bị. Khôi phục cài đặt sau thử. | Ghi thời điểm gửi, nhận trước/sau đánh thức và độ trễ; không kết luận đúng giờ từ một lần nhận sau wake. Chưa xác nhận thiết bị thật sự vào Doze thì BỊ CHẶN ca Doze. Đối chiếu badge và đích sau wake/resume. | `Image\APK-20-push-doze.png`, `Image\APK-21-badge-after-resume.png` |
| Đồng bộ badge | Ghi unread server và badge; mở/đánh dấu đã đọc bằng UI được hỗ trợ, về launcher, resume app và thử thông báo mới. | Badge phản ánh trạng thái chưa đọc quan sát được, không mất thông báo/đích do phản hồi cũ hoặc trừ kép. Ghi launcher hỗ trợ chấm hay số và tùy chọn badge; thiếu hỗ trợ thì ghi giới hạn thiết bị, không tuyên bố mọi launcher PASS. | `Image\APK-22-badge-read.png`, `Image\APK-23-badge-new-push.png` |

Không có SLA giao push/Doze hay quy tắc số badge đa launcher được xác nhận trong các nguồn trên. Các kỳ vọng ở bảng là tiêu chí cần thử theo brief N6, không phải tuyên bố Android/FCM bảo đảm; phần không nhận được phải ghi thực tế và điều kiện, chuyển task sửa riêng nếu xác nhận lỗi.

## 5. Chưa bao phủ và điều kiện kết luận

- **Production chưa nghiệm thu:** N6 thay ca prod bằng kiểm origin TEST. Không gọi/deploy prod hoặc chuyển origin; không xác nhận mail/OAuth/DB/backup production từ TEST.
- **Khóa ký release chưa có nghiệm thu:** runbook ghi release build vẫn ký Debug; cần task riêng về keystore bền vững, versionCode, certificate/App Links/Play signing. Không nhầm SHA-256 APK với fingerprint chứng chỉ.
- **applicationId vẫn `com.example.sign_voice`:** chưa có package phát hành riêng; không đổi trong task này. Cài cập nhật có thể chạm dữ liệu app hiện có.
- **Chưa chạy toàn bộ ma trận trên:** chưa build/cài APK, chưa có SHA APK/version/live SHA/bằng chứng thiết bị, video/học tiếp/ôn/retry/TalkBack/camera/push/badge/killed/Doze đều CHƯA CHẠY. Tên ảnh không chứng minh ảnh đã tồn tại.
- **QA nâng cấp Y8/N12 riêng:** secure storage/phiên đăng nhập, notifications/share và cặp bản trước/sau cần chủ dự án chọn thiết bị/bản cài theo [docs/TASKS.md](../TASKS.md). N6 không nâng dependency hay chứng nhận tương thích nâng cấp.
- **Camera thật và trợ năng cần QA người dùng:** emulator/fixture chỉ kiểm UI, không chứng minh độ chính xác, chất lượng ký hiệu, TalkBack hay hardware. App Links HTTPS, local reminder qua reboot/quiet hours, offline/sync/soak dài và nhiều OEM/launcher còn phải ghi phạm vi riêng theo [runbook](OWNER_RUNBOOK_V68.md).

Chỉ kết luận đạt **phạm vi TEST đã chạy** khi hồ sơ bản cài đầy đủ và từng ca có kết quả/bằng chứng. Mọi FAIL/BỊ CHẶN/CHƯA CHẠY giữ nguyên trong bàn giao; checklist này không tự cho phép ký phát hành, upload binary, push/merge hoặc mở production.
