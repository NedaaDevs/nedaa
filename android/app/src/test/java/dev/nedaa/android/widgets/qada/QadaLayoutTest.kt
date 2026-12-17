package dev.nedaa.android.widgets.qada

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class QadaLayoutTest {
    private val controls = QadaLayout.entries.filter { it.control }

    // The phone's Largest text size.
    private val largest = 1.3f

    // Each language folder's control labels, read from the app module's resources.
    private val labels: Map<String, QadaLabels> by lazy {
        val keys = setOf("widget_qada_record", "widget_qada_undo")
        File("src/main/res").listFiles().orEmpty()
            .mapNotNull { dir -> File(dir, "widget_strings.xml").takeIf { it.exists() }?.let { dir.name to it } }
            .associate { (folder, file) ->
                val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file).documentElement
                val strings = (0 until root.childNodes.length).mapNotNull { root.childNodes.item(it) as? Element }
                    .filter { it.tagName == "string" && it.getAttribute("name") in keys }
                folder to strings.associate { it.getAttribute("name") to it.textContent }
            }
            .filterValues { it.size == keys.size }
            .mapValues { (_, s) -> QadaLabels(s.getValue("widget_qada_record"), s.getValue("widget_qada_undo")) }
    }

    @Test
    fun `labels exist for en, ar, ms and ur`() {
        assertTrue(labels.keys.toString(), labels.keys.containsAll(listOf("values", "values-ar", "values-ms", "values-ur")))
    }

    @Test
    fun `the tall control's floor is the narrowest width its content needs at default text`() {
        val needed = labels.values.maxOf { QadaLayout.floorWidth(QadaLayout.TALL_CONTROL, 1f, it) }
        assertEquals(needed, QadaLayout.TALL_CONTROL.minWidth)
        assertTrue("floor $needed", needed <= 170f)
    }

    @Test
    fun `at default text every control layout fits its floor in every language`() {
        labels.forEach { (folder, strings) ->
            controls.forEach { assertTrue("$folder ${it.name}", it.fits(1f, strings)) }
        }
    }

    @Test
    fun `at default text the record shows from the floor and not one dp under it`() {
        val floor = QadaLayout.TALL_CONTROL.minWidth
        labels.forEach { (folder, strings) ->
            assertEquals(folder, QadaLayout.TALL_CONTROL, QadaLayout.forSize(floor, 180f, 1f, strings))
            assertEquals(folder, QadaLayout.TALL, QadaLayout.forSize(floor - 1f, 180f, 1f, strings))
        }
    }

    @Test
    fun `a stock 2x2 of about 172dp shows the record at default text`() {
        labels.forEach { (folder, strings) ->
            assertEquals(folder, QadaLayout.TALL_CONTROL, QadaLayout.forSize(172f, 236f, 1f, strings))
        }
    }

    @Test
    fun `at Largest text a 2x2 draws without the control`() {
        labels.forEach { (folder, strings) ->
            assertTrue(folder, !QadaLayout.TALL_CONTROL.fits(largest, strings))
            assertEquals(folder, QadaLayout.TALL, QadaLayout.forSize(172f, 236f, largest, strings))
        }
    }

    @Test
    fun `at Largest text the wide layouts keep their control`() {
        labels.forEach { (folder, strings) ->
            assertEquals(folder, QadaLayout.TALL_WIDE, QadaLayout.forSize(300f, 300f, largest, strings))
            assertEquals(folder, QadaLayout.ROW_CONTROL, QadaLayout.forSize(260f, 100f, largest, strings))
        }
    }

    @Test
    fun `text past the floors drops every control`() {
        labels.forEach { (folder, strings) ->
            assertEquals(folder, QadaLayout.TALL, QadaLayout.forSize(300f, 300f, 2f, strings))
            assertEquals(folder, QadaLayout.ROW, QadaLayout.forSize(260f, 100f, 2f, strings))
        }
    }

    @Test
    fun `smaller sizes draw no control`() {
        assertEquals(setOf(QadaLayout.ROW_CONTROL, QadaLayout.TALL_CONTROL, QadaLayout.TALL_WIDE), controls.toSet())
        QadaLayout.entries.filter { !it.control }.forEach { layout ->
            val wide = controls.filter { it.tall == layout.tall }.minOf { it.minWidth }
            assertTrue(layout.name, layout.minWidth < wide)
        }
    }

    @Test
    fun `each launcher size picks its layout`() {
        assertEquals(QadaLayout.SLIM, QadaLayout.forSize(110f, 40f))
        assertEquals(QadaLayout.ROW, QadaLayout.forSize(240f, 100f))
        assertEquals(QadaLayout.ROW_CONTROL, QadaLayout.forSize(260f, 100f))
        assertEquals(QadaLayout.TALL, QadaLayout.forSize(150f, 180f))
        assertEquals(QadaLayout.TALL_CONTROL, QadaLayout.forSize(190f, 180f))
        assertEquals(QadaLayout.TALL_WIDE, QadaLayout.forSize(300f, 300f))
    }

    @Test
    fun `a widget placed at an earlier version's sizes picks its layout`() {
        assertEquals(QadaLayout.ROW, QadaLayout.forSize(110f, 110f))
        assertEquals(QadaLayout.ROW_CONTROL, QadaLayout.forSize(250f, 110f))
        assertEquals(QadaLayout.TALL, QadaLayout.forSize(157f, 180f))
        assertEquals(QadaLayout.TALL_CONTROL, QadaLayout.forSize(158f, 180f))
    }

    @Test
    fun `every layout is reachable inside the resize range`() {
        QadaLayout.entries.forEach { assertTrue(it.name, it.minWidth <= 300f && it.minHeight <= 300f) }
    }
}
