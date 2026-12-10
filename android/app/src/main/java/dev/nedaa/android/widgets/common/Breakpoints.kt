package dev.nedaa.android.widgets.common

/** A layout that needs at least this many dp. */
interface Breakpoint {
    val minWidth: Float
    val minHeight: Float
}

object Breakpoints {
    /** Responsive mode's rule: nearest layout that fits, else the smallest. */
    fun <T : Breakpoint> pick(layouts: List<T>, width: Float, height: Float): T =
        layouts.filter { it.minWidth <= width && it.minHeight <= height }
            .minByOrNull { square(width - it.minWidth) + square(height - it.minHeight) }
            ?: layouts.minBy { it.minWidth * it.minHeight }

    private fun square(value: Float) = value * value
}
