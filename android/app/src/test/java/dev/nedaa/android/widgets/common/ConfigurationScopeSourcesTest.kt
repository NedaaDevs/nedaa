package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// In Configuration(...).apply, a bare `locale` reads the copy's own field.
class ConfigurationScopeSourcesTest {
    private val root = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
        .first { File(it, "android/app").isDirectory && File(it, "modules").isDirectory }

    private val sources: List<File> by lazy {
        val dirs = listOf(File(root, "android/app/src/main")) +
            (File(root, "modules").listFiles() ?: emptyArray()).map { File(it, "android/src/main") }
        dirs.filter { it.isDirectory }.flatMap { dir -> dir.walk().filter { it.extension == "kt" }.toList() }
    }

    private val opening = Regex("""Configuration\([^()]*\)\s*\.apply\s*\{""")
    private val bareRead = Regex("""(?<![.\w`])locales?(?![\w`])(?!\s*=[^=])""")

    // The text of every Configuration(...).apply block in [text].
    private fun blocks(text: String): List<String> = opening.findAll(text).map { match ->
        var depth = 1
        var end = match.range.last + 1
        while (end < text.length && depth > 0) {
            when (text[end]) {
                '{' -> depth++
                '}' -> depth--
            }
            end++
        }
        text.substring(match.range.last + 1, end - 1)
    }.toList()

    @Test
    fun `no Configuration apply block reads a bare locale`() {
        assertTrue("sources found", sources.size > 10)
        val found = sources.flatMap { file ->
            blocks(file.readText()).filter { bareRead.containsMatchIn(it) }.map { "${file.name}: $it" }
        }
        assertEquals(emptyList<String>(), found)
    }

    @Test
    fun `the check catches the shadowed form`() {
        val shadowed = "val c = Configuration(current).apply {\n    setLocale(locale)\n}"
        assertEquals(1, blocks(shadowed).count { bareRead.containsMatchIn(it) })
        val bound = "val c = Configuration(current).apply {\n    setLocale(wanted)\n    locale = wanted\n}"
        assertEquals(0, blocks(bound).count { bareRead.containsMatchIn(it) })
    }
}
