package expo.modules.alarm

// The two looks the overlay draws in, as JS BRIGHTNESS.
enum class OverlayBrightness { LIGHT, DARK }

// What each overlay colour is for; overlay-palette.tsv names its JS token.
enum class OverlayRole {
    GROUND, GLOW, CLEAR, TEXT, TEXT_MUTED, PRIMARY, TEXT_ON_ACCENT,
    SURFACE, HAIRLINE, PRESSED, TRACK, ERROR, WARNING,
}

// The V3 palette of src/constants/Palette.ts, as Android #AARRGGBB.
class OverlayPalette private constructor(private val colors: Map<OverlayRole, String>) {
    init {
        require(colors.keys == OverlayRole.entries.toSet()) { "a palette needs every role" }
    }

    operator fun get(role: OverlayRole): String = colors.getValue(role)

    companion object {
        val LIGHT = OverlayPalette(
            mapOf(
                OverlayRole.GROUND to "#FFD8EBF6",
                OverlayRole.GLOW to "#806BB3F1",
                OverlayRole.CLEAR to "#00D8EBF6",
                OverlayRole.TEXT to "#FF081D36",
                OverlayRole.TEXT_MUTED to "#FF3B596E",
                OverlayRole.PRIMARY to "#FF005372",
                OverlayRole.TEXT_ON_ACCENT to "#FFD8EBF6",
                OverlayRole.SURFACE to "#E6E7F9FF",
                OverlayRole.HAIRLINE to "#14081D36",
                OverlayRole.PRESSED to "#12081D36",
                OverlayRole.TRACK to "#2E081D36",
                OverlayRole.ERROR to "#FFA43B36",
                OverlayRole.WARNING to "#FF9F6B1E",
            ),
        )

        val DARK = OverlayPalette(
            mapOf(
                OverlayRole.GROUND to "#FF04142A",
                OverlayRole.GLOW to "#99083171",
                OverlayRole.CLEAR to "#00083171",
                OverlayRole.TEXT to "#FFDCEAF2",
                OverlayRole.TEXT_MUTED to "#FF93A7BA",
                OverlayRole.PRIMARY to "#FFDBBB56",
                OverlayRole.TEXT_ON_ACCENT to "#FF000103",
                OverlayRole.SURFACE to "#FF071C3B",
                OverlayRole.HAIRLINE to "#1ADCEAF2",
                OverlayRole.PRESSED to "#14DCEAF2",
                OverlayRole.TRACK to "#2EDCEAF2",
                OverlayRole.ERROR to "#FFED8C80",
                OverlayRole.WARNING to "#FFD9AC5E",
            ),
        )

        fun of(brightness: OverlayBrightness): OverlayPalette =
            if (brightness == OverlayBrightness.LIGHT) LIGHT else DARK
    }
}

// The palette the overlay draws in; the service sets it before it builds views.
object OverlayTheme {
    @Volatile
    var brightness: OverlayBrightness = OverlayBrightness.DARK
        private set

    val palette: OverlayPalette get() = OverlayPalette.of(brightness)

    fun use(brightness: OverlayBrightness) {
        this.brightness = brightness
    }
}

internal val COLOR_PRIMARY: String get() = OverlayTheme.palette[OverlayRole.PRIMARY]
internal val COLOR_WARNING: String get() = OverlayTheme.palette[OverlayRole.WARNING]
internal val COLOR_ERROR: String get() = OverlayTheme.palette[OverlayRole.ERROR]
internal val COLOR_TEXT: String get() = OverlayTheme.palette[OverlayRole.TEXT]
internal val COLOR_TEXT_ON_ACCENT: String get() = OverlayTheme.palette[OverlayRole.TEXT_ON_ACCENT]
internal val COLOR_TEXT_MUTED: String get() = OverlayTheme.palette[OverlayRole.TEXT_MUTED]
internal val COLOR_TRACK: String get() = OverlayTheme.palette[OverlayRole.TRACK]
internal val COLOR_SURFACE: String get() = OverlayTheme.palette[OverlayRole.SURFACE]
internal val COLOR_HAIRLINE: String get() = OverlayTheme.palette[OverlayRole.HAIRLINE]
internal val COLOR_PRESSED: String get() = OverlayTheme.palette[OverlayRole.PRESSED]
