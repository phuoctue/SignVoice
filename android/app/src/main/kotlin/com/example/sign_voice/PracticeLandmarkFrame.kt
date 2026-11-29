package com.example.sign_voice

import kotlin.math.hypot

/** D1/web slot parity. Never reflect pixels or normalize features here. */
internal object PracticeLandmarkFrame {
    fun slots(
        hands: List<List<List<Double>>>, labels: List<String>, confidence: List<Double>,
        pose: List<List<Double>>, aspect: Double,
    ): Pair<List<List<List<Double>>?>, List<Double?>> {
        val slots = MutableList<List<List<Double>>?>(2) { null }
        val scores = MutableList<Double?>(2) { null }
        hands.forEachIndexed { i, points ->
            if (points.size != 21 || points.any { it.size != 3 || it.any { v -> !v.isFinite() } }) return@forEachIndexed
            var slot = if (labels.getOrNull(i) == "Left") 0 else 1
            if (listOf(15, 16).all { pose[it][3] > 0.4 && pose[it].take(2).all(Double::isFinite) }) {
                fun distance(p: List<Double>) = hypot((p[0] - points[0][0]) * aspect, p[1] - points[0][1])
                slot = if (distance(pose[15]) <= distance(pose[16])) 0 else 1
            }
            if (slots[slot] == null) {
                slots[slot] = points
                scores[slot] = confidence.getOrNull(i)
            }
        }
        return Pair(slots, scores)
    }
}
