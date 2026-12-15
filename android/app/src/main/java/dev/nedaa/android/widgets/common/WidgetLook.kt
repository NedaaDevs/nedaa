package dev.nedaa.android.widgets.common

import android.content.Context
import android.os.Build
import androidx.compose.runtime.staticCompositionLocalOf

/** How widgets are coloured: the V3 sky, or the phone's own dynamic colours. */
internal object WidgetLook {
    /** The Settings > Widgets choice to use the phone's colours; missing means the sky. */
    const val KEY_PHONE_COLOURS = "widgetPhoneColours"

    /** Dynamic colours exist from Android 12, so older phones keep the sky whatever was chosen. */
    fun phoneColours(sdk: Int, chosen: Boolean): Boolean = chosen && sdk >= Build.VERSION_CODES.S

    fun phoneColours(context: Context): Boolean = phoneColours(
        Build.VERSION.SDK_INT,
        context.getSharedPreferences(WidgetHeartbeat.PREFS, Context.MODE_PRIVATE)
            .getBoolean(KEY_PHONE_COLOURS, false),
    )
}

// True when the widget draws in the phone's colours instead of the sky.
internal val LocalPhoneColours = staticCompositionLocalOf { false }
