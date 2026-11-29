# Local learning camera (D7B)

`NativePracticeLandmarks` uses CameraX ImageAnalysis at 640×480 (negotiated by
the device), KEEP_ONLY_LATEST and one owner executor for both MediaPipe Tasks
VIDEO detectors. Sampling targets 12.5 Hz; actual `fps`/`processingMs` are measured,
not a promise of ≥8 Hz on every device. GPU initialization and runtime failures
fall back to CPU. Stop, EventChannel cancellation, activity pause and engine
cleanup unbind only this use case and close both models on their owner thread.
Restart after pause is explicit. The communication camera remains a separate path;
close it before starting learning capture.

ARM builds running through an x86 emulator's ARM translator are explicitly
unavailable before MediaPipe JNI is loaded: LDPlayer's translation produced
SIGILL (a native signal that Java cannot catch). Use a native-ABI debug build for
emulator QA. This guard does not restrict ARM hardware or native x86 builds.

No JPEG encoding, frame storage, networking or image transport is implemented in
this path. Only numeric landmarks cross Flutter channels. Capture uses the existing
CAMERA runtime permission; no microphone permission is requested. Denial, missing
camera/model/plugin and runtime errors produce explicit unavailable states.

## Dart and channel contract

`lib/features/learning/camera_practice/landmark_frame.dart` defines
`LandmarkSource`: `Stream<LandmarkFrame> frames`, `LandmarkSourceStatus status`,
`Future<void> start()`, `Future<void> stop()`. States are stopped, starting,
running, permissionDenied, unavailable. Start failures throw
`LandmarkSourceException(code,message)`; runtime failures arrive as stream errors
and stop capture. Stop is idempotent and restart is supported.

MethodChannel `signvoice/practice-landmarks`: `start({front:bool})` returns
`{ready:true,delegate:"GPU"|"CPU",sdk:"0.10.32"}`; `stop()` releases capture.
Subscribe to EventChannel `signvoice/practice-landmarks/events` before starting.
Each frame contains:

- `schema:"signvoice-hands-pose-134-v1"`, monotonic `timestampMs` (camera clock),
  `aspect` (upright width/height), `width`, `height`, `front`, `mirrored:false`.
- `hands`: two anatomical left/right slots; each is null or 21 `[x,y,z]` points.
  `pose`: 33 `[x,y,z,visibility]` points; missing pose is 33 all-NaN rows.
- `handConfidence`: two nullable SDK handedness scores (not detection scores),
  plus `fps`, `processingMs`, `delegate`, SDK version and both model SHA-256s.

Errors use `{type:"unavailable",code,message}`. CameraX supplies sensor/lens
rotation, updated with physical device orientation; inference pixels and returned
coordinates are never reflected, including the front lens. A future preview may
mirror its display independently. Slot assignment matches web `toLandmarkFrame`:
nearest visible pose wrists 15/16 (visibility >0.4), aspect-corrected XY distance,
then SDK Left/Right fallback; first detection wins a duplicate slot.

Native returns raw coordinates and missing values, not a separately normalized
feature vector. D7A owns the shared D1 normalization/masks: MediaPipe point order,
aspect on hand X/Z and pose X, shoulder indices 11/12, nose 0, wrist/palm point 9,
and 134 dimensions as documented in `scripts/README-sign-templates.md`.

## Models and licenses

MediaPipe Tasks Vision is pinned to 0.10.32, CameraX to 1.6.2. MediaPipe code and
the bundled float16 version-1 models use Apache-2.0; license text is retained in
`app/hand-model/LICENSE`. Pose Lite was copied byte-for-byte from the web asset
`apps/website/public/sign-practice/pose_landmarker_lite.task`.

- Hand SHA-256: `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`
- Pose SHA-256: `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`

Both hashes are checked before initialization. No runtime model downloads occur.

## Verification and device QA

Run `flutter test test/native_landmark_source_test.dart`; from `android/`, run
`gradlew :app:testDebugUnitTest -Ptarget-platform=android-arm64`. Use
`GRADLE_USER_HOME=E:\gradle-home` and `flutter build apk --debug
--target-platform android-arm64` for Android compilation. The manual smoke entry
`test/native_landmark_device_smoke.dart` opens only this local source; it neither
connects to a backend nor logs coordinates.

On two real mid-range Android devices: allow/deny/permanently deny camera, retry;
check front/back upright coordinates and anatomical hand slots in four rotations;
hide/resume/leave the screen and repeat start/stop; test a competing camera app;
measure ≥8 Hz in ≥90% well-lit attempts, warm-up, memory/temperature after ten
minutes and GPU/CPU separately. Capture network traffic to verify zero learner
frames/landmarks leave the device. Emulator empty-camera FPS is not signer QA.

The coordinator authorized an additional x86_64 debug build solely for LDPlayer
QA; the default/release ABI configuration was not changed. This does not establish
performance on real ARM phones.

### Recorded checks (2026-11-30)

- Scoped Flutter analysis: clean; fake-channel tests: 7 passed; Android JVM tests:
  10 passed (4 slot/ABI checks, 5 pixel/rotation checks, 1 existing link check).
- ARM64 debug assembly and the separate x86_64 debug smoke build both succeeded.
  ARM translation guard was exercised on LDPlayer: unavailable message, process
  remained alive, camera stayed closed.
- LDPlayer Android 9 / x86_64 virtual front camera, 15 seconds per attempt, CPU
  fallback: 76 frames / 5.25 Hz / 174.65 ms mean processing; retry: 89 frames /
  6.07 Hz / 161.32 ms. **The 8 Hz performance gate is not met on this emulator.**
  Camera service reported both devices closed after explicit stop.
- Real ARM device cadence, hand/pose accuracy, four physical rotations, thermal
  behavior, pause/resume and network capture remain device QA requirements.
