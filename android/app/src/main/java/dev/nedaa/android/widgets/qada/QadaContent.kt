package dev.nedaa.android.widgets.qada

import android.icu.text.PluralRules
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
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
import dev.nedaa.android.widgets.common.LocalWidgetConfig
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.skyFill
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
    /** What the widget offers to tap; null when the snapshot has no tables for it. */
    val offer: QadaOffer? = null,
) {
    /** The control drawn at [layout]: Undo while offered, else a record. */
    fun control(layout: QadaLayout): QadaControl? = when {
        !layout.control || offer == null -> null
        offer.undoable != null -> QadaControl.UNDO
        offer.canRecord && summary.remaining > 0 -> QadaControl.RECORD
        else -> null
    }
}

internal enum class QadaControl { RECORD, UNDO }

internal object QadaCopy {
    private val wholeSentence = setOf(PluralRules.KEYWORD_ONE, PluralRules.KEYWORD_TWO)

    /** The "one" and "two" captions name the count, so the figure is left out. */
    fun showsFigure(category: String): Boolean = category !in wholeSentence
}

@Composable
internal fun QadaWidgetContent(data: QadaWidgetData, layout: QadaLayout, config: WidgetConfig) {
    val summary = data.summary
    when {
        !summary.hasData -> Empty(data, layout)
        summary.remaining == 0 -> Done(data, layout)
        else -> Remaining(data, layout, config)
    }
}

@Composable
private fun Remaining(data: QadaWidgetData, layout: QadaLayout, config: WidgetConfig) {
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

    val control = data.control(layout)
    SkyRoot(data.phase.background, spoken, link = LINK) {
        when {
            layout == QadaLayout.ROW_CONTROL && control != null -> ReadingRow(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                cell { Figure(figure, caption, layout, GlanceModifier.defaultWeight()) }
                cell { Spacer(GlanceModifier.width(10.dp)) }
                cell { Control(control, layout) }
            }
            !layout.tall -> ReadingRow(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (figure != null) {
                    val size = if (layout == QadaLayout.SLIM) 22.sp else 40.sp
                    cell { Text(figure, style = skyStyle(SkyColors.accentText, size), maxLines = 1) }
                    cell { Spacer(GlanceModifier.width(10.dp)) }
                }
                cell { Text(caption, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2) }
            }
            // The control takes the footer's place, as on iOS; the root still speaks it.
            control != null -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                Figure(figure, caption, layout, GlanceModifier.fillMaxWidth())
                Spacer(GlanceModifier.defaultWeight())
                if (layout == QadaLayout.TALL_WIDE) {
                    SkyBar(data.summary.completionFraction)
                    Spacer(GlanceModifier.height(10.dp))
                }
                Control(control, layout)
            }
            else -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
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
private fun Done(data: QadaWidgetData, layout: QadaLayout) {
    val context = LocalContext.current
    val title = context.getString(R.string.widget_qada_zero)
    val body = context.getString(R.string.widget_qada_zero_body)
    val control = data.control(layout)
    SkyRoot(data.phase.background, "$title. $body", link = LINK) {
        when {
            layout.tall && control != null -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                SkyGlyph(R.drawable.widget_glyph_check, SkyColors.accent, 28.dp)
                Spacer(GlanceModifier.defaultWeight())
                Text(title, style = skyStyle(SkyColors.fg, 17.sp, FontWeight.Bold).reading(), maxLines = 1)
                Spacer(GlanceModifier.height(8.dp))
                Control(control, layout)
            }
            layout.tall -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                SkyGlyph(R.drawable.widget_glyph_check, SkyColors.accent, 28.dp)
                Spacer(GlanceModifier.defaultWeight())
                Text(title, style = skyStyle(SkyColors.fg, 17.sp, FontWeight.Bold).reading(), maxLines = 2)
                Text(body, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2)
            }
            else -> ReadingRow(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                cell { SkyGlyph(R.drawable.widget_glyph_check, SkyColors.accent, 22.dp) }
                cell { Spacer(GlanceModifier.width(10.dp)) }
                cell {
                    ReadingColumn(modifier = GlanceModifier.defaultWeight()) {
                        Text(title, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1)
                        if (layout != QadaLayout.SLIM) Text(body, style = skyStyle(SkyColors.mutedSky, 13.sp), maxLines = 1)
                    }
                }
                if (control != null) {
                    cell { Spacer(GlanceModifier.width(10.dp)) }
                    cell { Control(control, layout) }
                }
            }
        }
    }
}

/** The count beside a control: a smaller figure, so the control keeps its 48dp. */
@Composable
private fun Figure(figure: String?, caption: String, layout: QadaLayout, modifier: GlanceModifier = GlanceModifier) {
    ReadingRow(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        if (figure != null) {
            cell { Text(figure, style = skyStyle(SkyColors.accentText, layout.controlFigureSp.sp), maxLines = 1) }
            cell { Spacer(GlanceModifier.width(8.dp)) }
        }
        cell {
            Text(
                caption,
                modifier = GlanceModifier.defaultWeight(),
                style = skyStyle(SkyColors.mutedSky, QadaLayout.CAPTION_SP.sp).reading(),
                maxLines = QadaLayout.CAPTION_LINES,
            )
        }
    }
}

/** The 48dp record or Undo control, lit with the accent like the iOS widget's. */
@Composable
private fun Control(control: QadaControl, layout: QadaLayout) {
    val context = LocalContext.current
    val undo = control == QadaControl.UNDO
    val spoken = if (undo) {
        "${context.getString(R.string.widget_qada_undo_label)}. ${context.getString(R.string.widget_qada_undo_hint)}"
    } else {
        "${context.getString(R.string.widget_qada_record)}. ${context.getString(R.string.widget_qada_record_hint)}"
    }
    val action = if (undo) actionRunCallback<QadaUndoAction>() else actionRunCallback<QadaRecordAction>()
    val box = GlanceModifier.height(CONTROL_HEIGHT)
        .skyFill(R.drawable.widget_row_lit, SkyColors.litFill)
        .clickable(action)
        .semantics { contentDescription = spoken }
    val label = if (undo) R.string.widget_qada_undo else R.string.widget_qada_record
    val bold = skyStyle(SkyColors.litText, QadaLayout.LABEL_SP.sp, FontWeight.Bold)
    val status = skyStyle(SkyColors.litText, QadaLayout.LABEL_SP.sp, FontWeight.Normal).reading()
    when {
        // A row has no width for a label: a square glyph, named by its description.
        layout == QadaLayout.ROW_CONTROL -> Box(box.width(CONTROL_HEIGHT), contentAlignment = Alignment.Center) {
            val glyph = when {
                !undo -> R.drawable.widget_glyph_plus
                // Drawn for the widget's language, not the launcher's direction.
                LocalWidgetConfig.current.rtl -> R.drawable.widget_glyph_undo_rtl
                else -> R.drawable.widget_glyph_undo
            }
            SkyGlyph(glyph, SkyColors.litText, 20.dp)
        }
        !undo -> ReadingRow(
            modifier = box.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            cell { SkyGlyph(R.drawable.widget_glyph_plus, SkyColors.litText, QadaLayout.GLYPH_DP.dp) }
            cell { Spacer(GlanceModifier.width(QadaLayout.GLYPH_GAP_DP.dp)) }
            cell { Text(context.getString(label), style = bold, maxLines = 1) }
        }
        layout == QadaLayout.TALL_WIDE -> ReadingRow(
            modifier = box.fillMaxWidth().padding(horizontal = QadaLayout.WIDE_PADDING_DP.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // The weighted status takes what the Undo label leaves, so only it is cut.
            val recorded = context.getString(R.string.widget_qada_recorded)
            cell { Text(recorded, modifier = GlanceModifier.defaultWeight(), style = status, maxLines = 1) }
            cell { Spacer(GlanceModifier.width(QadaLayout.WIDE_GAP_DP.dp)) }
            cell { Text(context.getString(label), style = bold, maxLines = 1) }
        }
        else -> Box(box.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text(context.getString(label), style = bold, maxLines = 1)
        }
    }
}

@Composable
private fun Empty(data: QadaWidgetData, layout: QadaLayout) {
    val context = LocalContext.current
    val title = context.getString(R.string.widget_qada)
    val body = context.getString(R.string.widget_no_qada)
    SkyRoot(data.phase.background, "$title. $body", link = LINK) {
        ReadingColumn(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            if (layout != QadaLayout.SLIM) {
                Text(title, style = skyStyle(SkyColors.fg, 15.sp, FontWeight.Bold), maxLines = 1)
            }
            Text(body, style = skyStyle(SkyColors.mutedSky, 13.sp).reading(), maxLines = 2)
        }
    }
}

private const val LINK = "$APP_SCHEME:///qada"

// The quality guideline's touch target; iOS draws the same control at 44pt.
private val CONTROL_HEIGHT = QadaLayout.CONTROL_DP.dp
