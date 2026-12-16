package com.example.sign_voice

/** Fixed vocabulary only: Throwable messages may contain credentials or frame payloads. */
internal object PracticeDiagnostic {
    private val classes = setOf("MediaPipeException", "IllegalArgumentException", "IllegalStateException",
        "RuntimeException", "IOException", "SecurityException", "UnsatisfiedLinkError", "LinkageError", "Exception")
    private val messages = listOf("GL_INVALID_ENUM", "GL_INVALID_VALUE", "GL_INVALID_OPERATION",
        "GL_OUT_OF_MEMORY", "Invalid rotation", "Model checksum mismatch")

    fun details(type: String, message: String?, width: Int? = null, height: Int? = null,
                rotation: Int? = null, delegate: String): Map<String, Any> {
        val safe = mutableMapOf<String, Any>(
            "exceptionClass" to if (type in classes) type else "Exception",
            "message" to (messages.firstOrNull { message?.contains(it) == true } ?: "Detector failure").take(120),
            "delegate" to if (delegate == "GPU") "GPU" else "CPU")
        if (width != null && height != null && rotation != null &&
            width in 1..16384 && height in 1..16384 && rotation in 0..359) {
            safe["width"] = width; safe["height"] = height; safe["rotation"] = rotation
        }
        return safe
    }
}
