import SwiftUI
import WidgetKit


// MARK: - Text for the widget's language

@available(iOS 16.0, *)
/// Times, dates and digits in the widget's language, with the app's numerals.
struct WidgetClock {
    let locale: Locale
    let timeZone: TimeZone

    init(westernNumerals: Bool, timeZone: TimeZone) {
        var parts = Locale.Components(locale: .current)
        if westernNumerals { parts.numberingSystem = "latn" }
        self.locale = Locale(components: parts)
        self.timeZone = timeZone
    }

    var calendar: Calendar { PrayerTimelineUtils.calendar(in: timeZone) }

    /// "2:54" and "PM", or "14:54" and nil on a 24-hour phone.
    func parts(_ date: Date) -> (time: String, meridiem: String?) {
        let template = DateFormatter.dateFormat(fromTemplate: "jmm", options: 0, locale: locale) ?? "h:mm a"
        let twelve = template.contains("a")
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.dateFormat = twelve ? "h:mm" : "HH:mm"
        let time = formatter.string(from: date)
        guard twelve else { return (time, nil) }
        formatter.dateFormat = "a"
        return (time, formatter.string(from: date))
    }

    /// "2:54 PM" as one string, for lines that join it with other text.
    func text(_ date: Date) -> String {
        let p = parts(date)
        return p.meridiem.map { "\(p.time)\u{2009}\($0)" } ?? p.time
    }

    /// The Umm al-Qura date with the app's offset: "1 Rajab 1448".
    func hijri(_ date: Date, offsetDays: Int, format: String = "d MMMM yyyy") -> String {
        var calendar = Calendar(identifier: .islamicUmmAlQura)
        calendar.timeZone = timeZone
        let shifted = calendar.date(byAdding: .day, value: offsetDays, to: date) ?? date
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.dateFormat = format
        return formatter.string(from: shifted)
    }

    /// The day's name, "Thursday"; the Hijri offset never moves it.
    func weekday(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.dateFormat = "EEEE"
        return formatter.string(from: date)
    }

    /// "in 12 days", "tomorrow" or "today" from `date`, in this clock's digits.
    func occasionWhen(_ occasion: ImportantDayItem, from date: Date) -> String? {
        guard let days = ImportantDaysDataService.daysUntil(occasion.dateISO, from: date, calendar: calendar),
              days >= 0 else { return nil }
        let format = NSLocalizedString("widget_occasion_in_days", comment: "")
        return String(format: format, locale: locale, days)
    }

    /// "Ramadan in 60 days": the occasion's name and how far off it is.
    func occasionLine(_ occasion: ImportantDayItem, from date: Date) -> String? {
        occasionWhen(occasion, from: date).map {
            "\(NSLocalizedString("occasion.\(occasion.id)", comment: "")) \($0)"
        }
    }
}

@available(iOS 17.0, *)
extension WidgetClock {
    /// A time for VoiceOver. Arabic speech rewrites clock digits with its own
    /// period, so Arabic hears the hour in words, as the app's labels do.
    func spoken(_ date: Date, sunset: Date?) -> String {
        guard Bundle.main.preferredLocalizations.first?.hasPrefix("ar") == true else { return text(date) }
        let hour = calendar.component(.hour, from: date)
        let minute = calendar.component(.minute, from: date)
        let hourWord = NSLocalizedString("a11y_time_hour_\(hour % 12 == 0 ? 12 : hour % 12)", comment: "")
        let period = NSLocalizedString("a11y_time_period_\(Self.period(hour: hour, pastSunset: sunset.map { date >= $0 } ?? false))", comment: "")
        guard minute > 0 else {
            return String(format: NSLocalizedString("a11y_time_on_the_hour", comment: ""), hourWord, period)
        }
        let minutes = String.localizedStringWithFormat(NSLocalizedString("a11y_time_minutes", comment: ""), minute)
        return String(format: NSLocalizedString("a11y_time_in_words", comment: ""), hourWord, minutes, period)
    }

    /// Arabic's part of the day; an afternoon past sunset is evening.
    private static func period(hour: Int, pastSunset: Bool) -> String {
        if hour >= 12 && pastSunset { return "evening" }
        switch hour {
        case 0..<4: return "night"
        case 4..<12: return "morning"
        case 12..<15: return "noon"
        case 15..<18: return "afternoon"
        default: return "evening"
        }
    }
}

@available(iOS 17.0, *)
extension PrayerHomeScreenEntry {
    /// "Maghrib, 6:05 PM" for VoiceOver; Maghrib stands in for sunset.
    func spokenNameAndTime(_ prayer: PrayerData) -> String {
        let calendar = clock.calendar
        let sunset = allPrayers.first {
            $0.name == "maghrib" && calendar.isDate($0.date, inSameDayAs: prayer.date)
        }?.date
        return String(format: NSLocalizedString("a11y_prayer_time", comment: ""),
                      NSLocalizedString(displayName(prayer), comment: ""),
                      clock.spoken(prayer.date, sunset: sunset))
    }

    /// A row or column for VoiceOver; the lit one also says it is next, or that
    /// its time has come while the count runs up from it.
    func spokenRow(_ prayer: PrayerData, hero: PrayerHero?) -> String {
        guard let hero, RowState.of(prayer, in: self, hero: hero) == .lit else {
            return spokenNameAndTime(prayer)
        }
        if case .since = hero { return spokenLit(prayer, now: true) }
        guard PrayerTimelineUtils.speaksAsNext(prayer, at: date) else { return spokenNameAndTime(prayer) }
        return spokenLit(prayer, now: false)
    }

    /// "Next, Asr, 3:20 PM", or "Now, …" once its time has come.
    func spokenLit(_ prayer: PrayerData, now: Bool) -> String {
        String(format: NSLocalizedString(now ? "a11y_prayer_now" : "a11y_prayer_next", comment: ""),
               spokenNameAndTime(prayer))
    }

    /// What VoiceOver hears for the hero and for a list's ticking row: the
    /// prayer and its time, then while a count runs, the count and its direction.
    func spoken(_ hero: PrayerHero) -> Text {
        let head = Text(verbatim: spokenNameAndTime(hero.prayer))
        guard let count = hero.count(now: date), let caption = hero.caption else { return head }
        return head + Text(verbatim: ", ") + Text(timerInterval: count.range, countsDown: count.down)
            + Text(verbatim: ", ") + Text(LocalizedStringKey(caption))
    }
}

// MARK: - What the hero shows

@available(iOS 17.0, *)
/// The hero's prayer, and whether the figure counts to it or from it.
enum PrayerHero {
    case until(PrayerData)
    case since(PrayerData)
    case at(PrayerData)

    var prayer: PrayerData {
        switch self {
        case .until(let p), .since(let p), .at(let p): return p
        }
    }

    /// Sunrise and Imsak have no athan, so their counts name them instead.
    var caption: String? {
        let name = prayer.name.lowercased()
        let sunrise = name == "sunrise"
        switch self {
        case .until where name == PrayerData.imsakName: return "widget_until_imsak"
        case .until: return sunrise ? "widget_until_sunrise" : "widget_until_athan"
        case .since: return sunrise ? "widget_since_sunrise" : "widget_since_athan"
        case .at: return nil
        }
    }

    /// The span a running count covers and its direction; nil at a time.
    func count(now: Date) -> (range: ClosedRange<Date>, down: Bool)? {
        switch self {
        case .until(let p): return (now...max(p.date, now.addingTimeInterval(1)), true)
        case .since(let p): return (p.date...p.date.addingTimeInterval(1800), false)
        case .at: return nil
        }
    }

    /// A list row's own hero: its count while the count is its, else its time.
    static func of(_ prayer: PrayerData, clock: PrayerTimelineUtils.RowClock) -> PrayerHero {
        switch clock {
        case .countdown: return .until(prayer)
        case .countUp: return .since(prayer)
        case .time: return .at(prayer)
        }
    }

    /// nil when there are no real times: the widget then draws no time at all.
    static func of(_ entry: PrayerHomeScreenEntry) -> PrayerHero? {
        guard !entry.isUnavailable else { return nil }
        switch PrayerTimelineUtils.shownPhase(
            at: entry.date,
            previousPrayer: entry.previousPrayer,
            nextPrayer: entry.nextPrayer,
            timerEnabled: entry.showTimer,
            imsak: entry.imsak
        ) {
        case .countUp(let p): return .since(p)
        case .countdown(let p): return .until(p)
        case .absoluteTime(let p): return .at(p)
        case .none: return nil
        }
    }
}

// MARK: - Pieces

@available(iOS 16.0, *)
/// A time with its AM/PM a size smaller, as the app's Today screen sets it.
struct WidgetTimeText: View {
    let date: Date
    let clock: WidgetClock
    let font: Font
    let smallFont: Font

    var body: some View {
        let p = clock.parts(date)
        if let meridiem = p.meridiem {
            // The outer font sizes the space; left unset it takes .body and grows the line.
            Text("\(Text(p.time).font(font))\u{2009}\(Text(meridiem).font(smallFont))")
                .font(font)
        } else {
            Text(p.time).font(font)
        }
    }
}

@available(iOS 17.0, *)
/// The countdown figure: the system timer in ticking digits.
struct WidgetCountdown: View {
    let hero: PrayerHero
    let now: Date
    let clock: WidgetClock
    var font: Font = WidgetType.figure

    var body: some View {
        Group {
            switch hero {
            case .at(let p):
                WidgetTimeText(date: p.date, clock: clock, font: WidgetType.figure,
                               smallFont: WidgetType.subjectTime)
            case .until, .since:
                if let count = hero.count(now: now) {
                    Text(timerInterval: count.range, countsDown: count.down).monospacedDigit()
                }
            }
        }
        .font(font)
        .environment(\.locale, clock.locale)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}

@available(iOS 16.0, *)
/// Ticking digits, as 2.x drew them; monospaced so the width holds still.
struct WidgetTimerText: View {
    let start: Date
    let end: Date
    let down: Bool

    var body: some View {
        Text(timerInterval: start...max(end, start.addingTimeInterval(1)), countsDown: down)
            .monospacedDigit()
    }
}

@available(iOS 17.0, *)
/// Glyph, prayer name and, when there is room, its time.
struct PrayerHeroHead: View {
    let prayer: PrayerData
    let entry: PrayerHomeScreenEntry
    let showsTime: Bool
    let ink: WidgetInk

    // The time drops before the name would truncate; VoiceOver always hears it.
    var body: some View {
        Group {
            if showsTime {
                ViewThatFits(in: .horizontal) {
                    row(withTime: true)
                    row(withTime: false)
                }
            } else {
                row(withTime: false)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.spokenNameAndTime(prayer))
    }

    private func row(withTime: Bool) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            if let glyph = WidgetGlyphName(prayer: prayer.name) {
                WidgetGlyph(name: glyph)
                    .foregroundStyle(ink.accent)
                    .widgetAccentable()
                    .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 6 }
            }
            Text(LocalizedStringKey(entry.displayName(prayer)))
                .font(WidgetType.subject)
                .foregroundStyle(ink.ink)
                .lineLimit(1)
                .fixedSize(horizontal: withTime, vertical: false)
            if withTime {
                WidgetTimeText(date: prayer.date, clock: entry.clock,
                               font: WidgetType.subjectTime, smallFont: WidgetType.caption)
                    .foregroundStyle(ink.inkMutedOnSky)
                    .lineLimit(1)
                    .fixedSize()
            }
        }
    }
}

@available(iOS 17.0, *)
/// The name, the one accent figure and its caption.
struct PrayerHeroView: View {
    let hero: PrayerHero
    let entry: PrayerHomeScreenEntry
    let showsTime: Bool
    let ink: WidgetInk
    var countFont: Font = WidgetType.figure

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            PrayerHeroHead(prayer: hero.prayer, entry: entry,
                           showsTime: showsTime && !isTimeOnly, ink: ink)
            WidgetCountdown(hero: hero, now: entry.date, clock: entry.clock,
                            font: countFont)
                .foregroundStyle(ink.accentText)
                .widgetAccentable()
            if let caption = hero.caption {
                Text(LocalizedStringKey(caption))
                    .font(WidgetType.caption)
                    .foregroundStyle(ink.inkMutedOnSky)
                    .lineLimit(1)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.spoken(hero))
    }

    private var isTimeOnly: Bool {
        if case .at = hero { return true }
        return false
    }


}

/// Footer line in the caption ink, joined with a middle dot.
struct WidgetFooter: View {
    let parts: [String]
    let ink: WidgetInk

    var body: some View {
        Text(parts.filter { !$0.isEmpty }.joined(separator: " · "))
            .font(WidgetType.footer)
            .foregroundStyle(ink.inkMutedOnSky)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

/// Where a row sits against now: done, the one lit, or still ahead.
enum RowState {
    case past, lit, ahead

    @available(iOS 17.0, *)
    static func of(_ prayer: PrayerData, in entry: PrayerHomeScreenEntry, hero: PrayerHero?) -> RowState {
        if let hero, prayer.isSame(as: hero.prayer) { return .lit }
        return prayer.date <= entry.date ? .past : .ahead
    }
}

@available(iOS 17.0, *)
/// One prayer as a row: name at the start, time at the end.
struct PrayerRow: View {
    let prayer: PrayerData
    let hero: PrayerHero?
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk
    var large = false

    var body: some View {
        WidgetDetailRow(
            label: Text(LocalizedStringKey(entry.displayName(prayer))),
            state: RowState.of(prayer, in: entry, hero: hero), ink: ink, large: large,
            spoken: entry.spokenRow(prayer, hero: hero)
        ) {
            WidgetTimeText(date: prayer.date, clock: entry.clock,
                           font: WidgetType.rowTime, smallFont: WidgetType.caption)
        }
    }
}

@available(iOS 17.0, *)
/// The day's arc from Fajr to Isha, with the sun at now. The track and dots sit in
/// the default group and the lit arc and sun in the accent group, so a tinted widget
/// still tells them apart; the layers keep the full-colour order.
struct PrayerBowl: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk
    @Environment(\.layoutDirection) private var direction

    var body: some View {
        ZStack {
            layer { context, arc in
                context.stroke(arc.track, with: .color(ink.track), lineWidth: 2)
                context.stroke(arc.floor, with: .color(ink.hairline), lineWidth: 1)
            }
            layer { context, arc in
                guard let lit = arc.lit else { return }
                context.stroke(lit, with: .color(ink.accent),
                               style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
            }
            .widgetAccentable()
            layer { context, arc in
                for dot in arc.dots {
                    context.fill(Path(ellipseIn: dot.insetBy(dx: -2.6, dy: -2.6)), with: .color(ink.inkMuted))
                }
            }
            layer { context, arc in
                guard let sun = arc.sun else { return }
                context.fill(Path(ellipseIn: sun.insetBy(dx: -13, dy: -13)), with: .color(ink.accent.opacity(0.18)))
                context.fill(Path(ellipseIn: sun.insetBy(dx: -7, dy: -7)), with: .color(ink.accent))
            }
            .widgetAccentable()
        }
        .accessibilityHidden(true)
    }

    /// One drawing layer over the bowl's geometry.
    private func layer(_ draw: @escaping (inout GraphicsContext, BowlArc) -> Void) -> some View {
        Canvas { context, size in
            draw(&context, BowlArc(size: size, rtl: direction == .rightToLeft, entry: entry))
        }
    }
}

@available(iOS 17.0, *)
/// The bowl's geometry: a quadratic arc with the day's prayers placed by time.
private struct BowlArc {
    let track: Path
    let floor: Path
    /// Zero-size rects at each prayer's point on the arc.
    let dots: [CGRect]
    /// The arc from Fajr to now; nil before any prayer has come in.
    let lit: Path?
    /// A zero-size rect at now; nil with no times to place it.
    let sun: CGRect?

    init(size: CGSize, rtl: Bool, entry: PrayerHomeScreenEntry) {
        let w = size.width, h = size.height
        func x(_ v: CGFloat) -> CGFloat { rtl ? w - v : v }
        let start = CGPoint(x: x(w * 0.033), y: h * 0.89)
        let control = CGPoint(x: w / 2, y: -h * 0.39)
        let end = CGPoint(x: x(w * 0.967), y: h * 0.89)
        func point(_ t: CGFloat) -> CGPoint {
            let u = 1 - t
            return CGPoint(x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
                           y: u * u * start.y + 2 * u * t * control.y + t * t * end.y)
        }
        var track = Path()
        track.move(to: start)
        track.addQuadCurve(to: end, control: control)
        self.track = track
        var floor = Path()
        floor.move(to: CGPoint(x: 0, y: h * 0.935))
        floor.addLine(to: CGPoint(x: w, y: h * 0.935))
        self.floor = floor

        let times = entry.prayers.map(\.date)
        guard let first = times.first, let last = times.last, last > first else {
            dots = []; lit = nil; sun = nil
            return
        }
        let span = last.timeIntervalSince(first)
        func t(_ d: Date) -> CGFloat { CGFloat(min(max(d.timeIntervalSince(first) / span, 0), 1)) }
        dots = times.map { CGRect(origin: point(t($0)), size: .zero) }

        // The sun sits on the last prayer that came in; before Fajr, on Isha.
        let now = times.last(where: { $0 <= entry.date }).map(t) ?? 1
        if now > 0 {
            var path = Path()
            path.move(to: start)
            for step in 1...40 { path.addLine(to: point(now * CGFloat(step) / 40)) }
            lit = path
        } else {
            lit = nil
        }
        sun = CGRect(origin: point(now), size: .zero)
    }
}

@available(iOS 17.0, *)
/// The five prayers as columns under the arc.
struct PrayerColumns: View {
    let entry: PrayerHomeScreenEntry
    let hero: PrayerHero?
    let ink: WidgetInk
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        HStack(spacing: 5) {
            ForEach(entry.prayers, id: \.name) { prayer in
                let state = RowState.of(prayer, in: entry, hero: hero)
                VStack(spacing: 3) {
                    if let glyph = WidgetGlyphName(prayer: prayer.name) {
                        WidgetGlyph(name: glyph)
                            .foregroundStyle(state == .lit ? ink.accentText : ink.inkMuted)
                            .widgetAccentable(state == .lit)
                    }
                    Text(LocalizedStringKey(entry.displayName(prayer)))
                        .font(WidgetType.caption)
                        .foregroundStyle(state == .lit ? ink.accentText : ink.inkMutedOnSky)
                    WidgetTimeText(date: prayer.date, clock: entry.clock,
                                   font: WidgetType.font(12.5, .semibold, relativeTo: .caption)
                                       .monospacedDigit(),
                                   smallFont: WidgetType.font(9, .medium, relativeTo: .caption2))
                        .foregroundStyle(state == .lit ? ink.accentText : ink.ink)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
                .padding(.horizontal, 2)
                .background(column(lit: state == .lit))
                .opacity(state == .past ? 0.62 : 1)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(entry.spokenRow(prayer, hero: hero))
            }
        }
    }

    @ViewBuilder
    private func column(lit: Bool) -> some View {
        if lit {
            WidgetLitShape(cornerRadius: WidgetDesignTokens.Radius.control, ink: ink)
        } else {
            RoundedRectangle(cornerRadius: WidgetDesignTokens.Radius.control).fill(ink.surfaceQuiet)
        }
    }
}

// MARK: - Sizes

/// Two columns sharing the width: the leading one `ratio` times the trailing.
struct WidgetSplit<Leading: View, Trailing: View>: View {
    let ratio: CGFloat
    let spacing: CGFloat
    @ViewBuilder let leading: Leading
    @ViewBuilder let trailing: Trailing

    var body: some View {
        GeometryReader { proxy in
            let width = proxy.size.width - spacing
            HStack(alignment: .top, spacing: spacing) {
                leading.frame(width: width * ratio / (ratio + 1))
                trailing.frame(width: width / (ratio + 1))
            }
        }
    }
}

@available(iOS 17.0, *)
struct PrayerSmallView: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk

    // The footer names the time only when the figure is a count.
    private func footer(_ hero: PrayerHero) -> [String] {
        hero.caption == nil ? [entry.city] : [entry.clock.text(hero.prayer.date), entry.city]
    }

    var body: some View {
        if let hero = PrayerHero.of(entry) {
            VStack(alignment: .leading, spacing: 0) {
                PrayerHeroView(hero: hero, entry: entry, showsTime: false, ink: ink,
                               countFont: WidgetType.figureSmall)
                Spacer(minLength: 4)
                WidgetFooter(parts: footer(hero), ink: ink)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            PrayerUnavailableNotice(entry: entry, ink: ink, footer: [entry.city])
        }
    }
}

@available(iOS 17.0, *)
struct PrayerMediumView: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk

    var body: some View {
        let hero = PrayerHero.of(entry)
        WidgetSplit(ratio: 1.05, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                if let hero {
                    PrayerHeroView(hero: hero, entry: entry, showsTime: true, ink: ink)
                    Spacer(minLength: 4)
                    WidgetFooter(parts: [entry.hijri, entry.city], ink: ink)
                } else {
                    PrayerUnavailableNotice(entry: entry, ink: ink, footer: [entry.hijri, entry.city])
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } trailing: {
            VStack(spacing: 1) {
                ForEach(entry.prayers, id: \.name) { prayer in
                    if hero == nil {
                        PrayerDashRow(prayer: prayer, entry: entry, ink: ink)
                    } else {
                        PrayerRow(prayer: prayer, hero: hero,
                                  entry: entry, ink: ink)
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

@available(iOS 17.0, *)
struct PrayerLargeView: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk

    var body: some View {
        if let hero = PrayerHero.of(entry) {
            VStack(alignment: .leading, spacing: 0) {
                PrayerHeroView(hero: hero, entry: entry, showsTime: true, ink: ink)
                // Spare slot height opens sky above the arc; the arc keeps its shape.
                Spacer(minLength: 0)
                PrayerBowl(entry: entry, ink: ink)
                    .frame(height: 92)
                    .padding(.top, 10)
                    .padding(.bottom, 6)
                PrayerColumns(entry: entry, hero: hero, ink: ink)
                WidgetFooter(parts: [entry.hijri, entry.ramadanLine, entry.city], ink: ink)
                    .padding(.top, 12)
            }
        } else {
            PrayerUnavailableHero(entry: entry, ink: ink)
        }
    }
}

@available(iOS 17.0, *)
struct PrayerExtraLargeView: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk

    var body: some View {
        if let hero = PrayerHero.of(entry) {
            WidgetSplit(ratio: 1.1, spacing: 24) {
                VStack(alignment: .leading, spacing: 0) {
                    PrayerHeroView(hero: hero, entry: entry, showsTime: true, ink: ink)
                    PrayerBowl(entry: entry, ink: ink)
                        .frame(height: 120)
                        .padding(.top, 10)
                        .padding(.bottom, 6)
                    Spacer(minLength: 4)
                    WidgetFooter(parts: [entry.hijri, entry.city], ink: ink)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } trailing: {
                VStack(spacing: 4) {
                    ForEach(entry.prayers, id: \.name) { prayer in
                        PrayerRow(prayer: prayer, hero: hero,
                                  entry: entry, ink: ink, large: true)
                    }
                    if !entry.occasions.isEmpty {
                        Spacer().frame(height: 10)
                        ForEach(entry.occasions, id: \.id) { occasion in
                            OccasionRow(occasion: occasion, entry: entry, ink: ink)
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            }
        } else {
            PrayerUnavailableHero(entry: entry, ink: ink)
        }
    }
}

@available(iOS 17.0, *)
/// An upcoming occasion and how far off it is.
struct OccasionRow: View {
    let occasion: ImportantDayItem
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk

    var body: some View {
        HStack(spacing: 8) {
            Text(NSLocalizedString("occasion.\(occasion.id)", comment: ""))
                .foregroundStyle(ink.inkMutedOnSky)
            Spacer(minLength: 4)
            if let phrase = entry.whenText(occasion) {
                Text(phrase).foregroundStyle(ink.ink).layoutPriority(1)
            }
        }
        .font(WidgetType.font(13, .medium, relativeTo: .footnote))
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .padding(.horizontal, 10)
        .padding(.vertical, 3)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Unavailable: never a time

@available(iOS 17.0, *)
/// "No times for today" and what to do, with no time drawn anywhere.
struct PrayerUnavailableNotice: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk
    let footer: [String]

    var body: some View {
        WidgetUnavailableNotice(ink: ink, footer: footer)
    }
}

@available(iOS 17.0, *)
/// The large hero with dashes in place of the name and the figure.
struct PrayerUnavailableHero: View {
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk
    var showsFooter = true

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("—").font(WidgetType.subject).foregroundStyle(ink.inkMuted)
            Text(verbatim: "–:––")
                .font(WidgetType.figure)
                .foregroundStyle(ink.inkMuted)
                .environment(\.layoutDirection, .leftToRight)
            Text(LocalizedStringKey("widget_unavailable_title"))
                .font(WidgetType.noticeTitle)
                .foregroundStyle(ink.ink)
                .padding(.top, 6)
            Text(LocalizedStringKey("widget_unavailable_body"))
                .font(WidgetType.noticeBody)
                .foregroundStyle(ink.inkMutedOnSky)
                .padding(.top, 4)
            if showsFooter {
                Spacer(minLength: 8)
                WidgetFooter(parts: [entry.hijri, entry.city], ink: ink)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: showsFooter ? .infinity : nil, alignment: .topLeading)
    }
}

@available(iOS 17.0, *)
/// A prayer's name with dashes where its time would be.
struct PrayerDashRow: View {
    let prayer: PrayerData
    let entry: PrayerHomeScreenEntry
    let ink: WidgetInk

    var body: some View {
        HStack {
            Text(LocalizedStringKey(prayer.name))
                .font(WidgetType.rowLabel)
                .foregroundStyle(ink.inkMutedOnSky)
            Spacer(minLength: 4)
            Text(verbatim: "–:––")
                .font(WidgetType.rowTime)
                .foregroundStyle(ink.inkMuted)
        }
        .lineLimit(1)
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
    }
}

@available(iOS 17.0, *)
extension PrayerHomeScreenEntry {
    /// "in 12 days", "tomorrow" or "today", in the widget's digits.
    func whenText(_ occasion: ImportantDayItem) -> String? {
        clock.occasionWhen(occasion, from: date)
    }

    /// "Ramadan in 60 days", when Ramadan is among the coming occasions.
    var ramadanLine: String {
        guard !isRamadan,
              let ramadan = occasions.first(where: { $0.id == "ramadan" }) else { return "" }
        return clock.occasionLine(ramadan, from: date) ?? ""
    }
}
