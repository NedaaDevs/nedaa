package dev.nedaa.android.widgets.prayer

import android.content.Context
import android.text.format.DateFormat
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.LocalDarkSky
import dev.nedaa.android.widgets.common.LocalWidgetConfig
import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.OccasionRow
import dev.nedaa.android.widgets.common.SkyColors
import dev.nedaa.android.widgets.common.skyFill
import dev.nedaa.android.widgets.common.SkyFoot
import dev.nedaa.android.widgets.common.SkyGlyph
import dev.nedaa.android.widgets.common.SkyRoot
import dev.nedaa.android.widgets.common.SkyTicker
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.skyStyle
import dev.nedaa.android.widgets.common.ReadingColumn
import dev.nedaa.android.widgets.common.ReadingRow
import dev.nedaa.android.widgets.common.reading
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.hijri.splitHijriDay
import java.text.SimpleDateFormat
import java.util.TimeZone

/** Everything one render of the prayer widget draws. */
internal data class PrayerWidgetData(
    val rows: PrayerRows?,
    val phase: SkyPhase,
    val hijri: String,
    val city: String?,
    /** The coming occasions: name and whole days until it. */
    val occasions: List<Occasion>,
    /** The instant drawn; ahead of [clock] when a count's end redraws early. */
    val now: Long,
    /** The next Imsak in Ramadan, or null outside it. */
    val imsak: PrayerData? = null,
    /** Whether the launcher can draw the ticking count in the widget's digits. */
    val ticking: Boolean = false,
    /** The wall clock the count is set against. */
    val clock: Long = now,
    /** Today's weekday and Gregorian date, for the date leaf. */
    val weekday: String = "",
    val gregorian: String = "",
    /** Whether the arrows to the other places show. */
    val arrows: Boolean = false,
    /** The user's own clock while another place is on show, else null. */
    val yours: YourClock? = null,
)

/** Prayer times as the widget prints them: the clock and its AM/PM apart. */
internal class WidgetClock(context: Context, private val config: WidgetConfig) {
    private val is24Hour = DateFormat.is24HourFormat(context)
    private val clock = SimpleDateFormat(if (is24Hour) "HH:mm" else "h:mm", config.locale)
        .apply { timeZone = config.timezone }
    private val marker = if (is24Hour) null else SimpleDateFormat("a", config.locale)
        .apply { timeZone = config.timezone }

    fun clock(prayer: PrayerData): String = config.localizeNumber(clock.format(prayer.time))
    fun marker(prayer: PrayerData): String? = marker?.format(prayer.time)
    fun full(prayer: PrayerData): String = listOfNotNull(clock(prayer), marker(prayer)).joinToString(" ")
    fun digits(text: String): String = config.localizeNumber(text)
}

/** Another place's times by this phone's clock, in [context]'s language. */
internal class YourClock(
    private val context: Context,
    private val there: WidgetConfig,
    private val phone: TimeZone = TimeZone.getDefault(),
) {
    private val clock = WidgetClock(context, there.copy(timezone = phone))

    /** "11:19 AM your time"; null when both keep the same time. */
    fun line(prayer: PrayerData): String? =
        if (sameTime(prayer.time.time, there.timezone, phone)) null
        else context.getString(R.string.widget_your_time, clock.full(prayer))

    companion object {
        internal fun sameTime(at: Long, there: TimeZone, phone: TimeZone): Boolean =
            phone.getOffset(at) == there.getOffset(at)
    }
}

/** "Asr at 2:54 PM", in [context]'s language. */
internal fun prayerAt(prayer: PrayerData, clock: WidgetClock, context: Context): String =
    context.getString(R.string.widget_prayer_at, getPrayerDisplayName(prayer.name, context), clock.full(prayer))

/** "Maghrib 5:12 PM · Isha 6:42 PM": the prayers after the figure's, on one line. */
internal fun followerLine(followers: List<PrayerData>, clock: WidgetClock, context: Context): String =
    followers.joinToString(" · ") { "${getPrayerDisplayName(it.name, context)} ${clock.full(it)}" }

private val FIVE = listOf(PrayerData.FAJR, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA)
private const val DASHES = "–:––"

internal fun glyphFor(name: String): Int = when (name) {
    PrayerData.FAJR -> R.drawable.widget_glyph_fajr
    PrayerData.ASR -> R.drawable.widget_glyph_asr
    PrayerData.MAGHRIB -> R.drawable.widget_glyph_maghrib
    PrayerData.ISHA -> R.drawable.widget_glyph_isha
    else -> R.drawable.widget_glyph_dhuhr
}

private const val NO_ROW = -1

private fun style(color: ColorProvider, size: TextUnit, weight: FontWeight = FontWeight.Medium) =
    skyStyle(color, size, weight)

@Composable
internal fun PrayerWidgetContent(data: PrayerWidgetData, layout: PrayerLayout, clock: WidgetClock) {
    val context = LocalContext.current
    val rows = data.rows
    val description = if (rows == null) {
        context.getString(R.string.widget_unavailable_title)
    } else {
        // The arrows show whose times these are, so the widget says it too.
        listOfNotNull(
            data.city.takeIf { data.arrows },
            prayerAt(rows.next, clock, context),
            data.yours?.line(rows.next),
        ).joinToString(", ")
    }
    val dark = data.phase.dark.takeIf { data.yours != null }
    CompositionLocalProvider(LocalDarkSky provides (dark != null)) {
        SkyRoot(dark ?: data.phase.background, description, link = null, padV = layout.padV.dp) {
            if (rows == null) Unavailable(data, layout) else Available(data, rows, layout, clock)
        }
    }
}

@Composable
private fun Available(data: PrayerWidgetData, rows: PrayerRows, layout: PrayerLayout, clock: WidgetClock) {
    val ticking = data.ticking && layout.holdsCountdown
    val hero = PrayerHero.pick(data.now, rows.previous, rows.next, data.imsak, ticking)
    // Imsak is not a row, so no row lights while it leads.
    val lit = if (hero.isImsak) NO_ROW else rows.nextIndex
    val followers = layout.followers(rows, hero)
    val hijriCity = listOfNotNull(data.hijri, data.city).joinToString(" · ")
    when (layout) {
        PrayerLayout.SLIM, PrayerLayout.SLIM_WIDE -> ReadingRow(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            cell {
                ReadingRow(modifier = GlanceModifier.defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
                    cell { Head(hero.prayer, PrayerType.HEAD_SMALL.sp, clock = clock) }
                    cell { Spacer(GlanceModifier.defaultWeight()) }
                    cell { Figure(hero, data.clock, clock, PrayerType.FIGURE_SLIM.sp) }
                }
            }
            if (layout == PrayerLayout.SLIM_WIDE && followers.isNotEmpty()) {
                cell { Spacer(GlanceModifier.width(16.dp)) }
                cell { FollowerLine(followers, clock, GlanceModifier.defaultWeight()) }
            }
        }
        PrayerLayout.ROW, PrayerLayout.ROW_WIDE -> ReadingRow(modifier = GlanceModifier.fillMaxSize()) {
            cell {
                ReadingColumn(
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Head(hero.prayer, PrayerType.HEAD_SMALL.sp, glyph = false, clock = clock)
                    Figure(hero, data.clock, clock, PrayerType.FIGURE_ROW.sp)
                }
            }
            if (layout == PrayerLayout.ROW_WIDE && followers.isNotEmpty()) {
                cell { Spacer(GlanceModifier.width(16.dp)) }
                cell {
                    ReadingColumn(
                        modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        followers.forEach { PrayerLine(it, clock, past = false, lit = false, vertical = 2.dp, horizontal = 0.dp) }
                    }
                }
            }
        }
        PrayerLayout.SQUARE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            Head(hero.prayer, PrayerType.HEAD.sp, clock = clock)
            Figure(hero, data.clock, clock, PrayerType.FIGURE.sp)
            Spacer(GlanceModifier.defaultWeight())
            followers.forEach {
                PrayerLine(it, clock, past = false, lit = false, vertical = 3.dp, horizontal = 0.dp)
            }
            Spacer(GlanceModifier.height(6.dp))
            SkyFoot(data.city.orEmpty())
        }
        PrayerLayout.WIDE -> ReadingRow(modifier = GlanceModifier.fillMaxSize()) {
            cell {
                ReadingColumn(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                    Head(hero.prayer, PrayerType.HEAD.sp, clock = clock)
                    Figure(hero, data.clock, clock, PrayerType.FIGURE.sp, data.yours)
                    Spacer(GlanceModifier.defaultWeight())
                    if (data.arrows) PlaceFoot(data) else SkyFoot(hijriCity)
                }
            }
            cell { Spacer(GlanceModifier.width(16.dp)) }
            cell {
                ReadingColumn(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                    rows.prayers.forEachIndexed { i, prayer ->
                        if (i > 0) Spacer(GlanceModifier.height(4.dp))
                        PrayerLine(
                            prayer, clock, past = rows.isPast(i), lit = i == lit,
                            vertical = 0.dp, horizontal = 4.dp, size = PrayerType.LINE_WIDE.sp,
                            modifier = GlanceModifier.defaultWeight(),
                        )
                    }
                }
            }
        }
        PrayerLayout.TALL, PrayerLayout.TALL_ARC, PrayerLayout.TALL_LEAF, PrayerLayout.TALL_LEAF_WIDE ->
            ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
                layout.tallColumn(data.arrows).forEach { block ->
                    when (block) {
                        null -> Spacer(GlanceModifier.defaultWeight())
                        TallBlock.HIJRI -> Text(data.hijri, style = style(SkyColors.fg, PrayerType.HEAD.sp, FontWeight.Bold), maxLines = 1)
                        TallBlock.LEAF -> Leaf(data, layout)
                        // The box is the arc's height across the width: the arc fits it whole.
                        TallBlock.ARC -> Bowl(
                            rows,
                            layout.arcBowl(data.arrows),
                            GlanceModifier.height(layout.arcDp(data.arrows).dp).fillMaxWidth(),
                            ContentScale.Fit,
                        )
                        TallBlock.COUNT -> ReadingColumn(
                            modifier = GlanceModifier.fillMaxWidth(),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Head(hero.prayer, PrayerType.TALL_NAME.sp, clock = clock, color = SkyColors.accentText)
                            Figure(hero, data.clock, clock, PrayerType.TALL_FIGURE.sp, data.yours)
                        }
                        TallBlock.ROWS -> ReadingColumn(modifier = GlanceModifier.fillMaxWidth()) {
                            rows.prayers.forEachIndexed { r, prayer ->
                                PrayerLine(
                                    prayer, clock, past = rows.isPast(r), lit = r == lit,
                                    vertical = PrayerType.TALL_ROW_PAD_V.dp, horizontal = 10.dp, size = PrayerType.LINE_WIDE.sp,
                                )
                            }
                        }
                        TallBlock.CITY -> if (data.arrows) PlaceFoot(data) else SkyFoot(data.city.orEmpty())
                    }
                }
            }
        PrayerLayout.LARGE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            Head(hero.prayer, PrayerType.HEAD.sp, clock = clock)
            Figure(hero, data.clock, clock, PrayerType.FIGURE.sp, data.yours)
            Bowl(
                rows,
                LARGE_BOWL,
                GlanceModifier.defaultWeight().fillMaxWidth().padding(top = 10.dp, bottom = 6.dp),
                ContentScale.FillBounds,
            )
            Columns(rows, lit, clock)
            if (data.occasions.isNotEmpty()) Spacer(GlanceModifier.height(12.dp))
            data.occasions.forEach { OccasionRow(it) }
            Spacer(GlanceModifier.height(4.dp))
            if (data.arrows) PlaceFoot(data, before = data.hijri) else SkyFoot(hijriCity)
        }
    }
}

/** The place on show, after [before] when there is room for it, and the arrows to the others. */
@Composable
private fun PlaceFoot(data: PrayerWidgetData, before: String? = null) {
    // No city name in this language: the arrows still need to say where they start.
    val city = data.city ?: LocalContext.current.getString(R.string.widget_places_own)
    ReadingRow(
        modifier = GlanceModifier.fillMaxWidth().height(PrayerType.ARROWS_DP.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        cell {
            Text(
                listOfNotNull(before, city).joinToString(" · "),
                modifier = GlanceModifier.defaultWeight(),
                style = style(SkyColors.fg, PrayerType.FOOT.sp).reading(),
                maxLines = 2,
            )
        }
        cell { Spacer(GlanceModifier.width(6.dp)) }
        cell { PlaceArrows() }
    }
}

/** The place before and the next one, as one pill. */
@Composable
private fun PlaceArrows() {
    // Drawn for the widget's language, not the launcher's direction.
    val rtl = LocalWidgetConfig.current.rtl
    val back = if (rtl) R.drawable.widget_glyph_right else R.drawable.widget_glyph_left
    val forward = if (rtl) R.drawable.widget_glyph_left else R.drawable.widget_glyph_right
    Box(contentAlignment = Alignment.Center) {
        Box(GlanceModifier.size((2 * PrayerType.ARROW_DP).dp, 28.dp).skyFill(R.drawable.widget_col, SkyColors.fill)) {}
        ReadingRow(verticalAlignment = Alignment.CenterVertically) {
            cell { PlaceArrow(back, R.string.widget_place_previous, actionRunCallback<PreviousPlaceAction>()) }
            cell { PlaceArrow(forward, R.string.widget_place_next, actionRunCallback<NextPlaceAction>()) }
        }
    }
}

@Composable
private fun PlaceArrow(@DrawableRes glyph: Int, @StringRes label: Int, action: Action) {
    val spoken = LocalContext.current.getString(label)
    Box(
        modifier = GlanceModifier.size(PrayerType.ARROW_DP.dp, PrayerType.ARROWS_DP.dp)
            .clickable(action)
            .semantics { contentDescription = spoken },
        contentAlignment = Alignment.Center,
    ) {
        SkyGlyph(glyph, SkyColors.accentText)
    }
}

/** The Hijri day large, by its month and year, the weekday and Gregorian. */
@Composable
private fun Leaf(data: PrayerWidgetData, layout: PrayerLayout) {
    val split = splitHijriDay(data.hijri)
    // One description, so a screen reader says the date whole, not the day apart.
    val spoken = listOf(data.hijri, data.weekday, data.gregorian).filter { it.isNotBlank() }.joinToString(", ")
    ReadingRow(
        modifier = GlanceModifier.fillMaxWidth().semantics { contentDescription = spoken },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (split != null) {
            cell { Text(split.first, style = style(SkyColors.accentText, PrayerType.LEAF_DAY.sp), maxLines = 1) }
            cell { Spacer(GlanceModifier.width(12.dp)) }
        }
        cell {
            ReadingColumn(modifier = GlanceModifier.defaultWeight()) {
                Text(
                    split?.second ?: data.hijri,
                    style = style(SkyColors.fg, layout.leafMonthSp.sp, FontWeight.Bold).reading(),
                    maxLines = layout.leafMonthLines,
                )
                Text(data.weekday, style = style(SkyColors.mutedSky, PrayerType.LEAF_LINE.sp), maxLines = 1)
                Text(data.gregorian, style = style(SkyColors.mutedSky, PrayerType.LEAF_LINE.sp).reading(), maxLines = 2)
            }
        }
    }
}

@Composable
private fun Head(
    prayer: PrayerData,
    size: TextUnit,
    glyph: Boolean = true,
    clock: WidgetClock? = null,
    color: ColorProvider = SkyColors.fg,
) {
    val context = LocalContext.current
    val imsak = prayer.name == PrayerData.IMSAK
    ReadingRow(verticalAlignment = Alignment.CenterVertically) {
        if (glyph && !imsak) {
            cell { Glyph(prayer.name, SkyColors.accent) }
            cell { Spacer(GlanceModifier.width(8.dp)) }
        }
        cell { Text(getPrayerDisplayName(prayer.name, context), style = style(color, size, FontWeight.Bold), maxLines = 1) }
        if (imsak && clock != null) {
            cell { Spacer(GlanceModifier.width(6.dp)) }
            cell { Text(clock.full(prayer), style = style(SkyColors.mutedSky, size * 0.8f), maxLines = 1) }
        }
    }
}

@Composable
private fun Glyph(name: String, color: ColorProvider) = SkyGlyph(glyphFor(name), color, PrayerType.GLYPH_DP.dp)

/** The accent figure: a ticking count over its words, or the next prayer's time over that moment by [yours]. */
@Composable
private fun Figure(hero: Hero, wall: Long, clock: WidgetClock, size: TextUnit, yours: YourClock? = null) {
    val context = LocalContext.current
    val time = hero.mode == HeroMode.TIME
    if (time) Clock(hero.prayer, clock, size, SkyColors.accentText, markerScale = 0.5f) else Ticker(hero, wall, size)
    val caption = if (time) yours?.line(hero.prayer) ?: return else context.getString(PrayerHero.caption(hero))
    Text(caption, style = style(SkyColors.mutedSky, PrayerType.CAPTION.sp), maxLines = 1)
}

@Composable
private fun Ticker(hero: Hero, wall: Long, size: TextUnit) =
    SkyTicker(PrayerHero.tickerTarget(hero, wall), wall, countDown = hero.mode == HeroMode.COUNTDOWN, size = size)

@Composable
internal fun Clock(
    prayer: PrayerData,
    clock: WidgetClock,
    size: TextUnit,
    color: ColorProvider,
    markerScale: Float = 0.78f,
) {
    ReadingRow(verticalAlignment = Alignment.Bottom) {
        cell { Text(clock.clock(prayer), style = style(color, size), maxLines = 1) }
        clock.marker(prayer)?.let {
            cell { Spacer(GlanceModifier.width(2.dp)) }
            cell { Text(it, style = style(color, size * markerScale), maxLines = 1) }
        }
    }
}

@Composable
private fun PrayerLine(
    prayer: PrayerData,
    clock: WidgetClock,
    past: Boolean,
    lit: Boolean,
    vertical: Dp,
    horizontal: Dp,
    size: TextUnit = PrayerType.LINE.sp,
    modifier: GlanceModifier = GlanceModifier,
) {
    val context = LocalContext.current
    val nameColor = when {
        lit -> SkyColors.litText
        past -> SkyColors.pastMutedSky
        else -> SkyColors.mutedSky
    }
    val timeColor = when {
        lit -> SkyColors.litText
        past -> SkyColors.pastFg
        else -> SkyColors.fg
    }
    var box = modifier.fillMaxWidth()
    if (lit) box = box.skyFill(R.drawable.widget_row_lit, SkyColors.litFill)
    ReadingRow(modifier = box.padding(horizontal = horizontal, vertical = vertical), verticalAlignment = Alignment.CenterVertically) {
        cell {
            Text(
                getPrayerDisplayName(prayer.name, context),
                modifier = GlanceModifier.defaultWeight(),
                style = style(nameColor, size, if (lit) FontWeight.Medium else FontWeight.Normal).reading(),
                maxLines = 1,
            )
        }
        cell { Spacer(GlanceModifier.width(6.dp)) }
        cell { Clock(prayer, clock, size, timeColor) }
    }
}

@Composable
private fun FollowerLine(followers: List<PrayerData>, clock: WidgetClock, modifier: GlanceModifier) {
    val context = LocalContext.current
    Text(followerLine(followers, clock, context), modifier = modifier, style = style(SkyColors.mutedSky, 12.sp), maxLines = 1)
}

/** Arc bitmap size in dp. */
internal data class BowlSize(val widthDp: Float, val heightDp: Float)

internal val LARGE_BOWL = BowlSize(321f, 100f)

@Composable
private fun Bowl(rows: PrayerRows, size: BowlSize, modifier: GlanceModifier, scale: ContentScale) {
    val context = LocalContext.current
    val rtl = context.resources.configuration.layoutDirection == android.view.View.LAYOUT_DIRECTION_RTL
    val bowl = PrayerBowl(
        ticks = PrayerBowl.ticksFor(rows.prayers.map { it.time.time }),
        sunIndex = rows.lastPassedIndex,
        rtl = rtl,
        widthDp = size.widthDp,
        heightDp = size.heightDp,
        density = context.resources.displayMetrics.density,
    )
    Box(modifier = modifier) {
        BowlLayer(bowl.track(), SkyColors.fg, scale)
        BowlLayer(bowl.ticks(), SkyColors.muted, scale)
        BowlLayer(bowl.progress(), SkyColors.accent, scale)
    }
}

@Composable
private fun BowlLayer(bitmap: android.graphics.Bitmap, color: ColorProvider, scale: ContentScale) {
    Image(
        provider = ImageProvider(bitmap),
        contentDescription = null,
        modifier = GlanceModifier.fillMaxSize(),
        contentScale = scale,
        colorFilter = ColorFilter.tint(color),
    )
}

@Composable
private fun Columns(rows: PrayerRows, litIndex: Int, clock: WidgetClock) {
    val context = LocalContext.current
    // The cell builder is not composable, so the inks and fills are read here.
    val litText = SkyColors.litText
    val pastMutedSky = SkyColors.pastMutedSky
    val mutedSky = SkyColors.mutedSky
    val pastFg = SkyColors.pastFg
    val fg = SkyColors.fg
    val pastMuted = SkyColors.pastMuted
    val muted = SkyColors.muted
    val litCol = GlanceModifier.skyFill(R.drawable.widget_col_lit, SkyColors.litFill)
    val col = GlanceModifier.skyFill(R.drawable.widget_col, SkyColors.fill)
    ReadingRow(modifier = GlanceModifier.fillMaxWidth()) {
        rows.prayers.forEachIndexed { i, prayer ->
            if (i > 0) cell { Spacer(GlanceModifier.width(5.dp)) }
            val lit = i == litIndex
            val past = rows.isPast(i)
            val ink = when {
                lit -> litText
                past -> pastMutedSky
                else -> mutedSky
            }
            val time = when {
                lit -> litText
                past -> pastFg
                else -> fg
            }
            val glyph = when {
                lit -> litText
                past -> pastMuted
                else -> muted
            }
            cell {
                ReadingColumn(
                    modifier = GlanceModifier.defaultWeight()
                        .then(if (lit) litCol else col)
                        .padding(vertical = 8.dp, horizontal = 2.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Glyph(prayer.name, glyph)
                    Spacer(GlanceModifier.height(3.dp))
                    Text(
                        getPrayerDisplayName(prayer.name, context),
                        style = style(ink, PrayerType.COLUMN_NAME.sp).copy(textAlign = TextAlign.Center),
                        maxLines = 1,
                    )
                    Spacer(GlanceModifier.height(3.dp))
                    Clock(prayer, clock, PrayerType.COLUMN_TIME.sp, time, markerScale = 0.7f)
                }
            }
        }
    }
}

@Composable
private fun Unavailable(data: PrayerWidgetData, layout: PrayerLayout) {
    val context = LocalContext.current
    val title = context.getString(R.string.widget_unavailable_title)
    when (layout) {
        PrayerLayout.SLIM, PrayerLayout.SLIM_WIDE -> ReadingRow(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            cell {
                Text(
                    title,
                    modifier = GlanceModifier.defaultWeight(),
                    style = style(SkyColors.fg, PrayerType.HEAD_SMALL.sp).reading(),
                    maxLines = 1,
                )
            }
            cell { Spacer(GlanceModifier.width(8.dp)) }
            cell { Dashes(PrayerType.FIGURE_SLIM.sp) }
        }
        PrayerLayout.ROW, PrayerLayout.ROW_WIDE -> ReadingColumn(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Dashes(PrayerType.FIGURE_ROW.sp)
            Text(title, style = style(SkyColors.fg, PrayerType.EMPTY_TITLE.sp).reading(), maxLines = 1)
        }
        PrayerLayout.WIDE -> ReadingRow(modifier = GlanceModifier.fillMaxSize()) {
            cell {
                ReadingColumn(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                    Spacer(GlanceModifier.defaultWeight())
                    UnavailableText(bodyLines = layout.emptyBodyLines(data.arrows))
                    Spacer(GlanceModifier.height(8.dp))
                    UnavailableFoot(data)
                }
            }
            cell { Spacer(GlanceModifier.width(16.dp)) }
            cell { ReadingColumn(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) { DashedRows() } }
        }
        PrayerLayout.SQUARE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            Spacer(GlanceModifier.defaultWeight())
            Dashes(PrayerType.FIGURE.sp)
            Spacer(GlanceModifier.height(4.dp))
            UnavailableText(bodyLines = 2)
        }
        PrayerLayout.TALL, PrayerLayout.TALL_ARC, PrayerLayout.TALL_LEAF, PrayerLayout.TALL_LEAF_WIDE,
        PrayerLayout.LARGE -> ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            Spacer(GlanceModifier.defaultWeight())
            Dashes(PrayerType.FIGURE.sp)
            Spacer(GlanceModifier.height(4.dp))
            UnavailableText(bodyLines = 3)
            Spacer(GlanceModifier.height(8.dp))
            UnavailableFoot(data)
        }
    }
}

// The arrows stay, so a place without times does not hold the widget for its hour.
@Composable
private fun UnavailableFoot(data: PrayerWidgetData) =
    if (data.arrows) PlaceFoot(data) else SkyFoot(listOfNotNull(data.hijri, data.city).joinToString(" · "))

/** The empty state's figure: dashes where the time would be. */
@Composable
private fun Dashes(size: TextUnit) {
    Text(DASHES, style = style(SkyColors.muted, size), maxLines = 1)
}

@Composable
internal fun UnavailableText(bodyLines: Int) {
    val context = LocalContext.current
    Text(
        context.getString(R.string.widget_unavailable_title),
        style = style(SkyColors.fg, PrayerType.EMPTY_TITLE.sp).reading(),
        maxLines = 2,
    )
    Spacer(GlanceModifier.height(4.dp))
    Text(
        context.getString(R.string.widget_unavailable_body),
        style = style(SkyColors.mutedSky, PrayerType.EMPTY_BODY.sp).reading(),
        maxLines = bodyLines,
    )
}

@Composable
private fun ColumnScope.DashedRows() {
    val context = LocalContext.current
    FIVE.forEach { name ->
        ReadingRow(modifier = GlanceModifier.defaultWeight().fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            cell { Text(getPrayerDisplayName(name, context), style = style(SkyColors.mutedSky, PrayerType.LINE.sp, FontWeight.Normal), maxLines = 1) }
            cell { Spacer(GlanceModifier.defaultWeight()) }
            cell { Text(DASHES, style = style(SkyColors.muted, PrayerType.LINE.sp), maxLines = 1) }
        }
    }
}
