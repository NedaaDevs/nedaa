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
let imsak = PrayerData(name: PrayerData.imsakName, date: atHour(4 + 10.0 / 60))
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
        if target(t, timer: true, imsaks: [])?.1 == PrayerData.imsakName { errors += 1 }
        let got = target(t, timer: true, imsaks: [imsak])
        let inImsakHour = t >= imsak.date.addingTimeInterval(-3600) && t < imsak.date
        if (got?.1 == PrayerData.imsakName) != inImsakHour { errors += 1 }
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

// The circular arc: ticks on 10-minute marks, the share of the wait left.
let ticks = PrayerTimelineUtils.tickDates(from: night.addingTimeInterval(65), every: 600, until: atHour(1))
check(ticks.first == night.addingTimeInterval(600) && ticks.last == atHour(1) && ticks.count == 6,
      "ticks start on the next mark and end at the horizon")
check(PrayerTimelineUtils.tickDates(from: night, every: 0, until: atHour(1)).isEmpty, "no ticks at zero")
let share = { (h: Double) in
    PrayerTimelineUtils.remainingShare(at: atHour(h), previous: atHour(1), next: atHour(3))
}
check(share(1) == 1 && share(2) == 0.5 && share(3) == 0, "the arc empties as the prayer nears")
check(share(0) == 1 && share(4) == 0, "the arc holds its ends outside the wait")
check(PrayerTimelineUtils.remainingShare(at: night, previous: nil, next: atHour(1)) == nil,
      "no arc without the prayer before")

// Morning, Evening and All Prayers: which three rows a lock list shows.
let base = atHour(-12)
func dayOf(_ start: Date) -> [PrayerData] {
    zip(["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"], [5.0, 6.5, 12.0, 15.5, 18.0, 19.5])
        .map { PrayerData(name: $0, date: start.addingTimeInterval($1 * 3600)) }
}
let listToday = dayOf(base), listTomorrow = dayOf(base.addingTimeInterval(86400))
func names(_ list: [PrayerData]) -> [String] { list.map(\.name) }
func listed(at hour: Double, sunrise: Bool = true, timer: Bool = true) -> [PrayerData] {
    PrayerTimelineUtils.listedDay(
        today: listToday, nextDay: listTomorrow, at: base.addingTimeInterval(hour * 3600), showSunrise: sunrise,
        timerEnabled: timer
    )
}
check(listed(at: 19).first?.date == listToday[0].date, "before Isha the list is today's")
check(listed(at: 19.75).first?.date == listToday[0].date, "in Isha's count-up the list stays today's")
check(listed(at: 20).first?.date == listTomorrow[0].date, "after Isha's count-up the list is tomorrow's")
check(listed(at: 19.5, timer: false).first?.date == listTomorrow[0].date, "with the timer off, at Isha")
check(PrayerTimelineUtils.listedDay(today: listToday, nextDay: nil, at: base.addingTimeInterval(20 * 3600),
                                    showSunrise: true, timerEnabled: true).first?.date == listToday[0].date,
      "after Isha with no tomorrow, today's stays")
check(names(PrayerTimelineUtils.half(of: listed(at: 8), first: true)) == ["fajr", "sunrise", "dhuhr"], "Morning")
check(names(PrayerTimelineUtils.half(of: listed(at: 8), first: false)) == ["asr", "maghrib", "isha"], "Evening")
check(names(PrayerTimelineUtils.half(of: listed(at: 8, sunrise: false), first: true)) == ["fajr", "dhuhr", "asr"],
      "Morning without Sunrise")
// Previous and next as the providers pass them: across today and tomorrow.
func around(_ t: Date, sunrise: Bool = true) -> (PrayerData?, PrayerData?) {
    let both = (listToday + listTomorrow).filter { sunrise || $0.name != "sunrise" }
    return (both.last { $0.date <= t }, both.first { $0.date > t })
}
func turning(at hour: Double, timer: Bool = true, sunrise: Bool = true) -> [String] {
    let t = base.addingTimeInterval(hour * 3600)
    let (previous, next) = around(t, sunrise: sunrise)
    return names(PrayerTimelineUtils.listedHalf(
        .turning, today: listToday, nextDay: listTomorrow, at: t,
        previousPrayer: previous, nextPrayer: next, timerEnabled: timer, showSunrise: sunrise
    ))
}
check(turning(at: 12.25) == ["fajr", "sunrise", "dhuhr"], "All Prayers holds the morning in Dhuhr's count-up")
check(turning(at: 13) == ["asr", "maghrib", "isha"], "All Prayers turns once Dhuhr's count-up ends")
check(turning(at: 11.9, timer: false) == ["fajr", "sunrise", "dhuhr"]
      && turning(at: 12.05, timer: false) == ["asr", "maghrib", "isha"], "with the timer off, at Dhuhr")
check(turning(at: 15.75, sunrise: false) == ["fajr", "dhuhr", "asr"]
      && turning(at: 16.1, sunrise: false) == ["maghrib", "isha"], "without Sunrise, once Asr's count-up ends")
check(turning(at: 20.5) == ["fajr", "sunrise", "dhuhr"], "All Prayers after Isha shows tomorrow's morning")

// The lit row is the hero's prayer, over a day with the timer on and off.
var litOff = 0
for minute in stride(from: 0, to: 24 * 60, by: 5) {
    for timer in [true, false] {
        let t = base.addingTimeInterval(Double(minute) * 60)
        let (previous, next) = around(t)
        let shown = PrayerTimelineUtils.shownPhase(
            at: t, previousPrayer: previous, nextPrayer: next, timerEnabled: timer
        )
        let rows = PrayerTimelineUtils.listedHalf(
            .turning, today: listToday, nextDay: listTomorrow, at: t,
            previousPrayer: previous, nextPrayer: next, timerEnabled: timer, showSunrise: true
        )
        let lit = rows.filter { PrayerTimelineUtils.isLit($0, shown: shown) }
        if lit.count != 1 || !lit[0].isSame(as: shown.prayer) { litOff += 1 }
    }
}
check(litOff == 0, "All Prayers lights one row, the hero's prayer, all day")

// Lock list rows: which row ticks, walked over a day with the timer on and off.
func rowClocks(at t: Date, timer: Bool, imsak: PrayerData? = nil) -> [PrayerTimelineUtils.RowClock] {
    let previous = listToday.last { $0.date <= t }, next = listToday.first { $0.date > t }
    let shown = PrayerTimelineUtils.shownPhase(
        at: t, previousPrayer: previous, nextPrayer: next, timerEnabled: timer, imsak: imsak
    )
    return listToday.map { PrayerTimelineUtils.rowClock(for: $0, shown: shown) }
}
var walkOn = 0, walkOff = 0
for minute in stride(from: 4 * 60, to: 21 * 60, by: 5) {
    let t = base.addingTimeInterval(Double(minute) * 60)
    let on = rowClocks(at: t, timer: true), off = rowClocks(at: t, timer: false)
    if on.filter({ $0 != .time }).count > 1 { walkOn += 1 }
    if off.contains(where: { $0 != .time }) { walkOff += 1 }
    for (i, prayer) in listToday.enumerated() {
        let gap = prayer.date.timeIntervalSince(t) / 60
        let want: PrayerTimelineUtils.RowClock =
            gap > 0 && gap <= 60 ? .countdown : gap <= 0 && gap > -30 ? .countUp : .time
        let earlier = i > 0 && t.timeIntervalSince(listToday[i - 1].date) < 30 * 60
            && t >= listToday[i - 1].date
        if on[i] != want && !(want == .countdown && earlier) { walkOn += 1 }
    }
}
check(walkOn == 0, "timer on: the row ticks 60 min before its time and 30 min after, one at most")
check(walkOff == 0, "timer off: every row shows its time all day")
let imsakRow = PrayerData(name: PrayerData.imsakName, date: listToday[0].date.addingTimeInterval(-10 * 60))
let imsakHour = listToday[0].date.addingTimeInterval(-30 * 60)
let imsakShown = PrayerTimelineUtils.shownPhase(
    at: imsakHour, previousPrayer: listToday.last.map {
        PrayerData(name: $0.name, date: $0.date.addingTimeInterval(-86400)) },
    nextPrayer: listToday[0], timerEnabled: true, imsak: imsakRow
)
if case .countdown(let p) = imsakShown { check(p.name == PrayerData.imsakName, "the Imsak hour counts to Imsak") }
else { check(false, "the Imsak hour counts to Imsak") }
check(listToday.allSatisfy { PrayerTimelineUtils.rowClock(for: $0, shown: imsakShown) == .time },
      "the Imsak hour ticks on no row")
check(!listToday.contains { PrayerTimelineUtils.isLit($0, shown: imsakShown) }, "the Imsak hour lights no row")

// A reload at 02:00 reads the stored day before: Isha, then Fajr, and the arc.
let listYesterday = dayOf(base.addingTimeInterval(-86400))
let twoAM = base.addingTimeInterval(2 * 3600)
let reloadDays = PrayerTimelineUtils.entryDays(
    at: twoAM, tomorrowStart: base.addingTimeInterval(86400),
    yesterday: listYesterday, today: listToday, tomorrow: listTomorrow
)
let twoPrevious = PrayerTimelineUtils.previousPrayer(
    at: twoAM, todayPrayers: reloadDays.today, yesterdayPrayers: reloadDays.yesterday
)
let twoNext = PrayerTimelineUtils.nextPrayer(
    at: twoAM, todayPrayers: reloadDays.today, tomorrowPrayers: reloadDays.tomorrow
)
check(names(PrayerTimelineUtils.aroundRows(previous: twoPrevious, next: twoNext, today: listToday,
                                           nextDay: listTomorrow, showSunrise: true))
      == ["isha", "fajr", "sunrise"], "a 02:00 reload lists Isha, Fajr and Sunrise")
let twoShare = PrayerTimelineUtils.remainingShare(at: twoAM, previous: twoPrevious?.date, next: twoNext?.date)
check(twoShare.map { $0 > 0 && $0 < 1 } == true, "a 02:00 reload draws the arc")
let pastMidnight = PrayerTimelineUtils.entryDays(
    at: base.addingTimeInterval(26 * 3600), tomorrowStart: base.addingTimeInterval(86400),
    yesterday: listYesterday, today: listToday, tomorrow: listTomorrow
)
check(pastMidnight.today.first?.date == listTomorrow[0].date
      && pastMidnight.yesterday?.first?.date == listToday[0].date, "past midnight, today is the day before")

// After the last stored Isha: the day's last three, Isha lit as in the hero.
let lastRows = PrayerTimelineUtils.aroundRows(
    previous: listToday.last, next: nil, today: listToday, nextDay: nil, showSunrise: true
)
let lastShown = PrayerTimelineUtils.shownPhase(
    at: base.addingTimeInterval(21 * 3600), previousPrayer: listToday.last, nextPrayer: nil, timerEnabled: true
)
check(names(lastRows) == ["asr", "maghrib", "isha"]
      && lastRows.filter { PrayerTimelineUtils.isLit($0, shown: lastShown) }.map(\.name) == ["isha"],
      "after the last stored Isha, three rows with Isha lit")

// Ramadan labels: the 2.x lock lists keep plain names.
for kind in ["MorningPrayerWidget", "EveningPrayerWidget", "AllPrayersCombinedWidget"] {
    check(!PrayerTimelineUtils.ramadanLabels(true, kind: kind), "\(kind) draws plain names")
}
check(PrayerTimelineUtils.ramadanLabels(true, kind: "TodayPrayersLockWidget")
      && !PrayerTimelineUtils.ramadanLabels(false, kind: "TodayPrayersLockWidget"),
      "Today's prayers follows the labels option")

if failures > 0 {
    print("\(failures) failed")
    exit(1)
}
print("all passed")
