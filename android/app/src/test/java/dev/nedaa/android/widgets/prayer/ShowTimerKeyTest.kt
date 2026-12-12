package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.WidgetPlacement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// The app's widget module writes Show Timer and redraws the prayer widgets by name; the widget reads it.
class ShowTimerKeyTest {

    private val module =
        File("../../modules/expo-widgets/android/src/main/java/expo/modules/widgets/ExpoWidgetsModule.kt").readText()

    @Test
    fun `the module writes the key the widget reads`() {
        val written = Regex("""KEY_SHOW_TIMER = "(\w+)"""").find(module)?.groupValues?.get(1)
        assertEquals(CountdownSwitch.KEY_SHOW_TIMER, written)
    }

    @Test
    fun `the module names every prayer receiver it redraws when the setting changes`() {
        WidgetPlacement.Family.PRAYER.receivers.forEach { name ->
            assertTrue("$name is missing from ExpoWidgetsModule", module.contains("\"$name\""))
        }
    }
}
