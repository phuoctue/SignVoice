package com.example.sign_voice

import io.flutter.view.TextureRegistry.SurfaceProducer
import java.lang.reflect.Proxy
import java.util.concurrent.CountDownLatch
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Test

class PracticePreviewTest {
    private val calls = mutableListOf<String>()
    private val main = Thread.currentThread()
    private fun preview(onCall: (String) -> Unit = {}): PracticePreview {
        val type = SurfaceProducer::class.java
        val producer = Proxy.newProxyInstance(type.classLoader, arrayOf(type)) { _, method, _ ->
            assertSame(main, Thread.currentThread())
            calls.add(method.name)
            onCall(method.name)
            null
        } as SurfaceProducer
        return PracticePreview(producer)
    }

    @Test fun surfaceFailureReleasesOnceEvenIfReleaseAlsoThrows() {
        val failure = IllegalStateException("surface")
        val thrown = assertThrows(IllegalStateException::class.java) {
            preview { method ->
                if (method == "getSurface") throw failure
                if (method == "release") error("release")
            }
        }
        assertSame(failure, thrown)
        assertEquals(listOf("getSurface", "release"), calls)
    }

    @Test fun cancelOrBindFailureBeforeFirstFrameReleasesInitializedSurfaceOnce() {
        val preview = preview()
        preview.release()
        preview.release()
        assertEquals(listOf("getSurface", "release"), calls)
    }

    @Test fun engineCleanupDoesNotWaitForInferenceOrAllowItsLateDraw() {
        val preview = preview()
        val resume = CountDownLatch(1)
        val inference = FutureTask {
            check(resume.await(5, TimeUnit.SECONDS))
            preview.draw { fail("draw after detach") }
        }
        Thread(inference).start()
        preview.release()
        assertEquals(listOf("getSurface", "release"), calls)
        resume.countDown()
        inference.get(5, TimeUnit.SECONDS)
    }
}
