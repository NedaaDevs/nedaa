package dev.nedaa.android.widgets.prayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// The arc's bitmaps, at the whole pixels PrayerBowl draws them in.
class BowlGeometryTest {
    private val tall = PrayerLayout.entries.filter { TallBlock.ARC in it.tallBlocks }
    private val bowls = tall.map { "$it" to it.arcBowl() } + ("LARGE" to LARGE_BOWL)
    private val scales = listOf(1f, 1.75f, PrayerBowl.MAX_SCALE)

    private fun each(check: (name: String, g: BowlGeometry, w: Float, h: Float, scale: Float) -> Unit) {
        bowls.forEach { (name, size) ->
            scales.forEach { scale ->
                val w = (size.widthDp * scale).toInt().toFloat()
                val h = (size.heightDp * scale).toInt().toFloat()
                listOf(false, true).forEach { rtl -> check("$name scale $scale rtl $rtl", BowlGeometry(w, h, scale, rtl), w, h, scale) }
            }
        }
    }

    @Test
    fun `the glow is whole wherever the sun sits, every arc and scale`() {
        each { name, g, w, h, _ ->
            (0..100).map { it / 100f }.forEach { t ->
                val (u, v) = BowlGeometry.point(t)
                val at = "$name t $t: (${g.x(u)}, ${g.y(v)}) in $w x $h"
                assertTrue(at, g.x(u) - g.glow >= -0.01f && g.x(u) + g.glow <= w + 0.01f)
                assertTrue(at, g.y(v) - g.glow >= -0.01f && g.y(v) + g.glow <= h + 0.01f)
            }
        }
    }

    @Test
    fun `the ground line's stroke stays inside, every arc and scale`() {
        each { name, g, _, h, scale ->
            val extent = g.y(BowlGeometry.GROUND_Y) + 0.5f * scale
            assertTrue("$name: ground reaches $extent of $h", extent <= h)
        }
    }

    @Test
    fun `a tall layout's arc bitmap keeps the arc's 20 to 7 shape`() {
        tall.forEach {
            assertEquals("$it", PrayerType.ARC_RATIO, it.arcBowl().heightDp / it.arcBowl().widthDp, 0.001f)
        }
    }

    @Test
    fun `a bitmap narrower than two glows flattens the arc, never flips it`() {
        val g = BowlGeometry(10f, 10f, 1f, false)
        assertTrue(g.x(BowlGeometry.P0X) <= g.x(BowlGeometry.P2X))
        assertTrue(g.y(BowlGeometry.point(0.5f).second) <= g.y(BowlGeometry.P0Y))
    }

    @Test
    fun `right to left mirrors the arc`() {
        val ltr = BowlGeometry(200f, 70f, 1f, false)
        val rtl = BowlGeometry(200f, 70f, 1f, true)
        listOf(0f, 0.3f, 1f).forEach { t ->
            val u = BowlGeometry.point(t).first
            assertEquals(200f, ltr.x(u) + rtl.x(u), 0.01f)
        }
    }
}
