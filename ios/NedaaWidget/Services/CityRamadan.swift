import Foundation

/// Ramadan as the city counts it. Apart from PrayerTimelineUtils, so the
/// checks build that file without the database.
extension PrayerTimelineUtils {
    /// The city's zone, which a widget's day follows rather than the phone's.
    static func cityTimeZone() -> TimeZone {
        let db = DatabaseService()
        db.getTimezone()
        return TimeZone(identifier: db.timeZone) ?? .current
    }

    static func cityCalendar() -> Calendar {
        calendar(in: cityTimeZone())
    }

    /// Whether a date is in Ramadan, with the app's window and the city read once.
    static func ramadanTest(calendar: Calendar = cityCalendar()) -> (Date) -> Bool {
        let window = RamadanDataService.current()
        return { RamadanCalendar.isRamadan($0, window: window, calendar: calendar) }
    }

    static func isRamadan(_ date: Date = Date()) -> Bool {
        ramadanTest()(date)
    }

    /// 0 outside Ramadan.
    static func ramadanDay(_ date: Date = Date()) -> Int {
        RamadanCalendar.day(date, window: RamadanDataService.current(), calendar: cityCalendar()) ?? 0
    }

    static func ramadanLength(_ date: Date = Date()) -> Int {
        RamadanCalendar.monthLength(date, window: RamadanDataService.current(), calendar: cityCalendar())
    }
}
