package dev.nedaa.android.widgets.prayer

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.nedaa.android.widgets.common.Breakpoint
import dev.nedaa.android.widgets.common.Breakpoints
import dev.nedaa.android.widgets.data.PrayerData
import kotlin.math.floor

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

    /** Tall layouts: each row's vertical padding, the count's name and figure. */
    const val TALL_ROW_PAD_V = 3f
    const val TALL_NAME = 14f
    const val TALL_FIGURE = 30f

    /** The date leaf: the Hijri day large, then its lines of text. */
    const val LEAF_DAY = 64f
    const val LEAF_LINE = 13f

    /** The arc's height to its width: 20:7. */
    const val ARC_RATIO = 0.35f

    /** The row with the arrows to the other places; its width is two of [ARROW_DP]. */
    const val ARROWS_DP = 36f
    const val ARROW_DP = 36f

    /** The least gap between two blocks of a tall layout. */
    const val TALL_GAP = 4f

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
    /** Short 3 rows: the Hijri date, the count, the five rows and the city. */
    TALL(200f, 270f, 14f),
    /** 3 rows: as [TALL], with the day's arc over the count. */
    TALL_ARC(200f, 330f, 14f),
    /** 4 rows and up: as [TALL_ARC], led by the date leaf. */
    TALL_LEAF(200f, 450f, 14f),
    /** As [TALL_LEAF], with the wider arc 4 columns hold. */
    TALL_LEAF_WIDE(250f, 450f, 14f),
    /** 5x4 */
    LARGE(300f, 380f, 14f);

    val size: DpSize get() = DpSize(minWidth.dp, minHeight.dp)

    /** Whether the ticking count and its caption fit under the name here; elsewhere the figure is the time. */
    val holdsCountdown: Boolean get() = this != SLIM && this != SLIM_WIDE && this != ROW && this != ROW_WIDE

    /** Whether the arrows to the other places fit; the smaller layouts keep the user's own place. */
    val holdsArrows: Boolean get() = this == WIDE || this == LARGE || tallBlocks.isNotEmpty()

    /** Following prayers under a 2x2's figure: one while a count and its caption show, else two. */
    fun followers(counting: Boolean): Int = if (this == SQUARE && counting) 1 else 2

    /** The following prayers under [hero]'s figure. */
    fun followers(hero: Hero): Int = followers(hero.mode != HeroMode.TIME)

    /** The prayers drawn after [hero]'s figure, in the layouts that draw any. */
    fun followers(rows: PrayerRows, hero: Hero): List<PrayerData> =
        if (this in FOLLOWING) rows.after(hero.prayer).take(followers(hero)) else emptyList()

    /** Tallest column, prayers or empty, in dp at font scale 1, with or without a count or arrows showing. */
    // Each sum follows PrayerWidgetContent.
    internal fun contentHeight(counting: Boolean = false, arrows: Boolean = false): Float = with(PrayerType) {
        val foot = footHeight(arrows)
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
                line(HEAD) + line(FIGURE) + caption + foot,
                5 * line(LINE_WIDE) + 4 * 4f,
                2 * line(EMPTY_TITLE) + 4f + emptyBodyLines(arrows) * line(EMPTY_BODY) + 8f + foot,
            )
            TALL, TALL_ARC, TALL_LEAF, TALL_LEAF_WIDE -> maxOf(
                tallFixed(counting, arrows) + arcDp(arrows),
                line(FIGURE) + 4f + 2 * line(EMPTY_TITLE) + 4f + 3 * line(EMPTY_BODY) + 8f + foot,
            )
            LARGE -> maxOf(
                line(HEAD) + line(FIGURE) + caption + 16f +
                    (16f + GLYPH_DP + 3f + line(COLUMN_NAME) + 3f + line(COLUMN_TIME)) +
                    12f + 2 * (line(LINE) + 8f) + 4f + foot,
                line(FIGURE) + 4f + 2 * line(EMPTY_TITLE) + 4f + 3 * line(EMPTY_BODY) + 8f + foot,
            )
        }
    }

    /** The city's line, or the row it shares with the arrows. */
    private fun footHeight(arrows: Boolean): Float =
        if (arrows) PrayerType.ARROWS_DP else PrayerType.line(PrayerType.FOOT)

    /** Lines of the 4x2 empty state's body; the arrows take the third. */
    fun emptyBodyLines(arrows: Boolean): Int = if (arrows) 2 else 3

    /** The blocks of a tall layout, top to bottom, a gap between each two. */
    val tallBlocks: List<TallBlock>
        get() = when (this) {
            TALL -> listOf(TallBlock.HIJRI, TallBlock.COUNT, TallBlock.ROWS, TallBlock.CITY)
            TALL_ARC -> listOf(TallBlock.HIJRI, TallBlock.ARC, TallBlock.COUNT, TallBlock.ROWS, TallBlock.CITY)
            TALL_LEAF, TALL_LEAF_WIDE ->
                listOf(TallBlock.LEAF, TallBlock.ARC, TallBlock.COUNT, TallBlock.ROWS, TallBlock.CITY)
            else -> emptyList()
        }

    /** [tallBlocks], where the arrows take the room of the one Hijri line. */
    fun tallBlocks(arrows: Boolean): List<TallBlock> = if (arrows) tallBlocks - TallBlock.HIJRI else tallBlocks

    /** Each tall block's dp height at font scale 1; the leaf with every wrap. */
    internal fun blockHeight(
        block: TallBlock,
        counting: Boolean = true,
        arrows: Boolean = false,
    ): Float = with(PrayerType) {
        when (block) {
            TallBlock.HIJRI -> line(HEAD)
            TallBlock.LEAF -> maxOf(line(LEAF_DAY), leafMonthLines * line(leafMonthSp) + 3 * line(LEAF_LINE))
            TallBlock.ARC -> arcDp(arrows)
            TallBlock.COUNT -> maxOf(GLYPH_DP, line(TALL_NAME)) + line(TALL_FIGURE) + (if (counting) line(CAPTION) else 0f)
            TallBlock.ROWS -> 5 * (line(LINE_WIDE) + 2 * TALL_ROW_PAD_V)
            TallBlock.CITY -> footHeight(arrows)
        }
    }

    // Every tall block but the arc, with the least gap between each two.
    private fun tallFixed(counting: Boolean, arrows: Boolean): Float = tallBlocks(arrows).let { blocks ->
        blocks.filter { it != TallBlock.ARC }.fold(0f) { sum, it -> sum + blockHeight(it, counting, arrows) } +
            (blocks.size - 1) * minGap
    }

    // The short fallback sits flush at its smallest height; the rest keep a gap.
    private val minGap: Float get() = if (this == TALL) 0f else PrayerType.TALL_GAP

    // The arc's dp height at its own 20:7 shape: the full width, or what the
    // other blocks leave at the smallest height; 0 with no arc.
    fun arcDp(arrows: Boolean = false): Float =
        if (TallBlock.ARC !in tallBlocks) 0f
        else minOf(
            (minWidth - 2 * SIDE_PAD) * PrayerType.ARC_RATIO,
            floor(minHeight - 2 * padV - tallFixed(counting = true, arrows)),
        )

    /** A tall column top to bottom: its blocks, a gap (null) between each two. */
    fun tallColumn(arrows: Boolean = false): List<TallBlock?> =
        tallBlocks(arrows).flatMapIndexed { i, block -> if (i > 0) listOf(null, block) else listOf(block) }

    // Beside the big day the narrow leaf has about 87 dp for the month, so it
    // takes the smaller head and may wrap a long name twice.
    val leafMonthSp: Float get() = if (this == TALL_LEAF) PrayerType.HEAD_SMALL else PrayerType.HEAD
    val leafMonthLines: Int get() = if (this == TALL_LEAF) 3 else 2

    /** The arc bitmap of a tall layout, at its own 20:7 shape. */
    internal fun arcBowl(arrows: Boolean = false): BowlSize =
        arcDp(arrows).let { BowlSize(it / PrayerType.ARC_RATIO, it) }

    companion object {
        private val FOLLOWING = setOf(SLIM_WIDE, ROW_WIDE, SQUARE)

        /** Side padding in dp. */
        const val SIDE_PAD = 14f

        /** Glance draws at most this many children in one Column or Row. */
        const val MAX_CHILDREN = 10

        // The launcher draws the size nearest the widget's, so from LARGE's width
        // and the leaf's height a second LARGE size keeps the tall ones away.
        private val steps: List<Step> by lazy {
            entries.map { Step(it.minWidth, it.minHeight, it) } +
                Step(LARGE.minWidth, TALL_LEAF.minHeight, LARGE)
        }

        val sizes: Set<DpSize> get() = steps.map { DpSize(it.minWidth.dp, it.minHeight.dp) }.toSet()

        fun forSize(width: Float, height: Float): PrayerLayout = Breakpoints.pick(steps, width, height).layout
    }

    private class Step(
        override val minWidth: Float,
        override val minHeight: Float,
        val layout: PrayerLayout,
    ) : Breakpoint
}

/** One block of a tall prayer layout. */
enum class TallBlock { HIJRI, LEAF, ARC, COUNT, ROWS, CITY }
