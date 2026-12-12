package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.hijri.splitHijriDay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// The tall prayer widget at the four measured sizes: 3x3 and 3x4, both grids.
class TallLayoutTest {
    private val tall = PrayerLayout.entries.filter { it.tallBlocks.isNotEmpty() }
    private val sizes = listOf(266f to 343f, 203f to 343f, 266f to 464f, 203f to 464f)

    // Glance draws at most this many children in one Column or Row.
    private fun fitsGlance(children: Int) = children <= 10

    @Test
    fun `a column of eleven does not fit Glance`() {
        assertTrue(fitsGlance(10))
        assertFalse(fitsGlance(11))
    }

    @Test
    fun `every tall column holds its blocks and the gaps between them in ten children`() {
        tall.forEach {
            val children = 2 * it.tallBlocks.size - 1
            assertTrue("$it has $children children", fitsGlance(children))
        }
        assertTrue("five rows", fitsGlance(5))
    }

    @Test
    fun `the date leaf leads from 450 dp tall, one Hijri line below it`() {
        listOf(203f, 266f).forEach { width ->
            assertEquals(TallBlock.HIJRI, PrayerLayout.forSize(width, 343f).tallBlocks.first())
            assertEquals(TallBlock.HIJRI, PrayerLayout.forSize(width, 449f).tallBlocks.first())
            assertEquals(TallBlock.LEAF, PrayerLayout.forSize(width, 450f).tallBlocks.first())
            assertEquals(TallBlock.LEAF, PrayerLayout.forSize(width, 464f).tallBlocks.first())
        }
    }

    @Test
    fun `every measured size draws the arc, the count, the five rows and the city`() {
        sizes.forEach { (w, h) ->
            val blocks = PrayerLayout.forSize(w, h).tallBlocks
            assertEquals("$w x $h", listOf(TallBlock.ARC, TallBlock.COUNT, TallBlock.ROWS, TallBlock.CITY), blocks.drop(1))
        }
    }

    @Test
    fun `the arc keeps its shape inside the narrowest width its layout gets`() {
        tall.filter { TallBlock.ARC in it.tallBlocks }.forEach {
            val width = it.arcDp / PrayerType.ARC_RATIO
            assertTrue("$it arc is $width dp wide", width <= it.minWidth - 2 * PrayerLayout.SIDE_PAD)
            assertTrue("$it arc is ${it.arcDp} dp tall", it.arcDp >= 40f)
        }
    }

    @Test
    fun `the 4-column arc is wider than the dense grid's`() {
        assertTrue(PrayerLayout.forSize(266f, 464f).arcDp > PrayerLayout.forSize(203f, 464f).arcDp)
    }

    @Test
    fun `no gap at a measured size is empty past 24 dp or negative`() {
        sizes.forEach { (w, h) ->
            val gap = PrayerLayout.forSize(w, h).tallGap(h)
            assertTrue("$w x $h gaps $gap dp", gap in 0f..24f)
        }
    }

    @Test
    fun `the leaf splits the day from the month and year`() {
        assertEquals("2" to "Rajab 1448", splitHijriDay("2 Rajab 1448"))
        assertEquals("٢" to "رجب ١٤٤٨", splitHijriDay("٢ رجب ١٤٤٨"))
        assertNull(splitHijriDay("Rajab 1448"))
        assertNull(splitHijriDay("1448"))
    }
}
