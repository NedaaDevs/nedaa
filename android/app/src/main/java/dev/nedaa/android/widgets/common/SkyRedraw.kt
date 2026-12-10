package dev.nedaa.android.widgets.common

import android.content.Context
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.prayer.SkyPhase

/** The sky every V3 widget draws on, and when it next changes. */
internal object SkyRedraw {
    fun phase(context: Context, now: Long): SkyPhase = SkyPhase.at(now, today(context))

    /** Delay to the next sky change, [extra] boundary or midnight in [config]'s zone. */
    fun delay(context: Context, config: WidgetConfig, now: Long, extra: List<Long?> = emptyList()): Long {
        val midnight = WidgetBoundaries.nextMidnight(now, config.timezone)
        return WidgetBoundaries.nextBoundary(now, SkyPhase.changes(today(context)) + extra + midnight) - now
    }

    private fun today(context: Context) =
        PrayerDataService(context).getTodaysPrayerTimes(showSunrise = true)?.prayers.orEmpty()
}
