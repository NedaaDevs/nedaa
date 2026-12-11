import SwiftUI
import WidgetKit

// MARK: - Widget Definition

@available(iOS 16.0, *)
struct QadaHomeScreen: Widget {
    let kind: String = "QadaHomeScreen"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: QadaHomeScreenProvider()) { entry in
            QadaHomeScreenEntryView(entry: entry)
                .standByAware()
                .widgetSky(entry.phase)
        }
        .configurationDisplayName(NSLocalizedString("qadaTrackerWidgetTitle", comment: ""))
        .description(NSLocalizedString("qadaTrackerWidgetDesc", comment: ""))
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabledIfAvailable()
    }
}

// MARK: - Timeline Entry

@available(iOS 16.0, *)
struct QadaHomeScreenEntry: TimelineEntry, RedactableEntry {
    let date: Date
    var phase: WidgetPhase?
    let totalRemaining: Int
    let totalCompleted: Int
    /// "Ramadan in 60 days", while Ramadan is ahead.
    var ramadanLine: String?
    var clock = WidgetClock(westernNumerals: true, timeZone: .current)
    var isUnavailable = false

    var totalFasts: Int { totalRemaining + totalCompleted }

    var state: QadaWidgetState { .of(remaining: totalRemaining, completed: totalCompleted) }

    var progress: Double {
        totalFasts > 0 ? Double(totalCompleted) / Double(totalFasts) : 0
    }

    /// The count drawn large and the words under it; a sentence that does
    /// not start with the count, such as "بقي يومان للقضاء", shows alone.
    var remaining: (figure: String?, caption: String) {
        let caption = clock.count("widget_qada_remaining_caption", totalRemaining)
        let figure = String(format: "%lld", locale: clock.locale, totalRemaining)
        guard caption.hasPrefix(figure + " ") else { return (nil, caption) }
        return (figure, String(caption.dropFirst(figure.count + 1)))
    }

    var madeUp: String {
        clock.count("widget_qada_made_up", totalCompleted, totalFasts)
    }

    static var preview: QadaHomeScreenEntry {
        QadaHomeScreenEntry(date: Date(), totalRemaining: 7, totalCompleted: 2)
    }
}

// MARK: - Timeline Provider

@available(iOS 16.0, *)
struct QadaHomeScreenProvider: TimelineProvider {
    func placeholder(in context: Context) -> QadaHomeScreenEntry {
        QadaHomeScreenEntry.preview.markedUnavailable
    }

    func getSnapshot(in context: Context, completion: @escaping (QadaHomeScreenEntry) -> Void) {
        let day = WidgetDay.read()
        completion(entry(at: Date(), day: day, summary: QadaDataService().getQadaSummary()))
    }

    // One read, redrawn at each sky change and city midnight; the app
    // reloads the widget when a fast is recorded.
    func getTimeline(in context: Context, completion: @escaping (Timeline<QadaHomeScreenEntry>) -> Void) {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "QadaHomeScreen") }
        let day = WidgetDay.read()
        let summary = QadaDataService().getQadaSummary()
        let entries = day.redraws(from: Date()).map { entry(at: $0, day: day, summary: summary) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    func entry(at date: Date, day: WidgetDay, summary: QadaSummary?) -> QadaHomeScreenEntry {
        var entry = QadaHomeScreenEntry.real(
            summary.map {
                QadaHomeScreenEntry(date: date, totalRemaining: $0.totalMissed, totalCompleted: $0.totalCompleted)
            },
            orUnavailable: .preview
        )
        entry.phase = day.phase(at: date)
        entry.ramadanLine = day.occasionLine("ramadan", from: date)
        entry.clock = day.clock
        return entry
    }
}

// MARK: - Views

@available(iOS 16.0, *)
struct QadaHomeScreenEntryView: View {
    let entry: QadaHomeScreenEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        WidgetFace { ink in
            switch family {
            case .systemMedium:
                WidgetSplit(ratio: 1.05, spacing: 16) {
                    count(ink)
                } trailing: {
                    progress(ink).frame(maxHeight: .infinity, alignment: .center)
                }
            case .systemLarge:
                VStack(alignment: .leading, spacing: 16) {
                    // Grows past 126 pt with the text size, so no line shrinks.
                    count(ink).frame(minHeight: 126).fixedSize(horizontal: false, vertical: true)
                    progress(ink)
                    Spacer(minLength: 0)
                }
            default:
                count(ink)
            }
        }
        .unavailable(entry.isUnavailable)
        .widgetURL(URL(string: "myapp:///qada"))
    }

    /// The fasts left, or the done or empty notice when none are.
    @ViewBuilder
    private func count(_ ink: WidgetInk) -> some View {
        if entry.state == .counting {
            let remaining = entry.remaining
            VStack(alignment: .leading, spacing: 0) {
                if let figure = remaining.figure {
                    Text(figure)
                        .font(WidgetType.figureLarge)
                        .foregroundStyle(ink.accentText)
                        .minimumScaleFactor(0.5)
                        .padding(.top, 4)
                    Text(remaining.caption)
                        .font(WidgetType.detail)
                        .foregroundStyle(ink.inkMutedOnSky)
                } else {
                    Text(remaining.caption)
                        .font(WidgetType.figureSmall)
                        .foregroundStyle(ink.accentText)
                        .lineLimit(3)
                        .padding(.top, 4)
                }
                Spacer(minLength: 0)
                WidgetFooter(parts: [entry.ramadanLine ?? ""], ink: ink)
            }
            .lineLimit(1)
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            let done = entry.state == .done
            VStack(alignment: .leading, spacing: 0) {
                if done {
                    WidgetGlyph(name: .check, size: 26).foregroundStyle(ink.accent)
                } else {
                    WidgetGlyph(name: .qada, size: 26).foregroundStyle(ink.inkMutedOnSky)
                }
                Spacer(minLength: 0)
                Text(LocalizedStringKey(done ? "widget_qada_zero" : "widget_qada_empty"))
                    .font(WidgetType.noticeTitle)
                    .foregroundStyle(ink.ink)
                if done {
                    Text(LocalizedStringKey("widget_qada_zero_body"))
                        .font(WidgetType.noticeBody)
                        .foregroundStyle(ink.inkMutedOnSky)
                        .padding(.top, 4)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// How many are made up of all recorded.
    @ViewBuilder
    private func progress(_ ink: WidgetInk) -> some View {
        if entry.totalFasts > 0 {
            VStack(alignment: .leading, spacing: 0) {
                Text(entry.madeUp)
                    .font(WidgetType.detailStrong)
                    .foregroundStyle(ink.ink)
                    .minimumScaleFactor(0.7)
                WidgetBar(value: entry.progress, ink: ink)
            }
            .lineLimit(1)
        }
    }
}
