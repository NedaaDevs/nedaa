import Foundation

/// The Ramadan the app wrote into the widget data: the current one, or the next one outside
/// Ramadan. The app applies the user's Hijri-day adjustment before writing it.
struct RamadanWindow: Equatable {
    /// 1 Ramadan as a calendar day; it begins at midnight in the city.
    let start: DateComponents
    /// 29 or 30.
    let length: Int

    /// Nil for anything that is not a "yyyy-MM-dd" date with a length of 29 or 30.
    init?(startISO: String, length: Int) {
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(identifier: "UTC")!
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = utc
        formatter.timeZone = utc.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        guard (29...30).contains(length), let start = formatter.date(from: startISO) else { return nil }
        self.start = utc.dateComponents([.year, .month, .day], from: start)
        self.length = length
    }
}

/// Ramadan dates for the widgets. The app's Ramadan decides every date until the next Ramadan
/// could begin, so the widget agrees with the app, the user's adjustment included. Past that,
/// or before the app has written one, the Umm al-Qura calendar decides.
enum RamadanCalendar {
    private static let ramadanMonth = 9
    /// The shortest Hijri year: the next Ramadan cannot begin sooner after this one did.
    private static let windowLifetimeDays = 354

    static var ummAlQura: Calendar { Calendar(identifier: .islamicUmmAlQura) }

    private static func ummAlQura(in zone: TimeZone) -> Calendar {
        var calendar = ummAlQura
        calendar.timeZone = zone
        return calendar
    }

    /// Day of Ramadan from 1, or nil outside Ramadan. `calendar` is Gregorian
    /// in the city's zone, so every function here turns days at its midnight.
    static func day(_ date: Date, window: RamadanWindow?, calendar: Calendar) -> Int? {
        if let window, let offset = daysFromStart(date, window: window, calendar: calendar) {
            return (0..<window.length).contains(offset) ? offset + 1 : nil
        }
        let hijri = ummAlQura(in: calendar.timeZone)
        guard hijri.component(.month, from: date) == ramadanMonth else { return nil }
        return hijri.component(.day, from: date)
    }

    static func isRamadan(_ date: Date, window: RamadanWindow?, calendar: Calendar) -> Bool {
        day(date, window: window, calendar: calendar) != nil
    }

    /// Days in the Ramadan that `date` falls in: 29 or 30.
    static func monthLength(_ date: Date, window: RamadanWindow?, calendar: Calendar) -> Int {
        if let window, daysFromStart(date, window: window, calendar: calendar) != nil {
            return window.length
        }
        return ummAlQura(in: calendar.timeZone).range(of: .day, in: .month, for: date)?.count ?? 30
    }

    /// Whole days from 1 Ramadan to `date`, negative before it. Nil once the next Ramadan
    /// could have begun: the window then says nothing about `date`.
    private static func daysFromStart(_ date: Date, window: RamadanWindow, calendar: Calendar) -> Int? {
        guard let start = calendar.date(from: window.start),
              let offset = calendar.dateComponents(
                  [.day], from: start, to: calendar.startOfDay(for: date)
              ).day,
              offset < windowLifetimeDays
        else { return nil }
        return offset
    }
}

/// The Imsak and Maghrib a Ramadan moment counts between.
struct RamadanTimes: Equatable {
    /// The day's Imsak and Maghrib.
    let imsak: Date?
    let iftar: Date?
    /// The next day's Imsak; nil when that day is not in Ramadan.
    let nextImsak: Date?
    /// After the month's last Iftar, with no Suhoor ahead.
    let ended: Bool

    /// Iftar counts down from Imsak to Maghrib; Suhoor counts down otherwise.
    func fasting(at date: Date) -> Bool {
        guard let imsak, let iftar else { return false }
        return date >= imsak && date < iftar
    }

    /// The moment the figure counts down to.
    func target(at date: Date) -> Date? {
        if fasting(at: date) { return iftar }
        if let imsak, date < imsak { return imsak }
        return nextImsak
    }
}

extension RamadanCalendar {
    /// Imsak on the three days a 26-hour timeline can reach, from `read`.
    static func imsaks(from date: Date, calendar: Calendar, read: (Date) -> Date?) -> [Date] {
        (0..<3).compactMap { calendar.date(byAdding: .day, value: $0, to: date).flatMap(read) }
    }

    /// The times at `date`, from the Imsaks and Maghribs read for the timeline.
    static func times(
        at date: Date, imsaks: [Date], maghribs: [Date], window: RamadanWindow?, calendar: Calendar
    ) -> RamadanTimes {
        let iftar = maghribs.first { calendar.isDate($0, inSameDayAs: date) }
        let next = calendar.date(byAdding: .day, value: 1, to: date) ?? date
        let lastDay = day(date, window: window, calendar: calendar) != nil
            && day(next, window: window, calendar: calendar) == nil
        return RamadanTimes(
            imsak: imsaks.first { calendar.isDate($0, inSameDayAs: date) },
            iftar: iftar,
            nextImsak: lastDay ? nil : imsaks.first { calendar.isDate($0, inSameDayAs: next) },
            ended: lastDay && iftar.map { date >= $0 } == true
        )
    }

    /// A Ramadan timeline's redraws: the sky's, plus each Imsak and Maghrib.
    static func timeline(
        from now: Date, times: [NamedTime], imsaks: [Date], window: RamadanWindow?, calendar: Calendar
    ) -> [Date] {
        let maghribs = times.filter { $0.name == "maghrib" }.map(\.date)
        return counted(
            WidgetPhase.redraws(from: now, adding: imsaks + maghribs, times: times, calendar: calendar),
            imsaks: imsaks, maghribs: maghribs, window: window, calendar: calendar
        )
    }

    /// The redraws up to the first Ramadan moment with nothing to count to,
    /// so no entry inside Ramadan draws the face for outside it.
    static func counted(
        _ dates: [Date], imsaks: [Date], maghribs: [Date], window: RamadanWindow?, calendar: Calendar
    ) -> [Date] {
        let gap = dates.dropFirst().firstIndex { date in
            let times = times(at: date, imsaks: imsaks, maghribs: maghribs, window: window, calendar: calendar)
            return day(date, window: window, calendar: calendar) != nil
                && times.target(at: date) == nil && !times.ended
        }
        return gap.map { Array(dates[..<$0]) } ?? dates
    }
}
