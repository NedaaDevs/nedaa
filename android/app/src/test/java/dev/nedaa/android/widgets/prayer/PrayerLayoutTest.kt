package dev.nedaa.android.widgets.prayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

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
        assertEquals(PrayerLayout.TALL_LEAF_WIDE, PrayerLayout.forSize(276f, 455f))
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

    @Test
    fun `with the count ticking every layout still holds its tallest column`() {
        PrayerLayout.entries.forEach {
            val needs = it.contentHeight(counting = true) + 2 * it.padV
            assertTrue("$it needs $needs dp, gets ${it.minHeight}", needs <= it.minHeight)
        }
    }

    @Test
    fun `the ticking envelope holds the time column a ticking widget draws between counts`() {
        PrayerLayout.entries.forEach {
            assertTrue("$it", it.contentHeight(counting = true) >= it.contentHeight())
        }
    }

    @Test
    fun `the one-line and 1-row layouts show the time, the taller ones the count`() {
        val counting = PrayerLayout.entries.filter { it.holdsCountdown }
        val tall = listOf(PrayerLayout.TALL, PrayerLayout.TALL_ARC, PrayerLayout.TALL_LEAF, PrayerLayout.TALL_LEAF_WIDE)
        assertEquals(listOf(PrayerLayout.SQUARE, PrayerLayout.WIDE) + tall + PrayerLayout.LARGE, counting)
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

    // Portrait spans in dp on a 5-column grid (Pixel 4): the measured cells,
    // with 3 columns and 3 rows stepped from them (73 dp a column, 118 a row).
    private val fiveColumns = listOf(
        Triple("3x2", 203f to 220f, PrayerLayout.SQUARE),
        Triple("4x2", 276f to 220f, PrayerLayout.WIDE),
        Triple("3x3", 203f to 338f, PrayerLayout.TALL_ARC),
        Triple("4x3", 276f to 338f, PrayerLayout.TALL_ARC),
        Triple("3x4", 203f to 455f, PrayerLayout.TALL_LEAF),
        Triple("4x4", 276f to 455f, PrayerLayout.TALL_LEAF_WIDE),
        Triple("5x4", 349f to 455f, PrayerLayout.LARGE),
    )

    // Portrait spans in dp on a 4-column grid: 3 columns measure 266 dp and
    // 5 rows 464 dp; the other heights are stepped evenly from that.
    private val fourColumns = listOf(
        Triple("3x2", 266f to 186f, PrayerLayout.WIDE),
        Triple("3x3", 266f to 278f, PrayerLayout.TALL),
        Triple("3x4", 266f to 371f, PrayerLayout.TALL_ARC),
        Triple("3x5", 266f to 464f, PrayerLayout.TALL_LEAF_WIDE),
    )

    private val grids = mapOf("5-column" to fiveColumns, "4-column" to fourColumns)

    @Test
    fun `each span of both phone grids gets its layout`() {
        grids.forEach { (grid, spans) ->
            spans.forEach { (span, size, layout) ->
                assertEquals("$grid $span", layout, PrayerLayout.forSize(size.first, size.second))
            }
        }
    }

    @Test
    fun `the layout each span gets fits its height`() {
        grids.forEach { (grid, spans) ->
            spans.forEach { (span, size, _) ->
                val layout = PrayerLayout.forSize(size.first, size.second)
                val needs = layout.contentHeight(counting = true) + 2 * layout.padV
                assertTrue("$grid $span gets $layout, needs $needs dp", needs <= size.second)
            }
        }
    }
}
