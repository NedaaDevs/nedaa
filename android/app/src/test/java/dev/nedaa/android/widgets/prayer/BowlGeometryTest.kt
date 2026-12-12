package dev.nedaa.android.widgets.prayer

import org.junit.Assert.assertTrue
import org.junit.Test

// The sun's glow stays inside the arc's bitmap wherever the sun sits.
class BowlGeometryTest {
    private val tall = PrayerLayout.entries.filter { TallBlock.ARC in it.tallBlocks }
    private val bowls = tall.map { "$it" to BowlSize(it.arcDp / PrayerType.ARC_RATIO, it.arcDp) } +
        ("LARGE" to LARGE_BOWL)

    @Test
    fun `the glow is whole at both ends and the peak, both directions, every arc`() {
        bowls.forEach { (name, size) ->
            listOf(1f, PrayerBowl.MAX_SCALE).forEach { scale ->
                val w = size.widthDp * scale
                val h = size.heightDp * scale
                listOf(false, true).forEach { rtl ->
                    val g = BowlGeometry(w, h, scale, rtl)
                    (0..100).map { it / 100f }.forEach { t ->
                        val (u, v) = BowlGeometry.point(t)
                        val x = g.x(u)
                        val y = g.y(v)
                        val at = "$name scale $scale rtl $rtl t $t: ($x, $y) in $w x $h"
                        assertTrue(at, x - g.glow >= -0.01f && x + g.glow <= w + 0.01f)
                        assertTrue(at, y - g.glow >= -0.01f && y + g.glow <= h + 0.01f)
                    }
                }
            }
        }
    }

    @Test
    fun `the arc keeps its 20 to 7 bitmap and the ground line stays inside`() {
        tall.forEach {
            val size = BowlSize(it.arcDp / PrayerType.ARC_RATIO, it.arcDp)
            assertTrue("$it", kotlin.math.abs(size.heightDp / size.widthDp - 0.35f) < 0.001f)
            val g = BowlGeometry(size.widthDp, size.heightDp, 1f, false)
            assertTrue("$it", g.y(BowlGeometry.GROUND_Y) <= size.heightDp)
        }
    }

    @Test
    fun `right to left mirrors the arc`() {
        val ltr = BowlGeometry(200f, 70f, 1f, false)
        val rtl = BowlGeometry(200f, 70f, 1f, true)
        listOf(0f, 0.3f, 1f).forEach { t ->
            val u = BowlGeometry.point(t).first
            assertTrue(kotlin.math.abs(ltr.x(u) + rtl.x(u) - 200f) < 0.01f)
        }
    }
}
