package dev.nedaa.android.widgets.notification

import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.PAST_ALPHA
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.prayer.Hero
import dev.nedaa.android.widgets.prayer.HeroMode
import dev.nedaa.android.widgets.prayer.PrayerHero
import dev.nedaa.android.widgets.prayer.PrayerRows
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.util.Date

class PrayerShadeTest {

    private val minute = 60_000L
    private val day = 1_440 * minute

    private fun prayer(name: String, at: Long) = PrayerData(name, Date(at))
    private fun five(offset: Long) = listOf(
        prayer(PrayerData.FAJR, offset + 300 * minute),
        prayer(PrayerData.DHUHR, offset + 720 * minute),
        prayer(PrayerData.ASR, offset + 900 * minute),
        prayer(PrayerData.MAGHRIB, offset + 1_080 * minute),
        prayer(PrayerData.ISHA, offset + 1_170 * minute),
    )

    private val today = five(0)
    private val tomorrow = five(day)
    private val rowsAt: (Long) -> PrayerRows? = { PrayerRows.build(it, today, tomorrow) }
    private val noImsak: (Long) -> PrayerData? = { null }

    private val dhuhr = today[1]
    private val asr = today[2]
    private val maghrib = today[3]
    private val isha = today[4]

    /** The wall clock, whether the count may tick, and the figure both surfaces must show. */
    private data class Row(val clock: Long, val ticking: Boolean, val hero: Hero, val target: Long?)

    private val table = listOf(
        // Between the windows: the next prayer's time, no count.
        Row(600 * minute, true, Hero(HeroMode.TIME, dhuhr), null),
        // The last hour: down to the athan.
        Row(661 * minute, true, Hero(HeroMode.COUNTDOWN, dhuhr), dhuhr.time.time),
        // Inside the lead before the athan the redraw is drawn at it, so the count is already up.
        Row(720 * minute - PrayerHero.EDGE_LEAD_MS, true, Hero(HeroMode.COUNT_UP, dhuhr), 720 * minute - PrayerHero.EDGE_LEAD_MS + 499),
        // At the athan and for 30 minutes after: up from it.
        Row(720 * minute, true, Hero(HeroMode.COUNT_UP, dhuhr), dhuhr.time.time),
        Row(749 * minute, true, Hero(HeroMode.COUNT_UP, dhuhr), dhuhr.time.time),
        Row(750 * minute, true, Hero(HeroMode.TIME, asr), null),
        // A count-up and the next prayer's last hour: the count-up shows, then the countdown.
        Row(1_100 * minute, true, Hero(HeroMode.COUNT_UP, maghrib), maghrib.time.time),
        Row(1_130 * minute, true, Hero(HeroMode.COUNTDOWN, isha), isha.time.time),
        // After Isha's count-up: tomorrow's Fajr time.
        Row(1_210 * minute, true, Hero(HeroMode.TIME, tomorrow[0]), null),
        // Show Timer off, or a phone that cannot draw the widget's digits: always the time.
        Row(661 * minute, false, Hero(HeroMode.TIME, dhuhr), null),
        Row(720 * minute, false, Hero(HeroMode.TIME, dhuhr), null),
    )

    @Test
    fun `one table drives the widget's figure and the shade's header count`() {
        table.forEach { row ->
            val label = "clock ${row.clock / minute} min, ticking ${row.ticking}"
            // The widget: its drawn instant, then its figure.
            val drawn = PrayerHero.drawInstant(null, row.clock) { PrayerHero.ends(rowsAt(it), null, row.ticking) }
            val rows = rowsAt(drawn)!!
            val widget = PrayerHero.pick(drawn, rows.previous, rows.next, null, row.ticking)
            assertEquals("widget, $label", row.hero, widget)
            if (row.target != null) assertEquals("widget target, $label", row.target, PrayerHero.tickerTarget(widget, row.clock))

            // The shade card.
            val shade = PrayerShade.at(row.clock, rowsAt, noImsak, row.ticking)!!
            assertEquals("shade, $label", row.hero, shade.hero)
            val expected = row.target?.let {
                ShadeCount(row.hero.mode == HeroMode.COUNTDOWN, it, PrayerHero.caption(row.hero))
            }
            assertEquals("shade count, $label", expected, shade.count)
        }
    }

    @Test
    fun `the count's caption says which way it runs`() {
        assertEquals(R.string.widget_until_athan, PrayerHero.caption(Hero(HeroMode.COUNTDOWN, asr)))
        assertEquals(R.string.widget_since_athan, PrayerHero.caption(Hero(HeroMode.COUNT_UP, asr)))
        val imsak = prayer(PrayerData.IMSAK, 1_430 * minute)
        assertEquals(R.string.widget_until_imsak, PrayerHero.caption(Hero(HeroMode.COUNTDOWN, imsak)))
    }

    @Test
    fun `the second line lists the two prayers after the figure's`() {
        assertEquals(listOf(asr, maghrib), PrayerShade.at(600 * minute, rowsAt, noImsak, true)!!.followers)
        // Counting up from Dhuhr, the line still starts after Dhuhr.
        assertEquals(listOf(asr, maghrib), PrayerShade.at(730 * minute, rowsAt, noImsak, true)!!.followers)
        // After Isha, tomorrow's rows.
        assertEquals(listOf(tomorrow[1], tomorrow[2]), PrayerShade.at(1_210 * minute, rowsAt, noImsak, true)!!.followers)
    }

    @Test
    fun `the next prayer's column is lit, and none while Imsak leads`() {
        assertEquals(1, PrayerShade.at(600 * minute, rowsAt, noImsak, true)!!.litIndex)
        val imsak = prayer(PrayerData.IMSAK, day + 290 * minute)
        val shade = PrayerShade.at(day + 250 * minute, rowsAt, { imsak }, true)!!
        assertEquals(Hero(HeroMode.COUNTDOWN, imsak), shade.hero)
        assertEquals(PrayerShade.NO_ROW, shade.litIndex)
    }

    @Test
    fun `without times there is no card content`() {
        assertNull(PrayerShade.at(600 * minute, { null }, noImsak, true))
    }

    @Test
    fun `past cells dim by the alpha the widget's past inks carry`() {
        val sky = File("src/main/java/dev/nedaa/android/widgets/common/SkyParts.kt").readText()
        val alphas = Regex("""val past\w+ = ColorProvider\(day = Color\(0x(\w\w)\w{6}\), night = Color\(0x(\w\w)""")
            .findAll(sky).flatMap { it.groupValues.drop(1) }.map { it.toInt(16) }.toList()
        assertEquals(6, alphas.size)
        alphas.forEach { assertEquals(PAST_ALPHA, it) }
    }
}
