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

    // The mock's arc: M10 82 Q150 -36 290 82 in a 300×92 box, cut at the glow.
    private val sx = width / BOX_WIDTH
    private val sy = height / (BOX_HEIGHT - BOX_TOP)

    private fun x(v: Float) = (if (rtl) BOX_WIDTH - v else v) * sx
    private fun y(v: Float) = (v - BOX_TOP) * sy

    private fun point(t: Float): Pair<Float, Float> {
        val u = 1 - t
        return (u * u * P0X + 2 * u * t * P1X + t * t * P2X) to (u * u * P0Y + 2 * u * t * P1Y + t * t * P2Y)
    }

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
            moveTo(x(P0X), y(P0Y))
            quadTo(x(P1X), y(P1Y), x(P2X), y(P2Y))
        }
        canvas.drawPath(arc, stroke(2f, TRACK_ALPHA))
        canvas.drawLine(0f, y(GROUND_Y), width.toFloat(), y(GROUND_Y), stroke(1f, HAIR_ALPHA))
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
        val (cx, cy) = (P0X + (P1X - P0X) * s) to (P0Y + (P1Y - P0Y) * s)
        val (sunX, sunY) = point(s)
        val done = Path().apply {
            moveTo(x(P0X), y(P0Y))
            quadTo(x(cx), y(cy), x(sunX), y(sunY))
        }
        canvas.drawPath(done, stroke(2.4f, OPAQUE))
        canvas.drawCircle(x(sunX), y(sunY), GLOW_RADIUS * scale, fill(GLOW_ALPHA))
        canvas.drawCircle(x(sunX), y(sunY), SUN_RADIUS * scale, fill(OPAQUE))
        return bitmap
    }

    companion object {
        private const val MAX_SCALE = 2f
        private const val BOX_WIDTH = 300f
        private const val BOX_HEIGHT = 92f

        // The glow of a sun at the arc's peak reaches no higher than this.
        private const val BOX_TOP = 10f
        private const val P0X = 10f
        private const val P0Y = 82f
        private const val P1X = 150f
        private const val P1Y = -36f
        private const val P2X = 290f
        private const val P2Y = 82f
        private const val GROUND_Y = 86f
        private const val TICK_RADIUS = 2.6f
        private const val SUN_RADIUS = 7f
        private const val GLOW_RADIUS = 13f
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
