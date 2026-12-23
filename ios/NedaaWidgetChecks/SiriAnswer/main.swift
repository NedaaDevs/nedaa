import Foundation

// Checks for what Siri answers, built with swiftc and run on the Mac by
// src/__tests__/ios-siri-swift-checks.test.ts.
// Run as: siri-answer <folder of compiled .lproj strings>.

var failures = 0
func check(_ ok: Bool, _ name: String, line: Int = #line) {
    if !ok {
        failures += 1
        print("FAIL line \(line): \(name)")
    }
}
func same(_ got: String?, _ want: String, line: Int = #line) {
    check(got == want, "got \"\(got ?? "nil")\", want \"\(want)\"", line: line)
}

let riyadh = TimeZone(identifier: "Asia/Riyadh")!
let calendar = DateUtils.calendar(in: riyadh)
func at(_ day: Int, _ hour: Int, _ minute: Int) -> Date {
    calendar.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute))!
}
func times(_ day: Int) -> [PrayerData] {
    [
        PrayerData(name: "fajr", date: at(day, 5, 10)),
        PrayerData(name: "sunrise", date: at(day, 6, 32)),
        PrayerData(name: "dhuhr", date: at(day, 11, 52)),
        PrayerData(name: "asr", date: at(day, 14, 55)),
        PrayerData(name: "maghrib", date: at(day, 17, 11)),
        PrayerData(name: "isha", date: at(day, 18, 41)),
    ]
}
func next(_ now: Date, today: [PrayerData]?, tomorrow: [PrayerData]? = nil) -> SiriPrayerAnswer? {
    SiriPrayerAnswer.next(at: now, today: today, tomorrow: { tomorrow }, calendar: calendar)
}

// The 22nd is a Tuesday, the 25th a Friday.
check(next(at(22, 4, 0), today: times(22))?.prayer.name == "fajr", "before Fajr")
check(next(at(22, 5, 30), today: times(22))?.prayer.name == "dhuhr", "sunrise is not a prayer")
check(next(at(22, 14, 55), today: times(22))?.prayer.name == "maghrib", "a prayer whose time has come is not next")
check(next(at(22, 12, 0), today: times(22))?.isTomorrow == false, "a prayer today")

let afterIsha = next(at(22, 23, 0), today: times(22), tomorrow: times(23))
check(afterIsha?.prayer.name == "fajr", "after Isha, tomorrow's Fajr")
check(afterIsha?.prayer.date == at(23, 5, 10), "tomorrow's own time")
check(afterIsha?.isTomorrow == true, "tomorrow is said")

check(next(at(25, 10, 0), today: times(25))?.prayer.name == "jumuah", "Friday's Dhuhr")
check(next(at(24, 23, 0), today: times(24), tomorrow: times(25))?.prayer.name == "fajr", "Friday's Fajr")

// Missing and old days give no answer.
check(next(at(22, 12, 0), today: nil) == nil, "nothing stored")
check(next(at(22, 12, 0), today: []) == nil, "an empty day")
check(next(at(22, 12, 0), today: times(21)) == nil, "yesterday's times")
check(next(at(22, 12, 0), today: times(23)) == nil, "tomorrow's times as today's")
check(next(at(22, 23, 0), today: times(22)) == nil, "after Isha with no tomorrow")
check(next(at(22, 23, 0), today: times(22), tomorrow: times(24)) == nil, "a later day as tomorrow")

// The stored days are read only as far as the answer needs.
var readTomorrow = false
_ = SiriPrayerAnswer.next(
    at: at(22, 12, 0), today: times(22),
    tomorrow: {
        readTomorrow = true
        return nil
    }, calendar: calendar)
check(!readTomorrow, "tomorrow is not read before Isha")

func today(_ name: String, _ now: Date, _ day: [PrayerData]?) -> SiriPrayerAnswer? {
    SiriPrayerAnswer.today(name, at: now, today: day, calendar: calendar)
}
check(today("maghrib", at(22, 9, 0), times(22))?.prayer.date == at(22, 17, 11), "a prayer to come")
check(today("fajr", at(22, 9, 0), times(22))?.prayer.date == at(22, 5, 10), "a prayer that passed is still today's")
check(today("dhuhr", at(25, 9, 0), times(25))?.prayer.name == "dhuhr", "the name that was asked")
check(today("maghrib", at(22, 9, 0), nil) == nil, "a named prayer, nothing stored")
check(today("maghrib", at(22, 9, 0), times(21)) == nil, "a named prayer, old day")

// The sentences, from the strings the app ships.
let strings = CommandLine.arguments[1]
func clock(_ code: String, _ locale: String) -> WidgetClock {
    let language = SpokenLanguage(code: code, strings: Bundle(path: "\(strings)/\(code).lproj")!)
    return WidgetClock(
        westernNumerals: true, timeZone: riyadh, language: language, locale: Locale(identifier: locale))
}
let en = clock("en", "en_US")
let ar = clock("ar", "ar_SA")
check(en.language.speaks(Locale(identifier: "en_GB")), "a language is spoken in each of its regions")
check(!en.language.speaks(Locale(identifier: "ar_SA")), "another language is not spoken")
check(!en.language.speaks(Locale(identifier: "")), "a locale with no language is not spoken")
/// Plain spaces, for the thin and narrow ones a clock time carries.
func plain(_ text: String?) -> String? {
    text?.replacingOccurrences(of: "[\\u2009\\u202F\\u00A0]", with: " ", options: .regularExpression)
}

let maghrib = next(at(22, 15, 30), today: times(22))!
same(plain(en.nextPrayerSentence(maghrib)), "The next prayer is Maghrib, at 5:11 PM.")
same(ar.nextPrayerSentence(maghrib), "الصلاة القادمة هي المغرب، الساعة الخامسة و11 دقيقة مساءً.")
same(plain(en.nextPrayerSentence(afterIsha!)), "The next prayer is Fajr, tomorrow at 5:10 AM.")
same(ar.nextPrayerSentence(afterIsha!), "الصلاة القادمة هي الفجر غدًا، الساعة الخامسة و10 دقائق صباحًا.")
same(plain(en.nextPrayerSentence(next(at(25, 10, 0), today: times(25))!)), "The next prayer is Jumu'ah, at 11:52 AM.")
same(ar.nextPrayerSentence(next(at(25, 10, 0), today: times(25))!), "الصلاة القادمة هي الجمعة، الساعة الحادية عشرة و52 دقيقة صباحًا.")

func left(_ clock: WidgetClock, _ now: Date, _ day: Int = 22) -> String? {
    next(now, today: times(day), tomorrow: times(day + 1)).map { clock.timeLeftSentence($0, at: now) }
}
same(left(en, at(22, 13, 35)), "1 hour, 20 minutes left until Asr.")
same(left(ar, at(22, 13, 35)), "بقي على صلاة العصر ساعة و20 دقيقة.")
same(left(ar, at(22, 12, 55)), "بقي على صلاة العصر ساعتان.")
same(left(ar, at(22, 14, 53)), "بقي على صلاة العصر دقيقتان.")
same(left(ar, at(22, 14, 50)), "بقي على صلاة العصر 5 دقائق.")
same(left(en, at(22, 14, 54).addingTimeInterval(59)), "1 minute left until Asr.")
same(left(en, at(22, 13, 34).addingTimeInterval(1)), "1 hour, 21 minutes left until Asr.")
same(left(ar, at(22, 23, 0)), "بقي على صلاة الفجر 6 ساعات و10 دقائق.")
same(left(ar, at(25, 11, 22), 25), "بقي على صلاة الجمعة 30 دقيقة.")

let asr = today("asr", at(22, 9, 0), times(22))!
same(plain(en.todaySentence(asr)), "Asr today is at 2:55 PM.")
same(ar.todaySentence(asr), "موعد صلاة العصر اليوم الساعة الثانية و55 دقيقة ظهرًا.")

func maghribAt(_ hour: Int, _ minute: Int) -> SiriPrayerAnswer {
    let date = at(22, hour, minute)
    return SiriPrayerAnswer(prayer: PrayerData(name: "maghrib", date: date), sunset: date, isTomorrow: false)
}
same(ar.todaySentence(maghribAt(17, 0)), "موعد صلاة المغرب اليوم الساعة الخامسة مساءً.")
same(ar.todaySentence(maghribAt(17, 1)), "موعد صلاة المغرب اليوم الساعة الخامسة ودقيقة واحدة مساءً.")
same(ar.todaySentence(maghribAt(17, 2)), "موعد صلاة المغرب اليوم الساعة الخامسة ودقيقتان مساءً.")

same(en.unavailableSentence, "Nedaa has no up-to-date prayer times. Do you want to open it to update them?")
same(ar.unavailableSentence, "لا توجد في التطبيق أوقات صلاة محدّثة. هل تريد فتحه لتحديثها؟")

print(failures == 0 ? "all passed" : "\(failures) failed")
exit(failures == 0 ? 0 : 1)
