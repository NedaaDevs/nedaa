package dev.nedaa.android.widgets.common

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp

/** Layouts of the single-subject widgets (Athkar, Qada), each with its smallest dp size. */
enum class CardLayout(override val minWidth: Float, override val minHeight: Float) : Breakpoint {
    /** One line, for launcher rows shorter than a 2x1 cell. */
    SLIM(100f, 40f),
    /** 2x1 and 4x1 */
    ROW(100f, 80f),
    /** 2x2 and 4x2 */
    TALL(100f, 160f);

    companion object {
        val sizes: Set<DpSize> get() = entries.map { DpSize(it.minWidth.dp, it.minHeight.dp) }.toSet()

        fun forSize(width: Float, height: Float): CardLayout = Breakpoints.pick(entries, width, height)
    }
}
