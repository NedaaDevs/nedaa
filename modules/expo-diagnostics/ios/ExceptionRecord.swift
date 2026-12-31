import Foundation

// An uncaught Objective-C exception, saved as the process dies. The message is masked before
// it is written, so the file never holds the raw text.
struct ExceptionRecord: Codable {
  private let exceptionName: String
  private let reason: String
  private let pid: Int32
  private let time: Double
  private let appVersion: String
  private let appBuild: String
  private let stack: [String]

  init(
    name: String, reason: String, pid: Int32, time: Double,
    appVersion: String, appBuild: String, stack: [String]
  ) {
    exceptionName = MessageCleaner.clean(name)
    self.reason = MessageCleaner.clean(reason)
    self.pid = pid
    self.time = time
    self.appVersion = appVersion
    self.appBuild = appBuild
    self.stack = stack
  }

  var data: Data? { try? JSONEncoder().encode(self) }

  // Nil when the data is some other report. The system's own report of the same crash is the
  // one that raises the prompt, so this one is `other`.
  static func entry(data: Data, token: String) -> [String: Any]? {
    guard let record = try? JSONDecoder().decode(ExceptionRecord.self, from: data) else { return nil }
    return [
      "id": "\(token)#exception",
      "kind": "other",
      "timestamp": record.time,
      "summary": "exception \(record.exceptionName) reason=\(record.reason)"
        + " v\(record.appVersion) pid=\(record.pid)",
      "detail": record.stack.joined(separator: "\n"),
      "ackToken": token,
      "appVersion": "\(record.appVersion) (\(record.appBuild))",
    ]
  }
}
