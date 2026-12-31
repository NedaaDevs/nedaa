import Foundation
import MetricKit

// Standalone verification for DiagnosticReportConverter, on a Mac with macOS 27: the reports are
// decoded by MetricKit itself, then read back through DiagnosticPayload.
// Run: swiftc ../{CallStackCompactor,DiagnosticPayload,DiagnosticReportConverter,MessageCleaner,RunNote}.swift \
//   DiagnosticReportConverterTest.swift -parse-as-library -o /tmp/converter-test && /tmp/converter-test

@main
@available(macOS 27.0, *)
struct DiagnosticReportConverterTest {
  static var failures = 0

  static func check(_ name: String, _ condition: Bool, _ context: String = "") {
    if !condition { failures += 1 }
    print("\(condition ? "PASS" : "FAIL") \(name)\(condition || context.isEmpty ? "" : " — \(context)")")
  }

  static let uuid = "11111111-1111-1111-1111-111111111111"

  static func tree(depth: Int = 1) -> String {
    let open = #"{"binaryUUID":"\#(uuid)","address":4096,"offsetIntoBinaryTextSegment":16,"subFrames":["#
    return #"{"callStackThreads":[{"rootFrames":[\#(String(repeating: open, count: depth))\#(String(repeating: "]}", count: depth))],"threadAttributed":true}],"#
      + #""callStackPerThread":true,"binaryInfo":[{"uuid":"\#(uuid)","name":"nedaa"}]}"#
  }

  static func entry(_ key: String, _ fields: String, depth: Int = 1) -> [String: Any] {
    let json = """
      {"timeRange":{"begin":0,"end":60},
       "environment":{"regionFormat":"SA","deviceType":"iPhone18,1","platformArchitecture":"arm64e",
        "osVersion":{"platform":"iPhone OS","number":"27.2","buildNumber":"24C1"},
        "lowPowerModeEnabled":false,"isTestFlightApp":true,"applicationVersion":"3.0.1",
        "applicationBuildVersion":"596","pid":6968,"bundleIdentifier":"b","signpostData":[],"states":[]},
       "\(key)":{"callStackTree":\(tree(depth: depth))\(fields)}}
      """
    do {
      let report = try JSONDecoder().decode(DiagnosticReport.self, from: Data(json.utf8))
      guard let data = DiagnosticReportConverter.payload(report) else { return [:] }
      return DiagnosticPayload.entries(
        data: data, token: "T", receivedAt: 5, appBinary: "nedaa", runs: [], current: nil).first ?? [:]
    } catch {
      print("could not decode \(key): \(error)")
      return [:]
    }
  }

  static func text(_ entry: [String: Any], _ key: String) -> String { entry[key] as? String ?? "" }

  static func main() {
    let seconds = #""unit":"s""#
    let bytes = #""unit":"B""#

    let crash = entry("crashDiagnostic", """
      ,"signal":6,"exceptionType":10,"exceptionCode":0,"exceptionReason":{
      "composedMessage":"no file at /var/My City","formatString":"no file at %@","arguments":["My City"],
      "exceptionType":"t","className":"c","exceptionName":"NSGenericException"}
      """)
    check("a crash reads as one", text(crash, "kind") == "crash"
      && text(crash, "summary").hasPrefix(
        "crash exc=10/0 sig=6  exception=NSGenericException reason=no file at <path> v3.0.1 pid=6968"),
      text(crash, "summary"))
    check("its time is the end of the report",
      crash["timestamp"] as? Double == (Date(timeIntervalSinceReferenceDate: 60).timeIntervalSince1970 * 1000),
      "\(crash["timestamp"] ?? "")")
    check("the build that died is named", text(crash, "appVersion") == "3.0.1 (596)")
    check("the stack names its binary",
      text(crash, "detail").contains("#00 nedaa +0x10 (\(uuid))"), text(crash, "detail"))
    check("our own code is listed", text(crash, "detail").contains("thread 0 (attributed): nedaa +0x10"))
    check("the argument is left out", !text(crash, "detail").contains("My City"))

    let watchdog = entry("crashDiagnostic", #","signal":9,"terminationCategory":"watchdog""#)
    check("a kill with a category is a crash", text(watchdog, "kind") == "crash"
      && text(watchdog, "summary").contains("watchdog"), text(watchdog, "summary"))
    check("a kill with no reason is not",
      text(entry("crashDiagnostic", #","signal":9"#), "kind") == "killed")
    check("endless recursion keeps its first frames",
      text(entry("crashDiagnostic", #","signal":11"#, depth: 200), "detail").contains("#99 nedaa"))

    let hang = entry("hangDiagnostic", #","hangDuration":{"value":20,\#(seconds)}"#)
    check("a hang has its length", text(hang, "summary").hasPrefix("hang 20 sec"), text(hang, "summary"))
    let cpu = entry("cpuExceptionDiagnostic",
      #","totalCPUTime":{"value":20,\#(seconds)},"totalSampledTime":{"value":30.5,\#(seconds)}"#)
    check("a cpu report has both times",
      text(cpu, "summary").hasPrefix("cpu 20 sec of 30.5 sec"), text(cpu, "summary"))
    let disk = entry("diskWriteExceptionDiagnostic", #","totalBytesWritten":{"value":2000,\#(bytes)}"#)
    check("a disk report has its size",
      text(disk, "summary").hasPrefix("disk-write 2000 byte"), text(disk, "summary"))
    let launch = entry("appLaunchDiagnostic", #","launchDuration":{"value":9,\#(seconds)}"#)
    check("a slow launch has its length",
      text(launch, "summary").hasPrefix("slow-launch 9 sec"), text(launch, "summary"))

    print(failures == 0 ? "\nall checks passed" : "\n\(failures) check(s) failed")
    exit(failures == 0 ? 0 : 1)
  }
}
