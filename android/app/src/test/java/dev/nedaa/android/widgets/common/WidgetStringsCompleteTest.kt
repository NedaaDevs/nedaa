package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.athkar.AthkarWidgetData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import java.util.Locale
import javax.xml.parsers.DocumentBuilderFactory

// Paths are relative to the app module. A folder sets the marker only when complete;
// the widgets read the marker to decide between that language and English.
class WidgetStringsCompleteTest {
    private val marker = "widget_strings_language"

    // CLDR plural categories each language's plurals must give.
    private val pluralCategories = mapOf(
        "en" to setOf("one", "other"),
        "ar" to setOf("zero", "one", "two", "few", "many", "other"),
        "ur" to setOf("one", "other"),
        "ms" to setOf("other"),
    )

    // The streak shows from MIN_STREAK days: its zero and one forms are never drawn.
    private val neverDrawn = mapOf("widget_athkar_streak" to setOf("zero", "one"))

    private data class Strings(val strings: Map<String, String>, val plurals: Map<String, Map<String, String>>) {
        /** [over] on top of these strings, as Android resolves a regional folder. */
        fun under(over: Strings) = Strings(strings + over.strings, plurals + over.plurals)
    }

    private fun read(file: File): Strings {
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file).documentElement
        val children = (0 until root.childNodes.length).mapNotNull { root.childNodes.item(it) as? Element }
        val strings = children.filter { it.tagName == "string" }.associate { it.getAttribute("name") to it.textContent }
        val plurals = children.filter { it.tagName == "plurals" }.associate { p ->
            val items = p.getElementsByTagName("item")
            p.getAttribute("name") to (0 until items.length).map { items.item(it) as Element }
                .associate { it.getAttribute("quantity") to it.textContent }
        }
        return Strings(strings, plurals)
    }

    /** A folder's language: values-ar-rSA is "ar", values-b+sr+Latn is "sr". */
    private fun languageOf(folder: String): String? {
        val first = folder.removePrefix("values").removePrefix("-").substringBefore('-')
        return when {
            folder == "values" -> "en"
            first.startsWith("b+") -> first.removePrefix("b+").substringBefore('+').takeIf { it.isNotEmpty() }
            Regex("[a-z]{2,3}").matches(first) -> first
            else -> null
        }
    }

    private val files: Map<String, Strings> by lazy {
        File("src/main/res").listFiles().orEmpty()
            .mapNotNull { dir -> File(dir, "widget_strings.xml").takeIf { it.exists() }?.let { dir.name to read(it) } }
            .toMap()
    }

    /** Each folder's strings as a phone in that folder's locale resolves them. */
    private val folders: Map<String, Strings> by lazy {
        files.mapValues { (folder, own) ->
            val language = languageOf(folder) ?: return@mapValues own
            val parent = if (folder == "values" || folder == "values-$language") null else files["values-$language"]
            parent?.under(own) ?: own
        }
    }

    private data class Spec(val position: Int, val conversion: Char)

    private val specPattern = Regex("%(?:(\\d+)\\$)?[-#+ 0,(]*\\d*(?:\\.\\d+)?([a-zA-Z%])")

    // The arguments a format string reads, with repeats; "%%" and "%n" read none.
    // Null when it mixes numbered and plain arguments.
    private fun specs(text: String): List<Spec>? {
        var next = 0
        val found = specPattern.findAll(text).filter { it.groupValues[2] !in setOf("%", "n") }.toList()
        val numbered = found.count { it.groupValues[1].isNotEmpty() }
        if (numbered != 0 && numbered != found.size) return null
        return found.map { m ->
            Spec(m.groupValues[1].toIntOrNull() ?: ++next, m.groupValues[2].lowercase().single())
        }
    }

    /** Why [text] cannot replace [english]: an argument missing, extra or retyped. */
    private fun argumentsProblem(text: String, english: String): String? {
        val own = specs(text) ?: return "mixes numbered and plain arguments"
        val base = specs(english) ?: return "the English mixes numbered and plain arguments"
        val key = compareBy<Spec>({ it.position }, { it.conversion })
        return "arguments ${own.map { "%${it.position}\$${it.conversion}" }} differ from the English"
            .takeIf { own.sortedWith(key) != base.sortedWith(key) }
    }

    /** What [own] lacks against the English [base]; empty when complete. */
    private fun gaps(base: Strings, own: Strings, language: String): List<String> {
        val strings = base.strings.keys.filter { it != marker }.mapNotNull { name ->
            val text = own.strings[name]
            when {
                text.isNullOrBlank() -> "$name: missing"
                else -> argumentsProblem(text, base.strings.getValue(name))?.let { "$name: $it" }
            }
        }
        val categories = pluralCategories[language]
            ?: return strings + "add the CLDR plural categories for $language to this test"
        val plurals = base.plurals.flatMap { (name, english) ->
            val items = own.plurals[name] ?: return@flatMap listOf("$name: missing")
            // A form may drop the count ("tomorrow") but adds no argument.
            val allowed = english.values.flatMap { specs(it).orEmpty() }.toSet()
            (categories - items.keys - neverDrawn[name].orEmpty()).map { "$name: no $it" } +
                items.mapNotNull { (quantity, text) ->
                    val read = specs(text)
                    when {
                        text.isBlank() -> "$name $quantity: empty"
                        read == null -> "$name $quantity: mixes numbered and plain arguments"
                        !allowed.containsAll(read) -> "$name $quantity: reads an argument the English does not"
                        else -> null
                    }
                } +
                listOfNotNull(
                    items["other"]?.let { argumentsProblem(it, english.getValue("other")) }?.let { "$name other: $it" },
                )
        }
        return strings + plurals
    }

    private fun gaps(folder: String) =
        gaps(folders.getValue("values"), folders.getValue(folder), languageOf(folder).orEmpty())

    @Test
    fun `the streak forms left out are below the shortest streak drawn`() {
        assertTrue(AthkarWidgetData.MIN_STREAK >= 2)
    }

    @Test
    fun `English is complete and is the fallback`() {
        assertEquals(emptyList<String>(), gaps("values"))
        assertEquals("en", folders.getValue("values").strings[marker])
    }

    @Test
    fun `every folder with widget strings is one the test can judge`() {
        val unjudged = files.keys.filter { languageOf(it) == null }
        assertEquals("folders whose language this test cannot read", emptyList<String>(), unjudged)
    }

    @Test
    fun `a folder names its language exactly when every widget string is translated`() {
        val report = folders.keys.filter { it != "values" }.sorted().map { folder ->
            val language = languageOf(folder)!!
            val missing = gaps(folder)
            // Through Locale, as the widget compares: legacy codes like "in" match.
            val named = folders.getValue(folder).strings[marker]?.let { Locale.forLanguageTag(it).language }
            if (missing.isEmpty()) {
                assertEquals("$folder is complete: set $marker to $language", Locale.forLanguageTag(language).language, named)
            } else {
                assertEquals("$folder is not complete, so it must not set $marker: $missing", null, named)
            }
            "$folder ${if (missing.isEmpty()) "complete" else "English (${missing.size} gaps)"}"
        }
        println("widget languages: values complete, ${report.joinToString()}")
        assertTrue("the widget folders were found", folders.size >= 2)
    }

    @Test
    fun `a translation that reads its arguments wrongly is not complete`() {
        val english = Strings(
            mapOf("pair" to "%1\$s in %2\$s days", "plain" to "%s at %d", "count" to "%d days", "percent" to "%d%% done"),
            mapOf("left" to mapOf("one" to "tomorrow", "other" to "in %d days")),
        )
        fun problems(vararg strings: Pair<String, String>, plurals: Map<String, Map<String, String>> = english.plurals) =
            gaps(english, Strings(english.strings + strings, plurals), "en")

        assertEquals(emptyList<String>(), problems())
        // Numbered arguments may move: the sentence order differs between languages.
        assertEquals(emptyList<String>(), problems("pair" to "%2\$s days, %1\$s", "plain" to "%2\$d: %1\$s"))
        // A repeat, swapped plain arguments, a new type, a dropped one, a mix.
        for (bad in listOf("%d days %d", "%d at %s", "%s at %s", "%s", "%1\$s at %d")) {
            val found = problems("plain" to bad, "count" to "%d days")
            assertTrue("\"$bad\" for \"%s at %d\" must not pass", found.any { it.startsWith("plain:") })
        }
        assertTrue(problems("count" to "%d %d days").any { it.startsWith("count:") })
        assertTrue(problems("percent" to "%d% done").any { it.startsWith("percent:") })
        assertTrue(
            problems(plurals = mapOf("left" to mapOf("one" to "%s", "other" to "in %d days")))
                .any { it.startsWith("left one:") },
        )
        assertTrue(problems(plurals = mapOf("left" to mapOf("other" to "in %d days"))).any { it == "left: no one" })
    }
}
