package com.example.sign_voice

internal object PracticeFramePixels {
    data class Pixels(val width: Int, val height: Int, val argb: IntArray)

    fun convert(width: Int, height: Int, planes: List<Map<String, Any?>>, rotation: Int,
                reuse: IntArray? = null): Pixels {
        require(width in 1..16384 && height in 1..16384)
        require(rotation in listOf(0, 90, 180, 270))
        require(planes.size == 3)
        val scale = minOf(1.0, 640.0 / maxOf(width, height), 480.0 / minOf(width, height))
        val w = (width * scale).toInt().coerceAtLeast(1)
        val h = (height * scale).toInt().coerceAtLeast(1)
        val sampled = if (w == width && h == height) planes else planes.mapIndexed { index, plane ->
            val divisor = if (index == 0) 1 else 2
            val columns = (w + divisor - 1) / divisor
            val rows = (h + divisor - 1) / divisor
            val input = plane["bytes"] as ByteArray
            val stride = (plane["row_stride"] as Number).toInt()
            val step = (plane["pixel_stride"] as Number).toInt()
            // Sample in sensor coordinates before the existing rotation/color conversion.
            val bytes = ByteArray(columns * rows) { offset ->
                val x = (offset % columns) * divisor * width / w / divisor
                val y = (offset / columns) * divisor * height / h / divisor
                input[y * stride + x * step]
            }
            mapOf("bytes" to bytes, "row_stride" to columns, "pixel_stride" to 1)
        }
        val swap = rotation == 90 || rotation == 270
        return Pixels(if (swap) h else w, if (swap) w else h,
            FramePixels.argb(w, h, "yuv420", sampled, rotation, reuse))
    }
}
