package dev.nedaa.android.widgets.qada

import android.icu.text.PluralRules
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
import dev.nedaa.android.widgets.common.CardLayout
import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyBar
import dev.nedaa.android.widgets.common.SkyColors
import dev.nedaa.android.widgets.common.SkyFoot
import dev.nedaa.android.widgets.common.SkyGlyph
import dev.nedaa.android.widgets.common.SkyRoot
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.skyStyle
import dev.nedaa.android.widgets.common.ReadingColumn
import dev.nedaa.android.widgets.common.ReadingRow
import dev.nedaa.android.widgets.common.reading
import dev.nedaa.android.widgets.data.QadaSummary
import dev.nedaa.android.widgets.prayer.SkyPhase
import expo.modules.alarm.APP_SCHEME

internal data class QadaWidgetData(
    val summary: QadaSummary,
    /** The make-up deadline. */
    val ramadan: Occasion?,
    val phase: SkyPhase,
)

internal object QadaCopy {
    private val wholeSentence = setOf(PluralRules.KEYWORD_ONE, PluralRules.KEYWORD_TWO)

    /** The "one" and "two" captions name the count, so the figure is left out. */
    fun showsFigure(category: String): Boolean = category !in wholeSentence
}

@Composable
internal fun QadaWidgetContent(data: QadaWidgetData, layout: CardLayout, config: WidgetConfig) {
    val summary = data.summary
    when {
        !summary.hasData -> Empty(data, layout)
        summary.remaining == 0 -> Done(data, layout)
        else -> Remaining(data, layout, config)
    }
}

@Composable
private fun Remaining(data: QadaWidgetData, layout: CardLayout, config: WidgetConfig) {
    val context = LocalContext.current
    val res = context.resources
    val left = data.summary.remaining
    val category = PluralRules.forLocale(res.configuration.locales[0]).select(left.toDouble())
    val figure = if (QadaCopy.showsFigure(category)) config.localizeNumber("$left") else null
    val caption = res.getQuantityString(R.plurals.widget_qada_remaining, left)
    val madeUp = config.localizeNumber(
        res.getQuantityString(
            R.plurals.widget_qada_made_up,
            data.summary.totalCompleted,
            data.summary.totalCompleted,
            data.summary.totalFasts,
        ),
    )
    val deadline = data.ramadan?.let { Occasions.line(context, config, it) }
    val spoken = listOfNotNull(listOfNotNull(figure, caption).joinToString(" "), madeUp, deadline).joinToString(", ")

    SkyRoot(data.phase.background, spoken, link = LINK) {
        when (layout) {
            CardLayout.SLIM, CardLayout.ROW -> ReadingRow(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (figure != null) {
                    val size = if (layout == CardLayout.SLIM) 22.sp else 40.sp
                    cell { Text(figure, style = skyStyle(SkyColors.accentText, size), maxLines = 1) }
                    cell { Spacer(GlanceModifier.width(10.dp)) }
                }
                cell { Text(caption, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2) }
            }
            CardLayout.TALL -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                if (figure != null) Text(figure, style = skyStyle(SkyColors.accentText, 48.sp), maxLines = 1)
                Text(caption, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2)
                Spacer(GlanceModifier.defaultWeight())
                Text(madeUp, style = skyStyle(SkyColors.fg, 13.sp).reading(), maxLines = 2)
                Spacer(GlanceModifier.height(6.dp))
                SkyBar(data.summary.completionFraction)
                if (deadline != null) {
                    Spacer(GlanceModifier.height(6.dp))
                    SkyFoot(deadline)
                }
            }
        }
    }
}

@Composable
private fun Done(data: QadaWidgetData, layout: CardLayout) {
    val context = LocalContext.current
    val title = context.getString(R.string.widget_qada_zero)
    val body = context.getString(R.string.widget_qada_zero_body)
    SkyRoot(data.phase.background, "$title. $body", link = LINK) {
        if (layout == CardLayout.TALL) {
            ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                SkyGlyph(R.drawable.widget_glyph_check, SkyColors.accent, 28.dp)
                Spacer(GlanceModifier.defaultWeight())
                Text(title, style = skyStyle(SkyColors.fg, 17.sp, FontWeight.Bold).reading(), maxLines = 2)
                Text(body, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2)
            }
        } else {
            ReadingRow(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                cell { SkyGlyph(R.drawable.widget_glyph_check, SkyColors.accent, 22.dp) }
                cell { Spacer(GlanceModifier.width(10.dp)) }
                cell {
                    ReadingColumn {
                        Text(title, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1)
                        if (layout == CardLayout.ROW) Text(body, style = skyStyle(SkyColors.mutedSky, 13.sp), maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun Empty(data: QadaWidgetData, layout: CardLayout) {
    val context = LocalContext.current
    val title = context.getString(R.string.widget_qada)
    val body = context.getString(R.string.widget_no_qada)
    SkyRoot(data.phase.background, "$title. $body", link = LINK) {
        ReadingColumn(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            if (layout != CardLayout.SLIM) {
                Text(title, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1)
            }
            Text(body, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2)
        }
    }
}

private const val LINK = "$APP_SCHEME:///qada"
