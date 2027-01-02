package dev.nedaa.android.widgets.prayer

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.action.ActionCallback
import dev.nedaa.android.widgets.common.SnapshotPlace
import dev.nedaa.android.widgets.common.WidgetHeartbeat
import dev.nedaa.android.widgets.data.PrayerDataService

/** The saved place the prayer widget's arrows turned to. */
internal object PlaceTurn {
    /**
     * How long the widget stays there. It then shows the user's own place again, so another
     * city's times are never taken for theirs.
     */
    const val LASTS_MS = 60 * 60_000L

    private const val KEY_PLACE = "widgetPlace"
    private const val KEY_UNTIL = "widgetPlaceUntil"

    /** [place] is on show until [until]. */
    data class Turn(val place: SnapshotPlace, val until: Long)

    private fun prefs(context: Context) =
        context.getSharedPreferences(WidgetHeartbeat.PREFS, Context.MODE_PRIVATE)

    /** The place on show at [now], or null for the user's own. */
    fun current(context: Context, places: List<SnapshotPlace>, now: Long): Turn? =
        prefs(context).let { pick(places, it.getString(KEY_PLACE, null), it.getLong(KEY_UNTIL, 0L), now) }

    // A clock set back would stretch the turn, so one that ends too far ahead is over.
    internal fun pick(places: List<SnapshotPlace>, id: String?, until: Long, now: Long): Turn? =
        places.firstOrNull { it.id == id }?.takeIf { until - now in 1..LASTS_MS }?.let { Turn(it, until) }

    /** The place [step] on from [shown], round past the last to the user's own, which is null. */
    internal fun next(places: List<SnapshotPlace>, shown: SnapshotPlace?, step: Int): SnapshotPlace? {
        val round = listOf(null) + places
        return round[(round.indexOf(shown) + step).mod(round.size)]
    }

    /** Turns the widget [step] places on and redraws it. */
    suspend fun turn(context: Context, step: Int) {
        val now = System.currentTimeMillis()
        val places = PrayerDataService(context).places
        prefs(context).edit()
            .putString(KEY_PLACE, next(places, current(context, places, now)?.place, step)?.id)
            .putLong(KEY_UNTIL, now + LASTS_MS)
            .apply()
        PrayerTimesWorker.refresh(context)
    }
}

/** The arrow to the next place. */
class NextPlaceAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) =
        PlaceTurn.turn(context, 1)
}

/** The arrow to the place before. */
class PreviousPlaceAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) =
        PlaceTurn.turn(context, -1)
}
