package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.common.WidgetPlacement.Family
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

// Gradle runs unit tests from the app module; paths are relative to it.
class WidgetSystemReceiverTest {

    private val androidNs = "http://schemas.android.com/apk/res/android"

    /** The actions the manifest routes to the receiver. */
    private val declaredActions: Set<String> by lazy {
        val manifest = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
            .newDocumentBuilder().parse(File("src/main/AndroidManifest.xml")).documentElement
        val receivers = manifest.getElementsByTagName("receiver")
        val receiver = (0 until receivers.length).map { receivers.item(it) as Element }
            .single { it.getAttributeNS(androidNs, "name") == ".widgets.common.WidgetSystemReceiver" }
        val actions = receiver.getElementsByTagName("action")
        (0 until actions.length).map { (actions.item(it) as Element).getAttributeNS(androidNs, "name") }.toSet()
    }

    @Test
    fun `the manifest routes every action, an app update included`() {
        assertEquals(WidgetSystemReceiver.ACTIONS, declaredActions)
        assertTrue("android.intent.action.MY_PACKAGE_REPLACED" in declaredActions)
    }

    @Test
    fun `every placed family is re-chained`() {
        assertEquals(Family.entries.toSet(), WidgetSystemReceiver.armed(Family.entries, shadeCard = false))
    }

    @Test
    fun `nothing is chained when nothing is placed`() {
        assertEquals(emptySet<Family>(), WidgetSystemReceiver.armed(emptyList(), shadeCard = false))
    }

    @Test
    fun `the shade card keeps the prayer chain without a widget`() {
        assertEquals(setOf(Family.PRAYER, Family.QADA), WidgetSystemReceiver.armed(listOf(Family.QADA), shadeCard = true))
    }
}
