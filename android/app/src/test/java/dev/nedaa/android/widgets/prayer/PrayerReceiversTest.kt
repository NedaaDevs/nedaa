package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.ManifestWidgets.attr
import dev.nedaa.android.widgets.common.ManifestWidgets.declared
import dev.nedaa.android.widgets.common.ManifestWidgets.dp
import dev.nedaa.android.widgets.common.ManifestWidgets.hiddenFromPicker
import dev.nedaa.android.widgets.common.WidgetPlacement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// A placed widget is bound to its receiver class, so every old one stays.
class PrayerReceiversTest {

    private val pickerEntry = PrayerTimesReceiver::class.java.name
    private val prayerReceivers = WidgetPlacement.Family.PRAYER.receivers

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
