package dev.nedaa.android.widgets.common

import android.content.Context
import dev.nedaa.android.R
import dev.nedaa.android.widgets.importantdays.ImportantDaysDataService

/** An upcoming occasion and the whole days until it. */
internal data class Occasion(val id: String, val name: String, val days: Int)

internal object Occasions {
    const val RAMADAN = "ramadan"
    const val EID_AL_FITR = "eid-al-fitr"

    fun upcoming(context: Context, config: WidgetConfig, limit: Int, now: Long): List<Occasion> =
        ImportantDaysDataService(context).getUpcoming(limit).map {
            Occasion(it.id, it.name, ImportantDaysDataService.daysUntil(it.dateISO, config.timezone, now))
        }

    /** Ramadan when it is listed, since it leads every countdown; else the nearest. */
    fun headline(occasions: List<Occasion>): Occasion? =
        occasions.firstOrNull { it.id == RAMADAN } ?: occasions.firstOrNull()

    /** "today", "tomorrow" or "in 12 days", in the app's digits. */
    fun until(context: Context, config: WidgetConfig, days: Int): String =
        if (days == 0) {
            context.getString(R.string.widget_occasion_today)
        } else {
            config.localizeNumber(
                context.resources.getQuantityString(R.plurals.widget_occasion_in_days, days, days),
            )
        }

    /** "Ramadan in 60 days". */
    fun line(context: Context, config: WidgetConfig, occasion: Occasion): String =
        "${occasion.name} ${until(context, config, occasion.days)}"
}
