package dev.nedaa.android.widgets.common

import android.os.Build
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// Settings > Widgets can draw every widget in the phone's dynamic colours instead of the sky.
class PhoneColoursTest {

    private val module =
        File("../../modules/expo-widgets/android/src/main/java/expo/modules/widgets/ExpoWidgetsModule.kt").readText()

    @Test
    fun `chosen on Android 12 or later, widgets take the phone's colours`() {
        assertTrue(WidgetLook.phoneColours(Build.VERSION_CODES.S, chosen = true))
        assertTrue(WidgetLook.phoneColours(Build.VERSION_CODES.TIRAMISU, chosen = true))
    }

    @Test
    fun `not chosen, or before Android 12, widgets keep the sky`() {
        assertFalse(WidgetLook.phoneColours(Build.VERSION_CODES.TIRAMISU, chosen = false))
        assertFalse(WidgetLook.phoneColours(Build.VERSION_CODES.R, chosen = true))
    }

    @Test
    fun `the app's widget module writes the key the widgets read`() {
        val written = Regex("""KEY_PHONE_COLOURS = "(\w+)"""").find(module)?.groupValues?.get(1)
        assertEquals(WidgetLook.KEY_PHONE_COLOURS, written)
    }

    @Test
    fun `the module offers the choice from the same Android version`() {
        val supported = module.substringAfter("Function(\"isPhoneColoursSupported\")").substringBefore("}")
        assertTrue(supported.contains("Build.VERSION.SDK_INT >= Build.VERSION_CODES.S"))
    }

    @Test
    fun `turning the switch redraws every widget`() {
        val setter = module.substringAfter("AsyncFunction(\"setPhoneColoursEnabled\")").substringBefore("return@AsyncFunction")
        assertTrue(setter.contains("redrawAll(ctx)"))
    }

    @Test
    fun `every widget kind draws inside the theme that carries the look`() {
        val drawers = File("src/main/java/dev/nedaa/android/widgets").walk()
            .filter { it.isFile && it.extension == "kt" && it.readText().contains("provideContent {") }
            .toList()
        assertTrue(drawers.isNotEmpty())
        drawers.forEach { assertTrue("${it.name} draws outside NedaaWidgetTheme", it.readText().contains("NedaaWidgetTheme {")) }
    }
}
