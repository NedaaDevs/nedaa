package dev.nedaa.android.widgets.athkar

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.layout.Alignment
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.ATHKAR_SESSION_MORNING
import dev.nedaa.android.widgets.common.CardLayout
import dev.nedaa.android.widgets.common.SkyBar
import dev.nedaa.android.widgets.common.SkyColors
import dev.nedaa.android.widgets.common.SkyFoot
import dev.nedaa.android.widgets.common.SkyGlyph
import dev.nedaa.android.widgets.common.SkyRoot
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.skyStyle
import dev.nedaa.android.widgets.common.ReadingColumn
import dev.nedaa.android.widgets.common.ReadingRow
import dev.nedaa.android.widgets.prayer.SkyPhase
import expo.modules.alarm.APP_SCHEME

internal data class AthkarWidgetData(
    val session: String,
    val done: Int,
    val total: Int,
    /** Shown under the evening session once the morning one is done. */
    val morningDone: Boolean,
    val streak: Int,
    val phase: SkyPhase,
    /** Finished on the credited day; a reset can keep this with the counts at zero. */
    val finished: Boolean = false,
) {
    /** A finished session reads full whatever its counts. */
    val shownDone: Int get() = if (finished) total else done

    val started: Boolean get() = finished || done > 0

    /** A finish with no items has no count to show. */
    val hasCount: Boolean get() = total > 0

    val fraction: Float get() = when {
        finished -> 1f
        total > 0 -> done.toFloat() / total
        else -> 0f
    }

    /** The streak line shows from two days on. */
    val showsStreak: Boolean get() = streak >= MIN_STREAK

    internal companion object {
        const val MIN_STREAK = 2
    }
}

@Composable
internal fun AthkarWidgetContent(data: AthkarWidgetData, layout: CardLayout, config: WidgetConfig) {
    val context = LocalContext.current
    val morningSession = data.session == ATHKAR_SESSION_MORNING
    val name = context.getString(
        if (morningSession) R.string.widget_athkar_morning else R.string.widget_athkar_evening,
    )
    // "9 of 24", the done title for a finish with no items, or a caption before the first dhikr.
    val figure = when {
        !data.started -> null
        data.hasCount -> config.localizeNumber(
            context.getString(R.string.widget_athkar_of_count, "${data.shownDone}", "${data.total}"),
        )
        else -> context.getString(if (morningSession) R.string.widget_athkar_morning_done else R.string.widget_athkar_evening_done)
    }
    val status = figure ?: context.getString(R.string.widget_athkar_not_started)
    val streak = if (data.showsStreak) {
        config.localizeNumber(context.resources.getQuantityString(R.plurals.widget_athkar_streak, data.streak, data.streak))
    } else {
        null
    }
    val morning = if (data.morningDone) context.getString(R.string.widget_athkar_morning_done) else null
    val spoken = listOfNotNull(name, status, morning, streak).joinToString(", ")

    SkyRoot(data.phase.background, spoken, link = LINK) {
        when (layout) {
            CardLayout.SLIM -> ReadingRow(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                cell { Text(name, modifier = GlanceModifier.defaultWeight(), style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1) }
                cell { Text(status, style = skyStyle(SkyColors.accentText, 15.sp), maxLines = 1) }
            }
            CardLayout.ROW -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                Text(name, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1)
                Spacer(GlanceModifier.defaultWeight())
                Status(figure, status, 26)
                SkyBar(data.fraction)
            }
            CardLayout.TALL -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                ReadingRow(verticalAlignment = Alignment.CenterVertically) {
                    cell { SkyGlyph(R.drawable.widget_glyph_book, SkyColors.accent) }
                    cell { Spacer(GlanceModifier.width(8.dp)) }
                    cell { Text(name, style = skyStyle(SkyColors.fg, 17.sp, FontWeight.Bold), maxLines = 1) }
                }
                Spacer(GlanceModifier.height(4.dp))
                Status(figure, status, 34)
                SkyBar(data.fraction)
                Spacer(GlanceModifier.defaultWeight())
                if (morning != null) MorningDone(morning)
                if (streak != null) SkyFoot(streak)
            }
        }
    }
}

/** The accent figure, or the not-started caption in its place. */
@Composable
private fun Status(figure: String?, status: String, size: Int) {
    if (figure != null) {
        Text(figure, style = skyStyle(SkyColors.accentText, size.sp), maxLines = 1)
    } else {
        Text(status, style = skyStyle(SkyColors.mutedSky, 13.sp), maxLines = 1)
    }
    Spacer(GlanceModifier.height(6.dp))
}

@Composable
private fun MorningDone(text: String) {
    ReadingRow(
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        cell { Text(text, modifier = GlanceModifier.defaultWeight(), style = skyStyle(SkyColors.pastMutedSky, 13.5.sp), maxLines = 1) }
        cell { SkyGlyph(R.drawable.widget_glyph_check, SkyColors.pastFg, 16.dp) }
    }
}

private const val LINK = "$APP_SCHEME:///athkar"
