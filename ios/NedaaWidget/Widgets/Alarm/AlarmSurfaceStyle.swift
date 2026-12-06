import SwiftUI

extension Color {
    init(alarmHex hex: UInt32) {
        let rgb = AlarmSurfacePalette.components(hex)
        self.init(.sRGB, red: rgb.red, green: rgb.green, blue: rgb.blue, opacity: 1)
    }
}

/// The palette's colours for one surface.
struct AlarmSurfaceColors {
    let surface: Color
    let fg: Color
    let muted: Color
    let accent: Color
    let onAccent: Color
    let tile: Color

    init(_ palette: AlarmSurfacePalette) {
        surface = Color(alarmHex: palette.surface)
        fg = Color(alarmHex: palette.fg)
        muted = Color(alarmHex: palette.muted)
        accent = Color(alarmHex: palette.accent)
        onAccent = Color(alarmHex: palette.onAccent)
        tile = Color(alarmHex: palette.tile)
    }

    static let light = AlarmSurfaceColors(.light)
    static let dark = AlarmSurfaceColors(.dark)
    static let island = AlarmSurfaceColors(.island)

    static func forScheme(_ scheme: ColorScheme) -> AlarmSurfaceColors {
        scheme == .dark ? dark : light
    }
}

/// The type sizes the alarm surfaces use, in Plex.
enum AlarmSurfaceFont {
    /// The language the extension's strings resolve in.
    static let uiTypeface = AlarmTypeface.forLanguage(Bundle.main.preferredLocalizations.first)

    static func ui(_ size: CGFloat, _ weight: AlarmTypeface.Weight, relativeTo style: Font.TextStyle) -> Font {
        .custom(uiTypeface.face(weight), size: size, relativeTo: style)
    }

    /// The alarm's name is set in the family of its own script.
    static func name(_ text: String, size: CGFloat, relativeTo style: Font.TextStyle) -> Font {
        let typeface = AlarmTypeface.forText(text, otherwise: uiTypeface)
        return .custom(typeface.face(.semibold), size: size, relativeTo: style)
    }

    /// Digits keep one width so a ticking countdown does not shift.
    static func countdown(_ size: CGFloat, relativeTo style: Font.TextStyle) -> Font {
        ui(size, .semibold, relativeTo: style).monospacedDigit()
    }
}

/// The filled button a Live Activity ends with.
struct AlarmActionLabel: View {
    let action: AlarmActivityAction
    let colors: AlarmSurfaceColors
    let height: CGFloat

    var body: some View {
        Text(LocalizedStringKey(action.labelKey))
            .font(AlarmSurfaceFont.ui(17, .semibold, relativeTo: .headline))
            .foregroundStyle(colors.onAccent)
            .lineLimit(1)
            .frame(maxWidth: .infinity, minHeight: height)
            .background(colors.accent, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

/// The alarm's glyph on its tinted tile.
struct AlarmGlyphTile: View {
    let systemName: String
    let colors: AlarmSurfaceColors
    let side: CGFloat

    var body: some View {
        Image(systemName: systemName)
            .font(.system(size: side * 0.45, weight: .semibold))
            .foregroundStyle(colors.accent)
            .frame(width: side, height: side)
            .background(colors.tile, in: RoundedRectangle(cornerRadius: side * 0.3, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// A status line from its catalog key, with the ring time filled in.
enum AlarmStatusText {
    static func resolve(_ key: String, ringTime: Date?) -> String {
        let format = NSLocalizedString(key, comment: "")
        guard let ringTime else { return format }
        let time = ringTime.formatted(date: .omitted, time: .shortened)
        return String.localizedStringWithFormat(format, time)
    }

    static func resolve(_ phase: AlarmActivityPhase, ringTime: Date) -> String {
        resolve(phase.statusKey, ringTime: phase.showsCountdown ? ringTime : nil)
    }
}

/// A compact or minimal Dynamic Island glyph. It is often the only element, so
/// VoiceOver reads the alarm's name and status from it.
struct AlarmIslandGlyph: View {
    let systemName: String
    let title: String
    let status: String
    let colors: AlarmSurfaceColors

    var body: some View {
        Image(systemName: systemName)
            .foregroundStyle(colors.accent)
            .accessibilityLabel(Text(verbatim: title))
            .accessibilityValue(Text(verbatim: status))
    }
}
