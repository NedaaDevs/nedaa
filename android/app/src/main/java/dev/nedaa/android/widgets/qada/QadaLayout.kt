package dev.nedaa.android.widgets.qada

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.nedaa.android.widgets.common.Breakpoint
import dev.nedaa.android.widgets.common.Breakpoints
import kotlin.math.ceil

/** The control's labels in the widget's language. */
data class QadaLabels(val record: String, val undo: String)

/** The Qada widget's layouts, with the sizes that hold a 48dp control. */
enum class QadaLayout(override val minWidth: Float, override val minHeight: Float) : Breakpoint {
    SLIM(100f, 40f),
    ROW(100f, 80f),
    /** A row with a two-line caption beside a 48dp square control. */
    ROW_CONTROL(250f, 80f),
    TALL(100f, 160f),
    /** A figure and caption over a labelled 48dp control; see [neededWidth]. */
    TALL_CONTROL(158f, 160f),
    /** Wide enough for "Recorded" and "Undo" side by side in the control. */
    TALL_WIDE(220f, 160f);

    val tall: Boolean get() = minHeight >= TALL.minHeight

    /** Under these sizes a 48dp control does not fit, so a tap opens the app. */
    val control: Boolean get() = this == ROW_CONTROL || this == TALL_CONTROL || this == TALL_WIDE

    /** The figure beside a control, smaller so the control keeps 48dp. */
    val controlFigureSp: Float get() = if (this == ROW_CONTROL) 28f else 32f

    /** The width this layout's content takes at [fontScale], padding included. */
    fun neededWidth(fontScale: Float, labels: QadaLabels): Float {
        val figure = FIGURE_DIGITS * DIGIT_PER_SP * controlFigureSp * fontScale + FIGURE_GAP_DP
        val header = figure + CAPTION_MIN_DP * fontScale
        val record = GLYPH_DP + GLYPH_GAP_DP + labelWidth(labels.record, fontScale)
        val content = when (this) {
            ROW_CONTROL -> header + ROW_GAP_DP + CONTROL_DP
            TALL_CONTROL -> maxOf(header, record, labelWidth(labels.undo, fontScale))
            TALL_WIDE -> maxOf(
                header,
                record,
                2 * WIDE_PADDING_DP + STATUS_MIN_DP + WIDE_GAP_DP + labelWidth(labels.undo, fontScale),
            )
            else -> header
        }
        return content + 2 * PADDING_DP
    }

    /** The height this layout's content takes at [fontScale], padding included. */
    fun neededHeight(fontScale: Float): Float {
        val text = maxOf(
            controlFigureSp * LINE_PER_SP * fontScale,
            CAPTION_LINES * CAPTION_SP * LINE_PER_SP * fontScale,
        )
        val content = when (this) {
            ROW_CONTROL -> maxOf(text, CONTROL_DP)
            TALL_WIDE -> text + BAR_DP + CONTROL_DP
            else -> text + CONTROL_DP
        }
        return content + 2 * PADDING_DP
    }

    /** Whether the content fits the floor; a layout without a control does. */
    fun fits(fontScale: Float, labels: QadaLabels): Boolean =
        !control || (neededWidth(fontScale, labels) <= minWidth && neededHeight(fontScale) <= minHeight)

    companion object {
        const val PADDING_DP = 14f
        const val CONTROL_DP = 48f
        const val CAPTION_SP = 13f
        const val CAPTION_LINES = 2

        /** A text line's height per sp, with the font's padding. */
        const val LINE_PER_SP = 1.35f

        /** The progress bar and its gap above the control. */
        const val BAR_DP = 16f

        /** The control's label, and the plus glyph and gap before it. */
        const val LABEL_SP = 14f
        const val GLYPH_DP = 16f
        const val GLYPH_GAP_DP = 6f

        /** The wide control's side padding, and the gap before its Undo label. */
        const val WIDE_PADDING_DP = 14f
        const val WIDE_GAP_DP = 8f

        /** The room "Recorded" keeps beside the wide control's Undo label. */
        const val STATUS_MIN_DP = 32f

        /** The gap between the row's caption and its square control. */
        const val ROW_GAP_DP = 10f

        /** A digit's advance per sp, and the widest count drawn: three digits. */
        const val DIGIT_PER_SP = 0.6f
        const val FIGURE_DIGITS = 3
        const val FIGURE_GAP_DP = 8f

        /** A caption line keeps about nine 13sp characters at the default text size. */
        const val CAPTION_MIN_DP = 64f

        /** A bold label's advance per character and sp (measured 0.42-0.58). */
        const val LABEL_PER_SP = 0.55f

        val sizes: Set<DpSize> get() = entries.map { DpSize(it.minWidth.dp, it.minHeight.dp) }.toSet()

        /** The narrowest width, in whole dp, that holds [layout] at [fontScale]. */
        fun floorWidth(layout: QadaLayout, fontScale: Float, labels: QadaLabels): Float =
            ceil(layout.neededWidth(fontScale, labels))

        /** The layout for a size; one the text scale overfills drops its control. */
        fun forSize(width: Float, height: Float, fontScale: Float = 1f, labels: QadaLabels? = null): QadaLayout {
            val picked = Breakpoints.pick(entries, width, height)
            if (labels == null || picked.fits(fontScale, labels)) return picked
            if (picked == TALL_WIDE && TALL_CONTROL.fits(fontScale, labels)) return TALL_CONTROL
            return if (picked.tall) TALL else ROW
        }

        private fun labelWidth(text: String, fontScale: Float) = text.length * LABEL_PER_SP * LABEL_SP * fontScale
    }
}
