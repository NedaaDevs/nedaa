// The Swift reporting API needs the iOS 27 SDK, which comes with Swift 6.4.
#if compiler(>=6.4)
import Foundation
import MetricKit

// Writes an iOS 27 DiagnosticReport in the JSON shape of MXDiagnosticPayload, so one reader,
// DiagnosticPayload, serves both APIs. Checked by scripts/DiagnosticReportConverterTest.swift.
@available(iOS 27.0, macOS 27.0, *)
enum DiagnosticReportConverter {
  // Endless recursion gives a stack thousands deep, and each frame sits inside its caller.
  private static let maxFrameDepth = 180

  static func payload(_ report: DiagnosticReport) -> Data? {
    guard let (list, tree, measured) = parts(of: report.result) else { return nil }
    let formatter = ISO8601DateFormatter()
    let payload: [String: Any] = [
      "timeStampBegin": formatter.string(from: report.timeRange.start),
      "timeStampEnd": formatter.string(from: report.timeRange.end),
      list: [[
        "diagnosticMetaData": metadata(report.environment).merging(measured) { $1 },
        "callStackTree": json(tree),
      ]],
    ]
    return try? JSONSerialization.data(withJSONObject: payload)
  }

  private static func parts(of result: DiagnosticResult) -> (String, CallStackTree, [String: Any])? {
    switch result {
    case .crash(let crash):
      return ("crashDiagnostics", crash.callStackTree, metadata(crash))
    case .hang(let hang):
      return ("hangDiagnostics", hang.callStackTree, ["hangDuration": seconds(hang.hangDuration)])
    case .cpuException(let cpu):
      return ("cpuExceptionDiagnostics", cpu.callStackTree, [
        "totalCPUTime": seconds(cpu.totalCPUTime),
        "totalSampledTime": seconds(cpu.totalSampledTime),
      ])
    case .diskWriteException(let disk):
      let written = disk.totalBytesWritten.converted(to: .bytes).value
      return ("diskWriteExceptionDiagnostics", disk.callStackTree, ["writesCaused": "\(number(written)) byte"])
    case .appLaunch(let launch):
      return ("appLaunchDiagnostics", launch.callStackTree, ["launchDuration": seconds(launch.launchDuration)])
    #if os(iOS)
    case .memoryException(let memory):
      return ("memoryExceptionDiagnostics", memory.callStackTree, [:])
    #endif
    @unknown default:
      return nil
    }
  }

  private static func metadata(_ environment: DiagnosticReport.Environment) -> [String: Any] {
    let os = environment.osVersion
    var meta: [String: Any] = [
      "appVersion": environment.applicationVersion,
      "appBuildVersion": environment.applicationBuildVersion,
      "osVersion": "\(os.platform) \(os.number) (\(os.buildNumber))",
      "deviceType": environment.deviceType,
      "platformArchitecture": environment.platformArchitecture,
      "lowPowerModeEnabled": environment.lowPowerModeEnabled,
      "isTestFlightApp": environment.isTestFlightApp,
    ]
    meta["pid"] = environment.pid.map { Int($0) }
    return meta
  }

  private static func metadata(_ crash: CrashDiagnostic) -> [String: Any] {
    var meta: [String: Any] = [:]
    meta["signal"] = crash.signal
    meta["exceptionType"] = crash.exceptionType
    meta["exceptionCode"] = crash.exceptionCode
    // Either one says the system had a reason to end the app.
    let termination = [crash.terminationCategory?.rawValue, crash.terminationReason?.rawValue]
      .compactMap { $0 }.joined(separator: " ")
    if !termination.isEmpty { meta["terminationReason"] = termination }
    meta["virtualMemoryRegionInfo"] = crash.virtualMemoryRegionInfo
    if let reason = crash.exceptionReason {
      meta["objectiveCexceptionReason"] = [
        "composedMessage": MessageCleaner.clean(reason.composedMessage),
        "formatString": MessageCleaner.clean(reason.formatString),
        "exceptionName": MessageCleaner.clean(reason.exceptionName),
        "exceptionType": reason.exceptionType,
        "className": reason.className,
      ]
    }
    return meta
  }

  private static func json(_ tree: CallStackTree) -> [String: Any] {
    [
      "callStackPerThread": tree.callStackPerThread,
      "callStacks": tree.callStackThreads.map { thread in
        [
          "threadAttributed": thread.threadAttributed ?? false,
          "callStackRootFrames": thread.rootFrames.map { json($0, in: tree, depth: 1) },
        ] as [String: Any]
      },
    ]
  }

  private static func json(_ frame: CallStackFrame, in tree: CallStackTree, depth: Int) -> [String: Any] {
    var out: [String: Any] = [:]
    out["binaryName"] = frame.binaryName(from: tree)
    out["binaryUUID"] = frame.binaryUUID?.uuidString
    out["address"] = frame.address
    out["offsetIntoBinaryTextSegment"] = frame.offsetIntoBinaryTextSegment
    out["sampleCount"] = frame.sampleCount
    if !frame.subFrames.isEmpty && depth < maxFrameDepth {
      out["subFrames"] = frame.subFrames.map { json($0, in: tree, depth: depth + 1) }
    }
    return out
  }

  private static func seconds(_ duration: Measurement<UnitDuration>) -> String {
    "\(number(duration.converted(to: .seconds).value)) sec"
  }

  private static func number(_ value: Double) -> String {
    value.formatted(.number.precision(.fractionLength(0...2)).grouping(.never)
      .locale(Locale(identifier: "en_US_POSIX")))
  }
}
#endif
