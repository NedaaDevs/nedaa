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
    /// An open batch has a day to record.
    var canRecord = false
    /// The day the widget recorded, while Undo may reverse it.
    var undoable: QadaRecordedDay?

    var totalFasts: Int { totalRemaining + totalCompleted }

    var state: QadaWidgetState { .of(remaining: totalRemaining, completed: totalCompleted) }

    var progress: Double {
        totalFasts > 0 ? Double(totalCompleted) / Double(totalFasts) : 0
    }

    /// The fasts left: "12" over "days to make up", or "بقي يومان للقضاء".
    var remaining: WidgetFigure {
        clock.figure("widget_qada_remaining_caption", totalRemaining)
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
        let now = Date()
        completion(entry(at: now, day: day, summary: QadaDataService().getQadaSummary(), offer: QadaRecordService.offer(now: now)))
    }

    // One read, redrawn at each sky change, city midnight and the end of Undo;
    // the app and the widget's own buttons reload it after a write.
    func getTimeline(in context: Context, completion: @escaping (Timeline<QadaHomeScreenEntry>) -> Void) {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "QadaHomeScreen") }
        let now = Date()
        let day = WidgetDay.read()
        let summary = QadaDataService().getQadaSummary()
        let offer = QadaRecordService.offer(now: now)
        let undoEnds = offer.undoable.map { [$0.at.addingTimeInterval(QadaRecordRule.undoWindow)] } ?? []
        let entries = day.redraws(from: now, adding: undoEnds).map {
            entry(at: $0, day: day, summary: summary, offer: offer)
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    func entry(at date: Date, day: WidgetDay, summary: QadaSummary?, offer: QadaRecordOffer = QadaRecordOffer()) -> QadaHomeScreenEntry {
        var entry = QadaHomeScreenEntry.real(
            summary.map {
                QadaHomeScreenEntry(date: date, totalRemaining: $0.totalMissed, totalCompleted: $0.totalCompleted)
            },
            orUnavailable: .preview
        )
        entry.phase = day.phase(at: date)
        entry.ramadanLine = day.occasionLine("ramadan", from: date)
        entry.clock = day.clock
        entry.canRecord = offer.canRecord
        entry.undoable = offer.undoable.flatMap { QadaRecordRule.undoOffered($0, at: date) ? $0 : nil }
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
                    VStack(alignment: .leading, spacing: 12) {
                        progress(ink)
                        recordControl(ink)
                    }
                    .frame(maxHeight: .infinity, alignment: .center)
                }
            case .systemLarge:
                VStack(alignment: .leading, spacing: 16) {
                    // Grows past 126 pt with the text size, so no line shrinks.
                    count(ink).frame(minHeight: 126).fixedSize(horizontal: false, vertical: true)
                    progress(ink)
                    Spacer(minLength: 0)
                    recordControl(ink)
                }
            default:
                count(ink, holdsControl: true)
            }
        }
        .unavailable(entry.isUnavailable)
        .widgetURL(URL(string: "myapp:///qada"))
    }

    /// Record or Undo shows on iOS 17 and later, when one is on offer.
    private var showsControl: Bool {
        guard #available(iOS 17.0, *) else { return false }
        return entry.undoable != nil || (entry.state == .counting && entry.canRecord)
    }

    /// The fasts left, or the done or empty notice when none are. The Small
    /// widget's control takes the footer's place, and the done body's.
    @ViewBuilder
    private func count(_ ink: WidgetInk, holdsControl: Bool = false) -> some View {
        let control = holdsControl && showsControl
        if entry.state == .counting {
            VStack(alignment: .leading, spacing: 0) {
                WidgetFigureView(count: entry.remaining, ink: ink)
                Spacer(minLength: 0)
                if control {
                    recordControl(ink).padding(.top, 8)
                } else {
                    WidgetFooter(parts: [entry.ramadanLine ?? ""], ink: ink)
                }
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
                if done && !control {
                    Text(LocalizedStringKey("widget_qada_zero_body"))
                        .font(WidgetType.noticeBody)
                        .foregroundStyle(ink.inkMutedOnSky)
                        .padding(.top, 4)
                }
                if control {
                    recordControl(ink).padding(.top, 10)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func undoWord(_ ink: WidgetInk) -> some View {
        Text(LocalizedStringKey("widget_qada_undo"))
            .font(WidgetType.control)
            .foregroundStyle(ink.accentText)
            .lineLimit(1)
            .fixedSize()
    }

    /// "Record a day", or "Recorded | Undo" for ten minutes after it.
    @ViewBuilder
    private func recordControl(_ ink: WidgetInk) -> some View {
        if #available(iOS 17.0, *), showsControl {
            if entry.undoable != nil {
                Button(intent: UndoQadaDayIntent()) {
                    // At the largest text sizes Undo keeps the bar to itself.
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 0) {
                            Text(LocalizedStringKey("widget_qada_recorded"))
                                .font(WidgetType.controlStatus)
                                .foregroundStyle(ink.inkMutedOnSky)
                                .fixedSize()
                            Spacer(minLength: 8)
                            undoWord(ink)
                        }
                        undoWord(ink)
                    }
                    .padding(.horizontal, 12)
                    .widgetControl(ink)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(LocalizedStringKey("widget_qada_undo_label")))
                .accessibilityHint(Text(LocalizedStringKey("widget_qada_undo_hint")))
            } else {
                Button(intent: RecordQadaDayIntent()) {
                    HStack(spacing: 6) {
                        Image(systemName: "plus").font(WidgetType.control).accessibilityHidden(true)
                        Text(LocalizedStringKey("widget_qada_record")).font(WidgetType.control)
                    }
                    .foregroundStyle(ink.accentText)
                    .padding(.horizontal, 10)
                    .widgetControl(ink)
                }
                .buttonStyle(.plain)
                .accessibilityHint(Text(LocalizedStringKey("widget_qada_record_hint")))
            }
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

@available(iOS 16.0, *)
private extension View {
    /// A widget button: one line, 44 pt tall, accent-soft fill inside an accent ring.
    func widgetControl(_ ink: WidgetInk) -> some View {
        lineLimit(1)
            .minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background {
                RoundedRectangle(cornerRadius: WidgetDesignTokens.Radius.control)
                    .fill(ink.accentSoft)
                    .overlay(RoundedRectangle(cornerRadius: WidgetDesignTokens.Radius.control)
                        .strokeBorder(ink.accentRing, lineWidth: 1))
                    .widgetAccentable()
            }
            .contentShape(RoundedRectangle(cornerRadius: WidgetDesignTokens.Radius.control))
    }
}
