package com.example.sign_voice

import org.junit.Assert.*
import org.junit.Test

class PracticeAnalysisTest {
    private class Detector : AutoCloseable {
        var closes = 0
        override fun close() { closes++ }
    }

    private class Detectors {
        val fallback = PracticeDetectorFallback()
        val attempts = mutableListOf<Boolean>()
        val created = mutableListOf<Detector>()
        var pair: Pair<Detector, Detector>? = null
        var failGpuPose = false
        var failCpuPose = false
        val failure = IllegalStateException("pose creation failed")

        fun create(cpu: Boolean) {
            attempts.add(cpu)
            pair = createPracticeDetectorPair({ Detector().also { created.add(it) } }, {
                if (if (cpu) failCpuPose else failGpuPose) throw failure
                Detector().also { created.add(it) }
            })
        }

        fun close() {
            pair?.let { it.first.close(); it.second.close() }
            pair = null
        }

        fun initialize() = fallback.initialize({ close() }, ::create)

        fun frame(): String = fallback.run(!fallback.cpuOnly, { close(); create(true) }) {
            if (!fallback.cpuOnly) throw UnsatisfiedLinkError("GPU inference failed")
            checkNotNull(pair)
            "CPU result"
        }

        fun assertLivePair() {
            assertNotNull(pair)
            assertEquals(2, created.count { it.closes == 0 })
            assertEquals(0, pair!!.first.closes)
            assertEquals(0, pair!!.second.closes)
            assertTrue(created.all { it.closes <= 1 })
        }
    }

    @Test fun initializationFallbackCreatesExactlyOneCpuPairAndClosesPartialGpu() {
        val detectors = Detectors().apply { failGpuPose = true }
        detectors.initialize()
        assertEquals(listOf(false, true), detectors.attempts)
        assertEquals(1, detectors.created.first().closes)
        assertTrue(detectors.fallback.cpuOnly)
        detectors.assertLivePair()
        assertEquals("CPU result", detectors.frame())
        assertEquals(listOf(false, true), detectors.attempts)
        detectors.close()
        assertTrue(detectors.created.all { it.closes == 1 })
    }

    @Test fun inferenceFallbackClosesGpuPairAndCreatesExactlyOneCpuPair() {
        val detectors = Detectors()
        detectors.initialize()
        assertEquals("CPU result", detectors.frame())
        assertEquals("CPU result", detectors.frame())
        assertEquals(listOf(false, true), detectors.attempts)
        assertTrue(detectors.created.take(2).all { it.closes == 1 })
        detectors.assertLivePair()
        detectors.close()
        assertTrue(detectors.created.all { it.closes == 1 })
    }

    @Test fun partialCpuFailureDuringInferenceClosesHandAndRetryStaysOnCpu() {
        val detectors = Detectors()
        detectors.initialize()
        detectors.failCpuPose = true
        try {
            detectors.frame()
            fail("CPU pose failure must propagate")
        } catch (error: IllegalStateException) { assertSame(detectors.failure, error) }
        assertNull(detectors.pair)
        assertTrue(detectors.created.all { it.closes == 1 })
        assertTrue(detectors.fallback.cpuOnly)
        detectors.failCpuPose = false
        detectors.initialize()
        assertEquals(listOf(false, true, true), detectors.attempts)
        detectors.assertLivePair()
        assertEquals("CPU result", detectors.frame())
        detectors.close()
        assertTrue(detectors.created.all { it.closes == 1 })
    }

    @Test fun partialCpuFailureDuringInitializationClosesBothPartialAttempts() {
        val detectors = Detectors().apply { failGpuPose = true; failCpuPose = true }
        try {
            detectors.initialize()
            fail("CPU pose failure must propagate")
        } catch (error: IllegalStateException) { assertSame(detectors.failure, error) }
        assertNull(detectors.pair)
        assertEquals(listOf(false, true), detectors.attempts)
        assertEquals(2, detectors.created.size)
        assertTrue(detectors.created.all { it.closes == 1 })
        detectors.failCpuPose = false
        detectors.initialize()
        assertEquals(listOf(false, true, true), detectors.attempts)
        detectors.assertLivePair()
        detectors.close()
        assertTrue(detectors.created.all { it.closes == 1 })
    }

    private fun plane(bytes: ByteArray, row: Int, pixel: Int = 1) = mapOf<String, Any?>(
        "bytes" to bytes, "row_stride" to row, "pixel_stride" to pixel)

    @Test fun oversizedSquareIsBoundedBeforeBitmapCreation() {
        val planes = listOf(plane(ByteArray(1944 * 1944) { 81 }, 1944),
            plane(ByteArray(972 * 972) { 128.toByte() }, 972),
            plane(ByteArray(972 * 972) { 128.toByte() }, 972))
        val result = PracticeFramePixels.convert(1944, 1944, planes, 270)
        assertEquals(480, result.width)
        assertEquals(480, result.height)
        assertEquals(480 * 480, result.argb.size)
        assertEquals(0xff4c4c4c.toInt(), result.argb.first())
    }

    @Test fun landscapeAndPortraitRetainAspectAfterRotation() {
        val planes = listOf(plane(ByteArray(1920 * 1080) { 16 }, 1920),
            plane(ByteArray(960 * 540) { 128.toByte() }, 960),
            plane(ByteArray(960 * 540) { 128.toByte() }, 960))
        for ((rotation, expected) in mapOf(0 to (640 to 360), 90 to (360 to 640),
            180 to (640 to 360), 270 to (360 to 640))) {
            val result = PracticeFramePixels.convert(1920, 1080, planes, rotation)
            assertEquals(expected, result.width to result.height)
        }
    }

    @Test fun downsamplingHonorsPaddedRowsAndInterleavedChromaBeforeRotation() {
        val y = ByteArray(1284 * 960) { 16 }
        y[2] = 235.toByte(); y[2 * 1284] = 81; y[2 * 1284 + 2] = 145.toByte()
        val uv = ByteArray(1284 * 480) { if (it % 2 == 0) 128.toByte() else 0 }
        val result = PracticeFramePixels.convert(1280, 960,
            listOf(plane(y, 1284), plane(uv, 1284, 2), plane(uv, 1284, 2)), 270)
        assertEquals(480 to 640, result.width to result.height)
        assertEquals(0xff000000.toInt(), result.argb[639 * 480])
        assertEquals(0xffffffff.toInt(), result.argb[638 * 480])
        assertEquals(0xff4c4c4c.toInt(), result.argb[639 * 480 + 1])
        assertEquals(0xff969696.toInt(), result.argb[638 * 480 + 1])
    }

    @Test(expected = IllegalArgumentException::class)
    fun nonQuarterTurnFailsBeforeReadingPixels() {
        PracticeFramePixels.convert(640, 480, emptyList(), 45)
    }

    @Test fun paddedYuvRotationUsesSensorCoordinatesWithoutMirroringOrUpscaling() {
        val planes = listOf(plane(byteArrayOf(16,235.toByte(),99,81,145.toByte(),99,41,210.toByte()), 3),
            plane(byteArrayOf(128.toByte(),77,128.toByte()), 2),
            plane(byteArrayOf(128.toByte(),66,128.toByte()), 2))
        val original = FramePixels.argb(2, 3, "yuv420", planes)
        val expected = mapOf(0 to intArrayOf(0,1,2,3,4,5), 90 to intArrayOf(4,2,0,5,3,1),
            180 to intArrayOf(5,4,3,2,1,0), 270 to intArrayOf(1,3,5,0,2,4))
        for ((rotation, order) in expected) {
            val result = PracticeFramePixels.convert(2, 3, planes, rotation)
            assertArrayEquals(order.map { original[it] }.toIntArray(), result.argb)
            assertEquals(if (rotation == 90 || rotation == 270) 3 to 2 else 2 to 3,
                result.width to result.height)
        }
    }

    @Test fun gpuFailureRecreatesCpuAndRetriesOnceThenStaysOnCpu() {
        val fallback = PracticeDetectorFallback()
        var closes = 0
        var attempts = 0
        val result = fallback.run(true, { closes++ }) {
            attempts++
            if (attempts == 1) throw IllegalArgumentException("GPU failed")
            "CPU result"
        }
        assertEquals("CPU result", result)
        assertEquals(2, attempts)
        assertEquals(1, closes)
        assertTrue(fallback.cpuOnly)
        val failure = IllegalStateException("CPU failed")
        try {
            fallback.run(false, { closes++ }) { throw failure }
            fail("CPU failure must propagate")
        } catch (error: IllegalStateException) { assertSame(failure, error) }
        assertEquals(1, closes)
    }

    @Test fun gpuLinkageFailureFallsBackAndFailedCpuCreationDoesNotRetryGpu() {
        val fallback = PracticeDetectorFallback()
        val failure = IllegalStateException("CPU creation failed")
        try {
            fallback.run(true, { throw failure }) { throw UnsatisfiedLinkError("GPU") }
            fail("CPU creation failure must propagate")
        } catch (error: IllegalStateException) { assertSame(failure, error) }
        assertTrue(fallback.cpuOnly)
    }
}
