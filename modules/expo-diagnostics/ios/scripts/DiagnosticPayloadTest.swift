import Foundation

// Standalone verification for DiagnosticPayload (no XCTest target in this module).
// Run: swiftc ../{CallStackCompactor,DiagnosticPayload,MessageCleaner,RunNote}.swift DiagnosticPayloadTest.swift \
//   -parse-as-library -o /tmp/payload-test && /tmp/payload-test

@main
struct DiagnosticPayloadTest {
  static var failures = 0

  static func check(_ name: String, _ condition: Bool, _ context: String = "") {
    if condition {
      print("PASS \(name)")
    } else {
      failures += 1
      print("FAIL \(name)\(context.isEmpty ? "" : " — \(context)")")
    }
  }

  static func entries(_ json: String, runs: [RunNote] = [], current: RunNote? = nil) -> [[String: Any]] {
    DiagnosticPayload.entries(
      data: Data(json.utf8), token: "T", receivedAt: 5, appBinary: "nedaa", runs: runs, current: current)
  }

  static func text(_ entry: [String: Any], _ key: String) -> String {
    entry[key] as? String ?? ""
  }

  static let meta = """
    "platformArchitecture":"arm64e","appBuildVersion":"596","appVersion":"3.0.1",
    "osVersion":"iPhone OS 27.2 (24C1)","pid":6968
    """

  static func main() {
    let mixed = entries("""
      {
        "timeStampBegin": "2026-12-31 04:57:00", "timeStampEnd": "2026-12-31 04:57:00",
        "crashDiagnostics": [{"diagnosticMetaData": {\(meta),"signal":6,"exceptionType":10,"exceptionCode":0}}],
        "hangDiagnostics": [{"diagnosticMetaData": {\(meta),"hangDuration":"20 sec"}}],
        "cpuExceptionDiagnostics": [{"diagnosticMetaData": {\(meta),"totalCPUTime":"20 sec","totalSampledTime":"30 sec"}}],
        "diskWriteExceptionDiagnostics": [{"diagnosticMetaData": {\(meta),"writesCaused":"2000 byte"}}],
        "appLaunchDiagnostics": [{"version": "1.0.0"}, {"diagnosticMetaData": {\(meta),"launchDuration":"9 sec"}}]
      }
      """)
    let kinds = mixed.map { text($0, "kind") }
    check("every report beside a crash is kept",
      kinds == ["crash", "hang", "other", "other", "other", "other"], "\(kinds)")
    check("ids are unique", Set(mixed.map { text($0, "id") }).count == mixed.count)
    let summaries = mixed.map { text($0, "summary") }
    let expected = [
      "crash exc=10/0 sig=6", "hang 20 sec", "cpu 20 sec of 30 sec", "disk-write 2000 byte",
      "slow-launch", "slow-launch 9 sec",
    ]
    for (summary, start) in zip(summaries, expected) {
      check("summary names \(start)", summary.hasPrefix(start), summary)
    }
    check("a crash names its process", summaries.first?.contains("pid=6968") == true)
    check("a report without metadata names no process",
      summaries.count > 4 && !summaries[4].contains("pid="))
    check("a report without metadata shows no empty version",
      summaries.count > 4 && summaries[4] == "slow-launch", "\(summaries)")
    check("the build that died is named", mixed.allSatisfy {
      $0["appVersion"] == nil || text($0, "appVersion") == "3.0.1 (596)"
    } && mixed.first?["appVersion"] != nil)

    var local = DateComponents()
    (local.year, local.month, local.day, local.hour, local.minute) = (2026, 12, 31, 4, 57)
    let zoneless = Calendar(identifier: .gregorian).date(from: local)!.timeIntervalSince1970 * 1000
    check("a time with no zone is read in the phone's own",
      mixed.first?["timestamp"] as? Double == zoneless)
    let zoned = entries(#"{"timeStampEnd":"2021-06-07 15:59:00 +0000","hangDiagnostics":[{}]}"#)
    check("a time with a zone is read in that zone",
      zoned.first?["timestamp"] as? Double == 1_623_081_540_000)
    check("a report with no time takes the time it was read",
      entries(#"{"hangDiagnostics":[{}]}"#).first?["timestamp"] as? Double == 5)

    let killed = entries(#"{"crashDiagnostics":[{"diagnosticMetaData":{"signal":9}}]}"#)
    check("a kill with no reason stays killed", killed.first.map { text($0, "kind") } == "killed")
    let watchdog = entries(
      #"{"crashDiagnostics":[{"diagnosticMetaData":{"signal":9,"terminationReason":"FRONTBOARD 0x8badf00d"}}]}"#)
    check("a kill with a reason is a crash", watchdog.first.map { text($0, "kind") } == "crash")

    let thrown = entries("""
      {"crashDiagnostics":[{"diagnosticMetaData":{\(meta),"signal":6,"objectiveCexceptionReason":{
        "composedMessage":"no file at /var/mobile/My City.mp3","arguments":["My City.mp3"],
        "formatString":"no file at %@","exceptionName":"NSGenericException"}},
        "callStackTree":{"callStacks":[{"callStackRootFrames":[
          {"binaryName":"nedaa","binaryUUID":"U","offsetIntoBinaryTextSegment":16}]}]}}]}
      """).first ?? [:]
    check("names the exception, message cleaned",
      text(thrown, "summary").contains("exception=NSGenericException reason=no file at <path>"),
      text(thrown, "summary"))
    check("the whole report holds no raw message",
      !text(thrown, "detail").contains("My City") && text(thrown, "detail").contains("no file at %@"),
      text(thrown, "detail"))
    check("lists our own code by thread", text(thrown, "detail").contains("our code by thread:"))

    // React Native puts the whole JS error in the exception's name.
    let fatal = entries("""
      {"crashDiagnostics":[{"diagnosticMetaData":{"objectiveCexceptionReason":{
        "exceptionName":"RCTFatalException: no file at /var/My City",
        "composedMessage":"x","formatString":"no file at /var/My City"}}}]}
      """).first ?? [:]
    check("the exception's name is cleaned",
      text(fatal, "summary").contains("exception=RCTFatalException: no file at <path>"),
      text(fatal, "summary"))
    check("no exception text stays raw", !text(fatal, "detail").contains("My City"),
      text(fatal, "detail"))

    var run = RunNote(pid: 6968, startedAt: 1, appVersion: "3.0.1 (596)")
    run.screen = "(tabs)/quran"
    let placed = entries("{\"timeStampEnd\":\"1970-01-01T00:00:10Z\",\"hangDiagnostics\":[{\"diagnosticMetaData\":{\(meta)}}]}", runs: [run])
    check("says where the app was", placed.first.map { text($0, "summary") }?
      .hasSuffix("screen=(tabs)/quran state=launching") == true, "\(placed)")

    let live = entries("{\"timeStampEnd\":\"1970-01-01T00:00:10Z\",\"hangDiagnostics\":[{\"diagnosticMetaData\":{\(meta)}}]}", current: run)
    check("a hang in this process says where the app is",
      live.first.map { text($0, "summary").contains("screen=(tabs)/quran") } == true, "\(live)")
    let died = entries("{\"timeStampEnd\":\"1970-01-01T00:00:10Z\",\"crashDiagnostics\":[{\"diagnosticMetaData\":{\(meta)}}]}", current: run)
    check("a crash is never this process",
      died.first.map { !text($0, "summary").contains("screen=") } == true, "\(died)")
    let late = entries(
      "{\"timeStampEnd\":\"1970-01-01T00:00:10Z\",\"crashDiagnostics\":[{\"diagnosticMetaData\":{\(meta)}}]}",
      runs: [run, RunNote(pid: 6968, startedAt: 60_000, appVersion: "")])
    check("a late report is matched by its own time",
      late.first.map { text($0, "summary").contains("screen=(tabs)/quran") } == true, "\(late)")

    for end in ["", "\"timeStampEnd\":\"soon\","] {
      let undated = entries(
        "{\(end)\"crashDiagnostics\":[{\"diagnosticMetaData\":{\(meta)}}]}", runs: [run])
      check("a report with no readable end names no run", undated.first.map {
        !text($0, "summary").contains("screen=") && $0["timestamp"] as? Double == 5
      } == true, "\(undated)")
    }

    let limit = entries(#"{"memoryExceptionDiagnostics":[{"diagnosticMetaData":{}}]}"#)
    check("a memory limit report is a memory entry", limit.first.map {
      text($0, "kind") == "memory" && text($0, "summary").hasPrefix("memory-limit")
    } == true)

    let nested = String(repeating: #"{"subFrames":["#, count: 400) + String(repeating: "]}", count: 400)
    let endless = entries("""
      {"crashDiagnostics":[{"diagnosticMetaData":{"objectiveCexceptionReason":{
      "composedMessage":"at \\"/var/My City\\" now","arguments":["My City"]}},"tree":\(nested)}]}
      """)
    check("a stack too deep to read is still a crash",
      endless.first.map { text($0, "kind") } == "crash", "\(endless.count)")
    check("and holds no raw message", endless.first.map { !text($0, "detail").contains("My City") } == true)

    let unknown = entries(#"{"newDiagnostics":[{}]}"#)
    check("an unknown report is kept whole",
      unknown.count == 1 && text(unknown[0], "kind") == "other"
        && text(unknown[0], "detail").contains("newDiagnostics"))
    check("text that is not JSON gives nothing", entries("nope").isEmpty)

    print(failures == 0 ? "\nall checks passed" : "\n\(failures) check(s) failed")
    exit(failures == 0 ? 0 : 1)
  }
}
