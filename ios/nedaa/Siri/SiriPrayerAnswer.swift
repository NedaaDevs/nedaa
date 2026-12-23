import Foundation

/// The prayer Siri answers with, picked from the stored days the widgets read.
struct SiriPrayerAnswer {
    let prayer: PrayerData
    /// Maghrib of the same day, which Arabic's part of the day turns on.
    let sunset: Date?
    let isTomorrow: Bool

    /// The next prayer after `now`; nil when a day it needs is missing or old.
    /// `tomorrow` is read only once today's prayers have passed.
    static func next(
        at now: Date, today: [PrayerData]?, tomorrow: () -> [PrayerData]?, calendar: Calendar
    ) -> SiriPrayerAnswer? {
        guard let today = prayers(today, on: now, calendar: calendar) else { return nil }
        if let prayer = PrayerData.next(at: now, today: today, tomorrow: nil) {
            return answer(prayer, in: today, now: now, calendar: calendar)
        }
        guard let day = calendar.date(byAdding: .day, value: 1, to: now),
              let tomorrow = prayers(tomorrow(), on: day, calendar: calendar),
              let prayer = PrayerData.next(at: now, today: [], tomorrow: tomorrow)
        else { return nil }
        return answer(prayer, in: tomorrow, now: now, calendar: calendar)
    }

    /// The named prayer today, passed or not; nil when today is missing or old.
    static func today(
        _ name: String, at now: Date, today: [PrayerData]?, calendar: Calendar
    ) -> SiriPrayerAnswer? {
        guard let today = prayers(today, on: now, calendar: calendar),
              let prayer = today.first(where: { $0.name == name }) else { return nil }
        return SiriPrayerAnswer(prayer: prayer, sunset: sunset(of: today), isTomorrow: false)
    }

    /// The day's five prayers, or nil when the times are not that day's.
    private static func prayers(
        _ day: [PrayerData]?, on date: Date, calendar: Calendar
    ) -> [PrayerData]? {
        guard let day, let noon = day.first(where: { $0.name == "dhuhr" }),
              calendar.isDate(noon.date, inSameDayAs: date) else { return nil }
        return day.filter { $0.name != "sunrise" }
    }

    /// Friday's Dhuhr is named Jumu'ah, as the widgets name it.
    private static func answer(
        _ prayer: PrayerData, in day: [PrayerData], now: Date, calendar: Calendar
    ) -> SiriPrayerAnswer {
        var prayer = prayer
        let friday = 6
        if prayer.name == "dhuhr", calendar.component(.weekday, from: prayer.date) == friday {
            prayer.name = "jumuah"
        }
        return SiriPrayerAnswer(
            prayer: prayer, sunset: sunset(of: day),
            isTomorrow: !calendar.isDate(prayer.date, inSameDayAs: now))
    }

    private static func sunset(of day: [PrayerData]) -> Date? {
        day.first { $0.name == "maghrib" }?.date
    }
}

/// The sentences Siri says, in the clock's language.
@available(iOS 16.0, *)
extension WidgetClock {
    func nextPrayerSentence(_ answer: SiriPrayerAnswer) -> String {
        sentence(
            answer.isTomorrow
                ? "The next prayer is %1$@, tomorrow at %2$@." : "The next prayer is %1$@, at %2$@.",
            answer)
    }

    /// Rounds up to the minute, so the time left added to the clock gives the prayer.
    func timeLeftSentence(_ answer: SiriPrayerAnswer, at now: Date) -> String {
        let minutes = (answer.prayer.date.timeIntervalSince(now) / 60).rounded(.up)
        let left = Duration.seconds(minutes * 60).formatted(
            .units(allowed: [.hours, .minutes], width: .wide).locale(locale))
        return String(
            format: language.text("%1$@ left until %2$@."), left, language.text(answer.prayer.name))
    }

    func todaySentence(_ answer: SiriPrayerAnswer) -> String {
        sentence("%1$@ today is at %2$@.", answer)
    }

    var unavailableSentence: String {
        language.text("Nedaa has no up-to-date prayer times. Do you want to open it to update them?")
    }

    private func sentence(_ key: String, _ answer: SiriPrayerAnswer) -> String {
        String(format: language.text(key), language.text(answer.prayer.name),
               spoken(answer.prayer.date, sunset: answer.sunset))
    }
}
