package dev.nedaa.android.widgets.qada

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QadaCopyTest {

    @Test
    fun `the one and two captions stand alone`() {
        assertFalse(QadaCopy.showsFigure("one"))
        assertFalse(QadaCopy.showsFigure("two"))
    }

    @Test
    fun `other counts show the figure above the caption`() {
        listOf("zero", "few", "many", "other").forEach { assertTrue(it, QadaCopy.showsFigure(it)) }
    }
}
