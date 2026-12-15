import SwiftUI
import WidgetKit

// MARK: - The day around a widget

@available(iOS 16.0, *)
/// The city's day for the widgets not about one prayer: the sky's phase,
/// the app's date settings, and the moments the face redraws.
struct WidgetDay {
    let context: WidgetContext
    let times: [PrayerData]

    static func read() -> WidgetDay {
        let service = PrayerDataService()
        return WidgetDay(
            context: WidgetContext.read(),
            times: (service.getTodaysPrayerTimes(showSunrise: true) ?? [])
                + (service.getTomorrowsPrayerTimes(showSunrise: true) ?? [])
        )
    }

    var clock: WidgetClock {
        WidgetClock(westernNumerals: context.config.useWesternNumerals, timeZone: context.timeZone)
    }

    var calendar: Calendar { context.calendar }

    /// The sky at `date`; nil outside the stored times draws the plain sky.
    func phase(at date: Date) -> WidgetPhase? {
        WidgetPhase.at(date, times: times)
    }

    /// Occasions still ahead of `date`, soonest first.
    func occasions(from date: Date) -> [ImportantDayItem] {
        context.occasions
            .compactMap { item in
                ImportantDaysDataService.daysUntil(item.dateISO, from: date, calendar: calendar)
                    .flatMap { $0 >= 0 ? (item, $0) : nil }
            }
            .sorted { $0.1 < $1.1 }
            .map(\.0)
    }

    /// "Ramadan in 60 days" from `date`, when the app wrote that occasion.
    func occasionLine(_ id: String, from date: Date) -> String? {
        occasions(from: date).first { $0.id == id }.flatMap { clock.occasionLine($0, from: date) }
    }

    /// Now, then each sky change, city midnight and `extra` moment until `end`.
    func redraws(from now: Date, until end: Date? = nil, adding extra: [Date] = []) -> [Date] {
        WidgetPhase.redraws(from: now, until: end, adding: extra, times: times, calendar: calendar)
    }
}

@available(iOS 16.0, *)
extension WidgetClock {
    /// The Gregorian date in the city: "10 December 2026".
    func gregorian(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.dateFormat = "d MMMM y"
        return formatter.string(from: date)
    }

    /// A count in this clock's digits, through a plural key.
    func count(_ key: String, _ values: CVarArg...) -> String {
        String(format: NSLocalizedString(key, comment: ""), locale: locale, arguments: values)
    }

    /// A count through a plural key: a large number over words, or a sentence.
    func figure(_ key: String, _ value: Int) -> WidgetFigure {
        WidgetFigure(
            sentence: count(key, value), number: String(format: "%lld", locale: locale, value), value: value
        )
    }
}

@available(iOS 16.0, *)
/// The large number and the words under it, or the sentence alone.
struct WidgetFigureView: View {
    let count: WidgetFigure
    let ink: WidgetInk

    var body: some View {
        if let figure = count.figure {
            VStack(alignment: .leading, spacing: 0) {
                Text(figure)
                    .font(WidgetType.figureLarge)
                    .foregroundStyle(ink.accentText)
                    .minimumScaleFactor(0.5)
                    .padding(.top, 4)
                Text(count.caption)
                    .font(WidgetType.detail)
                    .foregroundStyle(ink.inkMutedOnSky)
            }
            .lineLimit(1)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(count.spoken)
        } else {
            Text(count.caption)
                .font(WidgetType.figureSmall)
                .foregroundStyle(ink.accentText)
                .lineLimit(3)
                .padding(.top, 4)
        }
    }
}

// MARK: - The face

@available(iOS 16.0, *)
/// A home-screen face: the ink for its sky, inside the 16 pt margin.
struct WidgetFace<Content: View>: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.showsBackground) private var showsBackground
    @ViewBuilder let content: (WidgetInk) -> Content

    var body: some View {
        // With no sky behind it (StandBy, tinted, clear) the text is light.
        content(WidgetInk.forScheme(showsBackground ? colorScheme : .dark))
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

@available(iOS 16.0, *)
extension View {
    /// The lit row or button: accent-soft fill inside an accent ring.
    func widgetLit(_ lit: Bool, ink: WidgetInk,
                   cornerRadius: CGFloat = WidgetDesignTokens.Radius.chip,
                   fill: WidgetLitFill = .fullColorOnly) -> some View {
        background {
            if lit {
                WidgetLitShape(cornerRadius: cornerRadius, ink: ink, fill: fill)
            }
        }
    }
}

@available(iOS 16.0, *)
/// The lit fill and ring in the accent group. Accented mode keeps only alpha,
/// so an opaque fill turns solid there; the ring alone marks the lit item.
struct WidgetLitShape: View {
    let cornerRadius: CGFloat
    let ink: WidgetInk
    var fill: WidgetLitFill = .fullColorOnly
    @Environment(\.widgetRenderingMode) private var renderingMode

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius)
        shape
            .fill(fill.shows(accented: renderingMode == .accented) ? ink.accentSoft : .clear)
            .overlay(shape.strokeBorder(ink.accentRing, lineWidth: 1))
            .widgetAccentable()
    }
}

@available(iOS 16.0, *)
/// A thin bar filling from the leading edge, accent on the track.
struct WidgetBar: View {
    let value: Double
    let ink: WidgetInk

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(ink.track)
                Capsule().fill(ink.accent)
                    .frame(width: proxy.size.width * min(max(value, 0), 1))
                    .widgetAccentable()
            }
        }
        .frame(height: 5)
        .padding(.top, 6)
        .padding(.bottom, 4)
        .accessibilityHidden(true)
    }
}

@available(iOS 16.0, *)
/// A label at the start and its value at the end: the widgets' one row.
struct WidgetDetailRow<Value: View>: View {
    let label: Text
    let state: RowState
    let ink: WidgetInk
    var large = false
    /// How far the label may shrink before it is cut; prayer names never are.
    var labelScale: CGFloat = 0.5
    /// What VoiceOver reads instead of the two texts, when they read badly.
    var spoken: String?
    @ViewBuilder let value: Value

    var body: some View {
        let row = HStack(spacing: 8) {
            label
                .font(WidgetType.rowLabel)
                .foregroundStyle(state == .lit ? ink.accentText : ink.inkMutedOnSky)
                .widgetAccentable(state == .lit)
                .minimumScaleFactor(labelScale)
            Spacer(minLength: 4)
            value
                .font(WidgetType.rowTime)
                .foregroundStyle(state == .lit ? ink.accentText : ink.ink)
                .layoutPriority(1)
        }
        // At the largest text sizes the row shrinks to fit rather than clip.
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .padding(.horizontal, large ? 10 : 8)
        .padding(.vertical, large ? 7 : 3)
        .widgetLit(state == .lit, ink: ink)
        .opacity(state == .past ? 0.62 : 1)
        if let spoken {
            row.accessibilityElement(children: .ignore).accessibilityLabel(spoken)
        } else {
            row.accessibilityElement(children: .combine)
        }
    }
}

@available(iOS 16.0, *)
/// "No times for today" and what to do, with no time drawn anywhere.
struct WidgetUnavailableNotice: View {
    let ink: WidgetInk
    let footer: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Spacer(minLength: 0)
            Text(LocalizedStringKey("widget_unavailable_title"))
                .font(WidgetType.noticeTitle)
                .foregroundStyle(ink.ink)
            Text(LocalizedStringKey("widget_unavailable_body"))
                .font(WidgetType.noticeBody)
                .foregroundStyle(ink.inkMutedOnSky)
                .padding(.top, 4)
            WidgetFooter(parts: footer, ink: ink)
                .padding(.top, 8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }
}
