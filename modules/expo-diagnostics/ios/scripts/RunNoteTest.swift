import Foundation

// Standalone verification for RunNote (no XCTest target in this module).
// Run: swiftc ../RunNote.swift RunNoteTest.swift -parse-as-library -o /tmp/run-note-test && /tmp/run-note-test

@main
struct RunNoteTest {
  static var failures = 0

  static func check(_ name: String, _ condition: Bool, _ context: String = "") {
    if !condition { failures += 1 }
    print("\(condition ? "PASS" : "FAIL") \(name)\(condition || context.isEmpty ? "" : " — \(context)")")
  }

  static func main() {
    var note = RunNote(pid: 6968, startedAt: 1000, appVersion: "3.0.1 (596)")
    note.screen = "(tabs)/quran"
    note.state = "active"
    check("describes a calm run", note.context == "screen=(tabs)/quran state=active", note.context)
    check("a calm run is not reported", note.memoryEntry == nil)

    note.warn(at: 5000, footprintMB: 812)
    note.warn(at: 9000, footprintMB: 1024)
    check("counts warnings", note.context
      == "screen=(tabs)/quran state=active memory-warnings=2 footprint=1024MB", note.context)
    let entry = note.memoryEntry
    let summary = entry?["summary"] as? String ?? ""
    check("reports an earlier run with warnings",
      summary == "memory-warnings pid=6968 \(note.context)", summary)
    check("dated by the last warning", entry?["timestamp"] as? Double == 9000)
    check("names the run's build", entry?["appVersion"] as? String == "3.0.1 (596)")
    check("does not raise a prompt", entry?["kind"] as? String == "memory")

    let copy = note.data.flatMap(RunNote.init(data:))
    check("survives a save", copy?.context == note.context && copy?.fileStem == note.fileStem)
    note.reported = true
    check("is reported once", note.memoryEntry == nil)

    let older = RunNote(pid: 6968, startedAt: 10, appVersion: "2.0")
    let other = RunNote(pid: 7, startedAt: 9999, appVersion: "3.0.1 (596)")
    let newer = RunNote(pid: 6968, startedAt: 60_000, appVersion: "3.0.1 (596)")
    check("a late report takes the run that had started by then",
      RunNote.matching(pid: 6968, at: 5000, in: [older, newer, other])?.startedAt == 10)
    check("a report two runs could have made has no run",
      RunNote.matching(pid: 6968, at: 5000, in: [older, note, other]) == nil)
    check("a run that started within the report's second still matches",
      RunNote.matching(pid: 7, at: 9000, in: [other])?.startedAt == 9999)
    check("an unknown process has no run", RunNote.matching(pid: 1, at: 5000, in: [older]) == nil)

    let day = 24 * 60 * 60 * 1000.0
    let many = (0..<60).map { RunNote(pid: Int32($0), startedAt: 100 * day + Double($0), appVersion: "") }
    let stale = RunNote(pid: 99, startedAt: 80 * day, appVersion: "")
    let kept = RunNote.kept([stale] + many, now: 101 * day)
    check("keeps the fifty newest", kept.count == 50 && kept.first?.pid == 59, "\(kept.map(\.pid))")
    check("drops a run past two weeks", RunNote.kept([stale], now: 101 * day).isEmpty)
    check("tokens cannot leave the folder",
      !note.fileStem.contains("/") && !note.fileStem.contains("."), note.fileStem)

    print(failures == 0 ? "\nall checks passed" : "\n\(failures) check(s) failed")
    exit(failures == 0 ? 0 : 1)
  }
}
