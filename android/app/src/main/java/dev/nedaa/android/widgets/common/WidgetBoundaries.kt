package dev.nedaa.android.widgets.common

import java.util.Calendar
import java.util.TimeZone

/**
 * Boundary math for widget update chaining. Pure JVM so it is unit-testable.
 */
object WidgetBoundaries {
    const val MIN_LEAD_MS = 60_000L
    const val FALLBACK_MS = 15 * 60_000L

    /** Earliest candidate further than MIN_LEAD from now; FALLBACK when none. */
    fun nextBoundary(now: Long, candidates: List<Long?>): Long =
        candidates.filterNotNull().filter { it > now + MIN_LEAD_MS }.minOrNull()
            ?: (now + FALLBACK_MS)

    /**
     * Reads [clock] once, redraws for that instant, and returns the wait from it to the
     * redraw [next] picks for it. A later read could pass a boundary the redraw missed.
     */
    suspend fun redrawThenWait(clock: () -> Long, redraw: suspend (Long) -> Unit, next: (Long) -> Long): Long {
        val now = clock()
        redraw(now)
        return next(now) - now
    }

    /** A turn inside the minimum lead, moved to just past it so the chain keeps it. */
    fun soon(now: Long, at: Long): Long = maxOf(at, now + MIN_LEAD_MS + 1_000)

    /**
     * The prayer widget's next redraw: the next prayer or sunrise (each moves the
     * highlight or the sky), midnight in [tz] (the date lines), or a hero [ticks].
     */
    fun nextPrayerRedraw(now: Long, nextPrayer: Long?, ticks: List<Long>, tz: TimeZone): Long {
        // A prayer, midnight or hero tick inside the minimum lead redraws just after it.
        return nextBoundary(
            now,
            listOf(nextPrayer?.let { soon(now, it) }, soon(now, nextMidnight(now, tz))) +
                ticks.filter { it > now }.map { soon(now, it) },
        )
    }

    /**
     * The next redraw of a sky widget: a sky change, an [extra] boundary, or midnight in
     * [tz]. A sky change or midnight inside the minimum lead redraws just after it.
     */
    fun nextSkyRedraw(now: Long, skyChanges: List<Long>, extra: List<Long?>, tz: TimeZone): Long =
        nextBoundary(now, skyChanges.filter { it > now }.map { soon(now, it) } + extra + soon(now, nextMidnight(now, tz)))

    /** Start of the next day in the given zone. */
    fun nextMidnight(now: Long, tz: TimeZone): Long =
        Calendar.getInstance(tz).apply {
            timeInMillis = now
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
}
