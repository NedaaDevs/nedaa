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
