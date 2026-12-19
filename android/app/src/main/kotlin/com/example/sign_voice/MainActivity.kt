package com.example.sign_voice

import android.content.ActivityNotFoundException
import android.content.Intent
import android.app.NotificationManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.speech.tts.TextToSpeech
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugins.GeneratedPluginRegistrant

class MainActivity : FlutterActivity() {
    private var hands: NativeHandTracker? = null
    private var practiceLandmarks: NativePracticeLandmarks? = null
    private var practiceMethods: MethodChannel? = null
    private var practiceEvents: EventChannel? = null
    private var google: NativeGoogleSignIn? = null
    private var authLinks: MethodChannel? = null
    private var pendingResetRoute: String? = null

    private fun resetRoute(intent: Intent?): String? = if (intent?.action == Intent.ACTION_VIEW)
        PasswordResetLinks.route(intent.dataString, getString(R.string.signvoice_app_link_host))
            ?: ClassroomLinks.route(intent.dataString, getString(R.string.signvoice_app_link_host)) else null

    override fun getInitialRoute(): String? = resetRoute(intent) ?: super.getInitialRoute()

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val route = resetRoute(intent) ?: return
        pendingResetRoute = route
        authLinks?.invokeMethod("open", route, object : MethodChannel.Result {
            override fun success(result: Any?) { if (pendingResetRoute == route) pendingResetRoute = null }
            override fun error(code: String, message: String?, details: Any?) {}
            override fun notImplemented() {}
        })
    }
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        // A missing generated registrant must fail compilation, not silently disable plugins.
        GeneratedPluginRegistrant.registerWith(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/data-export")
            .setMethodCallHandler { call, result ->
                if (call.method != "documentsDirectory") result.notImplemented()
                else {
                    try {
                        val directory = getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS)
                        if (directory == null || (!directory.exists() && !directory.mkdirs()))
                            result.error("EXPORT_STORAGE", "Không mở được thư mục lưu dữ liệu.", null)
                        else result.success(directory.absolutePath)
                    } catch (_: Exception) {
                        result.error("EXPORT_STORAGE", "Không mở được thư mục lưu dữ liệu.", null)
                    }
                }
            }
        authLinks = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/auth-links").also { channel ->
            channel.setMethodCallHandler { call, result ->
                if (call.method == "takePending") {
                    val route = pendingResetRoute
                    pendingResetRoute = null
                    result.success(route)
                } else result.notImplemented()
            }
        }
        val googleSignIn = NativeGoogleSignIn(this)
        google = googleSignIn
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/google")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "signIn" -> googleSignIn.signIn(call.argument("clientId"), call.argument("nonce"), result)
                    "clear" -> googleSignIn.clear(result)
                    else -> result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/notifications")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "status" -> {
                        val manager = getSystemService(NotificationManager::class.java)
                        val blocked = Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel("signvoice_study_v2")?.importance == NotificationManager.IMPORTANCE_NONE
                        result.success(mapOf("channelBlocked" to blocked))
                    }
                    "openNotificationSettings", "openBatterySettings" -> {
                        val intent = if (call.method == "openBatterySettings") Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                            else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        try { startActivity(intent); result.success(null) }
                        catch (_: ActivityNotFoundException) {
                            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                            result.success(null)
                        }
                    }
                    else -> result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/speech")
            .setMethodCallHandler { call, result ->
                if (call.method == "openAppSettings") {
                    try {
                        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                        result.success(true)
                    } catch (_: ActivityNotFoundException) { result.success(false) }
                    catch (_: SecurityException) { result.success(false) }
                }
                else if (call.method == "openVoiceSettings") result.success(openVoiceSettings())
                else result.notImplemented()
            }
        val tracker = NativeHandTracker(applicationContext)
        hands = tracker
        EventChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/hands/events")
            .setStreamHandler(tracker)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/hands")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "initialize" -> tracker.initialize(result)
                    "frame" -> {
                        @Suppress("UNCHECKED_CAST")
                        val frame = call.arguments as? Map<String, Any?>
                        if (frame == null) result.error("frame", "Missing frame", null)
                        else result.success(tracker.submit(frame))
                    }
                    "close" -> { tracker.stop(); result.success(null) }
                    else -> result.notImplemented()
                }
            }
        val practice = NativePracticeLandmarks(this, flutterEngine.renderer)
        practiceLandmarks = practice
        practiceEvents = EventChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/practice-landmarks/events")
            .also { it.setStreamHandler(practice) }
        practiceMethods = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "signvoice/practice-landmarks")
            .also { channel -> channel.setMethodCallHandler { call, result ->
                when (call.method) {
                    "start" -> practice.start(call.argument<Boolean>("front") != false,
                        call.argument<Boolean>("preview") == true, result)
                    "warmUp" -> practice.warmUp(result)
                    "stop" -> practice.stop(result)
                    else -> result.notImplemented()
                }
            } }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        if (practiceLandmarks?.permissionResult(requestCode, grantResults) == true) return
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    private fun openVoiceSettings(): Boolean {
        val engine = Settings.Secure.getString(contentResolver, "tts_default_synth")
        val install = Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)
        if (!engine.isNullOrBlank()) install.setPackage(engine)
        for (intent in listOf(install, Intent("com.android.settings.TTS_SETTINGS"))) {
            try {
                startActivity(intent)
                return true
            } catch (_: ActivityNotFoundException) {
                // Some vendor engines provide settings but no installation activity.
            } catch (_: SecurityException) {
                // A vendor activity may be unavailable to third-party apps.
            }
        }
        return false
    }
    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        authLinks?.setMethodCallHandler(null); authLinks = null
        google?.close(); google = null
        hands?.close(); hands = null
        practiceMethods?.setMethodCallHandler(null); practiceMethods = null
        practiceEvents?.setStreamHandler(null); practiceEvents = null
        practiceLandmarks?.close(); practiceLandmarks = null
        super.cleanUpFlutterEngine(flutterEngine)
    }
}
