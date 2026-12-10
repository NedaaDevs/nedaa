package dev.nedaa.android.widgets.ramadan

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.layout.Alignment
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyBar
import dev.nedaa.android.widgets.common.SkyColors
import dev.nedaa.android.widgets.common.SkyFoot
import dev.nedaa.android.widgets.common.SkyGlyph
import dev.nedaa.android.widgets.common.SkyRoot
import dev.nedaa.android.widgets.common.SkyRow
import dev.nedaa.android.widgets.common.SkyTicker
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.skyStyle
import dev.nedaa.android.widgets.common.ReadingColumn
import dev.nedaa.android.widgets.common.ReadingRow
import dev.nedaa.android.widgets.common.reading
import dev.nedaa.android.widgets.prayer.Clock
import dev.nedaa.android.widgets.prayer.SkyPhase
import dev.nedaa.android.widgets.prayer.UnavailableText
import dev.nedaa.android.widgets.prayer.WidgetClock

enum class RamadanState { IN_RAMADAN, OFF_SEASON, UNAVAILABLE }

internal data class RamadanWidgetData(
    val phase: SkyPhase,
    /** Today's day of Ramadan, or null outside it. */
    val day: Int?,
    val length: Int,
    /** The meal the widget leads with; null when today's times are missing. */
    val lead: MealTime?,
    /** Suhoor, then iftar. */
    val rows: List<MealTime>,
    /** Ramadan's countdown outside it. */
    val coming: Occasion?,
    /** Ramadan by the occasions, but the app has not written its Ramadan yet. */
    val unknown: Boolean = false,
    val ticking: Boolean = false,
    val now: Long = System.currentTimeMillis(),
) {
    val state: RamadanState
        get() = when {
            unknown || (day != null && lead == null) -> RamadanState.UNAVAILABLE
            day != null -> RamadanState.IN_RAMADAN
            else -> RamadanState.OFF_SEASON
        }

    val fraction: Float get() = if (day == null || length <= 0) 0f else day.toFloat() / length
}

@Composable
internal fun RamadanWidgetContent(data: RamadanWidgetData, layout: RamadanLayout, config: WidgetConfig, clock: WidgetClock) {
    val context = LocalContext.current
    val dayOf = data.day?.let {
        context.getString(R.string.widget_ramadan_day_of, config.localizeNumber(it), config.localizeNumber(data.length))
    }
    val offLine = data.coming?.let { Occasions.line(context, config, it) }
        ?: context.getString(R.string.widget_suhoor_iftar_name)
    val offBody = context.getString(R.string.widget_ramadan_off_body)
    val spoken = when (data.state) {
        RamadanState.IN_RAMADAN -> listOfNotNull(
            data.lead?.let { "${mealName(it.meal)} ${clock.full(it.prayer)}" },
            dayOf,
        )
        RamadanState.OFF_SEASON -> listOf(offLine, offBody)
        RamadanState.UNAVAILABLE -> listOf(
            context.getString(R.string.widget_unavailable_title),
            context.getString(R.string.widget_unavailable_body),
        )
    }.joinToString(", ")

    SkyRoot(data.phase.background, spoken, link = null) {
        when (data.state) {
            RamadanState.IN_RAMADAN -> InRamadan(data, data.lead!!, dayOf.orEmpty(), layout, clock)
            RamadanState.OFF_SEASON -> OffSeason(offLine, offBody, layout)
            RamadanState.UNAVAILABLE -> ReadingColumn(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) { UnavailableText(bodyLines = if (layout == RamadanLayout.SLIM) 1 else 3) }
        }
    }
}

@Composable
private fun InRamadan(data: RamadanWidgetData, lead: MealTime, dayOf: String, layout: RamadanLayout, clock: WidgetClock) {
    when (layout) {
        RamadanLayout.SLIM -> ReadingRow(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            cell { Text(mealName(lead.meal), style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1) }
            cell { Spacer(GlanceModifier.defaultWeight()) }
            cell { Clock(lead.prayer, clock, 15.sp, SkyColors.accentText, markerScale = 0.78f) }
        }
        RamadanLayout.ROW -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            Head(lead.meal, 15.sp)
            Figure(data, lead, clock, 22.sp, caption = false)
            Spacer(GlanceModifier.defaultWeight())
            SkyFoot(dayOf)
        }
        RamadanLayout.ROW_WIDE -> ReadingRow(modifier = GlanceModifier.fillMaxSize()) {
            cell {
                ReadingColumn(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                    Head(lead.meal, 15.sp)
                    Figure(data, lead, clock, 26.sp, caption = false)
                    Spacer(GlanceModifier.defaultWeight())
                    SkyFoot(dayOf)
                }
            }
            cell { Spacer(GlanceModifier.width(16.dp)) }
            cell {
                ReadingColumn(
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                    verticalAlignment = Alignment.CenterVertically,
                ) { MealRows(data.rows, clock) }
            }
        }
        RamadanLayout.SQUARE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) { Lead(data, lead, dayOf, clock) }
        RamadanLayout.WIDE -> ReadingRow(modifier = GlanceModifier.fillMaxSize()) {
            cell {
                ReadingColumn(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) { Lead(data, lead, dayOf, clock) }
            }
            cell { Spacer(GlanceModifier.width(16.dp)) }
            cell {
                ReadingColumn(
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MealRows(data.rows, clock)
                    Text(
                        dayOf,
                        modifier = GlanceModifier.padding(start = 8.dp, top = 6.dp, end = 8.dp),
                        style = skyStyle(SkyColors.mutedSky, 12.sp),
                        maxLines = 1,
                    )
                    ReadingColumn(modifier = GlanceModifier.padding(horizontal = 8.dp, vertical = 4.dp)) { SkyBar(data.fraction) }
                }
            }
        }
    }
}

/** The 2x2 card: the meal, its figure, and a foot with the day. */
@Composable
private fun ColumnScope.Lead(data: RamadanWidgetData, lead: MealTime, dayOf: String, clock: WidgetClock) {
    Head(lead.meal, 15.sp)
    Spacer(GlanceModifier.height(4.dp))
    Figure(data, lead, clock, 34.sp, caption = true)
    Spacer(GlanceModifier.defaultWeight())
    // A ticking figure leaves the time to the foot.
    SkyFoot(if (data.ticking) "${clock.full(lead.prayer)} · $dayOf" else dayOf)
}

/** The meal's time, or a countdown to it while the countdown is on. */
@Composable
private fun Figure(data: RamadanWidgetData, lead: MealTime, clock: WidgetClock, size: TextUnit, caption: Boolean) {
    if (!data.ticking) {
        Clock(lead.prayer, clock, size, SkyColors.accentText, markerScale = 0.5f)
        return
    }
    SkyTicker(lead.prayer.time.time, data.now, countDown = true, size = size)
    if (caption) {
        val until = if (lead.meal == Meal.IFTAR) R.string.widget_until_iftar else R.string.widget_until_suhoor_ends
        Text(LocalContext.current.getString(until), style = skyStyle(SkyColors.mutedSky, 12.sp), maxLines = 1)
    }
}

@Composable
private fun MealRows(rows: List<MealTime>, clock: WidgetClock) {
    rows.forEachIndexed { i, row ->
        if (i > 0) Spacer(GlanceModifier.height(2.dp))
        SkyRow(mealName(row.meal), clock.full(row.prayer), lit = row.lit, past = row.past, horizontal = 8.dp)
    }
}

@Composable
private fun Head(meal: Meal, size: TextUnit) {
    val glyph = if (meal == Meal.IFTAR) R.drawable.widget_glyph_maghrib else R.drawable.widget_glyph_fajr
    HeadRow(glyph, mealName(meal), size, maxLines = 1)
}

@Composable
private fun HeadRow(glyph: Int, text: String, size: TextUnit, maxLines: Int) {
    ReadingRow(verticalAlignment = Alignment.CenterVertically) {
        cell { SkyGlyph(glyph, SkyColors.accent) }
        cell { Spacer(GlanceModifier.width(6.dp)) }
        cell { Text(text, style = skyStyle(SkyColors.fg, size, FontWeight.Bold).reading(), maxLines = maxLines) }
    }
}

@Composable
private fun OffSeason(line: String, body: String, layout: RamadanLayout) {
    when (layout) {
        RamadanLayout.SLIM -> ReadingRow(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            cell { Text(line, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1) }
        }
        RamadanLayout.ROW -> ReadingColumn(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            HeadRow(R.drawable.widget_glyph_moon, line, 16.sp, maxLines = 2)
        }
        else -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            HeadRow(R.drawable.widget_glyph_moon, line, 16.sp, maxLines = 2)
            Spacer(GlanceModifier.defaultWeight())
            Text(body, style = skyStyle(SkyColors.mutedSky, 12.5.sp).reading(), maxLines = 3)
        }
    }
}

@Composable
private fun mealName(meal: Meal): String = LocalContext.current.getString(
    if (meal == Meal.IFTAR) R.string.widget_iftar else R.string.widget_suhoor_ends,
)
