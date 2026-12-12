import Foundation
import SQLite3

/// An athkar session: morning from Fajr, evening from Asr.
enum AthkarSession: String {
    case morning, evening

    var title: String {
        NSLocalizedString(self == .morning ? "widget_athkar_morning" : "widget_athkar_evening", comment: "")
    }

    /// "Morning", where the row already sits under athkar.
    var shortTitle: String {
        NSLocalizedString(self == .morning ? "morning" : "evening", comment: "")
    }

    var doneTitle: String {
        NSLocalizedString(
            self == .morning ? "widget_athkar_morning_done" : "widget_athkar_evening_done", comment: ""
        )
    }

    func count(in summary: AthkarSummary) -> AthkarSessionCount {
        self == .morning ? summary.morning : summary.evening
    }

    func isDone(in summary: AthkarSummary) -> Bool {
        self == .morning ? summary.morningCompleted : summary.eveningCompleted
    }

    /// What a face draws: a finished session reads full whatever its
    /// counts, since a reset keeps the finish.
    func face(in summary: AthkarSummary) -> AthkarFace {
        let count = count(in: summary)
        guard isDone(in: summary) else { return AthkarFace(count: count, finished: false) }
        return AthkarFace(count: AthkarSessionCount(done: count.total, total: count.total), finished: true)
    }
}

/// The session's count as drawn, and whether it is finished.
struct AthkarFace {
    let count: AthkarSessionCount
    let finished: Bool

    var started: Bool { finished || count.done > 0 }
}

/// One span the app wrote: a session, and the city's day (yyyyMMdd) that
/// its progress is kept under.
struct AthkarSpan: Equatable {
    let from: Date
    let until: Date
    let session: AthkarSession
    let day: Int
}

/// The session on at a moment, the day it credits, and when that ends.
struct AthkarPeriod: Equatable {
    let session: AthkarSession
    let day: Int
    let until: Date
}

/// The app's athkar periods, from the spans it writes to `nedaa.db`; outside
/// them noon splits the city's day, as the app does without prayer times.
enum AthkarPeriods {
    static let table = "widget_athkar_periods"
    /// The table's columns in the order `read` selects them.
    static let columns = ["fromMs", "untilMs", "period", "day"]

    /// The span holding `date`, else the noon split of the city's day; that
    /// half ends at noon or midnight, or sooner where the next span starts.
    static func at(_ date: Date, spans: [AthkarSpan], timeZone: TimeZone) -> AthkarPeriod {
        if let span = spans.first(where: { $0.from <= date && date < $0.until }) {
            return AthkarPeriod(session: span.session, day: span.day, until: span.until)
        }
        let calendar = calendar(timeZone)
        let start = calendar.startOfDay(for: date)
        let noon = calendar.date(bySettingHour: 12, minute: 0, second: 0, of: start) ?? start
        let midnight = calendar.date(byAdding: .day, value: 1, to: start) ?? date.addingTimeInterval(86_400)
        let half = date < noon ? noon : midnight
        let nextSpan = spans.map(\.from).filter { $0 > date }.min() ?? half
        return AthkarPeriod(
            session: date < noon ? .morning : .evening,
            day: DateUtils.dateToInt(date, in: timeZone),
            until: min(half, nextSpan)
        )
    }

    /// The moments after `now` and before `end` when the period turns.
    static func turns(from now: Date, until end: Date, spans: [AthkarSpan], timeZone: TimeZone) -> [Date] {
        var turns: [Date] = []
        var turn = at(now, spans: spans, timeZone: timeZone).until
        while turn < end {
            turns.append(turn)
            turn = at(turn, spans: spans, timeZone: timeZone).until
        }
        return turns
    }

    /// The turn that ends the period in force at `midnight`: the next Fajr,
    /// or midnight itself when noon splits the day.
    static func firstTurn(atOrAfter midnight: Date, spans: [AthkarSpan], timeZone: TimeZone) -> Date {
        at(midnight.addingTimeInterval(-1), spans: spans, timeZone: timeZone).until
    }

    /// The turns after `now` through `end`, `end` included.
    static func turns(from now: Date, through end: Date, spans: [AthkarSpan], timeZone: TimeZone) -> [Date] {
        turns(from: now, until: end, spans: spans, timeZone: timeZone) + [end]
    }

    /// For each turn with no entry at it, the index of the entry in force just
    /// before it; `dates` sorted. A turn seconds after the first entry counts.
    static func splits(_ dates: [Date], at turns: [Date]) -> [(index: Int, at: Date)] {
        turns.compactMap { turn in
            guard let index = dates.lastIndex(where: { $0 <= turn }), dates[index] < turn else { return nil }
            return (index, turn)
        }
    }

    /// The spans in the shared `nedaa.db`; none when the app has not
    /// written the table yet, which leaves the noon split.
    static func read(path: String? = nil) -> [AthkarSpan] {
        guard let path = path ?? sharedPath() else { return [] }
        var db: OpaquePointer?
        guard sqlite3_open_v2(path, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else {
            sqlite3_close(db)
            return []
        }
        defer { sqlite3_close(db) }
        sqlite3_busy_timeout(db, 2000)

        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }
        let query = "SELECT \(columns.joined(separator: ", ")) FROM \(table) ORDER BY \(columns[0])"
        guard sqlite3_prepare_v2(db, query, -1, &statement, nil) == SQLITE_OK else { return [] }
        var spans: [AthkarSpan] = []
        while sqlite3_step(statement) == SQLITE_ROW {
            guard let text = sqlite3_column_text(statement, 2),
                  let session = AthkarSession(rawValue: String(cString: text)) else { continue }
            let from = Date(timeIntervalSince1970: Double(sqlite3_column_int64(statement, 0)) / 1000)
            let until = Date(timeIntervalSince1970: Double(sqlite3_column_int64(statement, 1)) / 1000)
            guard from < until else { continue }
            spans.append(AthkarSpan(
                from: from, until: until, session: session, day: Int(sqlite3_column_int(statement, 3))
            ))
        }
        return spans
    }

    private static func sharedPath() -> String? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: "group.dev.nedaa.app")?
            .appendingPathComponent("nedaa.db").path
    }

    private static func calendar(_ timeZone: TimeZone) -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar
    }
}
