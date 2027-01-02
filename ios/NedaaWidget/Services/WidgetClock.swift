import Foundation

/// The language a time is written and spoken in, with that language's strings.
struct SpokenLanguage {
    let code: String
    let strings: Bundle

    /// The language the app and its widgets run in.
    static let app = SpokenLanguage(
        code: Bundle.main.preferredLocalizations.first ?? "en", strings: .main)

    var isArabic: Bool { code.hasPrefix("ar") }

    /// Whether `locale` is in this language, whatever its region.
    @available(iOS 16.0, *)
    func speaks(_ locale: Locale) -> Bool {
        locale.language.languageCode.map { code.hasPrefix($0.identifier) } ?? false
    }

    func text(_ key: String) -> String {
        strings.localizedString(forKey: key, value: nil, table: nil)
    }
}

/// Times, dates and digits in the widget's language, with the app's numerals.
@available(iOS 16.0, *)
struct WidgetClock {
    let locale: Locale
    let timeZone: TimeZone
    let language: SpokenLanguage

    init(
        westernNumerals: Bool, timeZone: TimeZone,
        language: SpokenLanguage = .app, locale: Locale = .current
    ) {
        var parts = Locale.Components(locale: locale)
        if westernNumerals { parts.numberingSystem = "latn" }
        self.locale = Locale(components: parts)
        self.timeZone = timeZone
        self.language = language
    }

    var calendar: Calendar { DateUtils.calendar(in: timeZone) }

    /// The same clock in another zone.
    func on(_ timeZone: TimeZone) -> WidgetClock {
        WidgetClock(westernNumerals: false, timeZone: timeZone, language: language, locale: locale)
    }

    /// "11:19 AM your time": `date` by this phone's clock; nil when the phone
    /// keeps the same time, and for a time already past.
    func yourTime(_ date: Date, from now: Date, phone: TimeZone = .current, spoken: Bool = false) -> String? {
        guard date >= now, phone.secondsFromGMT(for: date) != timeZone.secondsFromGMT(for: date) else { return nil }
        let yours = on(phone)
        return String(
            format: language.text("widget_your_time"), spoken ? yours.spoken(date, sunset: nil) : yours.text(date)
        )
    }

    /// "2:54" and "PM", or "14:54" and nil on a 24-hour phone.
    func parts(_ date: Date) -> (time: String, meridiem: String?) {
        let template = DateFormatter.dateFormat(fromTemplate: "jmm", options: 0, locale: locale) ?? "h:mm a"
        let twelve = template.contains("a")
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.dateFormat = twelve ? "h:mm" : "HH:mm"
        let time = formatter.string(from: date)
        guard twelve else { return (time, nil) }
        formatter.dateFormat = "a"
        return (time, formatter.string(from: date))
    }

    /// "2:54 PM" as one string, for lines that join it with other text.
    func text(_ date: Date) -> String {
        let p = parts(date)
        return p.meridiem.map { "\(p.time)\u{2009}\($0)" } ?? p.time
    }

    /// The app's `hijriMonthsInDate` in en.json; the system spells most of them differently.
    private static let englishHijriMonths = [
        "Muharram", "Safar", "Rabi' al-Awwal", "Rabi' al-Thani", "Jumada al-Awwal", "Jumada al-Thani",
        "Rajab", "Sha'ban", "Ramadan", "Shawwal", "Dhu al-Qidah", "Dhu al-Hijjah",
    ]

    /// The Umm al-Qura date with the app's offset: "1 Rajab 1448".
    func hijri(_ date: Date, offsetDays: Int, format: String = "d MMMM yyyy") -> String {
        var calendar = Calendar(identifier: .islamicUmmAlQura)
        calendar.timeZone = timeZone
        let shifted = calendar.date(byAdding: .day, value: offsetDays, to: date) ?? date
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = locale
        formatter.timeZone = timeZone
        if locale.language.languageCode == .english { formatter.monthSymbols = Self.englishHijriMonths }
        formatter.dateFormat = format
        return formatter.string(from: shifted)
    }

    /// A time for VoiceOver and Siri. Arabic speech rewrites clock digits with
    /// its own period, so Arabic hears the hour in words, as the app's labels do.
    func spoken(_ date: Date, sunset: Date?) -> String {
        guard language.isArabic else { return text(date) }
        let hour = calendar.component(.hour, from: date)
        let minute = calendar.component(.minute, from: date)
        let hourWord = language.text("a11y_time_hour_\(hour % 12 == 0 ? 12 : hour % 12)")
        let period = language.text(
            "a11y_time_period_\(Self.period(hour: hour, pastSunset: sunset.map { date >= $0 } ?? false))")
        guard minute > 0 else {
            return String(format: language.text("a11y_time_on_the_hour"), hourWord, period)
        }
        let minutes = String(format: language.text("a11y_time_minutes"), locale: locale, minute)
        return String(format: language.text("a11y_time_in_words"), hourWord, minutes, period)
    }

    /// Arabic's part of the day; an afternoon past sunset is evening.
    private static func period(hour: Int, pastSunset: Bool) -> String {
        if hour >= 12 && pastSunset { return "evening" }
        switch hour {
        case 0..<4: return "night"
        case 4..<12: return "morning"
        case 12..<15: return "noon"
        case 15..<18: return "afternoon"
        default: return "evening"
        }
    }
}
