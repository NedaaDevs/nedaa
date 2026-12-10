import Foundation
import SQLite3

// Checks for the widget's Ramadan and sky-phase rules, built with swiftc against the widget sources and run
// on the Mac: src/__tests__/ios-widget-swift-checks.test.ts. No simulator needed.

var failures = 0
func check(_ ok: Bool, _ name: String, line: Int = #line) {
    if !ok {
        failures += 1
        print("FAIL line \(line): \(name)")
    }
}

var calendar = Calendar(identifier: .gregorian)
calendar.timeZone = .current
func day(_ iso: String) -> Date {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.date(from: iso)!.addingTimeInterval(12 * 3600)
}
func ummAlQuraDay(_ date: Date) -> Int? {
    let c = RamadanCalendar.ummAlQura
    return c.component(.month, from: date) == 9 ? c.component(.day, from: date) : nil
}

// The window's own values.
check(RamadanWindow(startISO: "2027-02-08", length: 29) != nil, "a well-formed window")
check(RamadanWindow(startISO: "2027-02-08", length: 28) == nil, "a length outside 29...30")
check(RamadanWindow(startISO: "", length: 30) == nil, "an empty start")
check(RamadanWindow(startISO: "08/02/2027", length: 30) == nil, "a start that is not yyyy-MM-dd")

// The app's window decides, adjustment included: it starts a day before Umm al-Qura here.
let uqStart = day("2026-02-18")
let adjusted = RamadanWindow(startISO: "2026-02-17", length: 30)!
check(RamadanCalendar.day(day("2026-02-16"), window: adjusted, calendar: calendar) == nil, "the day before 1 Ramadan")
check(ummAlQuraDay(day("2026-02-17")) == nil, "Umm al-Qura's 29 Sha'ban")
check(RamadanCalendar.day(day("2026-02-17"), window: adjusted, calendar: calendar) == 1, "1 Ramadan")
check(RamadanCalendar.day(day("2026-03-18"), window: adjusted, calendar: calendar) == 30, "the last day")
check(RamadanCalendar.monthLength(day("2026-03-01"), window: adjusted, calendar: calendar) == 30, "the window's length")
// The app shows 1 Shawwal while Umm al-Qura shows 30 Ramadan. The window wins.
check(ummAlQuraDay(day("2026-03-19")) == 30, "Umm al-Qura's 30 Ramadan 1447")
check(RamadanCalendar.day(day("2026-03-19"), window: adjusted, calendar: calendar) == nil, "1 Shawwal by the app")
check(!RamadanCalendar.isRamadan(day("2026-06-01"), window: adjusted, calendar: calendar), "months later, before the next Ramadan")

// No window, or one too old to speak for the date: Umm al-Qura decides.
for iso in ["2026-02-18", "2026-03-01", "2026-03-19", "2026-06-01"] {
    check(RamadanCalendar.day(day(iso), window: nil, calendar: calendar) == ummAlQuraDay(day(iso)), "no window on \(iso)")
}
check(RamadanCalendar.day(uqStart, window: nil, calendar: calendar) == 1, "Umm al-Qura's 1 Ramadan 1447")
let nextYear = day("2027-02-20")
check(RamadanCalendar.day(nextYear, window: adjusted, calendar: calendar) == ummAlQuraDay(nextYear), "a year-old window")
check(
    RamadanCalendar.monthLength(nextYear, window: adjusted, calendar: calendar)
        == RamadanCalendar.ummAlQura.range(of: .day, in: .month, for: nextYear)!.count,
    "a year-old window's length"
)

// Reading the database: every shape before the app's first write reads as no window.
func database(_ sql: String) -> OpaquePointer? {
    var db: OpaquePointer?
    sqlite3_open(":memory:", &db)
    sqlite3_exec(db, sql, nil, nil, nil)
    return db
}
check(RamadanDataService.window(in: database("")) == nil, "no table")
check(
    RamadanDataService.window(in: database(
        "CREATE TABLE widget_hijri_today (id INTEGER PRIMARY KEY, hijriLabel TEXT, dateInt INTEGER);"
            + "INSERT INTO widget_hijri_today VALUES (1, 'x', 20270210);"
    )) == nil,
    "a table from before the columns"
)
check(
    RamadanDataService.window(in: database(
        "CREATE TABLE widget_hijri_today (id INTEGER PRIMARY KEY, hijriLabel TEXT, dateInt INTEGER, ramadanStartISO TEXT, ramadanLength INTEGER);"
            + "INSERT INTO widget_hijri_today (id, hijriLabel, dateInt) VALUES (1, 'x', 20270210);"
    )) == nil,
    "columns added, values not written yet"
)
check(
    RamadanDataService.window(in: database(
        "CREATE TABLE widget_hijri_today (id INTEGER PRIMARY KEY, hijriLabel TEXT, dateInt INTEGER, ramadanStartISO TEXT, ramadanLength INTEGER);"
            + "INSERT INTO widget_hijri_today VALUES (1, 'x', 20270210, '2027-02-08', 30);"
    )) == RamadanWindow(startISO: "2027-02-08", length: 30),
    "a written window"
)

// A rewrite by the app is seen by the very next read: nothing is kept between reads.
let file = NSTemporaryDirectory() + "widget-ramadan-\(UUID().uuidString).db"
defer { try? FileManager.default.removeItem(atPath: file) }
check(RamadanDataService.window(atPath: file) == nil, "no database file")
var onDisk: OpaquePointer?
sqlite3_open(file, &onDisk)
sqlite3_exec(onDisk, """
    CREATE TABLE widget_hijri_today (id INTEGER PRIMARY KEY, hijriLabel TEXT, dateInt INTEGER, ramadanStartISO TEXT, ramadanLength INTEGER);
    INSERT INTO widget_hijri_today VALUES (1, 'x', 20260318, '2026-02-18', 30);
    """, nil, nil, nil)
check(RamadanDataService.window(atPath: file) == RamadanWindow(startISO: "2026-02-18", length: 30), "the first write")
sqlite3_exec(onDisk, "UPDATE widget_hijri_today SET ramadanStartISO = '2026-02-17' WHERE id = 1", nil, nil, nil)
check(RamadanDataService.window(atPath: file) == RamadanWindow(startISO: "2026-02-17", length: 30), "the rewrite, read at once")
sqlite3_close(onDisk)

// The sky's phase follows src/utils/phase.ts: both read the same table of cases.
struct Stored: NamedTime {
    let name: String
    let date: Date
}
let tablePath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ""
guard let tableData = FileManager.default.contents(atPath: tablePath),
      let table = try? JSONSerialization.jsonObject(with: tableData) as? [String: Any],
      let tableDays = table["days"] as? [[String: Any]],
      let tableCases = table["cases"] as? [[String: Any]]
else {
    print("FAIL: no phase table at \(tablePath)")
    exit(1)
}
let utc = DateFormatter()
utc.locale = Locale(identifier: "en_US_POSIX")
utc.timeZone = TimeZone(identifier: "UTC")
utc.dateFormat = "yyyy-MM-dd'T'HH:mm"
func storedDay(_ d: [String: Any]) -> [Stored] {
    let date = d["date"] as! String
    let noon = (d["jumuah"] as? Bool) == true ? "jumuah" : "dhuhr"
    return [("fajr", "fajr"), ("sunrise", "sunrise"), (noon, "dhuhr"), ("asr", "asr"), ("maghrib", "maghrib"), ("isha", "isha")]
        .map { Stored(name: $0.0, date: utc.date(from: "\(date)T\(d[$0.1] as! String)")!) }
}
for c in tableCases {
    let name = c["name"] as! String
    let indices = (c["stored"] as? [Int]) ?? Array(tableDays.indices)
    let times = indices.flatMap { storedDay(tableDays[$0]) }
    let now = utc.date(from: c["at"] as! String)!
    check(WidgetPhase.at(now, times: times)?.rawValue == c["phase"] as? String, "phase: \(name)")
    let next = (c["next"] as? String).flatMap { utc.date(from: $0) }
    check(WidgetPhase.nextStart(after: now, times: times) == next, "next change: \(name)")
}
check(tableCases.count >= 10, "the phase table has its cases")
check(WidgetPhase.night.sky == .plain && WidgetPhase.day.sky == .plain, "day and night share the plain sky")

// After Isha with no stored days ahead, every prayer widget keeps Isha.
let lastIshaTime = Date(timeIntervalSince1970: 1_800_000_000)
let lastIsha = PrayerData(name: "isha", date: lastIshaTime)
func shownAfterIsha(_ minutes: Double, timer: Bool) -> String {
    switch PrayerTimelineUtils.shownPhase(at: lastIshaTime.addingTimeInterval(minutes * 60),
                                          previousPrayer: lastIsha, nextPrayer: nil, timerEnabled: timer) {
    case .countUp(let p): return "up \(p.name)"
    case .countdown(let p): return "down \(p.name)"
    case .absoluteTime(let p): return "at \(p.name)"
    case .none: return "none"
    }
}
check(shownAfterIsha(10, timer: true) == "up isha", "Isha counts up for its first half hour")
check(shownAfterIsha(45, timer: true) == "at isha" && shownAfterIsha(300, timer: true) == "at isha",
      "then Isha's time, until midnight and past it")
check(shownAfterIsha(10, timer: false) == "at isha", "with the timer off, Isha's time")
if case .none = PrayerTimelineUtils.shownPhase(at: lastIshaTime, previousPrayer: nil, nextPrayer: nil,
                                               timerEnabled: true) {} else {
    check(false, "nothing with no times at all")
}

// A fasting night, walked the way every provider builds it: timerEntries, then
// shownPhase. Imsak counts in its last hour, then Fajr, then Fajr's count-up.
let night = Date(timeIntervalSince1970: 1_803_513_600)
func atHour(_ h: Double) -> Date { night.addingTimeInterval(h * 3600) }
let isha = PrayerData(name: "isha", date: atHour(-5.3))
let imsak = PrayerData(name: "imsak", date: atHour(4 + 10.0 / 60))
let fajr = PrayerData(name: "fajr", date: atHour(4 + 20.0 / 60))
let sunrise = PrayerData(name: "sunrise", date: atHour(5 + 40.0 / 60))
func target(_ t: Date, timer: Bool, imsaks: [PrayerData]) -> (String, String)? {
    let prev = [isha, fajr, sunrise].last(where: { $0.date <= t })
    let next = [fajr, sunrise].first(where: { $0.date > t })
    let moment = PrayerTimelineUtils.timerEntries(
        at: [t], from: t, imsakCandidates: imsaks, timerEnabled: timer, isRamadan: { _ in true }
    ).first { $0.date == t }
    switch PrayerTimelineUtils.shownPhase(
        at: t, previousPrayer: prev, nextPrayer: next, timerEnabled: timer, imsak: moment?.imsak
    ) {
    case .countdown(let p): return ("down", p.name)
    case .countUp(let p): return ("up", p.name)
    default: return nil
    }
}
func fastingNightErrors(_ times: [Date]) -> Int {
    var errors = 0
    for t in times {
        if target(t, timer: false, imsaks: [imsak]) != nil { errors += 1 }
        if target(t, timer: true, imsaks: [])?.1 == "imsak" { errors += 1 }
        let got = target(t, timer: true, imsaks: [imsak])
        let inImsakHour = t >= imsak.date.addingTimeInterval(-3600) && t < imsak.date
        if (got?.1 == "imsak") != inImsakHour { errors += 1 }
        if inImsakHour && got?.0 != "down" { errors += 1 }
        if t >= imsak.date && t < fajr.date && !(got?.0 == "down" && got?.1 == "fajr") { errors += 1 }
        if t >= fajr.date && t < fajr.date.addingTimeInterval(1800) && !(got?.0 == "up" && got?.1 == "fajr") {
            errors += 1
        }
    }
    return errors
}
check(fastingNightErrors((0..<(6 * 60)).map { atHour(Double($0) / 60) }) == 0, "a fasting night, minute by minute")
let marks = [imsak.date.addingTimeInterval(-3600), imsak.date, fajr.date, fajr.date.addingTimeInterval(1800)]
check(fastingNightErrors(marks.flatMap { m in (-5...5).map { m.addingTimeInterval(Double($0)) } }) == 0,
      "a fasting night, second by second at each change")
func imsakChanges(after date: Date, _ candidates: [PrayerData], timer: Bool = true,
                  isRamadan: (Date) -> Bool = { _ in true }) -> [Date] {
    PrayerTimelineUtils.timerEntries(
        at: [], from: date, imsakCandidates: candidates, timerEnabled: timer, isRamadan: isRamadan
    ).map(\.date)
}
check(imsakChanges(after: atHour(0), [imsak]) == [imsak.date.addingTimeInterval(-3600), imsak.date],
      "entries where the Imsak count starts and ends")
check(imsakChanges(after: imsak.date, [imsak]).isEmpty, "no entries for a past Imsak")
check(imsakChanges(after: atHour(0), [imsak], timer: false).isEmpty, "no Imsak entries with the timer off")

func label(_ phase: PrayerTimelineUtils.TimerPhase) -> String {
    switch phase {
    case .countUp(let p): return "up \(p.name)"
    case .countdown(let p): return "down \(p.name)"
    case .absoluteTime(let p): return "at \(p.name)"
    case .none: return "none"
    }
}
// Overlaps: a count-up wins, since its athan has just been called.
let lateIsha = PrayerData(name: "isha", date: imsak.date.addingTimeInterval(-50 * 60))
check(label(PrayerTimelineUtils.shownPhase(
    at: lateIsha.date.addingTimeInterval(600), previousPrayer: lateIsha, nextPrayer: fajr,
    timerEnabled: true, imsak: imsak
)) == "up isha", "Isha's count-up over the hour before Imsak")
let maghrib = PrayerData(name: "maghrib", date: atHour(-7))
let earlyIsha = PrayerData(name: "isha", date: atHour(-7 + 0.75))
check(label(PrayerTimelineUtils.shownPhase(
    at: maghrib.date.addingTimeInterval(600), previousPrayer: maghrib, nextPrayer: earlyIsha, timerEnabled: true
)) == "up maghrib", "Maghrib's count-up over the hour before Isha")

// Riyadh's Ramadan on a New York phone: the days are the city's.
NSTimeZone.default = TimeZone(identifier: "America/New_York")!
var riyadh = Calendar(identifier: .gregorian)
riyadh.timeZone = TimeZone(identifier: "Asia/Riyadh")!
var newYork = Calendar(identifier: .gregorian)
newYork.timeZone = TimeZone(identifier: "America/New_York")!
func inRiyadh(_ y: Int, _ m: Int, _ d: Int, _ h: Int, _ min: Int) -> Date {
    riyadh.date(from: DateComponents(year: y, month: m, day: d, hour: h, minute: min))!
}
let ramadan1448 = RamadanWindow(startISO: "2027-02-08", length: 29)!
let fasting = { (d: Date) in RamadanCalendar.isRamadan(d, window: ramadan1448, calendar: riyadh) }
// 04:50 in Riyadh on 1 Ramadan is 20:50 the evening before in New York.
let firstImsak = PrayerData(name: PrayerData.imsakName, date: inRiyadh(2027, 2, 8, 4, 50))
check(!RamadanCalendar.isRamadan(firstImsak.date, window: ramadan1448, calendar: newYork),
      "the phone's own days would miss the first night")
check(imsakChanges(after: inRiyadh(2027, 2, 7, 21, 0), [firstImsak], isRamadan: fasting)
        == [firstImsak.date.addingTimeInterval(-3600), firstImsak.date], "the eve of 1 Ramadan counts to Imsak")
let lastImsak = PrayerData(name: PrayerData.imsakName, date: inRiyadh(2027, 3, 8, 4, 40))
let eidImsak = PrayerData(name: PrayerData.imsakName, date: inRiyadh(2027, 3, 9, 4, 40))
check(RamadanCalendar.isRamadan(eidImsak.date, window: ramadan1448, calendar: newYork),
      "the phone's own days would count the night before Eid")
check(imsakChanges(after: inRiyadh(2027, 3, 7, 21, 0), [lastImsak, eidImsak], isRamadan: fasting)
        == [lastImsak.date.addingTimeInterval(-3600), lastImsak.date], "the last fasting night counts to Imsak")
check(imsakChanges(after: inRiyadh(2027, 3, 8, 21, 0), [eidImsak], isRamadan: fasting).isEmpty,
      "the night before Eid has no Imsak count")
let eidMorning = PrayerTimelineUtils.timerEntries(
    at: [inRiyadh(2027, 3, 9, 4, 0)], from: inRiyadh(2027, 3, 9, 4, 0),
    imsakCandidates: [eidImsak], timerEnabled: true, isRamadan: fasting
)
check(eidMorning.map(\.isRamadan) == [false] && eidMorning.first?.imsak == nil, "Eid morning is not Ramadan")
NSTimeZone.default = .current

if failures > 0 {
    print("\(failures) failed")
    exit(1)
}
print("all passed")
