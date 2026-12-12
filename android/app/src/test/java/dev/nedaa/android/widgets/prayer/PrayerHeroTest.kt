package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Date
import java.util.Locale

class PrayerHeroTest {

    private val minute = 60_000L
    private val dhuhr = PrayerData(PrayerData.DHUHR, Date(1_000 * minute))
    private val asr = PrayerData(PrayerData.ASR, Date(1_200 * minute))

    private val ar = Locale.forLanguageTag("ar")
    private val en = Locale.forLanguageTag("en")
    private val ur = Locale.forLanguageTag("ur")

    private data class Case(val system: Locale, val zero: Char, val widget: Locale, val arabic: Boolean, val ticks: Boolean)

    @Test
    fun `the count ticks only with Show Timer on and the phone writing the widget's language and digits`() {
        // Phone language and its zero, the widget's language and Arabic numerals, and whether it
        // ticks with Show Timer on. With it off, no case ticks.
        val cases = listOf(
            Case(en, '0', en, false, true),
            Case(ar, '\u0660', ar, true, true),
            Case(Locale.forLanguageTag("ar-SA"), '\u0660', ar, true, true),
            // App in Arabic on an English phone, and the other way round.
            Case(en, '0', ar, true, false),
            Case(ar, '\u0660', en, false, false),
            // Same language, but the app writes Western digits.
            Case(ar, '\u0660', ar, false, false),
            // An Arabic phone that writes Western digits, under an Arabic widget with Arabic digits.
            Case(Locale.forLanguageTag("ar-MA"), '0', ar, true, false),
            Case(ur, '\u06F0', ur, false, false),
            Case(ur, '0', ur, false, true),
        )
        for (showTimer in listOf(true, false)) {
            cases.forEach { (system, zero, widget, arabic, ticks) ->
                assertEquals(
                    "Show Timer $showTimer, phone $system ($zero), widget $widget, arabic $arabic",
                    showTimer && ticks,
                    CountdownSwitch.on(showTimer, system, zero, widget, arabic),
                )
            }
        }
    }

    @Test
    fun `without ticking the hero always shows the next prayer's time`() {
        val near = asr.time.time - 10 * minute
        assertEquals(Hero(HeroMode.TIME, asr), PrayerHero.pick(near, dhuhr, asr, ticking = false))
        assertTrue(PrayerHero.redraws(dhuhr, asr, ticking = false).isEmpty())
    }

    @Test
    fun `ticking counts up for 30 minutes after a prayer`() {
        val now = dhuhr.time.time + 29 * minute
        assertEquals(Hero(HeroMode.COUNT_UP, dhuhr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
    }

    @Test
    fun `ticking counts down in the last hour before a prayer`() {
        val now = asr.time.time - 59 * minute
        assertEquals(Hero(HeroMode.COUNTDOWN, asr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
    }

    @Test
    fun `the countdown opens one second into the hour, so the Chronometer never draws 1 00 00`() {
        val edge = asr.time.time - 60 * minute
        assertEquals(Hero(HeroMode.TIME, asr), PrayerHero.pick(edge, dhuhr, asr, ticking = true))
        assertEquals(Hero(HeroMode.TIME, asr), PrayerHero.pick(edge + 999, dhuhr, asr, ticking = true))
        assertEquals(Hero(HeroMode.COUNTDOWN, asr), PrayerHero.pick(edge + 1_000, dhuhr, asr, ticking = true))
        assertTrue(PrayerHero.redraws(dhuhr, asr, ticking = true).contains(edge + 1_000))
    }

    @Test
    fun `at the athan instant the prayer counts up from zero, never down to it`() {
        val now = asr.time.time
        assertEquals(Hero(HeroMode.COUNT_UP, asr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
        assertTrue(PrayerHero.redraws(dhuhr, asr, ticking = true).contains(asr.time.time))
        assertTrue(PrayerHero.redraws(dhuhr, asr, ticking = true).contains(asr.time.time + 30 * minute))
    }

    @Test
    fun `when a count-up overlaps the next prayer's last hour, the count-up shows`() {
        // Maghrib 19:00, Isha 20:15; at 19:20 the figure counts up from Maghrib.
        val maghrib = PrayerData(PrayerData.MAGHRIB, Date(1_140 * minute))
        val isha = PrayerData(PrayerData.ISHA, Date(1_215 * minute))
        assertEquals(Hero(HeroMode.COUNT_UP, maghrib), PrayerHero.pick(1_160 * minute, maghrib, isha, ticking = true))
        assertEquals(Hero(HeroMode.COUNTDOWN, isha), PrayerHero.pick(1_170 * minute, maghrib, isha, ticking = true))
    }

    @Test
    fun `ticking shows the time between the two windows`() {
        val now = dhuhr.time.time + 30 * minute
        assertEquals(Hero(HeroMode.TIME, asr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
    }

    @Test
    fun `ticking redraws when the countdown starts and when each count-up ends`() {
        assertEquals(
            listOf(
                asr.time.time - 60 * minute + 1_000,
                asr.time.time - PrayerHero.EDGE_LEAD_MS,
                asr.time.time,
                asr.time.time + 30 * minute,
                dhuhr.time.time + 30 * minute,
            ),
            PrayerHero.redraws(dhuhr, asr, ticking = true),
        )
    }

    // A Ramadan night: Isha at 1,200, Imsak at 1,500, Fajr at 1,510 (minutes).
    private val isha = PrayerData(PrayerData.ISHA, Date(1_200 * minute))
    private val imsak = PrayerData(PrayerData.IMSAK, Date(1_500 * minute))
    private val fajr = PrayerData(PrayerData.FAJR, Date(1_510 * minute))

    @Test
    fun `in Imsak's last hour the figure counts down to Imsak, not Fajr`() {
        val now = 1_460 * minute
        assertEquals(Hero(HeroMode.COUNTDOWN, imsak), PrayerHero.pick(now, isha, fajr, imsak, ticking = true))
        assertTrue(PrayerHero.pick(now, isha, fajr, imsak, ticking = true).isImsak)
    }

    @Test
    fun `before Imsak's last hour the hero is Fajr's time`() {
        val now = 1_430 * minute
        assertEquals(Hero(HeroMode.TIME, fajr), PrayerHero.pick(now, isha, fajr, imsak, ticking = true))
    }

    @Test
    fun `at Imsak there is no count-up, the figure counts down to Fajr`() {
        val now = 1_500 * minute
        assertEquals(Hero(HeroMode.COUNTDOWN, fajr), PrayerHero.pick(now, isha, fajr, imsak, ticking = true))
    }

    @Test
    fun `a prayer's count-up comes before the Imsak countdown`() {
        val lateIsha = PrayerData(PrayerData.ISHA, Date(1_450 * minute))
        val now = 1_460 * minute
        assertEquals(Hero(HeroMode.COUNT_UP, lateIsha), PrayerHero.pick(now, lateIsha, fajr, imsak, ticking = true))
    }

    @Test
    fun `with the switch off Imsak changes nothing`() {
        assertEquals(Hero(HeroMode.TIME, fajr), PrayerHero.pick(1_460 * minute, isha, fajr, imsak, ticking = false))
        assertTrue(PrayerHero.redraws(isha, fajr, imsak, ticking = false).isEmpty())
    }

    @Test
    fun `Imsak adds redraws at its last hour and just before Imsak`() {
        val ticks = PrayerHero.redraws(isha, fajr, imsak, ticking = true)
        assertTrue(ticks.contains(imsak.time.time - 60 * minute + 1_000))
        assertTrue(ticks.contains(imsak.time.time - PrayerHero.EDGE_LEAD_MS))
    }

    @Test
    fun `the next Imsak is the first still ahead, kept only on a Ramadan date`() {
        val today = PrayerData(PrayerData.IMSAK, Date(100 * minute))
        val tomorrow = PrayerData(PrayerData.IMSAK, Date(1_540 * minute))
        assertEquals(tomorrow, PrayerHero.nextImsak(200 * minute, listOf(today, tomorrow)) { true })
        assertEquals(today, PrayerHero.nextImsak(50 * minute, listOf(tomorrow, today)) { true })
        // The night before Eid: tomorrow's Imsak is not a Ramadan date.
        assertEquals(null, PrayerHero.nextImsak(200 * minute, listOf(today, tomorrow)) { it < 1_000 * minute })
    }
}
