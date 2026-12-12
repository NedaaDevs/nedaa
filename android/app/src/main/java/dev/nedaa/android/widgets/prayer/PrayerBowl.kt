package dev.nedaa.android.widgets.prayer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import kotlin.math.min

// The day's arc from Fajr to Isha, the sun at the last prayer.
// Each layer is white on clear so the widget tints it per theme.
internal class PrayerBowl(
    /** Where each prayer sits along the arc, 0 to 1. */
    private val ticks: List<Float>,
    private val sunIndex: Int,
    private val rtl: Boolean,
    widthDp: Float,
    heightDp: Float,
    density: Float,
) {
    private val scale = min(density, MAX_SCALE)
    private val width = (widthDp * scale).toInt().coerceAtLeast(1)
    private val height = (heightDp * scale).toInt().coerceAtLeast(1)
    private val geometry = BowlGeometry(width.toFloat(), height.toFloat(), scale, rtl)

    private fun x(v: Float) = geometry.x(v)
    private fun y(v: Float) = geometry.y(v)
    private fun point(t: Float) = BowlGeometry.point(t)

    private fun canvas(): Pair<Bitmap, Canvas> {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        return bitmap to Canvas(bitmap)
    }

    private fun stroke(widthPx: Float, alpha: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = widthPx * scale
        strokeCap = Paint.Cap.ROUND
        color = WHITE
        this.alpha = alpha
    }

    private fun fill(alpha: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = WHITE; this.alpha = alpha }

    /** The whole arc and the ground line, tinted with the foreground colour. */
    fun track(): Bitmap {
        val (bitmap, canvas) = canvas()
        val arc = Path().apply {
            moveTo(x(BowlGeometry.P0X), y(BowlGeometry.P0Y))
            quadTo(x(BowlGeometry.P1X), y(BowlGeometry.P1Y), x(BowlGeometry.P2X), y(BowlGeometry.P2Y))
        }
        canvas.drawPath(arc, stroke(2f, TRACK_ALPHA))
        val ground = y(BowlGeometry.GROUND_Y)
        canvas.drawLine(0f, ground, width.toFloat(), ground, stroke(1f, HAIR_ALPHA))
        return bitmap
    }

    /** One dot per prayer, tinted with the muted colour. */
    fun ticks(): Bitmap {
        val (bitmap, canvas) = canvas()
        ticks.forEach { t ->
            val (px, py) = point(t)
            canvas.drawCircle(x(px), y(py), TICK_RADIUS * scale, fill(OPAQUE))
        }
        return bitmap
    }

    /** The day so far and the sun with its glow, tinted with the accent. */
    fun progress(): Bitmap {
        val (bitmap, canvas) = canvas()
        val s = ticks.getOrNull(sunIndex) ?: return bitmap
        // The first part of a quadratic split at s: P0, lerp(P0, P1, s), B(s).
        val (cx, cy) = with(BowlGeometry) { (P0X + (P1X - P0X) * s) to (P0Y + (P1Y - P0Y) * s) }
        val (sunX, sunY) = point(s)
        val done = Path().apply {
            moveTo(x(BowlGeometry.P0X), y(BowlGeometry.P0Y))
            quadTo(x(cx), y(cy), x(sunX), y(sunY))
        }
        canvas.drawPath(done, stroke(2.4f, OPAQUE))
        canvas.drawCircle(x(sunX), y(sunY), geometry.glow, fill(GLOW_ALPHA))
        canvas.drawCircle(x(sunX), y(sunY), geometry.sun, fill(OPAQUE))
        return bitmap
    }

    companion object {
        internal const val MAX_SCALE = 2f
        private const val TICK_RADIUS = 2.6f
        private const val WHITE = android.graphics.Color.WHITE
        private const val OPAQUE = 255
        private const val GLOW_ALPHA = 46
        private const val TRACK_ALPHA = 46
        private const val HAIR_ALPHA = 23

        /** Prayers placed by the clock between the first and the last. */
        fun ticksFor(times: List<Long>): List<Float> {
            val first = times.firstOrNull() ?: return emptyList()
            val span = (times.last() - first).coerceAtLeast(1L).toFloat()
            return times.map { 0.03f + 0.94f * (it - first) / span }
        }
    }
}

// The mock's arc, M10 82 Q150 -36 290 82, in a [width] x [height] px bitmap:
// its ends and peak sit a glow radius in, so the sun's glow is never cut.
internal class BowlGeometry(
    private val width: Float,
    private val height: Float,
    scale: Float,
    private val rtl: Boolean,
) {
    /** The glow's and the sun's radius in px. */
    val glow = GLOW_RADIUS * scale
    val sun = SUN_RADIUS * scale

    // A bitmap under two glows wide or tall flattens the arc rather than flip it.
    private val sx = ((width - 2 * glow) / (P2X - P0X)).coerceAtLeast(0f)
    private val sy = ((height - 2 * glow) / (P0Y - PEAK_Y)).coerceAtLeast(0f)

    fun x(v: Float): Float {
        val px = glow + (v - P0X) * sx
        return if (rtl) width - px else px
    }

    fun y(v: Float): Float = glow + (v - PEAK_Y) * sy

    companion object {
        const val P0X = 10f
        const val P0Y = 82f
        const val P1X = 150f
        const val P1Y = -36f
        const val P2X = 290f
        const val P2Y = 82f
        const val GROUND_Y = 86f
        const val SUN_RADIUS = 7f
        const val GLOW_RADIUS = 13f

        // The curve's highest point, at t = 0.5.
        private const val PEAK_Y = (P0Y + 2 * P1Y + P2Y) / 4

        /** The arc's point at [t], 0 to 1, in the mock's units. */
        fun point(t: Float): Pair<Float, Float> {
            val u = 1 - t
            return (u * u * P0X + 2 * u * t * P1X + t * t * P2X) to (u * u * P0Y + 2 * u * t * P1Y + t * t * P2Y)
        }
    }
}
