import Foundation

// Day keys and stored times must not follow the phone's calendar: the app writes
// Gregorian. Run as: day-keys <expected calendar> -AppleLocale <locale>.

var failures = 0
func check(_ ok: Bool, _ name: String, line: Int = #line) {
    if !ok {
        failures += 1
        print("FAIL line \(line): \(name) [\(Calendar.current.identifier)]")
    }
}

// A run that stayed Gregorian proves nothing, so the calendar is checked first.
let calendars: [String: Calendar.Identifier] = [
    "islamic-umalqura": .islamicUmmAlQura, "buddhist": .buddhist, "gregorian": .gregorian,
]
let expected = CommandLine.arguments.dropFirst().first ?? ""
guard let wanted = calendars[expected], Calendar.current.identifier == wanted else {
    print("FAIL: calendar is \(Calendar.current.identifier), expected \(expected)")
    exit(1)
}

let riyadh = TimeZone(identifier: "Asia/Riyadh")!
let kualaLumpur = TimeZone(identifier: "Asia/Kuala_Lumpur")!
// 2026-12-10 23:30 in Riyadh is already 2026-12-11 in Kuala Lumpur.
let instant = Date(timeIntervalSince1970: 1_796_934_600)

check(DateUtils.dateToInt(instant, in: riyadh) == 20261210, "the key in Riyadh")
check(DateUtils.dateToInt(instant, in: kualaLumpur) == 20261211, "the key in Kuala Lumpur")

// The shape the app stores: the provider's ISO 8601 time with the city's offset.
let stored = try? DatabaseService().convertStringToDate(timeString: "2026-12-10T17:31:00+03:00")
check(stored == Date(timeIntervalSince1970: 1_796_913_060), "a stored time as the app writes it")
let parsed = try? DatabaseService().convertStringToDate(timeString: "2026-12-10T14:31:00.000+0000")
check(parsed == Date(timeIntervalSince1970: 1_796_913_060), "a stored time with milliseconds")
let plain = try? DatabaseService().convertStringToDate(timeString: "2026-12-10T14:31:00+0000")
check(plain == Date(timeIntervalSince1970: 1_796_913_060), "a stored time without milliseconds")

print(failures == 0 ? "all passed" : "\(failures) failed")
exit(failures == 0 ? 0 : 1)
