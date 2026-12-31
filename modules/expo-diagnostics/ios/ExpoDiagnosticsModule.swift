import ExpoModulesCore
import MetricKit
import os
import UIKit

private func supportDirectory(_ name: String) -> URL? {
  guard let support = FileManager.default.urls(
    for: .applicationSupportDirectory, in: .userDomainMask
  ).first else { return nil }
  let dir = support.appendingPathComponent(name, isDirectory: true)
  try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
  return dir
}

private func nowMs() -> Double { Date().timeIntervalSince1970 * 1000 }

private func bundleValue(_ key: String) -> String {
  Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
}

private let appBinary = bundleValue("CFBundleExecutable")
private let appVersion = bundleValue("CFBundleShortVersionString")
private let appBuild = bundleValue("CFBundleVersion")

// MetricKit subscriber must inherit NSObject (MXMetricManagerSubscriber refines NSObjectProtocol),
// so it lives in its own NSObject class rather than on the Expo Module (a plain Swift class).
// Persists diagnostic payloads to disk as they arrive (delivery can happen with no JS context
// alive). Peek/ack protocol: drain() parses inbox files without deleting them; JS calls ack()
// with the entries' tokens once the log write is durable, and only then are files removed —
// a crash in between replays the payloads instead of losing them. Unreadable or oversized
// files are quarantined (renamed .bad), never silently destroyed.
final class DiagnosticsInbox: NSObject, MXMetricManagerSubscriber {
  private let logger = Logger(subsystem: "ExpoDiagnostics", category: "inbox")
  private let inboxName = "diagnostics-inbox"
  private let maxFileBytes = 4 * 1024 * 1024
  private let maxFilesPerDrain = 32

  private var reports: Task<Void, Never>?

  // One API or the other: both would deliver the same crash twice.
  func start() {
    #if compiler(>=6.4)
    if #available(iOS 27.0, *) {
      reports = Task.detached(priority: .utility) { [weak self] in
        let manager = MetricManager()
        for await report in manager.diagnosticReports {
          self?.save(report)
        }
      }
      return
    }
    #endif
    MXMetricManager.shared.add(self)
  }

  func stop() {
    reports?.cancel()
    reports = nil
    MXMetricManager.shared.remove(self)
  }

  #if compiler(>=6.4)
  @available(iOS 27.0, *)
  private func save(_ report: DiagnosticReport) {
    guard let data = DiagnosticReportConverter.payload(report) else {
      logger.error("A diagnostic report of an unknown kind was left out")
      return
    }
    save(data)
  }
  #endif

  private func inboxURL() -> URL? { supportDirectory(inboxName) }

  // Atomic so a concurrent drain can never observe (and quarantine) a half-written file.
  func save(_ data: Data) {
    guard let dir = inboxURL() else { return }
    do {
      try data.write(to: dir.appendingPathComponent("\(UUID().uuidString).json"), options: [.atomic])
    } catch {
      logger.error("A diagnostic report could not be saved: \(error.localizedDescription, privacy: .public)")
    }
  }

  // MARK: MXMetricManagerSubscriber

  func didReceive(_ payloads: [MXDiagnosticPayload]) {
    for payload in payloads { save(payload.jsonRepresentation()) }
  }

  // MetricKit also delivers metric payloads to this subscriber; ignore them (no telemetry).
  func didReceive(_ payloads: [MXMetricPayload]) {}

  // MARK: Drain / ack

  func drain(runs: [RunNote], current: RunNote) -> [[String: Any]] {
    guard let dir = inboxURL() else { return [] }
    let fm = FileManager.default
    guard let files = try? fm.contentsOfDirectory(
      at: dir, includingPropertiesForKeys: [.fileSizeKey]
    ) else { return [] }

    var out: [[String: Any]] = []
    let jsonFiles = files.filter { $0.pathExtension == "json" }.sorted {
      $0.lastPathComponent < $1.lastPathComponent
    }
    for file in jsonFiles.prefix(maxFilesPerDrain) {
      let size = (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
      guard size <= maxFileBytes, let data = try? Data(contentsOf: file) else {
        quarantine(file)
        continue
      }
      let token = file.deletingPathExtension().lastPathComponent
      let entries = ExceptionRecord.entry(data: data, token: token).map { [$0] }
        ?? DiagnosticPayload.entries(
          data: data, token: token, receivedAt: nowMs(), appBinary: appBinary, runs: runs,
          current: current)
      if entries.isEmpty {
        quarantine(file)
      } else {
        out.append(contentsOf: entries)
      }
    }
    return out
  }

  // Delete the files whose entries JS has durably persisted. Tokens are inbox file stems.
  func ack(_ tokens: [String]) {
    guard let dir = inboxURL() else { return }
    let fm = FileManager.default
    for token in tokens {
      // Tokens round-trip through JS; refuse anything that could escape the inbox dir.
      guard !token.isEmpty, !token.contains("/"), !token.contains(".") else { continue }
      try? fm.removeItem(at: dir.appendingPathComponent(token).appendingPathExtension("json"))
    }
  }

  // Keep undecodable payloads on disk for later inspection instead of deleting them;
  // the .bad extension takes them out of every future drain.
  private func quarantine(_ file: URL) {
    let dest = file.deletingPathExtension().appendingPathExtension("bad")
    try? FileManager.default.moveItem(at: file, to: dest)
  }
}

// Saves an uncaught Objective-C exception's name and message, which the system's own report
// can leave out, then hands over to the handler that was there before.
enum ExceptionRecorder {
  private static var inbox: DiagnosticsInbox?
  private static var previous: NSUncaughtExceptionHandler?

  static func install(inbox: DiagnosticsInbox) {
    // A reload creates the module again; the handler must not end up chained to itself.
    guard self.inbox == nil else { return }
    self.inbox = inbox
    previous = NSGetUncaughtExceptionHandler()
    NSSetUncaughtExceptionHandler { exception in
      let record = ExceptionRecord(
        name: exception.name.rawValue, reason: exception.reason ?? "",
        pid: ProcessInfo.processInfo.processIdentifier, time: nowMs(),
        appVersion: appVersion, appBuild: appBuild, stack: exception.callStackSymbols)
      if let data = record.data { ExceptionRecorder.inbox?.save(data) }
      ExceptionRecorder.previous?(exception)
    }
  }
}

// Keeps this run's note on disk. iOS gives no notice before it ends an app, so each change is
// written as it happens, away from the main thread.
final class RunJournal {
  static let shared = RunJournal()

  private let queue = DispatchQueue(label: "dev.nedaa.diagnostics.runs", qos: .utility)
  private var note = RunNote(
    pid: ProcessInfo.processInfo.processIdentifier, startedAt: nowMs(),
    appVersion: "\(appVersion) (\(appBuild))")
  private var started = false

  func start() {
    queue.async {
      guard !self.started else { return }
      self.started = true
      self.write(self.note)
      self.prune()
      DispatchQueue.main.async { self.observe() }
    }
  }

  func setScreen(_ screen: String) {
    update { $0.screen = screen }
  }

  // Runs before this one, newest first.
  func earlier() -> [RunNote] {
    queue.sync { saved().filter { $0.fileStem != note.fileStem } }
  }

  func current() -> RunNote {
    queue.sync { note }
  }

  func ack(_ tokens: [String]) {
    queue.sync {
      for var run in saved() where tokens.contains(run.fileStem) {
        run.reported = true
        write(run)
      }
    }
  }

  private func observe() {
    let states: [(Notification.Name, String)] = [
      (UIApplication.didBecomeActiveNotification, "active"),
      (UIApplication.willResignActiveNotification, "inactive"),
      (UIApplication.didEnterBackgroundNotification, "background"),
    ]
    for (name, state) in states {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { _ in
        self.update { $0.state = state }
      }
    }
    NotificationCenter.default.addObserver(
      forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: nil
    ) { _ in
      let time = nowMs()
      self.update { $0.warn(at: time, footprintMB: Self.footprintMB()) }
    }
    switch UIApplication.shared.applicationState {
    case .active: update { $0.state = "active" }
    case .background: update { $0.state = "background" }
    default: break
    }
  }

  private func update(_ change: @escaping (inout RunNote) -> Void) {
    queue.async {
      change(&self.note)
      self.write(self.note)
    }
  }

  private func directory() -> URL? { supportDirectory("diagnostics-runs") }

  private func write(_ run: RunNote) {
    guard let url = directory()?.appendingPathComponent(run.fileStem) else { return }
    try? run.data?.write(to: url, options: [.atomic])
  }

  private func saved() -> [RunNote] {
    let files = directory().flatMap {
      try? FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil)
    } ?? []
    return RunNote.kept(
      files.compactMap { (try? Data(contentsOf: $0)).flatMap(RunNote.init(data:)) }, now: nowMs())
  }

  private func prune() {
    guard let dir = directory() else { return }
    let kept = Set(saved().map(\.fileStem))
    let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
    for name in names where !kept.contains(name) {
      try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
    }
  }

  // The figure iOS holds against the app's memory limit.
  private static func footprintMB() -> Int? {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(
      MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
    let result = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    return result == KERN_SUCCESS ? Int(info.phys_footprint / 1_048_576) : nil
  }
}

final class WindowControlProbeView: ExpoView {
  let onClearanceChange = EventDispatcher()
  private var geometryObservation: NSKeyValueObservation?
  private var adaptedGuide: UILayoutGuide?
  private var previousClearance: (left: CGFloat, right: CGFloat)?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    insetsLayoutMarginsFromSafeArea = false
    layoutMargins = .zero
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    geometryObservation = nil
    adaptedGuide = nil
    if #available(iOS 26.0, *),
       traitCollection.userInterfaceIdiom == .pad,
       let scene = window?.windowScene {
      adaptedGuide = layoutGuide(for: .margins(cornerAdaptation: .horizontal))
      geometryObservation = scene.observe(\.effectiveGeometry) { [weak self] _, _ in
        DispatchQueue.main.async { [weak self] in
          self?.setNeedsLayout()
        }
      }
    }
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    var left: CGFloat = 0
    var right: CGFloat = 0
    if let adapted = adaptedGuide?.layoutFrame, bounds.width > 0 {
      let ordinary = layoutMarginsGuide.layoutFrame
      left = max(0, ceil(adapted.minX - ordinary.minX))
      right = max(0, ceil(ordinary.maxX - adapted.maxX))
    }
    guard previousClearance?.left != left || previousClearance?.right != right else { return }
    previousClearance = (left, right)
    onClearanceChange(["left": left, "right": right])
  }
}

public final class ExpoDiagnosticsModule: Module {
  private let inbox = DiagnosticsInbox()

  public func definition() -> ModuleDefinition {
    Name("ExpoDiagnostics")

    View(WindowControlProbeView.self) {
      Events("onClearanceChange")
    }

    OnCreate {
      ExceptionRecorder.install(inbox: self.inbox)
      RunJournal.shared.start()
      self.inbox.start()
    }

    OnDestroy {
      self.inbox.stop()
    }

    AsyncFunction("drain") { () -> [[String: Any]] in
      let runs = RunJournal.shared.earlier()
      return self.inbox.drain(runs: runs, current: RunJournal.shared.current())
        + runs.compactMap(\.memoryEntry)
    }

    AsyncFunction("ack") { (tokens: [String]) in
      self.inbox.ack(tokens)
      RunJournal.shared.ack(tokens)
    }

    AsyncFunction("setScreen") { (screen: String) in
      RunJournal.shared.setScreen(screen)
    }

    Function("processId") { () -> Int in
      Int(ProcessInfo.processInfo.processIdentifier)
    }

    AsyncFunction("excludeFromBackup") { (path: String) throws in
      var url = URL(fileURLWithPath: path)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }

    // Force a fatal out-of-bounds trap; MetricKit records an MXCrashDiagnostic next launch.
    Function("testNativeCrash") {
      let empty: [Int] = []
      _ = empty[1]
    }

    // Block the main thread past MetricKit's hang threshold to record an MXHangDiagnostic.
    Function("testHang") {
      DispatchQueue.main.sync {
        Thread.sleep(forTimeInterval: 8.0)
      }
    }
  }
}
