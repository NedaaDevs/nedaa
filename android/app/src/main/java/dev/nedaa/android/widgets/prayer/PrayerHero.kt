package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData

/** Turns on the ticking Chronometer figure; off until it passes on devices. */
// On, its caption needs ROW and ROW_WIDE 94 dp, SQUARE 186 dp: raise minHeight.
object CountdownSwitch {
    const val ENABLED = false
}

enum class HeroMode { TIME, COUNTDOWN, COUNT_UP }

/** What the widget's figure shows, and for which prayer. */
data class Hero(val mode: HeroMode, val prayer: PrayerData)

object PrayerHero {
    private const val COUNT_UP_MS = 30 * 60_000L
    private const val COUNTDOWN_MS = 60 * 60_000L

    /** Count up for 30 min after a prayer, down in its last hour, else its time. */
    fun pick(
        now: Long,
        previous: PrayerData?,
        next: PrayerData,
        ticking: Boolean = CountdownSwitch.ENABLED,
    ): Hero {
        val sincePrevious = previous?.let { now - it.time.time }
        return when {
            !ticking -> Hero(HeroMode.TIME, next)
            sincePrevious != null && sincePrevious in 0 until COUNT_UP_MS ->
                Hero(HeroMode.COUNT_UP, previous)
            next.time.time - now in 0..COUNTDOWN_MS -> Hero(HeroMode.COUNTDOWN, next)
            else -> Hero(HeroMode.TIME, next)
        }
    }

    /** The extra redraws a ticking figure needs to change mode on time. */
    fun redraws(
        previous: PrayerData?,
        next: PrayerData,
        ticking: Boolean = CountdownSwitch.ENABLED,
    ): List<Long> =
        if (!ticking) emptyList()
        else listOfNotNull(next.time.time - COUNTDOWN_MS, previous?.let { it.time.time + COUNT_UP_MS })
}
