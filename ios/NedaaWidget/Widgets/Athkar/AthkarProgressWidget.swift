import SwiftUI
import WidgetKit

// MARK: - Timeline Entry

@available(iOS 16.0, *)
struct AthkarProgressEntry: TimelineEntry {
    let date: Date
    let phase: WidgetPhase?
    let session: AthkarSession
    let summary: AthkarSummary
    let clock: WidgetClock

    var current: AthkarFace { session.face(in: summary) }

    func ofCount(_ count: AthkarSessionCount) -> String {
        clock.count("widget_athkar_of_count", count.done, count.total)
    }

    /// "7 days in a row" from two days on; one day is not yet a streak.
    var streak: String? {
        summary.currentStreak >= 2 ? clock.count("widget_athkar_streak", summary.currentStreak) : nil
    }

    /// Under the count: the morning finished, else the streak.
    var footer: String? {
        if session == .evening && summary.morningCompleted { return AthkarSession.morning.doneTitle }
        return streak
    }
}

// MARK: - Timeline Provider

@available(iOS 16.0, *)
struct AthkarProgressProvider: TimelineProvider {
    func placeholder(in context: Context) -> AthkarProgressEntry {
        let now = Date()
        let day = WidgetDay.read()
        let period = AthkarPeriods.at(now, spans: AthkarPeriods.read(), timeZone: day.context.timeZone)
        return entry(at: now, period: period, day: day, summary: AthkarDataService().getAthkarSummary(day: period.day))
    }

    func getSnapshot(in context: Context, completion: @escaping (AthkarProgressEntry) -> Void) {
        completion(placeholder(in: context))
    }

    // Until midnight, redrawn at each sky change and each turn of the
    // period; a fresh read at midnight. The app reloads on a change.
    func getTimeline(in context: Context, completion: @escaping (Timeline<AthkarProgressEntry>) -> Void) {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "AthkarProgressWidget") }
        let now = Date()
        let day = WidgetDay.read()
        let spans = AthkarPeriods.read()
        let zone = day.context.timeZone
        let calendar = day.calendar
        let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))!
        // Through the first turn after midnight, so a late midnight read
        // still shows the morning at Fajr.
        let end = AthkarPeriods.firstTurn(atOrAfter: midnight, spans: spans, timeZone: zone)
        let turns = AthkarPeriods.turns(from: now, through: end, spans: spans, timeZone: zone)
        let dates = day.redraws(from: now, until: midnight, adding: turns).filter { $0 < midnight }
            + turns.filter { $0 >= midnight }
        let summaries = AthkarSummaries()
        completion(Timeline(
            entries: dates.map { date in
                let period = AthkarPeriods.at(date, spans: spans, timeZone: zone)
                return entry(at: date, period: period, day: day, summary: summaries[period.day])
            },
            policy: .after(midnight)
        ))
    }

    func entry(at date: Date, period: AthkarPeriod, day: WidgetDay, summary: AthkarSummary) -> AthkarProgressEntry {
        AthkarProgressEntry(
            date: date, phase: day.phase(at: date), session: period.session, summary: summary, clock: day.clock
        )
    }
}

// MARK: - Views

@available(iOS 16.0, *)
struct AthkarProgressWidgetView: View {
    let entry: AthkarProgressEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        WidgetFace { ink in
            if family == .systemMedium {
                WidgetSplit(ratio: 1.05, spacing: 16) {
                    session(ink)
                } trailing: {
                    AthkarSessionRows(entry: entry, ink: ink).frame(maxHeight: .infinity)
                }
            } else {
                session(ink)
            }
        }
        .widgetURL(URL(string: "\(AppLink.scheme):///athkar"))
    }

    /// The session due now: its count and bar, or that it is not started.
    private func session(_ ink: WidgetInk) -> some View {
        let face = entry.current
        let count = face.count
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                WidgetGlyph(name: .book).foregroundStyle(ink.accent)
                Text(entry.session.title)
                    .font(WidgetType.session)
                    .minimumScaleFactor(0.8)
                    .foregroundStyle(ink.ink)
            }
            if face.started {
                // A finish with no items read has no count to show.
                Text(count.total > 0 ? entry.ofCount(count) : entry.session.doneTitle)
                    .font(WidgetType.figure)
                    .foregroundStyle(ink.accentText)
                    .minimumScaleFactor(0.5)
                    .padding(.top, 8)
                WidgetBar(value: face.finished ? 1 : count.progress, ink: ink)
                Spacer(minLength: 0)
                footer(family == .systemMedium ? entry.streak : entry.footer, ink)
            } else {
                Spacer(minLength: 0)
                Text(LocalizedStringKey("widget_athkar_not_started"))
                    .font(WidgetType.noticeBody)
                    .foregroundStyle(ink.inkMutedOnSky)
                WidgetBar(value: 0, ink: ink)
                footer(count.total > 0 ? entry.ofCount(count) : nil, ink)
            }
        }
        .lineLimit(1)
    }

    private func footer(_ text: String?, _ ink: WidgetInk) -> some View {
        WidgetFooter(parts: [text ?? ""], ink: ink)
    }
}

@available(iOS 16.0, *)
/// Both sessions, the one due now lit: its count, or a check once done.
struct AthkarSessionRows: View {
    let entry: AthkarProgressEntry
    let ink: WidgetInk

    var body: some View {
        VStack(spacing: 1) {
            ForEach([AthkarSession.morning, .evening], id: \.self) { session in
                let face = session.face(in: entry.summary)
                let count = face.count
                let done = face.finished
                let state: RowState = session == entry.session
                    ? .lit : (session == .morning ? .past : .ahead)
                WidgetDetailRow(
                    label: Text(session.shortTitle),
                    state: state,
                    ink: ink,
                    // The check is hidden from VoiceOver, so the row says it.
                    spoken: done ? session.doneTitle : nil
                ) {
                    if done {
                        WidgetGlyph(name: .check, size: 16)
                    } else if count.total > 0 && (state != .ahead || count.done > 0) {
                        // A session still ahead shows its count once any is done.
                        Text(entry.ofCount(count))
                    }
                }
            }
        }
    }
}

// MARK: - Widget Definition

@available(iOS 16.0, *)
struct AthkarProgressWidget: Widget {
    let kind: String = "AthkarProgressWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AthkarProgressProvider()) { entry in
            AthkarProgressWidgetView(entry: entry)
                .standByAware()
                .widgetSky(entry.phase)
        }
        .configurationDisplayName(NSLocalizedString("athkar_progress_widget_title", comment: "Athkar Progress"))
        .description(NSLocalizedString("athkar_progress_widget_desc", comment: "Track your daily Athkar completion and progress"))
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabledIfAvailable()
    }
}

/// Each day's summary, read once per timeline.
final class AthkarSummaries {
    private var byDay: [Int: AthkarSummary] = [:]

    subscript(day: Int) -> AthkarSummary {
        if let summary = byDay[day] { return summary }
        let summary = AthkarDataService().getAthkarSummary(day: day)
        byDay[day] = summary
        return summary
    }
}
