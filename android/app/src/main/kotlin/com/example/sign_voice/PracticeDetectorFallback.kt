package com.example.sign_voice

internal class PracticeDetectorFallback {
    var cpuOnly = false
        private set

    fun <T> run(gpu: Boolean, fallback: (Throwable) -> Unit, detect: () -> T): T {
        try { return detect() }
        catch (error: Throwable) {
            if (error !is RuntimeException && error !is LinkageError) throw error
            if (!gpu || cpuOnly) throw error
            cpuOnly = true
            fallback(error)
            return detect()
        }
    }
}
