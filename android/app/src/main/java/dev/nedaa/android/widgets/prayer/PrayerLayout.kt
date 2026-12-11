package dev.nedaa.android.widgets.prayer

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.nedaa.android.widgets.common.Breakpoint
import dev.nedaa.android.widgets.common.Breakpoints
import dev.nedaa.android.widgets.data.PrayerData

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

    /** The tall layouts' arc box and the vertical padding of each of their rows. */
    const val ARC_BOX_DP = 76f
    const val TALL_ROW_PAD_V = 4f

    /** A TextView line with font padding: Roboto's bounds are 1.33 em. */
    fun line(sp: Float): Float = sp * 1.33f
}

/** Each layout's smallest dp size and vertical padding; sides pad 14 dp. */
enum class PrayerLayout(
    override val minWidth: Float,
    override val minHeight: Float,
    val padV: Float,
) : Breakpoint {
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
    /** 3 or 4 columns by 3 rows: the hero over the five rows. */
    TALL(200f, 270f, 14f),
    /** 3 or 4 columns by 4 rows and up: as [TALL], with the day's arc. */
    TALL_ARC(200f, 350f, 14f),
    /** 5x4 */
    LARGE(300f, 380f, 14f);

    val size: DpSize get() = DpSize(minWidth.dp, minHeight.dp)

    /** Whether the ticking count and its caption fit under the name here; elsewhere the figure is the time. */
    val holdsCountdown: Boolean get() = this != SLIM && this != SLIM_WIDE && this != ROW && this != ROW_WIDE

    /** Following prayers under a 2x2's figure: one while a count and its caption show, else two. */
    fun followers(counting: Boolean): Int = if (this == SQUARE && counting) 1 else 2

    /** The following prayers under [hero]'s figure. */
    fun followers(hero: Hero): Int = followers(hero.mode != HeroMode.TIME)

    /** The prayers drawn after [hero]'s figure, in the layouts that draw any. */
    fun followers(rows: PrayerRows, hero: Hero): List<PrayerData> =
        if (this in FOLLOWING) rows.after(hero.prayer).take(followers(hero)) else emptyList()

    /** Tallest column, prayers or empty, in dp at font scale 1, with or without a count showing. */
    // Each sum follows PrayerWidgetContent.
    internal fun contentHeight(counting: Boolean = false): Float = with(PrayerType) {
        val follower = line(LINE) + 6f
        val caption = if (counting && holdsCountdown) line(CAPTION) else 0f
        when (this@PrayerLayout) {
            SLIM, SLIM_WIDE -> maxOf(GLYPH_DP, line(HEAD_SMALL), line(FIGURE_SLIM))
            ROW, ROW_WIDE -> maxOf(
                line(HEAD_SMALL) + line(FIGURE_ROW),
                line(FIGURE_ROW) + line(EMPTY_TITLE),
            )
            SQUARE -> maxOf(
                line(HEAD) + line(FIGURE) + caption + followers(counting) * follower + 6f + line(FOOT),
                // Outside its counts a ticking 2x2 shows the time and two followers.
                line(HEAD) + line(FIGURE) + followers(false) * follower + 6f + line(FOOT),
                line(FIGURE) + 4f + 2 * line(EMPTY_TITLE) + 4f + 2 * line(EMPTY_BODY),
            )
            WIDE -> maxOf(
                line(HEAD) + line(FIGURE) + caption + line(FOOT),
                5 * line(LINE_WIDE) + 4 * 4f,
                2 * line(EMPTY_TITLE) + 4f + 3 * line(EMPTY_BODY) + 8f + line(FOOT),
            )
            TALL, TALL_ARC -> maxOf(
                line(HEAD) + line(FIGURE) + caption + (if (this@PrayerLayout == TALL_ARC) ARC_BOX_DP else 0f) +
                    5 * (line(LINE_WIDE) + 2 * TALL_ROW_PAD_V) + 4f + line(FOOT),
                line(FIGURE) + 4f + 2 * line(EMPTY_TITLE) + 4f + 3 * line(EMPTY_BODY) + 8f + line(FOOT),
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
        private val FOLLOWING = setOf(SLIM_WIDE, ROW_WIDE, SQUARE)

        val sizes: Set<DpSize> get() = entries.map { it.size }.toSet()

        fun forSize(width: Float, height: Float): PrayerLayout = Breakpoints.pick(entries, width, height)
    }
}
