package dev.nedaa.android.widgets.hijri

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.layout.Alignment
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.OccasionRow
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyColors
import dev.nedaa.android.widgets.common.SkyRoot
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.skyStyle
import dev.nedaa.android.widgets.common.ReadingColumn
import dev.nedaa.android.widgets.common.ReadingRow
import dev.nedaa.android.widgets.common.reading
import dev.nedaa.android.widgets.prayer.SkyPhase
import expo.modules.alarm.APP_SCHEME

internal data class HijriWidgetData(
    /** "1 Rajab 1448", in the app's digits. */
    val label: String,
    val weekday: String,
    val gregorian: String,
    /** In date order. */
    val occasions: List<Occasion>,
    val phase: SkyPhase,
) {
    /** The day and month, and the year when the label ends in one. */
    val dayMonth: String get() = splitHijriYear(label).first
    val year: String? get() = splitHijriYear(label).second

    /** The small layouts lead with Ramadan, then the nearest others. */
    fun headlines(count: Int): List<Occasion> {
        val first = Occasions.headline(occasions) ?: return emptyList()
        return (listOf(first) + occasions.filter { it != first }).take(count)
    }
}

private fun isMark(c: Char) = Character.getType(c) == Character.FORMAT.toInt()

// A right-to-left label can carry bidi marks at either end and inside a word.
private fun trimmed(label: String) = label.trim { it.isWhitespace() || isMark(it) }
private fun digitsOf(word: String) = word.filterNot(::isMark)

/** "2 Rajab 1448" as its day and the rest, cut at any space; else null. */
internal fun splitHijriDay(label: String): Pair<String, String>? {
    val trimmed = trimmed(label)
    val cut = trimmed.indexOfFirst { it.isWhitespace() }
    if (cut <= 0) return null
    val day = digitsOf(trimmed.substring(0, cut))
    if (day.isEmpty() || !day.all { it.isDigit() }) return null
    return day to trimmed.substring(cut + 1).trim()
}

/** "2 Rajab 1448" as its day and month, and the year when it ends in one. */
internal fun splitHijriYear(label: String): Pair<String, String?> {
    val trimmed = trimmed(label)
    val cut = trimmed.indexOfLast { it.isWhitespace() }
    val tail = if (cut > 0) trimmed.substring(cut + 1) else ""
    return if (digitsOf(tail).any { it.isDigit() }) trimmed.substring(0, cut).trim() to tail else trimmed to null
}

@Composable
internal fun HijriWidgetContent(data: HijriWidgetData, layout: HijriLayout, config: WidgetConfig) {
    val context = LocalContext.current
    val year = data.year?.let { context.getString(R.string.widget_hijri_year, it) }
    val listed = if (layout == HijriLayout.WIDE) data.occasions.take(layout.occasions) else data.headlines(layout.occasions)
    val lines = listed.map { Occasions.line(context, config, it) }
    val spoken = (listOfNotNull(data.dayMonth, year, data.weekday, data.gregorian) + lines).joinToString(", ")

    SkyRoot(data.phase.background, spoken, link = LINK) {
        when (layout) {
            HijriLayout.SLIM -> ReadingRow(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                cell { Text(data.dayMonth, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1) }
                cell { Spacer(GlanceModifier.width(8.dp)) }
                cell { Caption(data.weekday, GlanceModifier.defaultWeight()) }
            }
            HijriLayout.ROW -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                Text(data.dayMonth, style = skyStyle(SkyColors.fg, 18.sp, FontWeight.Bold), maxLines = 1)
                Caption(data.weekday)
                Spacer(GlanceModifier.defaultWeight())
                lines.firstOrNull()?.let { Lead(it) }
            }
            HijriLayout.ROW_WIDE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                Caption("${data.weekday} · ${data.gregorian}")
                Head(data.dayMonth, year, 20)
                Spacer(GlanceModifier.defaultWeight())
                lines.firstOrNull()?.let { Lead(it) }
            }
            HijriLayout.TALL -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                Caption(data.weekday)
                Text(data.dayMonth, style = skyStyle(SkyColors.fg, 26.sp, FontWeight.Bold).reading(), maxLines = 2)
                year?.let { Text(it, style = skyStyle(SkyColors.mutedSky, 13.sp), maxLines = 1) }
                Spacer(GlanceModifier.defaultWeight())
                lines.forEachIndexed { i, line ->
                    if (i == 0) Lead(line) else Caption(line)
                }
            }
            HijriLayout.WIDE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                Caption("${data.weekday} · ${data.gregorian}", size = 13)
                Head(data.dayMonth, year, 26)
                Spacer(GlanceModifier.defaultWeight())
                listed.forEachIndexed { i, occasion ->
                    if (i > 0) Spacer(GlanceModifier.height(3.dp))
                    OccasionRow(occasion, lit = i == 0, vertical = 5.dp, horizontal = 8.dp)
                }
            }
        }
    }
}

@Composable
private fun Head(dayMonth: String, year: String?, size: Int) {
    ReadingRow(verticalAlignment = Alignment.Bottom) {
        cell { Text(dayMonth, style = skyStyle(SkyColors.fg, size.sp, FontWeight.Bold), maxLines = 1) }
        if (year != null) {
            cell { Spacer(GlanceModifier.width(8.dp)) }
            cell { Text(year, style = skyStyle(SkyColors.mutedSky, 13.sp), maxLines = 1) }
        }
    }
}

@Composable
private fun Caption(text: String, modifier: GlanceModifier = GlanceModifier, size: Int = 12) {
    Text(text, modifier = modifier, style = skyStyle(SkyColors.mutedSky, size.sp), maxLines = 1)
}

/** The occasion the small layouts lead with, in the accent text colour. */
@Composable
private fun Lead(text: String) {
    Text(text, style = skyStyle(SkyColors.accentText, 12.sp, FontWeight.Medium).reading(), maxLines = 2)
}

private const val LINK = "$APP_SCHEME:///hijri-calendar"
