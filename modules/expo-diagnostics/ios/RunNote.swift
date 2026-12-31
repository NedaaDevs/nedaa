import Foundation

// What one run of the app was doing, kept on disk so a report that arrives after the process
// died can be matched to it by process id. Pure Foundation, checked by scripts/RunNoteTest.swift.
struct RunNote: Codable {
  // Background refresh starts the app many times a day, and a report can arrive a day late.
  private static let maxNotes = 50
  private static let maxAgeMs = 14 * 24 * 60 * 60 * 1000.0

  let pid: Int32
  let startedAt: Double
  let appVersion: String
  // The route pattern, never a concrete route.
  var screen: String?
  var state = "launching"
  var reported = false
  private var memoryWarnings = 0
  private var lastWarningAt: Double?
  private var footprintMB: Int?

  init(pid: Int32, startedAt: Double, appVersion: String) {
    self.pid = pid
    self.startedAt = startedAt
    self.appVersion = appVersion
  }

  init?(data: Data) {
    guard let note = try? JSONDecoder().decode(RunNote.self, from: data) else { return nil }
    self = note
  }

  var data: Data? { try? JSONEncoder().encode(self) }

  var fileStem: String { "run-\(pid)-\(Int64(startedAt))" }

  mutating func warn(at time: Double, footprintMB: Int?) {
    memoryWarnings += 1
    lastWarningAt = time
    self.footprintMB = footprintMB
  }

  var context: String {
    var parts: [String] = []
    if let screen { parts.append("screen=\(screen)") }
    parts.append("state=\(state)")
    if memoryWarnings > 0 { parts.append("memory-warnings=\(memoryWarnings)") }
    if let footprintMB { parts.append("footprint=\(footprintMB)MB") }
    return parts.joined(separator: " ")
  }

  var memoryEntry: [String: Any]? {
    guard let lastWarningAt, !reported else { return nil }
    return [
      "id": fileStem,
      "kind": "memory",
      "timestamp": lastWarningAt,
      "summary": "memory-warnings pid=\(pid) \(context)",
      "ackToken": fileStem,
      "appVersion": appVersion,
    ]
  }

  // iOS reuses process ids, so only a run started by the report's end can be meant, and two
  // such runs leave no answer. Report times can be cut to the second.
  static func matching(pid: Int, at reportEnd: Double, in notes: [RunNote]) -> RunNote? {
    let runs = notes.filter { Int($0.pid) == pid && $0.startedAt < reportEnd + 1000 }
    return runs.count == 1 ? runs[0] : nil
  }

  // Newest first.
  static func kept(_ notes: [RunNote], now: Double) -> [RunNote] {
    Array(notes.filter { now - $0.startedAt <= maxAgeMs }
      .sorted { $0.startedAt > $1.startedAt }
      .prefix(maxNotes))
  }
}
