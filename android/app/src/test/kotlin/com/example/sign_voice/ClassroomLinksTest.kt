package com.example.sign_voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClassroomLinksTest {
    @Test fun previewsOnlyOnConfiguredHost() {
        assertEquals("/app/lop-cua-toi?code=ABCD-2345",
            ClassroomLinks.route("https://test.example/app/lop-cua-toi?code=ABCD-2345", "test.example"))
        assertEquals("/app/lop-cua-toi", ClassroomLinks.route("https://test.example/en/app/lop-cua-toi", "test.example"))
        for (value in listOf("https://other.example/app/lop-cua-toi?code=ABCD-2345",
            "https://test.example/app/lop-cua-toi?code=A&code=B",
            "https://test.example/app/lop-cua-toi?code=A#consent=true",
            "https://user@test.example/app/lop-cua-toi?code=A",
            "https://test.example/app/lop-cua-toi?code=%00")) {
            assertNull(ClassroomLinks.route(value, "test.example"))
        }
    }
}
