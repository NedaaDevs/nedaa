package dev.nedaa.android.widgets.hijri

import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.SnapshotHijriToday
import dev.nedaa.android.widgets.prayer.SkyPhase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HijriWidgetTest {

    private val white = Occasion("white_days", "White days", 12)
    private val ramadan = Occasion("ramadan", "Ramadan", 60)
    private val eid = Occasion("eid_fitr", "Eid al-Fitr", 89)

    private fun data(label: String, occasions: List<Occasion> = emptyList()) =
        HijriWidgetData(label, "Thursday", "10 December 2026", occasions, SkyPhase.DAY)

    private val today = SnapshotHijriToday(20260906, "١٤ ربيع الأول ١٤٤٨", 14, 3, 1448)
    private val named = { d: Int, m: Int, y: Int -> "$d/$m/$y" }

    @Test
    fun `the app's label leads when the languages match`() {
        val label = pickHijriLabel(today, { it }, named) { error("device table") }
        assertEquals("١٤ ربيع الأول ١٤٤٨", label)
    }

    @Test
    fun `another language names the app's day, not the device table's`() {
        val label = pickHijriLabel(today, { null }, named) { error("device table") }
        assertEquals("14/3/1448", label)
    }

    @Test
    fun `the device table is used only without the app's date`() {
        assertEquals("device", pickHijriLabel(null, { it }, named) { "device" })
        val older = SnapshotHijriToday(20260906, "14 Rabi I 1448")
        assertEquals("device", pickHijriLabel(older, { null }, named) { "device" })
    }

    @Test
    fun `each cell size gets its layout`() {
        assertEquals(HijriLayout.SLIM, HijriLayout.forSize(130f, 50f))
        assertEquals(HijriLayout.ROW, HijriLayout.forSize(130f, 102f))
        assertEquals(HijriLayout.ROW_WIDE, HijriLayout.forSize(276f, 102f))
        assertEquals(HijriLayout.TALL, HijriLayout.forSize(130f, 220f))
        assertEquals(HijriLayout.WIDE, HijriLayout.forSize(276f, 220f))
    }

    @Test
    fun `the year splits off the label, month names with spaces included`() {
        val label = data("1 Rabi' al-Awwal 1448")
        assertEquals("1 Rabi' al-Awwal", label.dayMonth)
        assertEquals("1448", label.year)
        assertEquals("١ رجب", data("١ رجب ١٤٤٨").dayMonth)
        assertEquals("١٤٤٨", data("١ رجب ١٤٤٨").year)
    }

    @Test
    fun `a label with no year stays whole`() {
        assertEquals("1 Rajab", data("1 Rajab").dayMonth)
        assertNull(data("1 Rajab").year)
    }

    @Test
    fun `the small layouts lead with Ramadan, then the nearest`() {
        val d = data("1 Rajab 1448", listOf(white, ramadan, eid))
        assertEquals(listOf(ramadan), d.headlines(1))
        assertEquals(listOf(ramadan, white), d.headlines(2))
        assertEquals(listOf(white, eid), data("1 Rajab 1448", listOf(white, eid)).headlines(2))
        assertEquals(emptyList<Occasion>(), data("1 Rajab 1448").headlines(2))
    }

    @Test
    fun `the leaf splits the day from the month and year`() {
        assertEquals("2" to "Rajab 1448", splitHijriDay("2 Rajab 1448"))
        assertEquals("٢" to "رجب ١٤٤٨", splitHijriDay("٢ رجب ١٤٤٨"))
        assertNull(splitHijriDay("Rajab 1448"))
        assertNull(splitHijriDay("1448"))
    }

    @Test
    fun `a no-break space or a bidi mark keeps the leaf's day`() {
        assertEquals("2" to "Rajab 1448", splitHijriDay("2\u00A0Rajab 1448"))
        assertEquals("٢" to "رجب ١٤٤٨", splitHijriDay("\u200F٢\u200F رجب ١٤٤٨"))
        assertEquals("14" to "Rabiʻ I 1448", splitHijriDay("\u200E14 Rabiʻ I 1448"))
        assertNull(splitHijriDay("\u200F رجب"))
    }

    @Test
    fun `a bidi mark and a space at either end leave the day and the year`() {
        assertEquals("٢" to "رجب ١٤٤٨", splitHijriDay("\u200F ٢ رجب ١٤٤٨ \u200F"))
        assertEquals("٢ رجب" to "١٤٤٨", splitHijriYear("\u200F ٢ رجب ١٤٤٨ \u200F"))
        assertEquals("2" to "Rajab 1448", splitHijriDay("\u200E 2 Rajab 1448\u200E "))
    }

    @Test
    fun `the year splits off at any space and past a bidi mark`() {
        assertEquals("2 Rajab" to "1448", splitHijriYear("2 Rajab 1448"))
        assertEquals("٢ رجب" to "١٤٤٨", splitHijriYear("٢ رجب\u00A0١٤٤٨\u200F"))
        assertEquals("2 Rajab" to null, splitHijriYear("2 Rajab"))
        assertEquals("٢ رجب" to "١٤٤٨", data("٢ رجب ١٤٤٨").dayMonth to data("٢ رجب ١٤٤٨").year)
    }
}
