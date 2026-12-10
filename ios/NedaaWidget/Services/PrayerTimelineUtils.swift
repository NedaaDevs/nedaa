import Foundation
import WidgetKit

enum PrayerTimelineUtils {
    /// The 2.x lock lists draw plain names; the labels option skips them.
    static let plainNameKinds: Set<String> = [
        "MorningPrayerWidget", "EveningPrayerWidget", "AllPrayersCombinedWidget",
    ]

    static func ramadanLabels(_ option: Bool, kind: String) -> Bool {
        option && !plainNameKinds.contains(kind)
    }


    // MARK: - Timeline Entry Date Generation

    /// Generates all dates at which the widget should have a fresh entry.
    /// Each date represents a moment when the widget's visible state changes.
    static func generateEntryDates(
        from currentDate: Date,
        todayPrayers: [PrayerData],
        tomorrowPrayers: [PrayerData]?,
        isRamadan: Bool = false,
        imsakTime: Date? = nil,
        maghribTime: Date? = nil,
        showTimer: Bool = false,
        calendar: Calendar
    ) -> [Date] {
        var dates: Set<Date> = []

        // 1. Current moment (always)
        dates.insert(currentDate)

        // 2. Ramadan: 45min before Imsak (suhoor urgency)
        if isRamadan, let imsak = imsakTime, imsak.addingTimeInterval(-2700) > currentDate {
            dates.insert(imsak.addingTimeInterval(-2700))
        }

        // 3. Ramadan: at Imsak + (when timer enabled) at Imsak+30min (count-up cap)
        if isRamadan, let imsak = imsakTime {
            if imsak > currentDate {
                dates.insert(imsak)
            }
            if showTimer {
                let countUpCap = imsak.addingTimeInterval(1800)
                if countUpCap > currentDate {
                    dates.insert(countUpCap)
                }
            }
        }

        // 4. Each prayer today: at prayer time (future only).
        //    When timer is enabled, also add prayer-60min (countdown start) and prayer+30min
        //    (count-up cap). The count-up cap is scheduled whenever it is still in the future —
        //    including for a prayer that already passed but is within its 30min count-up window —
        //    so a timeline regenerated mid-count-up still gets an entry to stop the timer.
        for prayer in todayPrayers {
            if prayer.date > currentDate {
                dates.insert(prayer.date)
            }
            if showTimer {
                let countdownStart = prayer.date.addingTimeInterval(-3600)
                if countdownStart > currentDate {
                    dates.insert(countdownStart)
                }
                let countUpCap = prayer.date.addingTimeInterval(1800)
                if countUpCap > currentDate {
                    dates.insert(countUpCap)
                }
            }
        }

        // 5. Ramadan: 60min before Maghrib (iftar anticipation)
        if isRamadan, let maghrib = maghribTime, maghrib.addingTimeInterval(-3600) > currentDate {
            dates.insert(maghrib.addingTimeInterval(-3600))
        }

        // 6. Midnight — day rollover
        dates.insert(nextDayStart(after: currentDate, calendar: calendar))

        // 7. Tomorrow's first prayer (so widget shows correct data after midnight)
        //    Include countdown/count-up entries when timer is enabled
        if let fajr = tomorrowPrayers?.first {
            if showTimer {
                let countdownStart = fajr.date.addingTimeInterval(-3600)
                if countdownStart > currentDate {
                    dates.insert(countdownStart)
                }
            }
            dates.insert(fajr.date)
            if showTimer {
                dates.insert(fajr.date.addingTimeInterval(1800))
            }
        }

        // Filter out dates in the past, sort, return
        return dates
            .filter { $0 >= currentDate }
            .sorted()
    }

    // MARK: - Next/Previous Prayer from Date

    /// Find next prayer relative to a given date (not Date()).
    static func nextPrayer(
        at date: Date,
        todayPrayers: [PrayerData],
        tomorrowPrayers: [PrayerData]?
    ) -> PrayerData? {
        if let next = todayPrayers.first(where: { $0.date > date }) {
            return next
        }
        return tomorrowPrayers?.first(where: { $0.date > date })
    }

    /// Find previous prayer relative to a given date (not Date()).
    static func previousPrayer(
        at date: Date,
        todayPrayers: [PrayerData],
        yesterdayPrayers: [PrayerData]?
    ) -> PrayerData? {
        if let prev = todayPrayers.last(where: { $0.date <= date }) {
            return prev
        }
        return yesterdayPrayers?.last(where: { $0.date <= date })
    }

    /// The lists an entry reads: its own day, the day before and the day after.
    struct EntryDays {
        let today: [PrayerData]
        let yesterday: [PrayerData]?
        let tomorrow: [PrayerData]?
    }

    /// The city's next midnight, where the stored day rolls over; `calendar`
    /// carries the city's zone, which the phone's zone may not match.
    static func nextDayStart(after date: Date, calendar: Calendar) -> Date {
        calendar.startOfDay(for: calendar.date(byAdding: .day, value: 1, to: date) ?? date)
    }

    /// Gregorian in `timeZone`: every widget day is counted in it.
    static func calendar(in timeZone: TimeZone) -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar
    }

    /// One entry of a prayer timeline, with the prayers around it.
    struct PrayerMoment {
        let timer: TimerEntry
        let previous: PrayerData?
        let next: PrayerData?
        /// Past the city's midnight, where tomorrow's list is the entry's day.
        let afterMidnight: Bool
    }

    /// The entries every prayer timeline draws, from the stored days (sunrise
    /// included) and the city's zone, whose midnight rolls the day.
    static func prayerMoments(
        from now: Date,
        today todayAll: [PrayerData],
        tomorrow tomorrowAll: [PrayerData]?,
        yesterday: [PrayerData]?,
        showSunrise: Bool,
        showTimer: Bool,
        skyChanges: Bool,
        ramadanMarks: Bool,
        tick: TimeInterval? = nil,
        imsak: Date?,
        imsakCandidates: [PrayerData],
        isRamadan: (Date) -> Bool,
        timeZone: TimeZone
    ) -> [PrayerMoment] {
        // Sunrise always starts the day's sky; the setting only lets the hero count to it.
        let today = showSunrise ? todayAll : todayAll.filter { $0.name != "sunrise" }
        let tomorrow = tomorrowAll.map { showSunrise ? $0 : $0.filter { $0.name != "sunrise" } }
        let calendar = calendar(in: timeZone)
        let fasting = ramadanMarks && isRamadan(now)
        var dates = generateEntryDates(
            from: now, todayPrayers: today, tomorrowPrayers: tomorrow, isRamadan: fasting,
            imsakTime: fasting ? imsak : nil,
            maghribTime: fasting ? today.first(where: { $0.name == "maghrib" })?.date : nil,
            showTimer: showTimer, calendar: calendar
        )
        // A new entry at each sky change, so the background turns with the day.
        let horizon = dates.max() ?? now
        var cursor = now
        while skyChanges, let next = WidgetPhase.nextStart(after: cursor, times: todayAll + (tomorrowAll ?? [])),
              next <= horizon {
            dates.append(next)
            cursor = next
        }
        if let tick { dates += tickDates(from: now, every: tick, until: horizon) }
        let tomorrowStart = nextDayStart(after: now, calendar: calendar)
        return timerEntries(
            at: dates, from: now, imsakCandidates: imsakCandidates, timerEnabled: showTimer, isRamadan: isRamadan
        ).map { timer in
            let days = entryDays(
                at: timer.date, tomorrowStart: tomorrowStart, yesterday: yesterday, today: today, tomorrow: tomorrow
            )
            return PrayerMoment(
                timer: timer,
                previous: previousPrayer(at: timer.date, todayPrayers: days.today, yesterdayPrayers: days.yesterday),
                next: nextPrayer(at: timer.date, todayPrayers: days.today, tomorrowPrayers: days.tomorrow),
                afterMidnight: timer.date >= tomorrowStart
            )
        }
    }

    /// Past `tomorrowStart` an entry reads tomorrow as its day and today as
    /// the day before; until then it reads the stored day before.
    static func entryDays(
        at date: Date, tomorrowStart: Date,
        yesterday: [PrayerData]?, today: [PrayerData], tomorrow: [PrayerData]?
    ) -> EntryDays {
        guard date >= tomorrowStart else {
            return EntryDays(today: today, yesterday: yesterday, tomorrow: tomorrow)
        }
        return EntryDays(today: tomorrow ?? today, yesterday: today, tomorrow: nil)
    }

    // MARK: - Timer State

    enum TimerPhase {
        case countUp(prayer: PrayerData)    // 0-30min after athan
        case countdown(prayer: PrayerData)  // <=60min before next
        case absoluteTime(prayer: PrayerData) // gap: show absolute time
        case none

        /// The prayer the hero names; nil with no times.
        var prayer: PrayerData? {
            switch self {
            case .countUp(let p), .countdown(let p), .absoluteTime(let p): return p
            case .none: return nil
            }
        }
    }

    /// Determines what the widget timer should show at a given entry date.
    static func timerPhase(
        at entryDate: Date,
        previousPrayer: PrayerData?,
        nextPrayer: PrayerData?,
        timerEnabled: Bool,
        imsak: PrayerData? = nil
    ) -> TimerPhase {
        guard timerEnabled else {
            if let next = nextPrayer {
                return .absoluteTime(prayer: next)
            }
            return .none
        }

        // Check count-up: 0-30min after previous prayer
        if let prev = previousPrayer {
            let sincePrev = entryDate.timeIntervalSince(prev.date)
            if sincePrev >= 0 && sincePrev < 1800 {
                return .countUp(prayer: prev)
            }
        }

        // On a fasting day the last hour before Imsak counts to Imsak, not Fajr.
        if let imsak {
            let toImsak = imsak.date.timeIntervalSince(entryDate)
            if toImsak > 0 && toImsak <= 3600 {
                return .countdown(prayer: imsak)
            }
        }

        // Check countdown: <=60min before next prayer
        if let next = nextPrayer {
            let toNext = next.date.timeIntervalSince(entryDate)
            if toNext > 0 && toNext <= 3600 {
                return .countdown(prayer: next)
            }
            if toNext > 0 {
                return .absoluteTime(prayer: next)
            }
        }

        return .none
    }

    /// What a widget shows: the timer state, or with no stored times past today,
    /// the day's last prayer at its time. Every prayer widget draws from this.
    static func shownPhase(
        at entryDate: Date,
        previousPrayer: PrayerData?,
        nextPrayer: PrayerData?,
        timerEnabled: Bool,
        imsak: PrayerData? = nil
    ) -> TimerPhase {
        let phase = timerPhase(
            at: entryDate, previousPrayer: previousPrayer, nextPrayer: nextPrayer, timerEnabled: timerEnabled,
            imsak: imsak
        )
        if case .none = phase, let last = previousPrayer { return .absoluteTime(prayer: last) }
        return phase
    }

    // MARK: - Combined Widget Half Selection

    /// The prayer the timer/highlight currently focuses on: the just-passed prayer during
    /// its count-up window, otherwise the next prayer.
    static func focusPrayer(
        at entryDate: Date,
        previousPrayer: PrayerData?,
        nextPrayer: PrayerData?,
        timerEnabled: Bool
    ) -> PrayerData? {
        switch timerPhase(
            at: entryDate, previousPrayer: previousPrayer, nextPrayer: nextPrayer, timerEnabled: timerEnabled
        ) {
        case .countUp(let prayer), .countdown(let prayer), .absoluteTime(let prayer):
            return prayer
        case .none:
            return nextPrayer
        }
    }

    /// What a list row shows: its time, or digits while the count is its own.
    enum RowClock: Equatable { case time, countdown, countUp }

    /// A count to Imsak puts digits on no row: Imsak has no row of its own.
    static func rowClock(for prayer: PrayerData, shown: TimerPhase) -> RowClock {
        switch shown {
        case .countdown(let p) where p.isSame(as: prayer): return .countdown
        case .countUp(let p) where p.isSame(as: prayer): return .countUp
        default: return .time
        }
    }

    /// The day a list shows: today, or tomorrow once the hero leaves today's
    /// last time, after its count-up when the timer is on.
    static func listedDay(
        today: [PrayerData], nextDay: [PrayerData]?, at date: Date, showSunrise: Bool, timerEnabled: Bool
    ) -> [PrayerData] {
        let shown = { (day: [PrayerData]) in day.filter { showSunrise || $0.name != "sunrise" } }
        guard let last = shown(today).last, let nextDay else { return shown(today) }
        let leaves = last.date.addingTimeInterval(timerEnabled ? 1800 : 0)
        return date >= leaves ? shown(nextDay) : shown(today)
    }

    /// The next listed time after `prayer`, tomorrow's included.
    static func prayer(
        after prayer: PrayerData, today: [PrayerData], nextDay: [PrayerData]?, showSunrise: Bool
    ) -> PrayerData? {
        (today + (nextDay ?? [])).filter { showSunrise || $0.name != "sunrise" }.first { $0.date > prayer.date }
    }

    /// Three of the listed day's prayers; tomorrow's once today's last has passed.
    static func listedHalf(
        _ half: LockHalf, today: [PrayerData], nextDay: [PrayerData]?, at date: Date,
        previousPrayer: PrayerData?, nextPrayer: PrayerData?, timerEnabled: Bool, showSunrise: Bool
    ) -> [PrayerData] {
        let day = listedDay(
            today: today, nextDay: nextDay, at: date, showSunrise: showSunrise, timerEnabled: timerEnabled
        )
        switch half {
        case .morning: return Self.half(of: day, first: true)
        case .evening: return Self.half(of: day, first: false)
        case .turning:
            let focus = focusPrayer(
                at: date, previousPrayer: previousPrayer, nextPrayer: nextPrayer, timerEnabled: timerEnabled
            )
            return Self.half(of: day, first: showsFirstHalf(focus: focus, in: day))
        }
    }

    /// Today's prayers: the one before, the next and the one after. Past the
    /// last stored time the hero keeps the day's last, so the list keeps its three.
    static func aroundRows(
        previous: PrayerData?, next: PrayerData?,
        today: [PrayerData], nextDay: [PrayerData]?, showSunrise: Bool
    ) -> [PrayerData] {
        guard let next else {
            return Array(today.filter { showSunrise || $0.name != "sunrise" }.suffix(3))
        }
        let after = prayer(after: next, today: today, nextDay: nextDay, showSunrise: showSunrise)
        return [previous, next, after].compactMap { $0 }
    }

    /// A row is lit when it is the hero's prayer. The hour before Imsak counts
    /// to Imsak, which has no row: no row, no lit row.
    static func isLit(_ prayer: PrayerData, shown: TimerPhase) -> Bool {
        prayer.isSame(as: shown.prayer)
    }

    /// The first three of `day`, or the rest.
    static func half(of day: [PrayerData], first: Bool) -> [PrayerData] {
        Array(first ? day.prefix(3) : day.dropFirst(3))
    }

    /// Whether the first half (indices 0..<3) of the prayer list should be shown — i.e. it
    /// contains the focus prayer. Defaults to the first half when focus can't be located.
    static func showsFirstHalf(focus: PrayerData?, in prayers: [PrayerData]) -> Bool {
        guard let focus = focus,
              let index = prayers.firstIndex(where: { $0.isSame(as: focus) }) else {
            return true
        }
        return index < 3
    }

    // MARK: - Timer Entries

    /// A timeline moment: its date, whether it is Ramadan, and the Imsak ahead.
    struct TimerEntry: Equatable {
        let date: Date
        let isRamadan: Bool
        let imsak: PrayerData?
    }

    /// Every prayer timeline and snapshot is built from these: `dates`, plus the
    /// Imsak changes on fasting nights when the timer is on.
    static func timerEntries(
        at dates: [Date],
        from now: Date,
        imsakCandidates: [PrayerData],
        timerEnabled: Bool,
        isRamadan: (Date) -> Bool
    ) -> [TimerEntry] {
        // By Imsak's own date: the eve of 1 Ramadan fasts, the eve of Eid does not.
        let imsaks = imsakCandidates.filter { isRamadan($0.date) }
        let changes = timerEnabled ? imsakEntryDates(imsaks, after: now) : []
        return Array(Set(dates + changes)).sorted().map {
            TimerEntry(date: $0, isRamadan: isRamadan($0), imsak: comingImsak(imsaks, at: $0))
        }
    }

    /// Dates on whole multiples of `seconds` after `start`, up to `end`.
    static func tickDates(from start: Date, every seconds: TimeInterval, until end: Date) -> [Date] {
        guard seconds > 0 else { return [] }
        let first = (start.timeIntervalSince1970 / seconds).rounded(.down) * seconds + seconds
        return stride(from: first, through: end.timeIntervalSince1970, by: seconds)
            .map { Date(timeIntervalSince1970: $0) }
    }

    /// The share of the wait from `previous` to `next` left at `date`, 0...1.
    static func remainingShare(at date: Date, previous: Date?, next: Date?) -> Double? {
        guard let previous, let next, next > previous else { return nil }
        let share = next.timeIntervalSince(date) / next.timeIntervalSince(previous)
        return min(max(share, 0), 1)
    }

    /// The hour before each Imsak and Imsak itself, where the count changes target.
    static func imsakEntryDates(_ imsaks: [PrayerData], after date: Date) -> [Date] {
        imsaks.flatMap { [$0.date.addingTimeInterval(-3600), $0.date] }.filter { $0 > date }
    }

    /// The Imsak still ahead at `date`, if any.
    static func comingImsak(_ imsaks: [PrayerData], at date: Date) -> PrayerData? {
        imsaks.first { $0.date > date }
    }
}

/// Which three of the day's prayers a list shows.
enum LockHalf {
    /// The first three.
    case morning
    /// The last three.
    case evening
    /// The three that hold the prayer in focus; the list turns at that prayer.
    case turning
}
