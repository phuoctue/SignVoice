package com.example.sign_voice

import org.junit.Assert.*
import org.junit.Test

class PracticeLandmarkFrameTest {
    @Test fun translatedArmIsUnavailableBeforeLoadingNativeJni() {
        assertTrue(PracticeRuntime.translatedArm("x86_64", "/data/app/example/lib/arm64"))
        assertTrue(PracticeRuntime.translatedArm("x86", "/data/app/example/lib/arm"))
        assertFalse(PracticeRuntime.translatedArm("arm64-v8a", "/data/app/example/lib/arm64"))
        assertFalse(PracticeRuntime.translatedArm("x86_64", "/data/app/example/lib/x86_64"))
    }
    private fun hand(x: Double, y: Double) = List(21) { listOf(x, y, -0.1) }
    private fun pose() = MutableList(33) { listOf(Double.NaN, Double.NaN, Double.NaN, Double.NaN) }

    @Test fun anatomicalWristsOverrideSdkHandednessWithoutReflectingCoordinates() {
        val pose = pose().also {
            it[15] = listOf(0.8, 0.3, 0.0, 0.9)
            it[16] = listOf(0.2, 0.3, 0.0, 0.9)
        }
        val result = PracticeLandmarkFrame.slots(
            listOf(hand(0.2, 0.3), hand(0.8, 0.3)), listOf("Left", "Right"), listOf(0.9, 0.8), pose, 0.75,
        )
        assertEquals(0.8, result.first[0]!![0][0], 0.0)
        assertEquals(0.2, result.first[1]!![0][0], 0.0)
        assertEquals(listOf(0.8, 0.9), result.second)
    }

    @Test fun wristDistanceUsesAspectAndVisibilityMustExceedPointFour() {
        val pose = pose().also {
            it[15] = listOf(0.8, 0.5, 0.0, 0.9)
            it[16] = listOf(0.5, 0.7, 0.0, 0.9)
        }
        assertNotNull(PracticeLandmarkFrame.slots(listOf(hand(0.5, 0.5)), listOf("Right"), listOf(1.0), pose, 0.5).first[0])
        pose[15] = listOf(0.8, 0.5, 0.0, 0.4)
        assertNotNull(PracticeLandmarkFrame.slots(listOf(hand(0.5, 0.5)), listOf("Right"), listOf(1.0), pose, 0.5).first[1])
    }

    @Test fun missingAndDuplicateSlotsDoNotFabricateHands() {
        val result = PracticeLandmarkFrame.slots(
            listOf(hand(0.2, 0.3), hand(0.8, 0.3), hand(Double.NaN, 0.3)),
            listOf("Left", "Left", "Right"), listOf(0.9, 0.8, 0.7), pose(), 1.0,
        )
        assertEquals(0.2, result.first[0]!![0][0], 0.0)
        assertNull(result.first[1])
        assertNull(result.second[1])
    }
}
