import Foundation

/// A time the widget stores, named by its prayer id.
protocol NamedTime {
    var name: String { get }
    var date: Date { get }
}

extension PrayerData: NamedTime {}

/// The prayer-day phases, as the app's src/utils/phase.ts reads them.
enum WidgetPhase: String, CaseIterable {
    case dawn
    case day
    case asr
    case maghrib
    case night

    /// The time that begins each phase. Dhuhr and Jumuah begin none.
    private static let startedBy: [String: WidgetPhase] = [
        "fajr": .dawn,
        "sunrise": .day,
        "asr": .asr,
        "maghrib": .maghrib,
        "isha": .night,
    ]

    private static let oneDay: TimeInterval = 24 * 60 * 60

    /// Phase starts in order, until a day past the last Fajr:
    /// the last night ends at a Fajr the store does not hold.
    private static func timeline(_ times: [NamedTime]) -> (starts: [(WidgetPhase, Date)], until: Date)? {
        let starts = times
            .compactMap { time in startedBy[time.name.lowercased()].map { ($0, time.date) } }
            .sorted { $0.1 < $1.1 }
        guard let lastFajr = starts.last(where: { $0.0 == .dawn })?.1,
              let first = starts.first, first.0 == .dawn
        else { return nil }
        return (starts, lastFajr.addingTimeInterval(oneDay))
    }

    /// The phase at `now`, or nil outside the stored times.
    static func at(_ now: Date, times: [NamedTime]) -> WidgetPhase? {
        guard let line = timeline(times),
              let from = line.starts.first?.1,
              now >= from, now < line.until
        else { return nil }
        return line.starts.last(where: { $0.1 <= now })?.0
    }

    /// The next moment the phase changes, always after `now`.
    static func nextStart(after now: Date, times: [NamedTime]) -> Date? {
        guard let line = timeline(times) else { return nil }
        if let next = line.starts.first(where: { $0.1 > now })?.1 { return next }
        return line.until > now ? line.until : nil
    }

    /// Now, then each sky change, city midnight and `extra` moment until `end`,
    /// at most 26 hours ahead.
    static func redraws(
        from now: Date, until end: Date? = nil, adding extra: [Date] = [], times: [NamedTime], calendar: Calendar
    ) -> [Date] {
        let horizon = min(end ?? .distantFuture, now.addingTimeInterval(26 * 3600))
        var dates: Set<Date> = [now]
        var cursor = now
        while let next = nextStart(after: cursor, times: times), next <= horizon {
            dates.insert(next)
            cursor = next
        }
        var midnight = calendar.startOfDay(for: now)
        while let next = calendar.date(byAdding: .day, value: 1, to: midnight), next <= horizon {
            dates.insert(next)
            midnight = next
        }
        dates.formUnion(extra.filter { $0 > now && $0 <= horizon })
        return dates.sorted()
    }

    /// Whether the app draws the phase dark, as src/utils/phase.ts has it.
    var isDark: Bool { self == .maghrib || self == .night }

    /// The design-system sky the phase draws. Day and night share the plain sky.
    var sky: WidgetDesignTokens.Sky {
        switch self {
        case .dawn: return .dawn
        case .asr: return .asr
        case .maghrib: return .maghrib
        case .day, .night: return .plain
        }
    }
}
