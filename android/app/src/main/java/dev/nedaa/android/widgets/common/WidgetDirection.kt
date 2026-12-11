package dev.nedaa.android.widgets.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
import androidx.glance.layout.RowScope
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle

// Glance views take the launcher's direction; true when it is not the widget's.
internal val LocalMirrored = staticCompositionLocalOf { false }

// The config the widget was drawn with, so a part reads it instead of deriving it again.
internal val LocalWidgetConfig = staticCompositionLocalOf<WidgetConfig> {
    error("LocalWidgetConfig is provided by WidgetLanguage")
}

/** Runs [content] with strings and direction in [config]'s language. */
@Composable
internal fun WidgetLanguage(config: WidgetConfig, content: @Composable () -> Unit) {
    val base = LocalContext.current
    CompositionLocalProvider(
        LocalContext provides config.localized(base),
        LocalMirrored provides config.mirrored,
        LocalWidgetConfig provides config,
        content = content,
    )
}

/** Swaps Start and End when the widget is mirrored. */
internal fun Alignment.Horizontal.readingOrder(mirrored: Boolean): Alignment.Horizontal = when {
    !mirrored -> this
    this == Alignment.Start -> Alignment.End
    this == Alignment.End -> Alignment.Start
    else -> this
}

/** Swaps a text's Start and End when the widget is mirrored. */
internal fun TextAlign.readingOrder(mirrored: Boolean): TextAlign = when {
    !mirrored -> this
    this == TextAlign.Start -> TextAlign.End
    this == TextAlign.End -> TextAlign.Start
    else -> this
}

/** This style with wrapped lines starting at the widget's reading edge. */
@Composable
internal fun TextStyle.reading(): TextStyle =
    copy(textAlign = (textAlign ?: TextAlign.Start).readingOrder(LocalMirrored.current))

/** The cells of a [ReadingRow], from the widget's start edge to its end. */
internal class ReadingCells {
    val cells = mutableListOf<@Composable RowScope.() -> Unit>()

    fun cell(content: @Composable RowScope.() -> Unit) {
        cells += content
    }
}

/** The cells in the order a Row lays them out. */
internal fun <T> List<T>.inLayoutOrder(mirrored: Boolean): List<T> = if (mirrored) reversed() else this

/** A Row whose cells run from the widget's start edge. */
@Composable
internal fun ReadingRow(
    modifier: GlanceModifier = GlanceModifier,
    horizontalAlignment: Alignment.Horizontal = Alignment.Start,
    verticalAlignment: Alignment.Vertical = Alignment.Top,
    cells: ReadingCells.() -> Unit,
) {
    val mirrored = LocalMirrored.current
    val ordered = ReadingCells().apply(cells).cells.inLayoutOrder(mirrored)
    Row(
        modifier = modifier,
        horizontalAlignment = horizontalAlignment.readingOrder(mirrored),
        verticalAlignment = verticalAlignment,
    ) {
        ordered.forEach { it() }
    }
}

/** A Column whose Start and End follow the widget's language. */
@Composable
internal fun ReadingColumn(
    modifier: GlanceModifier = GlanceModifier,
    verticalAlignment: Alignment.Vertical = Alignment.Top,
    horizontalAlignment: Alignment.Horizontal = Alignment.Start,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = modifier,
        verticalAlignment = verticalAlignment,
        horizontalAlignment = horizontalAlignment.readingOrder(LocalMirrored.current),
        content = content,
    )
}
