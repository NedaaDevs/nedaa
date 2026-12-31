import Foundation

// Compacts a MetricKit callStackTree (JSON dictionary) into crash-report-style lines
// for the attributed thread only: "#00 binaryName +0xOFFSET (binaryUUID)". The
// offset/UUID pair is the symbolication key against the build's dSYMs. Frames are
// emitted in MetricKit's root-first order — for crash diagnostics the root frame is
// the faulting one. Pure Foundation so it is verifiable via the standalone script in
// scripts/CallStackCompactorTest.swift.
enum CallStackCompactor {
  private static let maxFrames = 128
  private static let maxOwnFrames = 8
  // Walk bound past maxFrames — lets the truncation marker report how many frames were
  // cut without formatting them, while still terminating on pathological trees.
  private static let walkLimit = 4096

  static func attributedStack(tree: [String: Any]) -> String? {
    guard let stacks = tree["callStacks"] as? [[String: Any]], !stacks.isEmpty else {
      return nil
    }
    // Crash payloads flag the crashed thread; hang payloads may carry a single
    // unflagged stack, so fall back to the first one.
    let stack = stacks.first { ($0["threadAttributed"] as? Bool) == true } ?? stacks[0]
    guard let roots = stack["callStackRootFrames"] as? [[String: Any]], !roots.isEmpty else {
      return nil
    }

    var lines: [String] = []
    var total = 0
    var pending = roots
    while !pending.isEmpty && total < walkLimit {
      let frame = pending.removeFirst()
      total += 1
      if lines.count < maxFrames {
        lines.append(format(frame: frame, index: lines.count))
      }
      if let subFrames = frame["subFrames"] as? [[String: Any]] {
        pending.insert(contentsOf: subFrames, at: 0)
      }
    }
    if lines.isEmpty { return nil }
    if total > lines.count {
      lines.append("  … [+\(total - lines.count)\(pending.isEmpty ? "" : "+") more frames]")
    }

    return (["attributed stack (\(stacks.count) threads):"] + lines).joined(separator: "\n")
  }

  // The app's own frames on every thread, first caller last: in a deadlock or a hang the thread
  // to look at is often not the attributed one.
  static func ownFrames(tree: [String: Any], appBinary: String) -> String? {
    guard let stacks = tree["callStacks"] as? [[String: Any]] else { return nil }
    // A debug build keeps the app's code in a library beside the executable.
    let own: Set = [appBinary, "\(appBinary).debug.dylib"]
    var binaries: [String] = []
    var lines: [String] = []

    for (index, stack) in stacks.enumerated() {
      var pending = stack["callStackRootFrames"] as? [[String: Any]] ?? []
      var shown: [String] = []
      var total = 0
      var walked = 0
      while !pending.isEmpty && walked < walkLimit {
        let frame = pending.removeFirst()
        walked += 1
        pending.insert(contentsOf: frame["subFrames"] as? [[String: Any]] ?? [], at: 0)
        guard let name = frame["binaryName"] as? String, own.contains(name) else { continue }
        total += 1
        if shown.count == maxOwnFrames { continue }
        shown.append(String(format: "%@ +0x%llx", name, offset(of: frame)))
        let binary = "\(name) (\(frame["binaryUUID"] as? String ?? "?"))"
        if !binaries.contains(binary) { binaries.append(binary) }
      }
      if shown.isEmpty { continue }
      let attributed = (stack["threadAttributed"] as? Bool) == true ? " (attributed)" : ""
      let more = total > shown.count ? " [+\(total - shown.count) more]" : ""
      lines.append("thread \(index)\(attributed): \(shown.joined(separator: " < "))\(more)")
    }
    if lines.isEmpty { return nil }
    return (["our code by thread:", binaries.joined(separator: ", ")] + lines).joined(separator: "\n")
  }

  private static func offset(of frame: [String: Any]) -> Int64 {
    (frame["offsetIntoBinaryTextSegment"] as? NSNumber)?.int64Value ?? 0
  }

  private static func format(frame: [String: Any], index: Int) -> String {
    let name = frame["binaryName"] as? String ?? "<unknown>"
    let uuid = frame["binaryUUID"] as? String ?? "?"
    return String(format: "#%02d %@ +0x%llx (%@)", index, name, offset(of: frame), uuid)
  }
}
