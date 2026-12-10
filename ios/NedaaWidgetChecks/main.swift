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

if failures > 0 {
    print("\(failures) failed")
    exit(1)
}
print("all passed")
