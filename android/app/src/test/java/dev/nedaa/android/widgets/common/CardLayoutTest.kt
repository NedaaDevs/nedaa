package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Test

// Sizes are the Pixel launcher's cells in dp.
class CardLayoutTest {

    @Test
    fun `each cell size gets its layout`() {
        assertEquals(CardLayout.SLIM, CardLayout.forSize(130f, 50f))
        assertEquals(CardLayout.ROW, CardLayout.forSize(130f, 102f))
        assertEquals(CardLayout.ROW, CardLayout.forSize(276f, 102f))
        assertEquals(CardLayout.TALL, CardLayout.forSize(130f, 220f))
        assertEquals(CardLayout.TALL, CardLayout.forSize(276f, 220f))
    }

    @Test
    fun `a size below every layout gets the smallest`() {
        assertEquals(CardLayout.SLIM, CardLayout.forSize(60f, 30f))
    }
}
