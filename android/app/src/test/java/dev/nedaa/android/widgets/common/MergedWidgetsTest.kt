package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.athkar.AthkarReceiver
import dev.nedaa.android.widgets.common.ManifestWidgets.attr
import dev.nedaa.android.widgets.common.ManifestWidgets.declared
import dev.nedaa.android.widgets.common.ManifestWidgets.dp
import dev.nedaa.android.widgets.common.ManifestWidgets.hiddenFromPicker
import dev.nedaa.android.widgets.hijri.HijriDateReceiver
import dev.nedaa.android.widgets.qada.QadaReceiver
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// Athkar, Qada and Hijri each offer one entry; the 2.x entries stay bound to it.
class MergedWidgetsTest {

    private val entries = mapOf(
        WidgetPlacement.Family.ATHKAR to AthkarReceiver::class.java,
        WidgetPlacement.Family.QADA to QadaReceiver::class.java,
        WidgetPlacement.Family.HIJRI_DATE to HijriDateReceiver::class.java,
    )

    @Test
    fun `every receiver of a merged family draws its one widget`() {
        entries.forEach { (family, entry) ->
            assertEquals(family.name, 2, family.receivers.size)
            family.receivers.forEach { name ->
                assertTrue("$name is not declared", declared.containsKey(name))
                val type = Class.forName(name, false, javaClass.classLoader)
                assertTrue("$name does not draw ${entry.simpleName}", entry.isAssignableFrom(type))
            }
        }
    }

    @Test
    fun `the picker offers each merged widget once`() {
        entries.forEach { (family, entry) ->
            val shown = family.receivers.filterNot { declared.getValue(it).hiddenFromPicker() }
            assertEquals(family.name, listOf(entry.name), shown)
        }
    }

    @Test
    fun `every merged widget resizes down to one row and starts at 2x1`() {
        entries.keys.flatMap { it.receivers }.forEach { name ->
            val info = declared.getValue(name)
            assertEquals(name, setOf("horizontal", "vertical"), info.attr("resizeMode").split("|").toSet())
            assertTrue(name, info.dp("minResizeWidth") <= 130f && info.dp("minResizeHeight") <= 50f)
            assertTrue(name, info.dp("maxResizeWidth") >= 276f && info.dp("maxResizeHeight") >= 220f)
            assertEquals(name, "2", info.attr("targetCellWidth"))
            assertEquals(name, "1", info.attr("targetCellHeight"))
        }
    }
}
