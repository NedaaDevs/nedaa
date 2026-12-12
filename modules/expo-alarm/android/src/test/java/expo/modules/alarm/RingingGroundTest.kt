package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Test

class RingingGroundTest {

    @Test
    fun theShapeMatchesJs() {
        val shape = mapOf(
            "WASH_DEPTH" to RingingGround.WASH_DEPTH_DP,
            "RADIUS_X" to RingingGround.RADIUS_X,
            "RADIUS_Y" to RingingGround.RADIUS_Y,
            "X" to RingingGround.X,
            "Y" to RingingGround.Y,
            "CLEAR_AT" to RingingGround.CLEAR_AT_PERCENT,
        )
        val rows = sharedTable("ringing-ground.tsv")
        assertEquals(shape.keys, rows.map { it[0] }.toSet())
        for ((name, value) in rows) assertEquals(name, value.toFloat(), shape.getValue(name), 0f)
    }

    @Test
    fun theDarkGlowIsAnEllipseSizedByTheScreen() {
        val glow = RingingGround.glow(width = 1000f, height = 2000f)
        assertEquals(880f, glow.cx, 0.001f)
        assertEquals(-120f, glow.cy, 0.001f)
        assertEquals(800f, glow.rx, 0.001f)
        assertEquals(640f, glow.ry, 0.001f)
        assertEquals(0.64f, glow.clearAt, 0.0001f)
    }

    @Test
    fun theLightWashIsMeasuredInDp() {
        assertEquals(720f, RingingGround.washDepth(density = 3f), 0f)
    }
}
