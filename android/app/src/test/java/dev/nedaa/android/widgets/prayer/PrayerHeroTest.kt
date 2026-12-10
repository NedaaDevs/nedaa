package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Date

class PrayerHeroTest {

    private val minute = 60_000L
    private val dhuhr = PrayerData(PrayerData.DHUHR, Date(1_000 * minute))
    private val asr = PrayerData(PrayerData.ASR, Date(1_200 * minute))

    @Test
    fun `the countdown switch is off`() {
        assertFalse(CountdownSwitch.ENABLED)
    }

    @Test
    fun `with the switch off the hero always shows the next prayer's time`() {
        val near = asr.time.time - 10 * minute
        assertEquals(Hero(HeroMode.TIME, asr), PrayerHero.pick(near, dhuhr, asr))
        assertTrue(PrayerHero.redraws(dhuhr, asr).isEmpty())
    }

    @Test
    fun `ticking counts up for 30 minutes after a prayer`() {
        val now = dhuhr.time.time + 29 * minute
        assertEquals(Hero(HeroMode.COUNT_UP, dhuhr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
    }

    @Test
    fun `ticking counts down in the last hour before a prayer`() {
        val now = asr.time.time - 60 * minute
        assertEquals(Hero(HeroMode.COUNTDOWN, asr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
    }

    @Test
    fun `ticking shows the time between the two windows`() {
        val now = dhuhr.time.time + 30 * minute
        assertEquals(Hero(HeroMode.TIME, asr), PrayerHero.pick(now, dhuhr, asr, ticking = true))
    }

    @Test
    fun `ticking redraws when the countdown starts and when the count-up ends`() {
        assertEquals(
            listOf(asr.time.time - 60 * minute, dhuhr.time.time + 30 * minute),
            PrayerHero.redraws(dhuhr, asr, ticking = true),
        )
    }
}
