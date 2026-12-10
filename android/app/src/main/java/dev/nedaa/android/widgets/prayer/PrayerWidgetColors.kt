package dev.nedaa.android.widgets.prayer

import androidx.compose.ui.graphics.Color
import androidx.glance.color.ColorProvider

/** V3 sky tokens, light and night; Glance swaps them with the system theme. */
internal object SkyColors {
    val fg = ColorProvider(day = Color(0xFF081D36), night = Color(0xFFDCEAF2))
    val mutedSky = ColorProvider(day = Color(0xFF18364A), night = Color(0xFF96ABBD))
    val muted = ColorProvider(day = Color(0xFF3B596E), night = Color(0xFF93A7BA))
    val accent = ColorProvider(day = Color(0xFF005372), night = Color(0xFFDBBB56))
    val accentText = ColorProvider(day = Color(0xFF00354B), night = Color(0xFFDBBB56))

    // Past prayers draw at 62% opacity.
    val pastFg = ColorProvider(day = Color(0x9E081D36), night = Color(0x9EDCEAF2))
    val pastMutedSky = ColorProvider(day = Color(0x9E18364A), night = Color(0x9E96ABBD))
    val pastMuted = ColorProvider(day = Color(0x9E3B596E), night = Color(0x9E93A7BA))
}
