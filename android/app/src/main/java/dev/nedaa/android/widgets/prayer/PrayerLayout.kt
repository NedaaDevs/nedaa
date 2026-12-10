package dev.nedaa.android.widgets.prayer

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp

/** Text sizes in sp, shared by the prayer widget and its height rule. */
internal object PrayerType {
    const val HEAD_SMALL = 16f
    const val HEAD = 20f
    const val FIGURE_SLIM = 20f
    const val FIGURE_ROW = 30f
    const val FIGURE = 34f
    const val LINE = 13.5f
    const val LINE_WIDE = 14f
    const val COLUMN_NAME = 12f
    const val COLUMN_TIME = 12.5f
    const val FOOT = 12f
    const val CAPTION = 12f
    const val EMPTY_TITLE = 15f
    const val EMPTY_BODY = 12.5f
    const val GLYPH_DP = 18f

    /** A TextView line with font padding: Roboto's bounds are 1.33 em. */
    fun line(sp: Float): Float = sp * 1.33f
}

/** Each layout's smallest dp size and vertical padding; sides pad 14 dp. */
enum class PrayerLayout(val minWidth: Float, val minHeight: Float, val padV: Float) {
    /** One line, for launcher rows shorter than a 2x1 cell. */
    SLIM(100f, 40f, 6f),
    SLIM_WIDE(250f, 40f, 6f),
    /** 2x1 */
    ROW(100f, 80f, 8f),
    /** 4x1 */
    ROW_WIDE(250f, 80f, 8f),
    /** 2x2 */
    SQUARE(100f, 172f, 14f),
    /** 4x2, where the picker places it. */
    WIDE(250f, 160f, 14f),
    /** 5x4 */
    LARGE(300f, 380f, 14f);

    val size: DpSize get() = DpSize(minWidth.dp, minHeight.dp)

    /** Tallest column, prayers or empty, in dp at font scale 1. */
    // Each sum follows PrayerWidgetContent; SLIM puts the caption beside it.
    internal fun contentHeight(ticking: Boolean = CountdownSwitch.ENABLED): Float = with(PrayerType) {
        val follower = line(LINE) + 6f
        val caption = if (ticking) line(CAPTION) else 0f
        when (this@PrayerLayout) {
            SLIM, SLIM_WIDE -> maxOf(GLYPH_DP, line(HEAD_SMALL), line(FIGURE_SLIM))
            ROW, ROW_WIDE -> maxOf(
                line(HEAD_SMALL) + line(FIGURE_ROW) + caption,
                line(FIGURE_ROW) + line(EMPTY_TITLE),
            )
            SQUARE -> maxOf(
                line(HEAD) + line(FIGURE) + caption + 2 * follower + 6f + line(FOOT),
                line(FIGURE) + 4f + 2 * line(EMPTY_TITLE) + 4f + 2 * line(EMPTY_BODY),
            )
            WIDE -> maxOf(
                line(HEAD) + line(FIGURE) + caption + line(FOOT),
                5 * line(LINE_WIDE) + 4 * 4f,
                2 * line(EMPTY_TITLE) + 4f + 3 * line(EMPTY_BODY) + 8f + line(FOOT),
            )
            LARGE -> maxOf(
                line(HEAD) + line(FIGURE) + caption + 16f +
                    (16f + GLYPH_DP + 3f + line(COLUMN_NAME) + 3f + line(COLUMN_TIME)) +
                    12f + 2 * (line(LINE) + 8f) + 4f + line(FOOT),
                line(FIGURE) + 4f + 2 * line(EMPTY_TITLE) + 4f + 3 * line(EMPTY_BODY) + 8f + line(FOOT),
            )
        }
    }

    companion object {
        val sizes: Set<DpSize> get() = entries.map { it.size }.toSet()

        /** Responsive mode's rule: nearest layout that fits, else the smallest. */
        fun forSize(width: Float, height: Float): PrayerLayout =
            entries.filter { it.minWidth <= width && it.minHeight <= height }
                .minByOrNull { square(width - it.minWidth) + square(height - it.minHeight) }
                ?: entries.minBy { it.minWidth * it.minHeight }

        private fun square(value: Float) = value * value
    }
}
