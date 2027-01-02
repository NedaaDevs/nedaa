package dev.nedaa.android.widgets.prayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// The tall prayer widget at the spans that get it, on both grids.
class TallLayoutTest {
    private val tall = PrayerLayout.entries.filter { it.tallBlocks.isNotEmpty() }
    private val spans = WidgetSpans.all.filter { it.layout in tall }

    @Test
    fun `every tall column draws its blocks with a gap between each two`() {
        tall.forEach {
            assertEquals("$it", it.tallBlocks, it.tallColumn().filterNotNull())
            assertTrue("$it", it.tallColumn().zipWithNext().none { (a, b) -> a == null && b == null })
            assertTrue("$it", it.tallColumn().first() != null && it.tallColumn().last() != null)
        }
    }

    @Test
    fun `every tall column fits the children Glance draws`() {
        tall.forEach {
            assertTrue("$it draws ${it.tallColumn().size}", it.tallColumn().size <= PrayerLayout.MAX_CHILDREN)
        }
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
    fun `every span from 330 dp tall draws the arc, the count, the five rows and the city`() {
        spans.filter { it.height >= 330f }.forEach {
            val blocks = PrayerLayout.forSize(it.width, it.height).tallBlocks
            assertEquals(it.name, listOf(TallBlock.ARC, TallBlock.COUNT, TallBlock.ROWS, TallBlock.CITY), blocks.drop(1))
        }
    }

    @Test
    fun `the arc keeps its shape inside the narrowest width its layout gets`() {
        tall.filter { TallBlock.ARC in it.tallBlocks }.forEach {
            val width = it.arcBowl().widthDp
            assertTrue("$it arc is $width dp wide", width <= it.minWidth - 2 * PrayerLayout.SIDE_PAD)
            assertTrue("$it arc is ${it.arcDp()} dp tall", it.arcDp() >= 40f)
        }
    }

    @Test
    fun `the 4-column arc is wider than the dense grid's`() {
        assertTrue(PrayerLayout.forSize(266f, 464f).arcDp() > PrayerLayout.forSize(203f, 464f).arcDp())
    }

    // Empty dp in each gap at [height], the count ticking.
    private fun gap(layout: PrayerLayout, height: Float): Float {
        val used = layout.tallBlocks.fold(0f) { sum, it -> sum + layout.blockHeight(it) }
        return (height - 2 * layout.padV - used) / (layout.tallBlocks.size - 1)
    }

    @Test
    fun `no gap at a tall span is empty past 24 dp or negative`() {
        spans.forEach {
            val g = gap(PrayerLayout.forSize(it.width, it.height), it.height)
            assertTrue("${it.name} gaps $g dp", g in 0f..24f)
        }
    }
}
