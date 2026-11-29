package com.example.sign_voice

internal object PracticeRuntime {
    // JNI can SIGILL under ARM translation; Java exceptions cannot catch that signal.
    fun translatedArm(primaryAbi: String, libraryDirectory: String): Boolean =
        primaryAbi.startsWith("x86") &&
            (libraryDirectory.endsWith("/arm64") || libraryDirectory.endsWith("/arm"))
}
