package dev.nedaa.android.widgets.ramadan

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.nedaa.android.widgets.common.Breakpoint
import dev.nedaa.android.widgets.common.Breakpoints

/** The Ramadan widget's layouts, each with the smallest dp size it fits. */
enum class RamadanLayout(override val minWidth: Float, override val minHeight: Float) : Breakpoint {
    /** One line, for launcher rows shorter than a 2x1 cell. */
    SLIM(100f, 40f),
    /** 2x1 */
    ROW(100f, 80f),
    /** 4x1 */
    ROW_WIDE(250f, 80f),
    /** 2x2, where the picker places it. */
    SQUARE(100f, 160f),
    /** 4x2 */
    WIDE(250f, 160f);

    companion object {
        val sizes: Set<DpSize> get() = entries.map { DpSize(it.minWidth.dp, it.minHeight.dp) }.toSet()

        fun forSize(width: Float, height: Float): RamadanLayout = Breakpoints.pick(entries, width, height)
    }
}
