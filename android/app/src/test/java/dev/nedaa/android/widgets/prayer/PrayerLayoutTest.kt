package dev.nedaa.android.widgets.prayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.ceil

class PrayerLayoutTest {

    // Pixel 4 portrait cells, in dp.
    @Test
    fun `each launcher cell size gets its own layout`() {
        assertEquals(PrayerLayout.ROW, PrayerLayout.forSize(130f, 102f))
        assertEquals(PrayerLayout.ROW_WIDE, PrayerLayout.forSize(276f, 102f))
        assertEquals(PrayerLayout.SQUARE, PrayerLayout.forSize(130f, 220f))
        assertEquals(PrayerLayout.WIDE, PrayerLayout.forSize(276f, 220f))
        assertEquals(PrayerLayout.LARGE, PrayerLayout.forSize(349f, 455f))
    }

    @Test
    fun `sizes between the cells take the nearest layout that fits`() {
        assertEquals(PrayerLayout.WIDE, PrayerLayout.forSize(349f, 220f))
        assertEquals(PrayerLayout.SQUARE, PrayerLayout.forSize(130f, 455f))
        assertEquals(PrayerLayout.WIDE, PrayerLayout.forSize(276f, 455f))
        assertEquals(PrayerLayout.ROW_WIDE, PrayerLayout.forSize(349f, 102f))
    }

    @Test
    fun `a short launcher row falls back to the one-line layouts`() {
        assertEquals(PrayerLayout.SLIM, PrayerLayout.forSize(130f, 70f))
        assertEquals(PrayerLayout.SLIM_WIDE, PrayerLayout.forSize(276f, 70f))
    }

    @Test
    fun `a size smaller than every layout gets the smallest one`() {
        assertEquals(PrayerLayout.SLIM, PrayerLayout.forSize(60f, 30f))
    }

    @Test
    fun `every layout's own size picks that layout`() {
        PrayerLayout.entries.forEach {
            assertEquals(it, PrayerLayout.forSize(it.minWidth, it.minHeight))
        }
    }

    @Test
    fun `in the shipped mode every layout holds its tallest column at its smallest height`() {
        PrayerLayout.entries.forEach {
            val needs = it.contentHeight() + 2 * it.padV
            assertTrue("$it needs $needs dp, gets ${it.minHeight}", needs <= it.minHeight)
        }
    }

    // The heights CountdownSwitch's note gives; the other layouts already fit.
    private val countdownHeights = mapOf(
        PrayerLayout.ROW to 94f, PrayerLayout.ROW_WIDE to 94f, PrayerLayout.SQUARE to 186f,
    )

    @Test
    fun `with the countdown on, the 2x1 and 2x2 sizes need the heights its switch names`() {
        PrayerLayout.entries.forEach {
            val needs = it.contentHeight(ticking = true) + 2 * it.padV
            val named = countdownHeights[it]
            if (named == null) {
                assertTrue("$it needs $needs dp, gets ${it.minHeight}", needs <= it.minHeight)
            } else {
                assertEquals("$it with the countdown", named, ceil(needs), 0f)
                assertTrue("$it already fits; drop it from the switch's note", named > it.minHeight)
            }
        }
    }

    // Pixel 4 portrait cells, a short launcher row, and the XML minResize size.
    private val cells = listOf(
        130f to 102f, 276f to 102f, 130f to 220f, 276f to 220f, 349f to 455f,
        130f to 70f, 276f to 70f, 110f to 40f,
    )

    @Test
    fun `the layout each real cell gets fits its height`() {
        cells.forEach { (width, height) ->
            val layout = PrayerLayout.forSize(width, height)
            val needs = layout.contentHeight() + 2 * layout.padV
            assertTrue("$width x $height gets $layout, needs $needs dp", needs <= height)
        }
    }
}
