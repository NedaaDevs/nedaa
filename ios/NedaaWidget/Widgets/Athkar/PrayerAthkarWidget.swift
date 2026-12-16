import SwiftUI
import WidgetKit
import AppIntents

// MARK: - Widget Configuration Intent

@available(iOS 17.0, *)
struct PrayerAthkarConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "widget_prayer_athkar_settings"
    static var description = IntentDescription("widget_prayer_athkar_settings_desc")

    @Parameter(title: "widget_show_countdown", default: true)
    var showCountdown: Bool

    @Parameter(title: "widget_show_sunrise", default: false)
    var showSunrise: Bool
}

// MARK: - Timeline Entry

@available(iOS 17.0, *)
/// A prayer entry with the day's athkar beside it.
struct PrayerAthkarEntry: TimelineEntry {
    let prayer: PrayerHomeScreenEntry
    let athkar: AthkarProgressEntry

    var date: Date { athkar.date }
    var relevance: TimelineEntryRelevance? { prayer.relevance }

    static var preview: PrayerAthkarEntry {
        let prayer = PrayerHomeScreenEntry.preview
        let summary = AthkarSummary(
            morningCompleted: true, eveningCompleted: false, currentStreak: 7,
            longestStreak: 15, totalItems: 10, completedItems: 7
        )
        return PrayerAthkarEntry(
            prayer: prayer,
            athkar: AthkarProgressEntry(
                date: prayer.date, phase: prayer.phase,
                session: AthkarPeriods.at(prayer.date, spans: [], timeZone: .current).session,
                summary: summary, clock: prayer.clock
            )
        )
    }
}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
struct PrayerAthkarProvider: AppIntentTimelineProvider {
    typealias Entry = PrayerAthkarEntry
    typealias Intent = PrayerAthkarConfigurationIntent

    func placeholder(in context: Context) -> PrayerAthkarEntry {
        PrayerAthkarEntry.preview
    }

    func snapshot(for configuration: PrayerAthkarConfigurationIntent, in context: Context) async -> PrayerAthkarEntry {
        let prayer = PrayerEntries.snapshot(
            showSunrise: configuration.showSunrise, showTimer: configuration.showCountdown,
            showRamadanLabels: false, isPreview: context.isPreview
        )
        let zone = WidgetDay.read().context.timeZone
        let period = AthkarPeriods.at(prayer.date, spans: AthkarPeriods.read(), timeZone: zone)
        return Self.entry(prayer, period: period, summary: AthkarDataService().getAthkarSummary(day: period.day))
    }

    // The prayer entries through the first turn after the city's midnight,
    // plus each turn; a late midnight read still shows the morning at Fajr.
    func timeline(for configuration: PrayerAthkarConfigurationIntent, in context: Context) async -> Timeline<PrayerAthkarEntry> {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "PrayerAthkarWidget") }
        let now = Date()
        let prayers = PrayerEntries.timeline(
            showSunrise: configuration.showSunrise, showTimer: configuration.showCountdown,
            showRamadanLabels: false, from: now
        )
        let day = WidgetDay.read()
        let spans = AthkarPeriods.read()
        let zone = day.context.timeZone
        let summaries = AthkarSummaries()
        let entry = { (prayer: PrayerHomeScreenEntry, date: Date) -> PrayerAthkarEntry in
            let period = AthkarPeriods.at(date, spans: spans, timeZone: zone)
            return Self.entry(prayer, at: date, period: period, summary: summaries[period.day])
        }
        let calendar = day.calendar
        let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))!
        let end = AthkarPeriods.firstTurn(atOrAfter: midnight, spans: spans, timeZone: zone)
        let shown = prayers.entries.filter { $0.date <= end }
        var entries = (shown.isEmpty ? Array(prayers.entries.prefix(1)) : shown).map { entry($0, $0.date) }
        let turns = AthkarPeriods.turns(from: now, through: end, spans: spans, timeZone: zone)
        for split in AthkarPeriods.splits(shown.map(\.date), at: turns) {
            entries.append(entry(shown[split.index], split.at))
        }
        entries.sort { $0.date < $1.date }
        let cut = shown.count < prayers.entries.count
        return Timeline(entries: entries, policy: cut ? .after(midnight) : prayers.policy)
    }

    /// The athkar at `date`, beside the prayer entry in force then.
    static func entry(
        _ prayer: PrayerHomeScreenEntry, at date: Date? = nil, period: AthkarPeriod, summary: AthkarSummary
    ) -> PrayerAthkarEntry {
        let date = date ?? prayer.date
        return PrayerAthkarEntry(
            prayer: prayer,
            athkar: AthkarProgressEntry(
                date: date, phase: prayer.phase,
                session: period.session, summary: summary, clock: prayer.clock
            )
        )
    }
}

// MARK: - Views

@available(iOS 17.0, *)
/// The prayer hero beside both athkar sessions.
struct PrayerAthkarMediumView: View {
    let entry: PrayerAthkarEntry
    let ink: WidgetInk

    var body: some View {
        let prayer = entry.prayer
        WidgetSplit(ratio: 1.05, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                if let hero = PrayerHero.of(prayer) {
                    PrayerHeroView(hero: hero, entry: prayer, showsTime: true, ink: ink)
                    Spacer(minLength: 4)
                    WidgetFooter(parts: [prayer.city], ink: ink)
                } else {
                    PrayerUnavailableNotice(entry: prayer, ink: ink, footer: [prayer.city])
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } trailing: {
            PrayerAthkarSessions(entry: entry.athkar, ink: ink)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}

@available(iOS 17.0, *)
/// The prayer hero over the day's columns, then both athkar sessions.
struct PrayerAthkarLargeView: View {
    let entry: PrayerAthkarEntry
    let ink: WidgetInk

    var body: some View {
        let prayer = entry.prayer
        VStack(alignment: .leading, spacing: 0) {
            if let hero = PrayerHero.of(prayer) {
                PrayerHeroView(hero: hero, entry: prayer, showsTime: true, ink: ink)
                PrayerColumns(entry: prayer, hero: hero, ink: ink).padding(.top, 14)
            } else {
                PrayerUnavailableHero(entry: prayer, ink: ink, showsFooter: false)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 16)
            PrayerAthkarSessions(entry: entry.athkar, ink: ink)
            WidgetFooter(parts: [prayer.hijri, prayer.city], ink: ink)
                .padding(.top, 12)
        }
    }
}

@available(iOS 16.0, *)
/// "Athkar" over the morning and evening rows, the streak under them.
struct PrayerAthkarSessions: View {
    let entry: AthkarProgressEntry
    let ink: WidgetInk

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                WidgetGlyph(name: .book).foregroundStyle(ink.accent)
                Text(LocalizedStringKey("athkar"))
                    .font(WidgetType.session)
                    .foregroundStyle(ink.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            AthkarSessionRows(entry: entry, ink: ink)
            if let streak = entry.streak {
                WidgetFooter(parts: [streak], ink: ink)
            }
        }
    }
}

// MARK: - Widget Configuration

@available(iOS 17.0, *)
struct PrayerAthkarWidget: Widget {
    let kind: String = "PrayerAthkarWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: PrayerAthkarConfigurationIntent.self, provider: PrayerAthkarProvider()) { entry in
            PrayerAthkarWidgetEntryView(entry: entry)
                .standByAware()
                .widgetSky(entry.prayer.phase)
        }
        .configurationDisplayName(NSLocalizedString("prayer_athkar_widget_title", comment: "Prayer & Athkar"))
        .description(NSLocalizedString("prayer_athkar_widget_desc", comment: "View next prayer time and daily Athkar progress together"))
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

@available(iOS 17.0, *)
struct PrayerAthkarWidgetEntryView: View {
    @Environment(\.widgetFamily) var family
    let entry: PrayerAthkarEntry

    var body: some View {
        WidgetFace { ink in
            if family == .systemLarge {
                PrayerAthkarLargeView(entry: entry, ink: ink)
            } else {
                PrayerAthkarMediumView(entry: entry, ink: ink)
            }
        }
        .widgetURL(URL(string: "\(AppLink.scheme):///"))
    }
}

// MARK: - Previews

#if swift(>=5.9)
@available(iOS 17.0, *)
#Preview(as: .systemMedium) {
    PrayerAthkarWidget()
} timeline: {
    PrayerAthkarEntry.preview
}

@available(iOS 17.0, *)
#Preview(as: .systemLarge) {
    PrayerAthkarWidget()
} timeline: {
    PrayerAthkarEntry.preview
}
#endif
