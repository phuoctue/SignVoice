package com.example.sign_voice

import android.Manifest
import android.content.pm.PackageManager
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.os.Handler
import android.os.Build
import android.os.Looper
import android.os.SystemClock
import android.util.Size
import android.util.Log
import android.view.OrientationEventListener
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LiveData
import androidx.lifecycle.Observer
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.framework.image.MPImage
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import io.flutter.embedding.android.FlutterActivity
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import io.flutter.view.TextureRegistry
import java.security.MessageDigest
import java.util.concurrent.Executors

// Only drawing can overlap main-thread teardown. Never queue unregister behind inference.
internal class PracticePreview(private val producer: TextureRegistry.SurfaceProducer) {
    private var released = false
    val id get() = producer.id()

    init {
        // Flutter's SurfaceTexture backend releases this even if binding fails before frame one.
        try {
            producer.surface
        } catch (failure: Throwable) {
            // stop() cannot reach this preview until construction succeeds.
            runCatching { release() }.onFailure { failure.addSuppressed(it) }
            throw failure
        }
    }

    @Synchronized fun draw(block: (TextureRegistry.SurfaceProducer) -> Unit) {
        if (!released) block(producer)
    }

    @Synchronized fun release() {
        if (released) return
        released = true
        producer.release()
    }
}

/** Independent local-only learning path: no JPEG, sockets, image files or Dart pixel buffers. */
class NativePracticeLandmarks(private val activity: FlutterActivity, private val textures: TextureRegistry) :
    EventChannel.StreamHandler, DefaultLifecycleObserver {
    private val main = Handler(Looper.getMainLooper())
    // GPU initialization, both VIDEO calls and disposal must share their EGL owner thread.
    private val owner = Executors.newSingleThreadExecutor()
    private var hands: HandLandmarker? = null
    private var pose: PoseLandmarker? = null
    private var delegate = "CPU"
    private val detectorFallback = PracticeDetectorFallback()
    private var pixels: IntArray? = null
    private var provider: ProcessCameraProvider? = null
    private var analysis: ImageAnalysis? = null
    private var withPreview = false
    private var preview: PracticePreview? = null
    private var orientation: OrientationEventListener? = null
    private var cameraState: LiveData<CameraState>? = null
    private var cameraObserver: Observer<CameraState>? = null
    private var sink: EventChannel.EventSink? = null
    private var startResult: MethodChannel.Result? = null
    private var permissionResult: MethodChannel.Result? = null
    private var front = true
    private var closed = false
    @Volatile private var generation = 0
    @Volatile private var active = false
    private var lastStamp = -1L
    private val times = ArrayDeque<Long>()

    init { activity.lifecycle.addObserver(this) }

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) { sink = events }
    override fun onCancel(arguments: Any?) { sink = null; stop() }

    private fun ready() = mapOf("ready" to true, "delegate" to delegate, "sdk" to "0.10.32",
        "textureId" to preview?.id)

    fun start(useFront: Boolean, showPreview: Boolean, result: MethodChannel.Result) {
        if (closed) { result.error("unsupported", "Bộ trích camera đã đóng.", null); return }
        if (PracticeRuntime.translatedArm(Build.SUPPORTED_ABIS.firstOrNull() ?: "", activity.applicationInfo.nativeLibraryDir)) {
            result.error("unsupported", "Bản ARM này không hỗ trợ bộ trích MediaPipe qua lớp dịch x86 của giả lập. Hãy dùng thiết bị Android ARM thật hoặc bản dành cho x86.", null)
            return
        }
        if (active) { result.success(ready()); return }
        if (startResult != null || permissionResult != null) {
            result.error("busy", "Camera đang khởi động.", null); return
        }
        if (sink == null) { result.error("events_required", "Chưa đăng ký nhận landmark.", null); return }
        front = useFront
        withPreview = showPreview
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            permissionResult = result
            activity.requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA_PERMISSION)
            return
        }
        initialize(result)
    }

    fun permissionResult(requestCode: Int, grants: IntArray): Boolean {
        if (requestCode != CAMERA_PERMISSION) return false
        val result = permissionResult ?: return true
        permissionResult = null
        if (grants.firstOrNull() != PackageManager.PERMISSION_GRANTED) {
            result.error("permission_denied", "Cần quyền camera để thực hành ký hiệu. Bạn có thể cấp lại trong Cài đặt.", null)
        } else initialize(result)
        return true
    }

    private fun initialize(result: MethodChannel.Result) {
        val token = ++generation
        startResult = result
        owner.execute {
            try {
                ensureDetectors()
                times.clear()
                main.post { if (token == generation) bindCamera(token) }
            } catch (error: Throwable) {
                if (error !is Exception && error !is LinkageError) throw error
                logFailure("Detector initialization failed", error)
                closeDetectors()
                main.post { fail(token, "unavailable", "Không thể khởi tạo bộ trích tay và tư thế trên thiết bị này.") }
            }
        }
    }

    private fun verifyModel(path: String, expected: String) {
        val digest = MessageDigest.getInstance("SHA-256")
        activity.assets.open(path).use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) { val read = input.read(buffer); if (read < 0) break; digest.update(buffer, 0, read) }
        }
        check(digest.digest().joinToString("") { "%02x".format(it) } == expected) { "Model checksum mismatch" }
    }

    // Same executor owns warming and inference; keep VIDEO timestamps monotonic.
    private fun ensureDetectors() {
        if (hands != null && pose != null) return
        verifyModel("hand_landmarker.task", HAND_SHA)
        verifyModel("pose_landmarker_lite.task", POSE_SHA)
        detectorFallback.initialize({ error ->
            logFailure("GPU initialization failed; using CPU", error)
            closeDetectors()
        }) { cpuOnly ->
            createDetectors(if (cpuOnly) Delegate.CPU else Delegate.GPU)
        }
    }

    fun warmUp(result: MethodChannel.Result) {
        if (closed) { result.error("unsupported", "Bộ trích camera đã đóng.", null); return }
        if (PracticeRuntime.translatedArm(Build.SUPPORTED_ABIS.firstOrNull() ?: "", activity.applicationInfo.nativeLibraryDir)) {
            result.error("unsupported", "Thiết bị chưa hỗ trợ bộ trích camera.", null); return
        }
        owner.execute {
            try {
                ensureDetectors()
                main.post { result.success(null) }
            } catch (error: Throwable) {
                if (error !is Exception && error !is LinkageError) throw error
                closeDetectors()
                main.post { result.error("unavailable", "Chưa chuẩn bị được bộ xử lý.", null) }
            }
        }
    }

    private fun createDetectors(value: Delegate) {
        fun base(path: String) = BaseOptions.builder().setModelAssetPath(path).setDelegate(value).build()
        val pair = createPracticeDetectorPair({
            HandLandmarker.createFromOptions(activity.applicationContext,
            HandLandmarker.HandLandmarkerOptions.builder()
                .setBaseOptions(base("hand_landmarker.task")).setRunningMode(RunningMode.VIDEO)
                .setNumHands(2).build())
        }, {
            PoseLandmarker.createFromOptions(activity.applicationContext,
            PoseLandmarker.PoseLandmarkerOptions.builder()
                .setBaseOptions(base("pose_landmarker_lite.task")).setRunningMode(RunningMode.VIDEO)
                .setNumPoses(1).setOutputSegmentationMasks(false).build())
        })
        hands = pair.first
        pose = pair.second
        delegate = value.name
    }

    @Suppress("DEPRECATION")
    private fun bindCamera(token: Int) {
        val future = ProcessCameraProvider.getInstance(activity)
        future.addListener({
            if (token != generation) return@addListener
            try {
                val cameras = future.get()
                val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                if (!cameras.hasCamera(selector)) {
                    fail(token, "unsupported", "Thiết bị không có camera được chọn."); return@addListener
                }
                val resolution = ResolutionSelector.Builder().setResolutionStrategy(
                    ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)
                ).build()
                val useCase = ImageAnalysis.Builder().setResolutionSelector(resolution)
                    .setTargetRotation(activity.windowManager.defaultDisplay.rotation)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                analysis = useCase
                provider = cameras
                val texture = if (withPreview) PracticePreview(textures.createSurfaceProducer()) else null
                preview = texture
                useCase.setAnalyzer(owner) { image -> analyze(image, token, texture) }
                orientation = object : OrientationEventListener(activity) {
                    override fun onOrientationChanged(value: Int) {
                        if (value != ORIENTATION_UNKNOWN) useCase.targetRotation = ImageAnalysis.snapToSurfaceRotation(value)
                    }
                }.also { if (it.canDetectOrientation()) it.enable() }
                // Unbind only our use case; never tear down the communication camera's session.
                val camera = cameras.bindToLifecycle(activity, selector, useCase)
                active = true
                cameraState = camera.cameraInfo.cameraState
                val observer = Observer<CameraState> { state ->
                    if (state.error != null) fail(token, "camera_unavailable", "Camera bị ngắt hoặc đang được ứng dụng khác sử dụng.")
                }
                cameraObserver = observer
                cameraState?.observe(activity, observer)
                if (token != generation) return@addListener
                startResult?.success(ready())
                startResult = null
            } catch (_: Exception) {
                fail(token, "camera_unavailable", "Camera đang bận hoặc không khả dụng. Hãy đóng màn camera khác và thử lại.")
            }
        }, ContextCompat.getMainExecutor(activity))
    }

    private fun analyze(frame: ImageProxy, token: Int, session: PracticePreview?) {
        var image: MPImage? = null
        var bitmap: Bitmap? = null
        try {
            if (!active || token != generation) return
            val stamp = frame.imageInfo.timestamp / 1_000_000
            // Target 12.5 Hz; KEEP_ONLY_LATEST holds one analysis frame while both tasks run.
            if (stamp <= lastStamp || (lastStamp >= 0 && stamp - lastStamp < 80)) return
            lastStamp = stamp
            val begin = SystemClock.elapsedRealtimeNanos()
            val planes = frame.planes.map { plane ->
                val buffer = plane.buffer.duplicate()
                val bytes = ByteArray(buffer.remaining()).also { buffer.get(it) }
                mapOf("bytes" to bytes, "row_stride" to plane.rowStride, "pixel_stride" to plane.pixelStride)
            }
            // Some cameras exceed the requested size. Bound pixels before conversion, rotate once, never mirror.
            val converted = PracticeFramePixels.convert(frame.width, frame.height, planes,
                frame.imageInfo.rotationDegrees, pixels)
            pixels = converted.argb
            bitmap = Bitmap.createBitmap(converted.argb, converted.width, converted.height, Bitmap.Config.ARGB_8888)
            image = BitmapImageBuilder(bitmap).build()
            val event = detectorFallback.run(delegate == "GPU", { error ->
                logFailure("GPU inference failed; using CPU", error, frame.width, frame.height, frame.imageInfo.rotationDegrees)
                closeDetectors()
                createDetectors(Delegate.CPU)
            }) {
                detect(image, stamp, bitmap.width, bitmap.height)
            }
            // Display the exact upright inference frame. Only the Flutter view mirrors it.
            session?.draw { texture ->
                if (texture.width != bitmap.width || texture.height != bitmap.height) {
                    texture.setSize(bitmap.width, bitmap.height)
                }
                val surface = texture.surface
                val canvas = if (Build.VERSION.SDK_INT >= 29) surface.lockHardwareCanvas()
                    else surface.lockCanvas(null)
                try {
                    canvas.drawBitmap(bitmap, 0f, 0f, null)
                } finally {
                    surface.unlockCanvasAndPost(canvas)
                }
            }
            val now = SystemClock.elapsedRealtimeNanos()
            times.addLast(now)
            if (times.size > 24) times.removeFirst()
            val fps = if (times.size > 1) 1e9 * (times.size - 1) / (now - times.first()) else 0.0
            emit(event + mapOf("fps" to fps, "processingMs" to (now - begin) / 1e6), token)
        } catch (error: Throwable) {
            if (error !is Exception && error !is LinkageError) throw error
            val diagnostic = logFailure("Frame processing failed", error, frame.width, frame.height, frame.imageInfo.rotationDegrees)
            main.post { fail(token, "detector_failed", "Bộ trích tay và tư thế gặp lỗi. Hãy thử mở camera lại.", diagnostic) }
        } finally {
            if (image != null) image.close() else bitmap?.recycle()
            frame.close()
        }
    }

    private fun logFailure(stage: String, error: Throwable, width: Int? = null, height: Int? = null,
                           rotation: Int? = null): Map<String, Any> {
        val diagnostic = PracticeDiagnostic.details(error.javaClass.simpleName, error.message,
            width, height, rotation, delegate)
        Log.e("SignVoicePractice", "$stage: $diagnostic")
        if (activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
            Log.d("SignVoicePractice", stage, error)
        }
        return diagnostic
    }

    private fun detect(image: MPImage, stamp: Long, width: Int, height: Int): Map<String, Any?> {
        val handResult = hands!!.detectForVideo(image, stamp)
        val poseResult = pose!!.detectForVideo(image, stamp)
        val body = poseResult.landmarks().firstOrNull()?.map {
            listOf(it.x().toDouble(), it.y().toDouble(), it.z().toDouble(), it.visibility().orElse(0f).toDouble())
        } ?: List(33) { List(4) { Double.NaN } }
        val aspect = width.toDouble() / height
        val slots = PracticeLandmarkFrame.slots(
            handResult.landmarks().map { points -> points.map { listOf(it.x().toDouble(), it.y().toDouble(), it.z().toDouble()) } },
            handResult.handedness().map { it.firstOrNull()?.categoryName() ?: "Right" },
            handResult.handedness().map { it.firstOrNull()?.score()?.toDouble() ?: 0.0 }, body, aspect)
        return mapOf("schema" to "signvoice-hands-pose-134-v1", "timestampMs" to stamp.toDouble(),
            "hands" to slots.first, "pose" to body, "handConfidence" to slots.second,
            "aspect" to aspect, "width" to width, "height" to height,
            "mirrored" to false, "front" to front, "delegate" to delegate,
            "sdk" to "0.10.32", "handModelSha256" to HAND_SHA, "poseModelSha256" to POSE_SHA)
    }

    private fun emit(event: Map<String, Any?>, token: Int) {
        main.post { if (token == generation && active) sink?.success(event) }
    }

    private fun fail(token: Int, code: String, message: String, diagnostic: Map<String, Any?>? = null) {
        if (token != generation) return
        val result = startResult
        startResult = null
        if (result != null) result.error(code, message, diagnostic)
        else sink?.success(mapOf("type" to "unavailable", "code" to code, "message" to message, "diagnostic" to diagnostic))
        stop()
    }

    fun stop(result: MethodChannel.Result? = null) {
        active = false
        ++generation
        preview?.release()
        preview = null
        orientation?.disable(); orientation = null
        cameraObserver?.let { cameraState?.removeObserver(it) }
        cameraObserver = null; cameraState = null
        analysis?.let { it.clearAnalyzer(); provider?.unbind(it) }
        analysis = null; provider = null
        permissionResult?.error("cancelled", "Đã hủy mở camera.", null); permissionResult = null
        startResult?.error("cancelled", "Đã hủy mở camera.", null); startResult = null
        if (closed) { result?.success(null); return }
        owner.execute {
            pixels = null
            times.clear()
            if (result != null) main.post { result.success(null) }
        }
    }

    private fun closeDetectors() {
        runCatching { hands?.close() }; hands = null
        runCatching { pose?.close() }; pose = null
    }

    override fun onPause(owner: LifecycleOwner) {
        if (active || startResult != null) fail(generation, "paused", "Camera đã dừng khi ứng dụng tạm nghỉ. Hãy mở lại để tiếp tục.")
    }

    fun close() {
        if (closed) return
        stop()
        closed = true
        owner.execute { closeDetectors() }
        sink = null
        activity.lifecycle.removeObserver(this)
        owner.shutdown()
    }

    companion object {
        const val CAMERA_PERMISSION = 7124
        private const val HAND_SHA = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"
        private const val POSE_SHA = "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"
    }
}
