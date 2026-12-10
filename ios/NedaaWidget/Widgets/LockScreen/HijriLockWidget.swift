import SwiftUI
import WidgetKit

// MARK: - Timeline Entry

struct HijriLockEntry: TimelineEntry {
    let date: Date
    /// "Thursday 1 Rajab 1448"
    let fullDate: String
    /// "1 Rajab"
    let dayAndMonth: String
    /// "Ramadan in 60 days", soonest first, two at most.
    let occasions: [String]
}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
struct HijriLockProvider: TimelineProvider {
    func placeholder(in context: Context) -> HijriLockEntry {
        entry(at: Date(), context: WidgetContext.read())
    }

    func getSnapshot(in context: Context, completion: @escaping (HijriLockEntry) -> Void) {
        completion(entry(at: Date(), context: WidgetContext.read()))
    }

    // A new entry each midnight; the app reloads it when the date settings change.
    func getTimeline(in context: Context, completion: @escaping (Timeline<HijriLockEntry>) -> Void) {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "HijriLockWidget") }
        let now = Date()
        let widgetContext = WidgetContext.read()
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = widgetContext.timeZone
        let midnights = (1...2).compactMap {
            calendar.date(byAdding: .day, value: $0, to: calendar.startOfDay(for: now))
        }
        let entries = ([now] + midnights).map { entry(at: $0, context: widgetContext) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    private func entry(at date: Date, context: WidgetContext) -> HijriLockEntry {
        let clock = WidgetClock(
            westernNumerals: context.config.useWesternNumerals, timeZone: context.timeZone
        )
        let offset = context.config.hijriDaysOffset
        return HijriLockEntry(
            date: date,
            fullDate: "\(clock.weekday(date)) \(clock.hijri(date, offsetDays: offset))",
            dayAndMonth: clock.hijri(date, offsetDays: offset, format: "d MMMM"),
            occasions: context.occasions.compactMap { clock.occasionLine($0, from: date) }
                .prefix(2).map { $0 }
        )
    }
}

// MARK: - Views

@available(iOSApplicationExtension 17.0, *)
struct HijriLockView: View {
    let entry: HijriLockEntry

    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            if family == .accessoryInline {
                Label {
                    Text(entry.fullDate)
                } icon: {
                    Image(systemName: "moon")
                }
            } else {
                rectangle
            }
        }
        .widgetURL(URL(string: "myapp:///hijri-calendar"))
        .widgetBackground(Color.clear)
    }

    /// The day and month, then the coming occasions, or the weekday without any.
    private var rectangle: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(entry.dayAndMonth)
                .font(WidgetType.font(15, .bold, relativeTo: .headline))
            let lines = entry.occasions.isEmpty ? [entry.fullDate] : entry.occasions
            ForEach(Array(lines.enumerated()), id: \.offset) { index, line in
                Text(line)
                    .font(WidgetType.font(13, .medium, relativeTo: .footnote))
                    .opacity(index == 0 ? 0.85 : 0.6)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Widget

@available(iOSApplicationExtension 17.0, *)
struct HijriLockWidget: Widget {
    let kind: String = "HijriLockWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: HijriLockProvider()) { entry in
            HijriLockView(entry: entry)
        }
        .configurationDisplayName(NSLocalizedString("widget_hijri_date_title", comment: ""))
        .description(NSLocalizedString("widget_hijri_date_desc", comment: ""))
        .supportedFamilies([.accessoryInline, .accessoryRectangular])
        .contentMarginsDisabledIfAvailable()
    }
}
