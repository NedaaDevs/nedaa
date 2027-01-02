import Foundation

// Checks another place's times by the user's clock, and how long the prayer widget stays
// on a place its arrows turned to. Without a bundle a text reads as its key.

var failures = 0
func check(_ ok: Bool, _ name: String, line: Int = #line) {
    if !ok {
        failures += 1
        print("FAIL line \(line): \(name)")
    }
}

func at(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }
func zone(_ id: String) -> TimeZone { TimeZone(identifier: id)! }

let home = zone("Asia/Kuala_Lumpur")
let london = WidgetClock(westernNumerals: true, timeZone: zone("Europe/London"))
let noon = at("2027-01-03T04:00:00Z")

check(london.yourTime(at("2027-01-03T12:04:00Z"), from: noon, phone: home) == "widget_your_time", "a time to come")
check(london.yourTime(at("2027-01-03T03:59:00Z"), from: noon, phone: home) == nil, "a time already past")
let singapore = WidgetClock(westernNumerals: true, timeZone: zone("Asia/Singapore"))
check(singapore.yourTime(at("2027-01-03T12:04:00Z"), from: noon, phone: home) == nil, "a place with the same time")
// Lisbon keeps London's time, in winter and in summer.
check(london.yourTime(at("2027-07-03T12:04:00Z"), from: noon, phone: zone("Europe/Lisbon")) == nil, "the same summer time")

let places = [
    SavedPlace(id: "a", name: "Cairo", timeZone: zone("Africa/Cairo")),
    SavedPlace(id: "b", name: "London", timeZone: zone("Europe/London")),
]
let hour = WidgetPlaceTurn.lasts
func shown(_ step: Int, from index: Int) -> Int { WidgetPlaceTurn.index(step: step, from: index, of: places.count) }
check(shown(1, from: 0) == 1 && shown(1, from: 1) == 2, "on to each place in turn")
check(shown(1, from: 2) == 0, "past the last, the user's own")
check(shown(-1, from: 0) == 2, "back from the user's own, the last")
check(WidgetPlaceTurn.index(step: 1, from: 0, of: 0) == 0, "no saved places, nowhere to turn")

check(WidgetPlaceTurn.place("b", until: noon.addingTimeInterval(hour), in: places, at: noon)?.place.id == "b", "still on show")
check(WidgetPlaceTurn.place("b", until: noon, in: places, at: noon) == nil, "the turn has ended")
check(WidgetPlaceTurn.place("gone", until: noon.addingTimeInterval(hour), in: places, at: noon) == nil, "a removed place")

if failures > 0 {
    print("\(failures) failed")
    exit(1)
}
print("all passed")
