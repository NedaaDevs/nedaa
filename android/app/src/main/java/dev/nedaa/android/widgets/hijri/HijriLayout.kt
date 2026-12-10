package dev.nedaa.android.widgets.hijri

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.nedaa.android.widgets.common.Breakpoint
import dev.nedaa.android.widgets.common.Breakpoints

/** The Hijri widget's layouts, each with the smallest dp size it fits. */
enum class HijriLayout(override val minWidth: Float, override val minHeight: Float) : Breakpoint {
    /** One line, for launcher rows shorter than a 2x1 cell. */
    SLIM(100f, 40f),
    /** 2x1, where the picker places it. */
    ROW(100f, 80f),
    /** 4x1 */
    ROW_WIDE(250f, 80f),
    /** 2x2 */
    TALL(100f, 160f),
    /** 4x2 */
    WIDE(250f, 160f);

    /** Occasion rows this layout lists. */
    val occasions: Int get() = when (this) {
        WIDE -> 3
        TALL -> 2
        else -> 1
    }

    companion object {
        val sizes: Set<DpSize> get() = entries.map { DpSize(it.minWidth.dp, it.minHeight.dp) }.toSet()

        fun forSize(width: Float, height: Float): HijriLayout = Breakpoints.pick(entries, width, height)
    }
}
