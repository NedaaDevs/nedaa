package dev.nedaa.android.widgets.prayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PrayerLayoutTest {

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

    @Test
    fun `each span gets its layout`() {
        WidgetSpans.all.forEach {
            assertEquals("${it.name} ${it.width}x${it.height}", it.layout, PrayerLayout.forSize(it.width, it.height))
        }
    }

    @Test
    fun `the layout each span gets fits its height`() {
        WidgetSpans.all.forEach {
            val layout = PrayerLayout.forSize(it.width, it.height)
            val needs = layout.contentHeight(counting = true) + 2 * layout.padV
            assertTrue("${it.name} gets $layout, needs $needs dp", needs <= it.height)
        }
    }

    // What a phone draws: the launcher takes the nearest of the widget's sizes
    // that fits, and the widget lays out that size.
    private fun drawn(width: Float, height: Float): PrayerLayout {
        val fits = PrayerLayout.sizes.filter { it.width.value <= width && it.height.value <= height }
        val size = fits.minByOrNull {
            val dx = width - it.width.value
            val dy = height - it.height.value
            dx * dx + dy * dy
        } ?: PrayerLayout.sizes.minBy { it.width.value * it.height.value }
        return PrayerLayout.forSize(size.width.value, size.height.value)
    }

    @Test
    fun `the launcher's choice of size draws the span's layout`() {
        WidgetSpans.all.forEach {
            assertEquals("${it.name} ${it.width}x${it.height}", it.layout, drawn(it.width, it.height))
        }
    }

    @Test
    fun `from LARGE's width and height every size draws LARGE`() {
        for (width in 300..720 step 7) {
            for (height in 380..820 step 9) {
                assertEquals("$width x $height", PrayerLayout.LARGE, drawn(width.toFloat(), height.toFloat()))
            }
        }
    }
}
