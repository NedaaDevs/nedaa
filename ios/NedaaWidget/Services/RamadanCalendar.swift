import Foundation

/// Ramadan dates on the Umm al-Qura calendar, the calendar the widgets use for Ramadan.
enum RamadanCalendar {
    private static let ramadanMonth = 9

    static func isRamadan(_ date: Date, calendar: Calendar = ummAlQura) -> Bool {
        calendar.component(.month, from: date) == ramadanMonth
    }

    static func day(_ date: Date, calendar: Calendar = ummAlQura) -> Int {
        calendar.component(.day, from: date)
    }

    /// Days in the Hijri month that contains `date`: 29 or 30, set by the calendar's tables.
    static func monthLength(_ date: Date, calendar: Calendar = ummAlQura) -> Int {
        calendar.range(of: .day, in: .month, for: date)?.count ?? 30
    }

    static var ummAlQura: Calendar { Calendar(identifier: .islamicUmmAlQura) }
}
