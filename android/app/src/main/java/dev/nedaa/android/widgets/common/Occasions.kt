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
            Occasion(it.id, name(context, config, it.id, it.name), ImportantDaysDataService.daysUntil(it.dateISO, config.timezone, now))
        }

    // The snapshot name is in the app's language; a known id has its own string.
    private fun name(context: Context, config: WidgetConfig, id: String, written: String): String =
        config.snapshotText(written) ?: NAMES[id]?.let { context.getString(it) } ?: written

    private val NAMES = mapOf(
        RAMADAN to R.string.widget_occasion_ramadan,
        EID_AL_FITR to R.string.widget_occasion_eid_al_fitr,
        "arafah" to R.string.widget_occasion_arafah,
        "eid-al-adha" to R.string.widget_occasion_eid_al_adha,
        "hijri-new-year" to R.string.widget_occasion_hijri_new_year,
        "ashura" to R.string.widget_occasion_ashura,
    )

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
        if (occasion.days == 0) {
            context.getString(R.string.widget_occasion_line_today, occasion.name)
        } else {
            val count = config.localizeNumber(occasion.days)
            context.resources.getQuantityString(R.plurals.widget_occasion_line, occasion.days, occasion.name, count)
        }
}
