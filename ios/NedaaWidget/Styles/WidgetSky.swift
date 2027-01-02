import SwiftUI
import WidgetKit

extension Color {
    init(widgetRGBA rgba: WidgetDesignTokens.RGBA) {
        self.init(
            .sRGB,
            red: Double((rgba >> 24) & 0xFF) / 255,
            green: Double((rgba >> 16) & 0xFF) / 255,
            blue: Double((rgba >> 8) & 0xFF) / 255,
            opacity: Double(rgba & 0xFF) / 255
        )
    }
}

/// The ink a widget draws over its sky.
struct WidgetInk {
    let ink: Color
    let inkMuted: Color
    let inkMutedOnSky: Color
    let accent: Color
    let accentText: Color
    let accentSoft: Color
    let accentRing: Color
    let surfaceQuiet: Color
    let hairline: Color
    let track: Color

    init(_ tokens: WidgetDesignTokens.Ink) {
        ink = Color(widgetRGBA: tokens.ink)
        inkMuted = Color(widgetRGBA: tokens.inkMuted)
        inkMutedOnSky = Color(widgetRGBA: tokens.inkMutedOnSky)
        accent = Color(widgetRGBA: tokens.accent)
        accentText = Color(widgetRGBA: tokens.accentText)
        accentSoft = Color(widgetRGBA: tokens.accentSoft)
        accentRing = Color(widgetRGBA: tokens.accentRing)
        surfaceQuiet = Color(widgetRGBA: tokens.surfaceQuiet)
        hairline = Color(widgetRGBA: tokens.hairline)
        track = Color(widgetRGBA: tokens.track)
    }

    static let light = WidgetInk(WidgetDesignTokens.lightInk)
    static let dark = WidgetInk(WidgetDesignTokens.darkInk)

    static func forScheme(_ scheme: ColorScheme) -> WidgetInk {
        scheme == .dark ? dark : light
    }
}

/// The phase's sky from the design-system layers; nil draws the plain sky.
struct WidgetSky: View {
    let phase: WidgetPhase?

    @Environment(\.colorScheme) private var colorScheme

    /// The moon's glow, sized for a widget: solid to 50 pt, gone by 110.
    private enum Moon {
        static let inset: CGFloat = 40
        static let top: CGFloat = 10
        static let solid: CGFloat = 50
        static let reach: CGFloat = 110
    }

    var body: some View {
        GeometryReader { proxy in
            let size = proxy.size
            ZStack(alignment: .topLeading) {
                ForEach(Array(layers.enumerated()), id: \.offset) { _, layer in
                    draw(layer, in: size)
                }
            }
            .frame(width: size.width, height: size.height, alignment: .topLeading)
            .clipped()
        }
        .ignoresSafeArea()
    }

    private var layers: [WidgetDesignTokens.Layer] {
        WidgetDesignTokens.layers((phase ?? .day).sky, dark: colorScheme == .dark)
    }

    private func gradient(_ stops: [WidgetDesignTokens.Stop]) -> Gradient {
        Gradient(stops: stops.map { .init(color: Color(widgetRGBA: $0.color), location: $0.offset) })
    }

    @ViewBuilder
    private func draw(_ layer: WidgetDesignTokens.Layer, in size: CGSize) -> some View {
        switch layer {
        case .fill(let rgba):
            Color(widgetRGBA: rgba)
                .frame(width: size.width, height: size.height)
        case .linear(let angle, let stops):
            let ends = Self.cssLine(angle: angle, size: size)
            LinearGradient(gradient: gradient(stops), startPoint: ends.start, endPoint: ends.end)
                .frame(width: size.width, height: size.height)
        case .ellipse(let cx, let cy, let rx, let ry, let stops):
            EllipticalGradient(gradient: gradient(stops), center: .center, startRadiusFraction: 0, endRadiusFraction: 0.5)
                .frame(width: 2 * rx * size.width, height: 2 * ry * size.height)
                .position(x: cx * size.width, y: cy * size.height)
        case .disc(let rgba):
            let color = Color(widgetRGBA: rgba)
            RadialGradient(
                stops: [
                    .init(color: color, location: 0),
                    .init(color: color, location: Moon.solid / Moon.reach),
                    .init(color: color.opacity(0), location: 1),
                ],
                center: .center,
                startRadius: 0,
                endRadius: Moon.reach
            )
            .frame(width: 2 * Moon.reach, height: 2 * Moon.reach)
            .position(x: size.width - Moon.inset, y: Moon.top)
        }
    }

    /// A CSS gradient line: it runs through the centre at `angle` (0 up, 90 right),
    /// long enough that the corners take the end colours.
    static func cssLine(angle: Double, size: CGSize) -> (start: UnitPoint, end: UnitPoint) {
        let radians = angle * .pi / 180
        let dx = sin(radians)
        let dy = -cos(radians)
        let half = (abs(size.width * dx) + abs(size.height * dy)) / 2
        guard size.width > 0, size.height > 0 else { return (.top, .bottom) }
        let ux = dx * half / size.width
        let uy = dy * half / size.height
        return (UnitPoint(x: 0.5 - ux, y: 0.5 - uy), UnitPoint(x: 0.5 + ux, y: 0.5 + uy))
    }
}

extension View {
    /// The sky as a removable background: tinted and clear modes drop it.
    func widgetSky(_ phase: WidgetPhase?, away: Bool = false) -> some View {
        widgetBackground(WidgetSky(phase: phase).placeScheme(away ? phase : nil))
    }

    /// Draws another place dark through its own night; a dark phone stays dark.
    func placeScheme(_ phase: WidgetPhase?) -> some View {
        modifier(PlaceScheme(dark: phase?.isDark == true))
    }
}

private struct PlaceScheme: ViewModifier {
    let dark: Bool
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content.environment(\.colorScheme, dark ? .dark : scheme)
    }
}

/// The type roles of the widget grammar, in Plex.
enum WidgetType {
    /// The language the extension's strings resolve in.
    static let typeface = AlarmTypeface.forLanguage(Bundle.main.preferredLocalizations.first)

    static func font(_ size: CGFloat, _ weight: AlarmTypeface.Weight, relativeTo style: Font.TextStyle) -> Font {
        .custom(typeface.face(weight), size: size, relativeTo: style)
    }

    /// The subject: the prayer's name, the Hijri day, the session.
    static let subject = font(20, .bold, relativeTo: .title3)
    /// The time beside the subject.
    static let subjectTime = font(15, .semibold, relativeTo: .subheadline).monospacedDigit()
    /// The one accent figure; digits keep one width so a countdown does not shift.
    static let figure = font(34, .semibold, relativeTo: .largeTitle).monospacedDigit()
    // The Small widget's figure, a size down so a count fits its width.
    static let figureSmall = font(22, .semibold, relativeTo: .title2).monospacedDigit()
    /// A session's name beside its glyph.
    static let session = font(16, .bold, relativeTo: .headline)
    /// A lone count, such as the days left to make up.
    static let figureLarge = font(44, .semibold, relativeTo: .largeTitle).monospacedDigit()
    static let detail = font(13, .medium, relativeTo: .footnote)
    static let detailStrong = font(13, .semibold, relativeTo: .footnote)
    static let caption = font(12, .medium, relativeTo: .caption)
    static let footer = font(12, .medium, relativeTo: .caption)
    static let rowLabel = font(13.5, .medium, relativeTo: .footnote)
    static let rowTime = font(13.5, .semibold, relativeTo: .footnote).monospacedDigit()
    static let noticeTitle = font(15, .semibold, relativeTo: .subheadline)
    /// A widget button's action, and the quiet status beside it.
    static let control = font(14, .semibold, relativeTo: .subheadline)
    static let controlStatus = font(14, .medium, relativeTo: .subheadline)
    static let noticeBody = font(12.5, .medium, relativeTo: .caption)
}

/// A glyph from the app's Today family, drawn in the current foreground style.
struct WidgetGlyph: View {
    let name: WidgetGlyphName
    var size: CGFloat = 18

    var body: some View {
        Image(name.asset)
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

enum WidgetGlyphName: String, CaseIterable {
    case fajr, dhuhr, asr, maghrib, isha
    /// Athkar, Ramadan out of season, a finished row, and Qada (the app's
    /// calendar-check).
    case book, moon, check, qada

    var asset: String { "glyph.\(rawValue)" }

    /// The glyph for a stored prayer id. Jumuah takes Dhuhr's; Sunrise has none.
    init?(prayer: String) {
        switch prayer.lowercased() {
        case "jumuah": self = .dhuhr
        default:
            guard let glyph = WidgetGlyphName(rawValue: prayer.lowercased()) else { return nil }
            self = glyph
        }
    }
}
