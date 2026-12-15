package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.common.ManifestWidgets.ANDROID_NS
import dev.nedaa.android.widgets.common.ManifestWidgets.attr
import dev.nedaa.android.widgets.common.ManifestWidgets.declared
import dev.nedaa.android.widgets.common.ManifestWidgets.hiddenFromPicker
import dev.nedaa.android.widgets.common.ManifestWidgets.parse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File

// The launcher draws a picker preview with the app's resources in the phone's language,
// so a preview's text must come from string resources, never from literals in the layout.
class PickerPreviewsTest {

    private val res = "src/main/res"

    /** The folders that hold widget strings: one per language the widget speaks. */
    private val languageFolders: List<String> by lazy {
        File(res).listFiles().orEmpty().filter { File(it, "widget_strings.xml").exists() }.map { it.name }.sorted()
    }

    /** Every string a res folder defines, across all its files. */
    private fun strings(folder: String): Map<String, String> =
        File("$res/$folder").listFiles { f -> f.extension == "xml" }.orEmpty().sortedBy { it.name }.flatMap { file ->
            val nodes = parse(file.path).getElementsByTagName("string")
            (0 until nodes.length).map { nodes.item(it) as Element }.map { it.getAttribute("name") to it.textContent }
        }.toMap()

    /** Every element of [layout], with the layouts it includes. */
    private fun elements(layout: String): List<Element> {
        val nodes = parse("$res/layout/$layout.xml").getElementsByTagName("*")
        return (0 until nodes.length).map { nodes.item(it) as Element }.flatMap { element ->
            val included = element.getAttribute("layout").takeIf { element.tagName == "include" && it.isNotEmpty() }
            listOf(element) + included?.let { elements(it.removePrefix("@layout/")) }.orEmpty()
        }
    }

    /** What a preview shows or speaks: its text, content descriptions and hints. */
    private fun shown(layout: String): List<String> = elements(layout).flatMap { element ->
        listOf("text", "contentDescription", "hint").map { element.getAttributeNS(ANDROID_NS, it) }
    }.filter { it.isNotEmpty() }

    private val shownPreviews: List<String> by lazy {
        declared.values.filterNot { it.hiddenFromPicker() }
            .map { it.attr("previewLayout").removePrefix("@layout/") }.distinct().sorted()
    }

    @Test
    fun `every widget in the picker has a preview`() {
        assertEquals(5, shownPreviews.size)
        shownPreviews.forEach { assertTrue("missing preview layout $it", File("$res/layout/$it.xml").exists()) }
    }

    @Test
    fun `a shown preview reads all its text from resources`() {
        val literals = shownPreviews.flatMap { layout -> shown(layout).filterNot { it.startsWith("@") }.map { "$layout: $it" } }
        assertEquals(emptyList<String>(), literals)
    }

    @Test
    fun `every string a shown preview reads is in every widget language`() {
        val read = shownPreviews.flatMap { shown(it) }.filter { it.startsWith("@string/") }
            .map { it.removePrefix("@string/") }.distinct()
        assertTrue("the previews read string resources", read.isNotEmpty())
        assertTrue("the widget languages were found", languageFolders.size >= 2)
        languageFolders.forEach { folder ->
            assertEquals(folder, emptyList<String>(), read.filterNot { strings(folder).containsKey(it) })
        }
    }

    @Test
    fun `the Athkar sample is what the widget's own string draws`() {
        languageFolders.forEach { folder ->
            val strings = strings(folder)
            val drawn = String.format(strings.getValue("widget_athkar_of_count"), "9", "24")
            val arabic = strings["widget_strings_language"] == "ar"
            assertEquals(folder, if (arabic) arabicDigits(drawn) else drawn, strings.getValue("widget_preview_athkar_count"))
        }
    }

    /** One plural form a res folder defines, across all its files. */
    private fun plural(folder: String, name: String, quantity: String): String =
        File("$res/$folder").listFiles { f -> f.extension == "xml" }.orEmpty().sortedBy { it.name }.firstNotNullOf { file ->
            val nodes = parse(file.path).getElementsByTagName("plurals")
            (0 until nodes.length).map { nodes.item(it) as Element }.firstOrNull { it.getAttribute("name") == name }?.let { p ->
                val items = p.getElementsByTagName("item")
                (0 until items.length).map { items.item(it) as Element }.first { it.getAttribute("quantity") == quantity }.textContent
            }
        }

    @Test
    fun `the Ramadan, occasion and Qada samples are what the widgets' own strings draw`() {
        languageFolders.forEach { folder ->
            val strings = strings(folder)
            val arabic = strings["widget_strings_language"] == "ar"
            // 12 and 15 take the "many" form in Arabic and "other" in the others.
            val form = if (arabic) "many" else "other"
            fun drawn(text: String) = if (arabic) arabicDigits(text) else text
            assertEquals(
                folder,
                drawn(String.format(strings.getValue("widget_ramadan_day_of"), "15", "29")),
                strings.getValue("widget_preview_ramadan_day"),
            )
            assertEquals(
                folder,
                drawn(String.format(plural(folder, "widget_occasion_line", form), strings.getValue("widget_occasion_eid_al_fitr"), "15")),
                strings.getValue("widget_preview_occasion"),
            )
            assertEquals(folder, plural(folder, "widget_qada_remaining", form), strings.getValue("widget_preview_qada_caption"))
        }
    }

    @Test
    fun `the Arabic preview samples use Arabic digits and no Latin letters`() {
        val latin = strings("values-ar").filterKeys { it.startsWith("widget_preview_") }
            .filterValues { Regex("[A-Za-z0-9]").containsMatchIn(it) }
        assertEquals(emptyMap<String, String>(), latin)
    }

    private fun arabicDigits(text: String) = text.map { if (it in '0'..'9') '٠' + (it - '0') else it }.joinToString("")
}
