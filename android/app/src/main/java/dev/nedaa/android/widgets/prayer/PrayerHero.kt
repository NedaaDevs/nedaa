package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData

/** Turns on the ticking Chronometer figure; off until it passes on devices. */
// On, its caption needs ROW and ROW_WIDE 94 dp, SQUARE 186 dp: raise minHeight.
object CountdownSwitch {
    const val ENABLED = false
}

enum class HeroMode { TIME, COUNTDOWN, COUNT_UP }

/** What the widget's figure shows, and for which prayer. */
data class Hero(val mode: HeroMode, val prayer: PrayerData) {
    val isImsak: Boolean get() = prayer.name == PrayerData.IMSAK
}

object PrayerHero {
    private const val COUNT_UP_MS = 30 * 60_000L
    private const val COUNTDOWN_MS = 60 * 60_000L

    /**
     * Count up for 30 min after a prayer; in Ramadan, down to Imsak in its last hour;
     * down in a prayer's last hour; else its time. Imsak never counts up.
     */
    fun pick(
        now: Long,
        previous: PrayerData?,
        next: PrayerData,
        imsak: PrayerData? = null,
        ticking: Boolean = CountdownSwitch.ENABLED,
    ): Hero {
        val sincePrevious = previous?.let { now - it.time.time }
        val untilImsak = imsak?.let { it.time.time - now }
        return when {
            !ticking -> Hero(HeroMode.TIME, next)
            sincePrevious != null && sincePrevious in 0 until COUNT_UP_MS ->
                Hero(HeroMode.COUNT_UP, previous)
            imsak != null && untilImsak != null && untilImsak in 1..COUNTDOWN_MS -> Hero(HeroMode.COUNTDOWN, imsak)
            next.time.time - now in 0..COUNTDOWN_MS -> Hero(HeroMode.COUNTDOWN, next)
            else -> Hero(HeroMode.TIME, next)
        }
    }

    /** The extra redraws a ticking figure needs to change mode on time. */
    fun redraws(
        previous: PrayerData?,
        next: PrayerData,
        imsak: PrayerData? = null,
        ticking: Boolean = CountdownSwitch.ENABLED,
    ): List<Long> =
        if (!ticking) emptyList()
        else listOfNotNull(
            next.time.time - COUNTDOWN_MS,
            previous?.let { it.time.time + COUNT_UP_MS },
            imsak?.let { it.time.time - COUNTDOWN_MS },
            imsak?.time?.time,
        )

    /** The first Imsak still ahead, kept only when its own date is in Ramadan. */
    fun nextImsak(now: Long, candidates: List<PrayerData>, inRamadan: (Long) -> Boolean): PrayerData? =
        candidates.sortedBy { it.time }.firstOrNull { it.time.time > now }?.takeIf { inRamadan(it.time.time) }
}
