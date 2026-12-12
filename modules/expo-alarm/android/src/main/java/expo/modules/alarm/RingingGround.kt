package expo.modules.alarm

// The ground's shape; ringing-ground.tsv pins it to RINGING_GROUND_SHAPE.
object RingingGround {
    // Light: a wash from the top edge, this many dp deep.
    const val WASH_DEPTH_DP = 240f

    // Dark: an ellipse glow, in fractions of the screen's width and height.
    const val RADIUS_X = 0.8f
    const val RADIUS_Y = 0.32f
    const val X = 0.88f
    const val Y = -0.06f

    // Where the glow has faded out, in percent of its radius.
    const val CLEAR_AT_PERCENT = 64f

    data class Glow(val cx: Float, val cy: Float, val rx: Float, val ry: Float, val clearAt: Float)

    fun glow(width: Float, height: Float): Glow =
        Glow(X * width, Y * height, RADIUS_X * width, RADIUS_Y * height, CLEAR_AT_PERCENT / 100f)

    fun washDepth(density: Float): Float = WASH_DEPTH_DP * density
}
