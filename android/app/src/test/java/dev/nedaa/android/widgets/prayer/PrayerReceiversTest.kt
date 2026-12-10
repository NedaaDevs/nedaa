package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.WidgetPlacement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

// A placed widget is bound to its receiver class, so every old one stays.
// Gradle runs unit tests from the app module; paths are relative to it.
class PrayerReceiversTest {

    private val androidNs = "http://schemas.android.com/apk/res/android"
    private val pickerEntry = PrayerTimesReceiver::class.java.name
    private val prayerReceivers = WidgetPlacement.Family.PRAYER.receivers

    private fun parse(path: String): Element =
        DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
            .newDocumentBuilder().parse(File(path)).documentElement

    /** Receiver class name to the widget info XML it declares. */
    private val declared: Map<String, Element> by lazy {
        val manifest = parse("src/main/AndroidManifest.xml")
        val pkg = "dev.nedaa.android"
        val receivers = manifest.getElementsByTagName("receiver")
        (0 until receivers.length).map { receivers.item(it) as Element }.mapNotNull { receiver ->
            val meta = receiver.getElementsByTagName("meta-data")
            val provider = (0 until meta.length).map { meta.item(it) as Element }
                .firstOrNull { it.getAttributeNS(androidNs, "name") == "android.appwidget.provider" }
                ?: return@mapNotNull null
            val name = receiver.getAttributeNS(androidNs, "name").let { if (it.startsWith(".")) pkg + it else it }
            val xml = provider.getAttributeNS(androidNs, "resource").removePrefix("@xml/")
            name to parse("src/main/res/xml/$xml.xml")
        }.toMap()
    }

    private fun Element.attr(name: String) = getAttributeNS(androidNs, name)
    private fun Element.dp(name: String) = attr(name).removeSuffix("dp").toFloat()
    private fun Element.hiddenFromPicker() = attr("widgetFeatures").split("|").contains("hide_from_picker")

    @Test
    fun `every prayer receiver is declared and draws the responsive widget`() {
        assertEquals(6, prayerReceivers.size)
        prayerReceivers.forEach { name ->
            assertTrue("$name is not declared", declared.containsKey(name))
            val type = Class.forName(name, false, javaClass.classLoader)
            assertTrue("$name does not draw the prayer widget", PrayerWidgetReceiver::class.java.isAssignableFrom(type))
        }
    }

    @Test
    fun `the picker offers exactly one prayer widget`() {
        val shown = prayerReceivers.filterNot { declared.getValue(it).hiddenFromPicker() }
        assertEquals(listOf(pickerEntry), shown)
    }

    @Test
    fun `every prayer widget resizes from 2x1 to 5x4`() {
        prayerReceivers.forEach { name ->
            val info = declared.getValue(name)
            assertEquals(name, setOf("horizontal", "vertical"), info.attr("resizeMode").split("|").toSet())
            assertTrue(name, info.dp("minResizeWidth") <= 130f && info.dp("minResizeHeight") <= 50f)
            assertTrue(name, info.dp("maxResizeWidth") >= 349f && info.dp("maxResizeHeight") >= 455f)
        }
    }

    @Test
    fun `the picker entry is placed at 4x2`() {
        val info = declared.getValue(pickerEntry)
        assertEquals("4", info.attr("targetCellWidth"))
        assertEquals("2", info.attr("targetCellHeight"))
    }
}
