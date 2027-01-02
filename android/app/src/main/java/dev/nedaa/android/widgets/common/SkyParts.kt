package dev.nedaa.android.widgets.common

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.TypedValue
import android.widget.RemoteViews
import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.nedaa.android.R
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.color.ColorProviders
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.wrapContentSize
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider as GlanceColor

/** The alpha byte of past items, 62%: the sky's past inks and the shade's past cells use it. */
internal const val PAST_ALPHA = 0x9E

/** True for a part that draws another place by its own night, whatever the phone's theme. */
internal val LocalDarkSky = staticCompositionLocalOf { false }

/** One ink of the sky: Glance swaps its colours with the system theme; [dark] stays the night's. */
private class Ink(day: Color, night: Color) {
    val themed: GlanceColor = ColorProvider(day = day, night = night)
    val dark: GlanceColor = GlanceColor(night)
}

/** V3 sky tokens, light and night. */
private object Sky {
    val fg = Ink(day = Color(0xFF081D36), night = Color(0xFFDCEAF2))
    val mutedSky = Ink(day = Color(0xFF18364A), night = Color(0xFF96ABBD))
    val muted = Ink(day = Color(0xFF3B596E), night = Color(0xFF93A7BA))
    val accent = Ink(day = Color(0xFF005372), night = Color(0xFF9CCBE6))
    val accentText = Ink(day = Color(0xFF00354B), night = Color(0xFF9CCBE6))
    val track = Ink(day = Color(0x2E081D36), night = Color(0x2EDCEAF2))

    // Past items carry PAST_ALPHA.
    val pastFg = Ink(day = Color(0x9E081D36), night = Color(0x9EDCEAF2))
    val pastMutedSky = Ink(day = Color(0x9E18364A), night = Color(0x9E96ABBD))
    val pastMuted = Ink(day = Color(0x9E3B596E), night = Color(0x9E93A7BA))
}

/**
 * The widget inks: the sky's, or the phone's dynamic roles when [LocalPhoneColours] is on.
 * Past times and glyphs take a quieter role there, since dynamic colours carry no alpha.
 */
internal object SkyColors {
    val fg: GlanceColor @Composable get() = ink(Sky.fg) { onSurface }
    val mutedSky: GlanceColor @Composable get() = ink(Sky.mutedSky) { onSurfaceVariant }
    val muted: GlanceColor @Composable get() = ink(Sky.muted) { onSurfaceVariant }
    val accent: GlanceColor @Composable get() = ink(Sky.accent) { primary }
    val accentText: GlanceColor @Composable get() = ink(Sky.accentText) { primary }

    /** Text on a lit row or column, which sits on [litFill] in the phone's colours. */
    val litText: GlanceColor @Composable get() = ink(Sky.accentText) { onPrimaryContainer }

    val track: GlanceColor @Composable get() = ink(Sky.track) { secondaryContainer }
    val pastFg: GlanceColor @Composable get() = ink(Sky.pastFg) { onSurfaceVariant }
    val pastMutedSky: GlanceColor @Composable get() = ink(Sky.pastMutedSky) { onSurfaceVariant }
    val pastMuted: GlanceColor @Composable get() = ink(Sky.pastMuted) { outline }

    /** The fill under a lit row or column in the phone's colours. */
    val litFill: GlanceColor @Composable get() = GlanceTheme.colors.primaryContainer

    /** The fill under an unlit column in the phone's colours. */
    val fill: GlanceColor @Composable get() = GlanceTheme.colors.surfaceVariant

    @Composable
    private inline fun ink(sky: Ink, phone: ColorProviders.() -> GlanceColor): GlanceColor = when {
        LocalPhoneColours.current -> GlanceTheme.colors.phone()
        LocalDarkSky.current -> sky.dark
        else -> sky.themed
    }
}

/** Opaque, as a tint keeps the light shape's own alpha; each lands on drawable-night's fill. */
private val DARK_LIT = GlanceColor(Color(0xFF1C344A))
private val DARK_COLUMN = GlanceColor(Color(0xFF273954))

/** A shape drawable as a background; in the phone's colours it is tinted [phone]. */
@Composable
internal fun GlanceModifier.skyFill(@DrawableRes shape: Int, phone: GlanceColor): GlanceModifier {
    val tint = when {
        LocalPhoneColours.current -> phone
        !LocalDarkSky.current -> return background(ImageProvider(shape))
        shape == R.drawable.widget_col -> DARK_COLUMN
        else -> DARK_LIT
    }
    return background(ImageProvider(shape), colorFilter = ColorFilter.tint(tint))
}

internal fun skyStyle(color: GlanceColor, size: TextUnit, weight: FontWeight = FontWeight.Medium) =
    TextStyle(color = color, fontSize = size, fontWeight = weight)

/** Opens a deep link of the app, or the app itself when [link] is null. */
// Each link writes its path out after APP_SCHEME, so the route-contract test can check it.
internal fun openAppIntent(context: android.content.Context, link: String?): Intent? =
    if (link == null) {
        context.packageManager.getLaunchIntentForPackage(context.packageName)
    } else {
        Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(context.packageName)
    }

/** The card every V3 widget sits on: the phase sky or the phone's surface, system corners, one tap target. */
@Composable
internal fun SkyRoot(
    @DrawableRes background: Int,
    description: String,
    link: String?,
    padV: Dp = 14.dp,
    padH: Dp = 14.dp,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    var root = if (LocalPhoneColours.current) {
        GlanceModifier.fillMaxSize().background(GlanceTheme.colors.widgetBackground)
    } else {
        GlanceModifier.fillMaxSize().background(ImageProvider(background))
    }
    root = root
        .appWidgetBackground()
        .semantics { contentDescription = description }
    openAppIntent(context, link)?.let { root = root.clickable(actionStartActivity(it)) }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        root = root.cornerRadius(android.R.dimen.system_app_widget_background_radius)
    }
    Box(modifier = root.padding(horizontal = padH, vertical = padV)) { content() }
}

@Composable
internal fun SkyGlyph(@DrawableRes glyph: Int, color: GlanceColor, size: Dp = 18.dp) {
    Image(
        provider = ImageProvider(glyph),
        contentDescription = null,
        modifier = GlanceModifier.size(size),
        colorFilter = ColorFilter.tint(color),
    )
}

/** A 5dp progress track in the accent colour. */
@Composable
internal fun SkyBar(fraction: Float) {
    LinearProgressIndicator(
        progress = fraction.coerceIn(0f, 1f),
        modifier = GlanceModifier.fillMaxWidth().height(5.dp),
        color = SkyColors.accent,
        backgroundColor = SkyColors.track,
    )
}

/** One quiet line at the bottom of a widget. */
@Composable
internal fun SkyFoot(text: String, color: GlanceColor = SkyColors.mutedSky) {
    Text(text, style = skyStyle(color, 12.sp), maxLines = 1)
}

/** An occasion and its countdown; [lit] marks the nearest. */
@Composable
internal fun OccasionRow(
    occasion: Occasion,
    lit: Boolean = false,
    vertical: Dp = 4.dp,
    horizontal: Dp = 0.dp,
) {
    val context = LocalContext.current
    val until = Occasions.until(context, LocalWidgetConfig.current, occasion.days)
    SkyRow(occasion.name, until, lit = lit, vertical = vertical, horizontal = horizontal)
}

/** A name on the start side and its value on the end; lit when next, dimmed when past. */
@Composable
internal fun SkyRow(
    name: String,
    value: String,
    lit: Boolean = false,
    past: Boolean = false,
    vertical: Dp = 4.dp,
    horizontal: Dp = 0.dp,
) {
    var box = GlanceModifier.fillMaxWidth()
    if (lit) box = box.skyFill(R.drawable.widget_row_lit, SkyColors.litFill)
    val nameColor = when {
        lit -> SkyColors.litText
        past -> SkyColors.pastMutedSky
        else -> SkyColors.mutedSky
    }
    val valueColor = when {
        lit -> SkyColors.litText
        past -> SkyColors.pastFg
        else -> SkyColors.fg
    }
    ReadingRow(
        modifier = box.padding(horizontal = horizontal, vertical = vertical),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        cell { Text(name, style = skyStyle(nameColor, 13.5.sp, if (lit) FontWeight.Medium else FontWeight.Normal), maxLines = 1) }
        cell { Spacer(GlanceModifier.defaultWeight()) }
        cell { Text(value, style = skyStyle(valueColor, 13.5.sp), maxLines = 1) }
    }
}

/** A Chronometer that counts down to [target], or up from it. */
@Composable
internal fun SkyTicker(target: Long, now: Long, countDown: Boolean, size: TextUnit) {
    val context = LocalContext.current
    val views = RemoteViews(context.packageName, R.layout.widget_hero_chronometer).apply {
        setChronometer(R.id.hero_chronometer, SystemClock.elapsedRealtime() + (target - now), null, true)
        setChronometerCountDown(R.id.hero_chronometer, countDown)
        setTextViewTextSize(R.id.hero_chronometer, TypedValue.COMPLEX_UNIT_SP, size.value)
        setTextColor(R.id.hero_chronometer, SkyColors.accentText.getColor(context).toArgb())
    }
    // Unsized, the frame fills its column on API 33+ and hides the rows below.
    AndroidRemoteViews(views, GlanceModifier.wrapContentSize())
}
