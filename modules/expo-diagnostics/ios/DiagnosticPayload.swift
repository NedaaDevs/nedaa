import Foundation

// Turns one MXDiagnosticPayload.jsonRepresentation() into log entries. Pure Foundation, so
// scripts/DiagnosticPayloadTest.swift can check it without a device.
enum DiagnosticPayload {
  // A crash payload carries one call stack per thread, around 2.4 KB each, and a hang is
  // diagnosed from the thread holding what the crashed one waits on — which can be any of
  // them. Sized so a several-hundred-thread payload survives whole; the inbox still bounds
  // the file.
  private static let detailCap = 1024 * 1024

  // JSONSerialization refuses JSON nested past 512 levels. Each stack frame sits two levels
  // inside its caller, so endless recursion goes past that.
  private static let maxDepth = 400

  // One payload can carry several kinds at once, so each list is read on its own.
  // Kinds and measure keys as MetricKit writes them.
  private static let reports: [(list: String, kind: String, label: String, measures: [String])] = [
    ("hangDiagnostics", "hang", "hang", ["hangDuration"]),
    ("cpuExceptionDiagnostics", "other", "cpu", ["totalCPUTime", "totalSampledTime"]),
    ("diskWriteExceptionDiagnostics", "other", "disk-write", ["writesCaused"]),
    ("appLaunchDiagnostics", "other", "slow-launch", ["launchDuration"]),
    ("memoryExceptionDiagnostics", "memory", "memory-limit", []),
  ]

  // `receivedAt` stamps an entry whose payload has no readable time. `appBinary` names
  // the app's executable; `runs` say what the reported process was doing, `current` being
  // the run that reads the payload.
  static func entries(
    data: Data, token: String, receivedAt: Double, appBinary: String, runs: [RunNote],
    current: RunNote?
  ) -> [[String: Any]] {
    guard
      let raw = (try? JSONSerialization.jsonObject(with: data))
        ?? (try? JSONSerialization.jsonObject(with: shallow(data))),
      let parsed = raw as? [String: Any]
    else { return [] }

    let root = parsed.mapValues { value in
      (value as? [[String: Any]])?.map(withCleanMessage) ?? value
    }
    let reportEnd = eventTimestamp(root: root)
    let time = reportEnd ?? receivedAt
    let context = Context(
      token: token, appBinary: appBinary, reportEnd: reportEnd, runs: runs, current: current)
    var entries: [[String: Any]] = []

    for (i, diag) in list(root, "crashDiagnostics").enumerated() {
      let kind = crashKind(diag)
      entries.append(entry(
        id: "\(token)#\(kind)\(i)", kind: kind, headline: crashHeadline(kind: kind, diag: diag),
        time: time, diag: diag, context: context))
    }
    for report in reports {
      for (i, diag) in list(root, report.list).enumerated() {
        let measured = report.measures.compactMap { measure(metadata(diag)[$0]) }
        let headline = ([report.label] + [measured.joined(separator: " of ")])
          .filter { !$0.isEmpty }.joined(separator: " ")
        entries.append(entry(
          id: "\(token)#\(report.label)\(i)", kind: report.kind, headline: headline,
          time: time, diag: diag, context: context))
      }
    }

    // A shape this file does not know still surfaces, whole.
    if entries.isEmpty {
      entries.append([
        "id": "\(token)#other",
        "kind": "other",
        "timestamp": time,
        "summary": "MetricKit diagnostic",
        "detail": truncated(json(root) ?? ""),
        "ackToken": token,
      ])
    }
    return entries
  }

  private struct Context {
    let token: String
    let appBinary: String
    // Nil where the payload has no readable end: its receipt time cannot pick a run.
    let reportEnd: Double?
    let runs: [RunNote]
    let current: RunNote?
  }

  // Everything nested past `maxDepth` becomes a short text, which leaves valid JSON.
  private static func shallow(_ data: Data) -> Data {
    var out = Data(capacity: data.count)
    var depth = 0
    var inString = false
    var escaped = false
    for byte in data {
      var keep = depth <= maxDepth
      if inString {
        if escaped { escaped = false }
        else if byte == UInt8(ascii: "\\") { escaped = true }
        else if byte == UInt8(ascii: "\"") { inString = false }
      } else {
        switch byte {
        case UInt8(ascii: "\""): inString = true
        case UInt8(ascii: "{"), UInt8(ascii: "["):
          depth += 1
          if depth == maxDepth + 1 {
            out.append(contentsOf: Data(#""[deeper frames cut]""#.utf8))
            keep = false
          }
        case UInt8(ascii: "}"), UInt8(ascii: "]"): depth -= 1
        default: break
        }
      }
      if keep { out.append(byte) }
    }
    return out
  }

  // Each of these can quote a file or a place: React Native names a fatal JS exception
  // after its message.
  private static func withCleanMessage(_ diag: [String: Any]) -> [String: Any] {
    var meta = metadata(diag)
    guard var reason = meta["objectiveCexceptionReason"] as? [String: Any] else { return diag }
    for key in ["exceptionName", "composedMessage", "formatString"] {
      if let text = reason[key] as? String { reason[key] = MessageCleaner.clean(text) }
    }
    reason["arguments"] = nil
    meta["objectiveCexceptionReason"] = reason
    return diag.merging(["diagnosticMetaData": meta]) { $1 }
  }

  private static func json(_ value: [String: Any]) -> String? {
    (try? JSONSerialization.data(withJSONObject: value))
      .flatMap { String(data: $0, encoding: .utf8) }
  }

  private static func list(_ root: [String: Any], _ key: String) -> [[String: Any]] {
    (root[key] as? [[String: Any]]) ?? []
  }

  private static func metadata(_ diag: [String: Any]) -> [String: Any] {
    (diag["diagnosticMetaData"] as? [String: Any]) ?? [:]
  }

  // Written as text such as "20 sec", or as a value with its unit.
  private static func measure(_ raw: Any?) -> String? {
    if let text = raw as? String { return text }
    guard let parts = raw as? [String: Any], let value = parts["value"],
          let unit = parts["unitDuration"] as? String else { return nil }
    return "\(value)\(unit)"
  }

  // SIGKILL with no termination reason is the OS reclaiming a process, not an app fault: it
  // ends background-refresh runs it no longer needs and sweeps idle processes for memory.
  // Every attributable kill — watchdog, RunningBoard, per-process limit — names a reason, so an
  // unnamed one is reported as `killed` and never raises a crash prompt.
  // Both facts must hold, so an unreadable signal classifies as `crash`, never as `killed` —
  // a missed reclaim costs one false prompt, a missed crash costs the report entirely.
  private static func crashKind(_ diag: [String: Any]) -> String {
    let meta = metadata(diag)
    let signal = meta["signal"] as? Int ?? 0
    let termination = (meta["terminationReason"] as? String ?? "")
      .trimmingCharacters(in: .whitespacesAndNewlines)
    return signal == 9 && termination.isEmpty ? "killed" : "crash"
  }

  private static func crashHeadline(kind: String, diag: [String: Any]) -> String {
    let meta = metadata(diag)
    let type = meta["exceptionType"] ?? ""
    let code = meta["exceptionCode"] ?? ""
    let signal = meta["signal"] ?? ""
    let termination = meta["terminationReason"] as? String ?? ""
    let headline = "\(kind) exc=\(type)/\(code) sig=\(signal) \(termination)"
    let reason = meta["objectiveCexceptionReason"] as? [String: Any]
    let name = (reason?["exceptionName"] as? String).map { " exception=\($0)" } ?? ""
    let message = (reason?["composedMessage"] as? String).map { " reason=\($0)" } ?? ""
    return headline + name + message
  }

  private static func entry(
    id: String, kind: String, headline: String, time: Double, diag: [String: Any], context: Context
  ) -> [String: Any] {
    let meta = metadata(diag)
    let appVersion = meta["appVersion"] as? String ?? ""
    let osVersion = meta["osVersion"] as? String ?? ""
    var summary = headline
    if !appVersion.isEmpty { summary += " v\(appVersion)" }
    // The process that died, which a launch line in the log names too.
    let pid = meta["pid"] as? Int
    if let pid { summary += " pid=\(pid)" }
    if !osVersion.isEmpty { summary += " os=\(osVersion)" }
    // The process that crashed cannot be the one reading its report.
    let ended = kind == "crash" || kind == "killed"
    let runs = context.runs + (ended ? [] : [context.current].compactMap { $0 })
    if let pid, let reportEnd = context.reportEnd,
       let run = RunNote.matching(pid: pid, at: reportEnd, in: runs) {
      summary += " \(run.context)"
    }

    // Compact attributed-thread stack first, then the FULL diagnostic JSON (metadata,
    // virtual-memory info, every thread) — the cap can only ever truncate the raw tail,
    // never the crashed thread.
    var parts: [String] = []
    if let tree = diag["callStackTree"] as? [String: Any] {
      parts += [
        CallStackCompactor.attributedStack(tree: tree),
        CallStackCompactor.ownFrames(tree: tree, appBinary: context.appBinary),
      ].compactMap { $0 }
    }
    if let whole = json(diag) { parts.append(whole) }

    var out: [String: Any] = [
      "id": id,
      "kind": kind,
      "timestamp": time,
      "summary": summary,
      "detail": truncated(parts.joined(separator: "\n")),
      "ackToken": context.token,
    ]
    // The build that died. A payload is delivered on the launch after the death, which may be
    // a later build if the store updated in between, so the reader cannot assume the running
    // one. Formatted to match `appVersionLabel()` on the JS side.
    let appBuild = meta["appBuildVersion"] as? String ?? ""
    if !appVersion.isEmpty {
      out["appVersion"] = appBuild.isEmpty ? appVersion : "\(appVersion) (\(appBuild))"
    }
    return out
  }

  private static func truncated(_ s: String) -> String {
    let bytes = Array(s.utf8)
    if bytes.count <= detailCap { return s }
    let marker = "\n…[truncated]"
    let keep = detailCap - marker.utf8.count
    return String(decoding: bytes.prefix(keep), as: UTF8.self) + marker
  }

  // MetricKit stamps payloads with timeStampBegin/End; End is the closest available
  // proxy for the event time (it is the reporting-period endpoint, not the incident
  // instant). Observed payloads use "2026-07-22 04:57:00", in the phone's own zone, or
  // "2021-06-07 15:59:00 +0000" rather than RFC 3339, so both are tried after ISO 8601.
  private static func eventTimestamp(root: [String: Any]) -> Double? {
    guard let s = root["timeStampEnd"] as? String else { return nil }
    let withFraction = ISO8601DateFormatter()
    withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let d = withFraction.date(from: s) { return d.timeIntervalSince1970 * 1000 }
    if let d = ISO8601DateFormatter().date(from: s) { return d.timeIntervalSince1970 * 1000 }
    let metricKit = DateFormatter()
    metricKit.locale = Locale(identifier: "en_US_POSIX")
    for format in ["yyyy-MM-dd HH:mm:ss Z", "yyyy-MM-dd HH:mm:ss"] {
      metricKit.dateFormat = format
      if let d = metricKit.date(from: s) { return d.timeIntervalSince1970 * 1000 }
    }
    return nil
  }
}
