package com.example.sign_voice

internal class PracticeDetectorFallback {
    var cpuOnly = false
        private set

    fun initialize(onGpuFailure: (Throwable) -> Unit, create: (Boolean) -> Unit) {
        run(!cpuOnly, onGpuFailure) { create(cpuOnly) }
    }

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

internal fun <H : AutoCloseable, P : AutoCloseable> createPracticeDetectorPair(
    createHands: () -> H, createPose: () -> P
): Pair<H, P> {
    val hands = createHands()
    try {
        return hands to createPose()
    } catch (error: Throwable) {
        try { hands.close() } catch (closeError: Throwable) { error.addSuppressed(closeError) }
        throw error
    }
}
