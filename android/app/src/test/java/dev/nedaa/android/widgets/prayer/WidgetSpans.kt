package dev.nedaa.android.widgets.prayer

/** A home-screen widget size in dp and the layout it gets. */
internal data class Span(val name: String, val width: Float, val height: Float, val layout: PrayerLayout)

/** The widget sizes the layout tests share, so no two tables disagree. */
internal object WidgetSpans {
    // Pixel 4, a 5-column grid: the measured cells, with 3 columns and 3 rows
    // stepped from them (73 dp a column, 118 a row).
    val fiveColumns = listOf(
        Span("2x1", 130f, 102f, PrayerLayout.ROW),
        Span("4x1", 276f, 102f, PrayerLayout.ROW_WIDE),
        Span("2x2", 130f, 220f, PrayerLayout.SQUARE),
        Span("3x2", 203f, 220f, PrayerLayout.SQUARE),
        Span("4x2", 276f, 220f, PrayerLayout.WIDE),
        Span("3x3", 203f, 338f, PrayerLayout.TALL_ARC),
        Span("4x3", 276f, 338f, PrayerLayout.TALL_ARC),
        Span("3x4", 203f, 455f, PrayerLayout.TALL_LEAF),
        Span("4x4", 276f, 455f, PrayerLayout.TALL_LEAF_WIDE),
        Span("5x4", 349f, 455f, PrayerLayout.LARGE),
    )

    // A 4-column grid on the emulator at 420 dpi: 3x3 and 3x4 measured, 3x2
    // stepped from them (121 dp a row).
    val fourColumns = listOf(
        Span("3x2", 266f, 222f, PrayerLayout.WIDE),
        Span("3x3", 266f, 343f, PrayerLayout.TALL_ARC),
        Span("3x4", 266f, 464f, PrayerLayout.TALL_LEAF_WIDE),
    )

    // The same grid at 551 dpi, where 3 columns are 203 dp, and a dense
    // phone's 3x3, which is short of the tall layouts' 270 dp.
    val narrow = listOf(
        Span("3x3 at 551 dpi", 203f, 343f, PrayerLayout.TALL_ARC),
        Span("3x4 at 551 dpi", 203f, 464f, PrayerLayout.TALL_LEAF),
        Span("dense 3x3", 203f, 264f, PrayerLayout.SQUARE),
        Span("dense 3x3, wider", 210f, 264f, PrayerLayout.SQUARE),
    )

    // Sizes from LARGE's width up, where the columns and occasions must stay,
    // with a 4x4 of tall cells and a tablet's 5x4 (examples, not measured).
    val large = listOf(
        Span("between 4x4 and 5x4", 330f, 480f, PrayerLayout.LARGE),
        Span("5x4, taller", 349f, 500f, PrayerLayout.LARGE),
        Span("4x4, tall cells", 276f, 520f, PrayerLayout.TALL_LEAF_WIDE),
        Span("tablet 5x4", 550f, 520f, PrayerLayout.LARGE),
    )

    // Sizes between the cells: earlier estimates of the 4-column grid, and
    // in-between widths and heights.
    val between = listOf(
        Span("4-column 3x2, estimated", 266f, 186f, PrayerLayout.WIDE),
        Span("4-column 3x3, estimated", 266f, 278f, PrayerLayout.TALL),
        Span("4-column 3x4, estimated", 266f, 371f, PrayerLayout.TALL_ARC),
        Span("5x2", 349f, 220f, PrayerLayout.WIDE),
        Span("2x4", 130f, 455f, PrayerLayout.SQUARE),
        Span("5x1", 349f, 102f, PrayerLayout.ROW_WIDE),
        Span("2x1, a short row", 130f, 70f, PrayerLayout.SLIM),
        Span("4x1, a short row", 276f, 70f, PrayerLayout.SLIM_WIDE),
        Span("the smallest resize", 110f, 40f, PrayerLayout.SLIM),
    )

    val all = fiveColumns + fourColumns + narrow + large + between
}
