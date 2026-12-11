package dev.nedaa.android.widgets.data

import android.content.Context
import dev.nedaa.android.widgets.athkar.AthkarPeriods
import dev.nedaa.android.widgets.common.ATHKAR_SESSION_MORNING
import dev.nedaa.android.widgets.common.Snapshot
import dev.nedaa.android.widgets.common.SnapshotAthkar
import dev.nedaa.android.widgets.common.WidgetSnapshot
import java.util.TimeZone

/** Athkar progress for the widgets, read from the snapshot JS writes. */
class AthkarDataService(private val context: Context) {

    companion object {
        /**
         * Progress is the credited day's: [day] is the day the period now credits. The
         * streak and the per-session totals are the last known values, so a period on a
         * later day reads as 0/total, never as the written day's count.
         */
        internal fun summaryFrom(athkar: SnapshotAthkar?, day: Int): AthkarSummary {
            if (athkar == null) return AthkarSummary.empty()
            val fresh = athkar.creditedDay == day
            val morningDone = fresh && athkar.morning.completedAt != null
            val eveningDone = fresh && athkar.evening.completedAt != null
            return AthkarSummary(
                morningCompleted = morningDone,
                eveningCompleted = eveningDone,
                currentStreak = athkar.streak.current,
                longestStreak = athkar.streak.longest,
                completedItems = if (fresh) athkar.morning.completed + athkar.evening.completed else 0,
                totalItems = athkar.morning.total + athkar.evening.total,
            )
        }

        /** The session due, its progress and the summary, from one read of [clock]. */
        internal fun sessionAt(athkar: SnapshotAthkar?, zone: TimeZone, clock: () -> Long): AthkarSession {
            val now = AthkarPeriods.at(clock(), athkar?.periods.orEmpty(), zone)
            val (done, total) = sessionFrom(athkar, now.day, now.period)
            val summary = summaryFrom(athkar, now.day)
            val finished = if (now.period == ATHKAR_SESSION_MORNING) summary.morningCompleted else summary.eveningCompleted
            return AthkarSession(now.period, done, total, summary, finished)
        }

        /** Completed/total for one session (`morning` / `evening`) on the credited [day]. */
        internal fun sessionFrom(athkar: SnapshotAthkar?, day: Int, session: String): Pair<Int, Int> {
            if (athkar == null) return Pair(0, 0)
            val s = if (session == ATHKAR_SESSION_MORNING) athkar.morning else athkar.evening
            return if (athkar.creditedDay == day) Pair(s.completed, s.total) else Pair(0, s.total)
        }
    }

    private val snapshot: Snapshot? by lazy { WidgetSnapshot.load(context) }

    // The app keys athkar days to the location zone, which the snapshot carries in config.
    private fun zone(): TimeZone =
        snapshot?.config?.timezone?.takeIf { it.isNotEmpty() }?.let { TimeZone.getTimeZone(it) }
            ?: TimeZone.getDefault()

    /** The period now and the day it credits, by the spans the app wrote. */
    fun periodNow(now: Long = System.currentTimeMillis()): AthkarPeriods.Now =
        AthkarPeriods.at(now, snapshot?.athkar?.periods.orEmpty(), zone())

    /** The session due at [now], its progress and the summary. */
    internal fun sessionAt(now: Long): AthkarSession = sessionAt(snapshot?.athkar, zone()) { now }

    fun getAthkarSummary(now: Long = System.currentTimeMillis()): AthkarSummary =
        summaryFrom(snapshot?.athkar, periodNow(now).day)

    fun isMorningCompleted(): Boolean = getAthkarSummary().morningCompleted

    fun isEveningCompleted(): Boolean = getAthkarSummary().eveningCompleted
}

/** The session due; [finished] holds through a reset that keeps the finish and zeroes the counts. */
internal data class AthkarSession(
    val period: String,
    val done: Int,
    val total: Int,
    val summary: AthkarSummary,
    val finished: Boolean,
)
