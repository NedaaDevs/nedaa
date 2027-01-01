import Foundation

// Checks the widgets' Hijri month names, built with swiftc and run on the Mac by
// src/__tests__/ios-widget-swift-checks.test.ts.
// Run as: hijri-months <the app's en.json>.

var failures = 0
func same(_ got: String, _ want: String, line: Int = #line) {
    guard got != want else { return }
    failures += 1
    print("FAIL line \(line): got \"\(got)\", want \"\(want)\"")
}

let file = URL(fileURLWithPath: CommandLine.arguments[1])
let strings = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any]
guard let app = strings?["hijriMonthsInDate"] as? [String], app.count == 12 else {
    fatalError("no hijriMonthsInDate in \(file.path)")
}

let riyadh = TimeZone(identifier: "Asia/Riyadh")!
var ummAlQura = Calendar(identifier: .islamicUmmAlQura)
ummAlQura.timeZone = riyadh
func at(month: Int, day: Int) -> Date {
    ummAlQura.date(from: DateComponents(year: 1448, month: month, day: day, hour: 12))!
}
func clock(_ locale: String) -> WidgetClock {
    WidgetClock(westernNumerals: true, timeZone: riyadh, locale: Locale(identifier: locale))
}

for month in 1...12 {
    let date = at(month: month, day: 15)
    for locale in ["en_US", "en_GB", "en_SA"] {
        same(clock(locale).hijri(date, offsetDays: 0), "15 \(app[month - 1]) 1448")
        same(clock(locale).hijri(date, offsetDays: 0, format: "d MMMM"), "15 \(app[month - 1])")
    }
    // Every other language reads the system's names.
    for locale in ["ar_SA", "ur_PK", "ms_MY"] {
        var system = ummAlQura
        system.locale = Locale(identifier: locale)
        same(clock(locale).hijri(date, offsetDays: 0, format: "MMMM"), system.monthSymbols[month - 1])
    }
}

// The offset moves the month's name with the day.
same(clock("en_US").hijri(at(month: 11, day: 1), offsetDays: -1, format: "MMMM"), app[9])

print(failures == 0 ? "all passed" : "\(failures) failed")
