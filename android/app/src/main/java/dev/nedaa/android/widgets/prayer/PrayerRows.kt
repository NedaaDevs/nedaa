package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData

/** The five prayers the widget lists, with the next one lit. */
data class PrayerRows(
    val prayers: List<PrayerData>,
    val nextIndex: Int,
    /** The prayer before the next one, which may be yesterday's or today's Isha. */
    val previous: PrayerData?,
) {
    val next: PrayerData get() = prayers[nextIndex]

    fun isPast(index: Int): Boolean = index < nextIndex

    /** Where the bowl's sun sits: the last prayer that came in. */
    val lastPassedIndex: Int get() = if (nextIndex == 0) prayers.lastIndex else nextIndex - 1

    companion object {
        /** Today's rows, tomorrow's after Isha; null when times are missing. */
        fun build(now: Long, today: List<PrayerData>, tomorrow: List<PrayerData>): PrayerRows? {
            if (today.isEmpty()) return null
            val next = today.indexOfFirst { it.time.time >= now }
            return when {
                next >= 0 -> PrayerRows(today, next, today.getOrNull(next - 1))
                tomorrow.isNotEmpty() -> PrayerRows(tomorrow, 0, today.last())
                else -> null
            }
        }
    }
}
