import SwiftUI
import WidgetKit

// MARK: - Timeline Entry

/// An occasion as the widget shows it: "Ramadan" and "in 60 days".
struct HijriOccasion {
    let name: String
    let when: String
    let line: String
}

struct ImportantDaysEntry: TimelineEntry {
    let date: Date
    let phase: WidgetPhase?
    /// "Thursday"
    let weekday: String
    /// "1 Rajab"
    let day: String
    /// "1448 AH"
    let year: String
    /// "10 December 2026"
    let gregorian: String
    /// Soonest first, three at most.
    let occasions: [HijriOccasion]
    let soonestDays: Int?

    var relevance: TimelineEntryRelevance? {
        TimelineEntryRelevance(score: (soonestDays ?? 2) <= 1 ? 1 : 0.25, duration: 86400)
    }
}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
struct ImportantDaysProvider: TimelineProvider {
    func placeholder(in context: Context) -> ImportantDaysEntry {
        entry(at: Date(), day: WidgetDay.read())
    }

    func getSnapshot(in context: Context, completion: @escaping (ImportantDaysEntry) -> Void) {
        completion(entry(at: Date(), day: WidgetDay.read()))
    }

    // A new entry at each city midnight and sky change; the app reloads it
    // when the date settings or the occasions change.
    func getTimeline(in context: Context, completion: @escaping (Timeline<ImportantDaysEntry>) -> Void) {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "ImportantDaysWidget") }
        let day = WidgetDay.read()
        let entries = day.redraws(from: Date()).map { entry(at: $0, day: day) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    func entry(at date: Date, day: WidgetDay) -> ImportantDaysEntry {
        let clock = day.clock
        let offset = day.context.config.hijriDaysOffset
        let upcoming = day.occasions(from: date)
        return ImportantDaysEntry(
            date: date,
            phase: day.phase(at: date),
            weekday: clock.weekday(date),
            day: clock.hijri(date, offsetDays: offset, format: "d MMMM"),
            year: clock.hijri(date, offsetDays: offset, format: "y G"),
            gregorian: clock.gregorian(date),
            occasions: upcoming.prefix(3).compactMap { item in
                guard let when = clock.occasionWhen(item, from: date),
                      let line = clock.occasionLine(item, from: date) else { return nil }
                return HijriOccasion(
                    name: NSLocalizedString("occasion.\(item.id)", comment: ""),
                    when: when, line: line
                )
            },
            soonestDays: upcoming.first.flatMap {
                ImportantDaysDataService.daysUntil($0.dateISO, from: date, calendar: day.calendar)
            }
        )
    }
}

// MARK: - Views

@available(iOS 17.0, *)
struct ImportantDaysWidgetView: View {
    let entry: ImportantDaysEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        WidgetFace { ink in
            if family == .systemMedium {
                WidgetSplit(ratio: 0.5, spacing: 16) {
                    date(ink, footer: Text(entry.gregorian).foregroundStyle(ink.inkMutedOnSky))
                } trailing: {
                    VStack(spacing: 1) {
                        ForEach(Array(entry.occasions.enumerated()), id: \.offset) { index, occasion in
                            WidgetDetailRow(
                                label: Text(occasion.name),
                                state: index == 0 ? .lit : .ahead, ink: ink, labelScale: 0.9
                            ) {
                                Text(occasion.when)
                            }
                        }
                    }
                    .frame(maxHeight: .infinity)
                }
            } else {
                date(ink, footer: smallFooter(ink))
            }
        }
        .widgetURL(URL(string: "\(AppLink.scheme):///hijri-calendar"))
    }

    // The soonest occasion, or the Gregorian date when none is ahead.
    private func smallFooter(_ ink: WidgetInk) -> Text {
        if let occasion = entry.occasions.first {
            return Text(occasion.line).font(WidgetType.detailStrong).foregroundStyle(ink.accentText)
        }
        return Text(entry.gregorian).foregroundStyle(ink.inkMutedOnSky)
    }

    private func date(_ ink: WidgetInk, footer: Text) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(entry.weekday)
                .font(WidgetType.detail)
                .foregroundStyle(ink.inkMutedOnSky)
            HijriDayText(day: entry.day)
                .foregroundStyle(ink.ink)
                .padding(.vertical, 2)
            Text(entry.year)
                .font(WidgetType.detailStrong)
                .foregroundStyle(ink.inkMutedOnSky)
            Spacer(minLength: 0)
            footer
                .font(WidgetType.footer)
                .minimumScaleFactor(0.7)
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// "16 Jumada al-Awwal" on one line while it fits, else its last word on a second.
@available(iOS 17.0, *)
private struct HijriDayText: View {
    let day: String

    private static let oneLineSizes: [CGFloat] = [26, 22, 19, 16]

    private var twoLines: String {
        guard let space = day.lastIndex(of: " ") else { return day }
        return day.replacingCharacters(in: space...space, with: "\n")
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            ForEach(Self.oneLineSizes, id: \.self) { size in
                Text(day).font(WidgetType.font(size, .bold, relativeTo: .title))
            }
            Text(twoLines)
                .font(WidgetType.font(20, .bold, relativeTo: .title))
                .lineLimit(2)
                .minimumScaleFactor(0.6)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(day)
    }
}

// MARK: - Widget Definition

@available(iOSApplicationExtension 17.0, *)
struct ImportantDaysWidget: Widget {
    let kind: String = "ImportantDaysWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ImportantDaysProvider()) { entry in
            ImportantDaysWidgetView(entry: entry)
                .standByAware()
                .widgetSky(entry.phase)
        }
        .configurationDisplayName(NSLocalizedString("importantDaysWidgetTitle", comment: ""))
        .description(NSLocalizedString("importantDaysWidgetDesc", comment: ""))
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}
