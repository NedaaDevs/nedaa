import SwiftUI
import WidgetKit

// MARK: - Entry

@available(iOS 17.0, *)
/// One place at one moment: its sky, its clock and its next prayer.
struct PlaceBand: Identifiable {
    let id: String
    let name: String
    /// Whether it is the user's own place.
    let own: Bool
    let clock: WidgetClock
    let phase: WidgetPhase?
    /// Nil when no stored day holds it.
    let next: PrayerData?
}

@available(iOS 17.0, *)
struct PlacesEntry: TimelineEntry {
    let date: Date
    /// The user's own place, then the saved ones.
    let bands: [PlaceBand]

    /// Four places at a working hour, for the gallery.
    static var preview: PlacesEntry {
        let now = Date()
        let sample: [(name: String, zone: String, prayer: String, hours: Double, phase: WidgetPhase)] = [
            ("Makkah", "Asia/Riyadh", "asr", 1, .day), ("London", "Europe/London", "dhuhr", 2, .day),
            ("Kuala Lumpur", "Asia/Kuala_Lumpur", "isha", 1, .maghrib), ("New York", "America/New_York", "fajr", 2, .night),
        ]
        return PlacesEntry(date: now, bands: sample.enumerated().map { index, place in
            PlaceBand(
                id: place.name, name: place.name, own: index == 0,
                clock: WidgetClock(westernNumerals: true, timeZone: TimeZone(identifier: place.zone) ?? .current),
                phase: place.phase, next: PrayerData(name: place.prayer, date: now.addingTimeInterval(place.hours * 3600))
            )
        })
    }
}

// MARK: - Timeline

@available(iOS 17.0, *)
/// One place's stored days, read once for a whole timeline.
struct PlaceDays {
    let place: SavedPlace?
    let config: WidgetConfig
    let timeZone: TimeZone
    let times: [PrayerData]

    init(_ place: SavedPlace?, config: WidgetConfig, now: Date) {
        self.place = place
        self.config = config
        timeZone = place?.timeZone ?? PrayerTimelineUtils.cityTimeZone()
        let service = PrayerDataService(place: place)
        let calendar = PrayerTimelineUtils.calendar(in: timeZone)
        times = (-1...2)
            .compactMap { calendar.date(byAdding: .day, value: $0, to: now) }
            .flatMap { service.getDayPrayerTimes(for: $0) ?? [] }
    }

    func band(at date: Date) -> PlaceBand {
        PlaceBand(
            id: place?.id ?? "own", name: place?.name ?? config.city, own: place == nil,
            clock: WidgetClock(westernNumerals: config.useWesternNumerals, timeZone: timeZone),
            phase: WidgetPhase.at(date, times: times),
            next: times.first { $0.date > date && $0.name != "sunrise" }
        )
    }

    /// When the band changes: its sky or its next prayer.
    func redraws(from now: Date) -> [Date] {
        WidgetPhase.redraws(
            from: now, adding: times.map(\.date), times: times, calendar: PrayerTimelineUtils.calendar(in: timeZone)
        )
    }
}

@available(iOS 17.0, *)
struct PlacesProvider: TimelineProvider {
    /// The most bands that stay easy to read.
    static let mostBands = 5

    func placeholder(in context: Context) -> PlacesEntry { .preview }

    func getSnapshot(in context: Context, completion: @escaping (PlacesEntry) -> Void) {
        let now = Date()
        let entry = self.entry(at: now, of: days(now: now))
        completion(context.isPreview && entry.bands.count < 2 ? .preview : entry)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PlacesEntry>) -> Void) {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: PlacesWidget.kind) }
        let now = Date()
        let days = self.days(now: now)
        let dates = Set(days.flatMap { $0.redraws(from: now) }).sorted()
        completion(Timeline(entries: dates.map { entry(at: $0, of: days) }, policy: .atEnd))
    }

    func days(now: Date) -> [PlaceDays] {
        let saved = DatabaseService().getSavedPlaces().prefix(Self.mostBands - 1)
        let config = WidgetConfigService.read()
        return ([nil] + saved.map(Optional.some)).map { PlaceDays($0, config: config, now: now) }
    }

    func entry(at date: Date, of days: [PlaceDays]) -> PlacesEntry {
        PlacesEntry(date: date, bands: days.map { $0.band(at: date) })
    }
}

// MARK: - Widget

@available(iOS 17.0, *)
/// Every place at once: each under its own sky, with its next prayer.
struct PlacesWidget: Widget {
    static let kind = "PlacesWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: Self.kind, provider: PlacesProvider()) { entry in
            PlacesWidgetView(entry: entry)
                .standByAware()
                .widgetSky(entry.bands.first?.phase)
                .widgetURL(URL(string: "\(AppLink.scheme):///places"))
        }
        .configurationDisplayName(NSLocalizedString("widget_places_title", comment: ""))
        .description(NSLocalizedString("widget_places_desc", comment: ""))
        .supportedFamilies([.systemLarge])
        .contentMarginsDisabled()
    }
}

@available(iOS 17.0, *)
struct PlacesWidgetView: View {
    let entry: PlacesEntry

    var body: some View {
        if entry.bands.count > 1 {
            VStack(spacing: 0) {
                ForEach(entry.bands) { band in
                    PlaceBandView(band: band, now: entry.date)
                        .placeScheme(band.phase)
                }
            }
        } else {
            WidgetFace { ink in
                Text(LocalizedStringKey("widget_places_empty"))
                    .font(WidgetType.noticeTitle)
                    .foregroundStyle(ink.ink)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
            }
        }
    }
}

@available(iOS 17.0, *)
/// The place and its clock at the start; its next prayer, and that moment by your clock, at the end.
private struct PlaceBandView: View {
    let band: PlaceBand
    let now: Date
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.showsBackground) private var showsBackground

    var body: some View {
        let ink = WidgetInk.forScheme(showsBackground ? colorScheme : .dark)
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(band.name)
                    .font(WidgetType.session)
                    .foregroundStyle(ink.ink)
                    .minimumScaleFactor(0.7)
                clock
                    .font(WidgetType.detail)
                    .foregroundStyle(ink.inkMutedOnSky)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 1) {
                if let next = band.next {
                    nextPrayer(next, ink: ink)
                    if !band.own, let yours = band.clock.yourTime(next.date, from: now) {
                        Text(yours)
                            .font(WidgetType.detail)
                            .foregroundStyle(ink.inkMutedOnSky)
                    }
                } else {
                    Text(LocalizedStringKey("widget_unavailable_title"))
                        .font(WidgetType.detail)
                        .foregroundStyle(ink.inkMutedOnSky)
                }
            }
            .layoutPriority(1)
        }
        .lineLimit(1)
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // Tinted and clear modes drop the sky, as they drop the widget's own.
        .background { if showsBackground { WidgetSky(phase: band.phase) } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    /// The time there now. It ticks by itself, which needs iOS 18; before that
    /// a still time would soon be wrong, so none is drawn.
    @ViewBuilder
    private var clock: some View {
        if band.own {
            Text(LocalizedStringKey("widget_places_own"))
        } else if #available(iOS 18.0, *) {
            // A ticking text formats in the environment's zone, not in its format's.
            Text(.currentDate, format: Date.FormatStyle(
                date: .omitted, time: .shortened, locale: band.clock.locale,
                calendar: band.clock.calendar, timeZone: band.clock.timeZone
            ))
            .environment(\.timeZone, band.clock.timeZone)
            .environment(\.locale, band.clock.locale)
        }
    }

    private func nextPrayer(_ prayer: PrayerData, ink: WidgetInk) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            if let glyph = WidgetGlyphName(prayer: prayer.name) {
                WidgetGlyph(name: glyph, size: 16)
                    .foregroundStyle(ink.accent)
                    .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 5 }
            }
            Text(LocalizedStringKey(prayer.name))
                .font(WidgetType.subjectTime)
                .foregroundStyle(ink.accentText)
            WidgetTimeText(date: prayer.date, clock: band.clock, font: WidgetType.subjectTime,
                           smallFont: WidgetType.caption)
                .foregroundStyle(ink.ink)
        }
        .widgetAccentable()
    }

    private var spoken: String {
        guard let next = band.next else {
            return "\(band.name), \(NSLocalizedString("widget_unavailable_title", comment: ""))"
        }
        let prayer = String(
            format: NSLocalizedString("a11y_prayer_time", comment: ""),
            NSLocalizedString(next.name, comment: ""), band.clock.spoken(next.date, sunset: nil)
        )
        let yours = band.own ? nil : band.clock.yourTime(next.date, from: now, spoken: true)
        return [band.name, prayer, yours].compactMap { $0 }.joined(separator: ", ")
    }
}

#if swift(>=5.9)
@available(iOS 17.0, *)
#Preview(as: .systemLarge) {
    PlacesWidget()
} timeline: {
    PlacesEntry.preview
}
#endif
