package expo.modules.alarm

import kotlin.math.sqrt

// One line of text's size: the largest whole sp from max down to min that fits.
object TextFit {
    fun sp(maxSp: Float, minSp: Float, fits: (Float) -> Boolean): Float {
        var sp = maxSp
        while (sp > minSp && !fits(sp)) sp = maxOf(minSp, sp - 1f)
        return sp
    }

    // Width and height both fit; a box with no height yet bounds only width.
    fun fitsBox(width: Float, lineHeight: Float, roomWidth: Int, roomHeight: Int): Boolean =
        width <= roomWidth && (roomHeight <= 0 || lineHeight <= roomHeight)

    // A circle's width at a height `offset` from its centre; none past its edge.
    fun chord(diameter: Float, offset: Float): Float {
        val squared = diameter * diameter - 4 * offset * offset
        return if (squared > 0) sqrt(squared) else 0f
    }
}
