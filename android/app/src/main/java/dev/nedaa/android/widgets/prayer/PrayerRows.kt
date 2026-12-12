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

    /** The rows after [prayer]: all of them when it is the day before's. */
    fun after(prayer: PrayerData): List<PrayerData> = prayers.filter { it.time.time > prayer.time.time }

    /** Where the bowl's sun sits: the last prayer that came in. */
    val lastPassedIndex: Int get() = if (nextIndex == 0) prayers.lastIndex else nextIndex - 1

    companion object {
        /**
         * Today's rows, tomorrow's after Isha; null when times are missing. Before Fajr the
         * previous prayer is [yesterday]'s last, so an Isha count-up runs on past midnight.
         */
        fun build(
            now: Long,
            today: List<PrayerData>,
            tomorrow: List<PrayerData>,
            yesterday: List<PrayerData> = emptyList(),
        ): PrayerRows? {
            if (today.isEmpty()) return null
            val next = today.indexOfFirst { it.time.time >= now }
            return when {
                next >= 0 -> PrayerRows(today, next, today.getOrNull(next - 1) ?: yesterday.lastOrNull())
                tomorrow.isNotEmpty() -> PrayerRows(tomorrow, 0, today.last())
                else -> null
            }
        }
    }
}
