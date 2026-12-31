import Foundation

// Standalone verification for MessageCleaner and ExceptionRecord (no XCTest target in this module).
// Run: swiftc ../MessageCleaner.swift ../ExceptionRecord.swift MessageCleanerTest.swift \
//   -parse-as-library -o /tmp/cleaner-test && /tmp/cleaner-test

@main
struct MessageCleanerTest {
  static var failures = 0

  static func check(_ name: String, _ condition: Bool, _ context: String = "") {
    if !condition { failures += 1 }
    print("\(condition ? "PASS" : "FAIL") \(name)\(condition || context.isEmpty ? "" : " — \(context)")")
  }

  static func masks(_ raw: String, _ expected: String) {
    let got = MessageCleaner.clean(raw)
    check("cleans \(raw.prefix(40))", got == expected, got)
  }

  static func main() {
    masks("at 24.7136,46.6753 now", "at <num> now")
    masks("قيمة ٢٤٫٧", "قيمة <num>")
    masks("open https://a.b/c?q=x y", "open <url>")
    masks("missing /var/mobile/My File.mp3", "missing <path>")
    masks("-[NSNull length]: unrecognized selector", "-[NSNull length]: unrecognized selector")
    masks("two\n  lines", "two lines")
    check("cuts a long message", MessageCleaner.clean(String(repeating: "a", count: 5000)).count == 200)

    let record = ExceptionRecord(
      name: "NSRangeException", reason: "index 7 beyond bounds", pid: 6968,
      time: 1_798_678_381_475, appVersion: "3.0.1", appBuild: "596",
      stack: ["0 CoreFoundation 0x1 __exceptionPreprocess + 164", "1 nedaa 0x2 nedaa + 90556468"])
    let entry = record.data.flatMap { ExceptionRecord.entry(data: $0, token: "T") }
    let summary = entry?["summary"] as? String ?? ""
    check("names the exception, its message and its process",
      summary == "exception NSRangeException reason=index <num> beyond bounds v3.0.1 pid=6968", summary)
    check("never raises a crash prompt", entry?["kind"] as? String == "other")
    check("keeps the throwing stack",
      (entry?["detail"] as? String ?? "").contains("nedaa + 90556468"))
    check("carries time, token and build", entry?["timestamp"] as? Double == 1_798_678_381_475
      && entry?["ackToken"] as? String == "T" && entry?["appVersion"] as? String == "3.0.1 (596)")
    check("the saved file holds no raw message",
      record.data.map { !String(decoding: $0, as: UTF8.self).contains("index 7") } == true)
    check("a MetricKit payload is not an exception record",
      ExceptionRecord.entry(data: Data(#"{"crashDiagnostics":[{}]}"#.utf8), token: "T") == nil)

    print(failures == 0 ? "\nall checks passed" : "\n\(failures) check(s) failed")
    exit(failures == 0 ? 0 : 1)
  }
}
