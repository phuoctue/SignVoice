# Kiểm thử camera Android trên emulator

LDPlayer đang dùng là **x86_64**. AND-D01 của T29 ghi nhận SIGSEGV trong `libhoudini.so` khi APK arm64 mở camera qua lớp dịch ABI x86; không sửa logic camera để né lỗi này. Dùng APK x64 khớp emulator, arm64 cho điện thoại thật.

Từ root learning, đặt cache E: theo [OWNER_RUNBOOK_V68.md, mục 7](OWNER_RUNBOOK_V68.md#7-build-apk-và-phát-hành-an-toàn):

```powershell
$env:TEMP=$env:TMP='E:\WorkSpace\SignVoice\tmp-work\F5'
$env:PUB_CACHE='E:\WorkSpace\SignVoice\pub-cache-review'
$env:GRADLE_USER_HOME='E:\gradle-home'
$env:ANDROID_HOME='E:\Android\Sdk'
$env:JAVA_TOOL_OPTIONS='-Djdk.net.unixdomain.tmpdir=E:/WorkSpace/SignVoice/SignVoice-learning/.runtime/java-sockets'
New-Item -ItemType Directory -Force $env:TEMP, .runtime/java-sockets | Out-Null
flutter pub get --offline --enforce-lockfile
flutter build apk --release --target-platform android-x64 --dart-define=API_BASE_URL=https://signvoice-test.onrender.com/api/v1 --dart-define=AI_SERVICE_URL=https://signvoice-test.onrender.com/sign-ai
powershell -NoProfile -File scripts/verify-android-apk.ps1 -ApkPath build/app/outputs/flutter-apk/app-release.apk -TargetPlatform android-x64
```

Với điện thoại arm64, thay `android-x64` bằng `android-arm64` ở cả build và verify. Build thành công chưa chứng minh camera chạy được: cần cài APK đúng ABI và kiểm tra trên thiết bị. F5 không thay cấu hình LDPlayer, không build/phát hành APK.

Nguồn camera QA và giới hạn hình giả được giữ tại [ghi chú F4](F4_SPRINT4_CAMERA_QA.md#android--flutter--ldplayer); không dùng hình giả để xác nhận điểm AI hay camera thật. Ghi bằng chứng **LDPlayer (Android emulator)**, kiểm tra lại AND-D01 sau khi dùng APK khớp ABI.
