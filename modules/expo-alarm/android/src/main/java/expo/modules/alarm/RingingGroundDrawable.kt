package expo.modules.alarm

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.drawable.Drawable

// As JS RingingGround: the base, then a light wash or a dark glow.
class RingingGroundDrawable(
    private val brightness: OverlayBrightness,
    private val density: Float,
) : Drawable() {
    private val palette = OverlayPalette.of(brightness)
    private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    override fun onBoundsChange(bounds: android.graphics.Rect) {
        super.onBoundsChange(bounds)
        val glow = Color.parseColor(palette[OverlayRole.GLOW])
        val clear = Color.parseColor(palette[OverlayRole.CLEAR])
        glowPaint.shader = if (brightness == OverlayBrightness.LIGHT) {
            val depth = RingingGround.washDepth(density)
            LinearGradient(0f, 0f, 0f, depth, glow, clear, Shader.TileMode.CLAMP)
        } else {
            val shape = RingingGround.glow(bounds.width().toFloat(), bounds.height().toFloat())
            // A circle of the x radius, squashed to the y radius: CSS's ellipse.
            RadialGradient(
                shape.cx, shape.cy, shape.rx,
                intArrayOf(glow, clear), floatArrayOf(0f, shape.clearAt), Shader.TileMode.CLAMP,
            ).apply {
                setLocalMatrix(Matrix().apply { setScale(1f, shape.ry / shape.rx, shape.cx, shape.cy) })
            }
        }
    }

    override fun draw(canvas: Canvas) {
        canvas.drawColor(Color.parseColor(palette[OverlayRole.GROUND]))
        canvas.drawRect(bounds, glowPaint)
    }

    override fun setAlpha(alpha: Int) {
        glowPaint.alpha = alpha
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        glowPaint.colorFilter = colorFilter
    }

    @Deprecated("Deprecated in Drawable")
    override fun getOpacity(): Int = PixelFormat.OPAQUE
}
