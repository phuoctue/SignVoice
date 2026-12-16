package com.example.sign_voice

import org.junit.Assert.*
import org.junit.Test

class PracticeDiagnosticTest {
    @Test fun embeddedPayloadNeverCrossesReleaseBoundary() {
        val raw = "access_token=demo landmarks=[0.12,0.34] pixels=[123] https://private.test " +
            "owner@example.com C:\\private\\file /data/owner 0987654321 " + "x".repeat(300)
        val safe = PracticeDiagnostic.details("PrivateOwner123", raw, 640, 480, 90, "GPU")
        assertEquals(mapOf("exceptionClass" to "Exception", "message" to "Detector failure",
            "width" to 640, "height" to 480, "rotation" to 90, "delegate" to "GPU"), safe)
        assertEquals("GL_INVALID_ENUM", PracticeDiagnostic.details("MediaPipeException",
            "GL_INVALID_ENUM $raw", delegate = "CPU")["message"])
    }

    @Test fun metadataIsBoundedAndMessagesAreFixed() {
        val safe = PracticeDiagnostic.details("RuntimeException", "Invalid rotation", -1, 123456789, 999, "secret")
        assertEquals(setOf("exceptionClass", "message", "delegate"), safe.keys)
        assertEquals("CPU", safe["delegate"])
        assertEquals("Invalid rotation", safe["message"])
        assertTrue((safe["message"] as String).length <= 120)
    }
}
