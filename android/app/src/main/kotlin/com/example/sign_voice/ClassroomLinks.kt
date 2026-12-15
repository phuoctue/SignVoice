package com.example.sign_voice

import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder

object ClassroomLinks {
    fun route(value: String?, allowedHost: String): String? {
        if (value == null || value.length > 2048) return null
        return try {
            val uri = URI(value)
            if (uri.scheme !in listOf("https", "http") ||
                !uri.host.equals(allowedHost, ignoreCase = true) ||
                uri.rawUserInfo != null || uri.rawFragment != null ||
                uri.path !in listOf("/app/lop-cua-toi", "/en/app/lop-cua-toi")) return null
            val query = uri.rawQuery ?: return "/app/lop-cua-toi"
            if (!query.startsWith("code=") || query.contains('&')) return null
            val code = URLDecoder.decode(query.substring(5), "UTF-8")
            if (!Regex("[a-zA-Z0-9 -]{1,24}").matches(code)) return null
            "/app/lop-cua-toi?code=" + URLEncoder.encode(code, "UTF-8")
        } catch (_: Exception) { null }
    }
}
