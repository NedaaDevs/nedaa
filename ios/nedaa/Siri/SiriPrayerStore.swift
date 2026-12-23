import AppIntents
import Foundation

/// Reads the stored days for Siri from the database the widgets read.
struct SiriPrayerStore {
    private let database = DatabaseService()
    private let config = WidgetConfigService.read()
    private let timeZone: TimeZone?

    init() {
        database.getTimezone()
        timeZone = TimeZone(identifier: database.timeZone)
    }

    /// The city of the stored times, as the widgets name it.
    var city: String { config.city }

    func next(at now: Date = Date()) -> SiriPrayerAnswer? {
        guard let timeZone else { return nil }
        let calendar = DateUtils.calendar(in: timeZone)
        return SiriPrayerAnswer.next(
            at: now, today: day(now, in: timeZone),
            tomorrow: {
                calendar.date(byAdding: .day, value: 1, to: now).flatMap { day($0, in: timeZone) }
            },
            calendar: calendar)
    }

    func today(_ prayer: DailyPrayer, at now: Date = Date()) -> SiriPrayerAnswer? {
        guard let timeZone else { return nil }
        return SiriPrayerAnswer.today(
            prayer.rawValue, at: now, today: day(now, in: timeZone),
            calendar: DateUtils.calendar(in: timeZone))
    }

    /// Times in the city's zone, in the language Siri speaks.
    func clock(for context: IntentSystemContext) -> WidgetClock {
        let spoken = context.spokenLocale
        let other = spoken.flatMap(SpokenLanguage.of)
        // Siri's region formats the clock only where the strings are in its language.
        let locale = spoken.flatMap { other != nil || SpokenLanguage.app.speaks($0) ? $0 : nil }
        return WidgetClock(
            westernNumerals: config.useWesternNumerals, timeZone: timeZone ?? .current,
            language: other ?? .app, locale: locale ?? .current)
    }

    private func day(_ date: Date, in timeZone: TimeZone) -> [PrayerData]? {
        database.getDayPrayerTimes(dateInt: DateUtils.dateToInt(date, in: timeZone), strict: true)
    }
}

private extension IntentSystemContext {
    /// Siri's language, which can differ from the app's; known from iOS 27.
    var spokenLocale: Locale? {
        if #available(iOS 27.0, *) { return locale }
        return nil
    }
}

private extension SpokenLanguage {
    /// The app's strings for `locale`; nil when they are the ones the app already
    /// runs in, or it has none.
    static func of(_ locale: Locale) -> SpokenLanguage? {
        guard !app.speaks(locale), let code = locale.language.languageCode?.identifier,
              let path = Bundle.main.path(forResource: code, ofType: "lproj"),
              let strings = Bundle(path: path) else { return nil }
        return SpokenLanguage(code: code, strings: strings)
    }
}
