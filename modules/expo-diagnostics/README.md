# expo-diagnostics

Buffers OS-level diagnostics and exposes them to JS via `drain()` + `ack()`.

`excludeFromBackup(path)` sets the iOS `isExcludedFromBackup` flag on a file. It throws when
the file is missing and does nothing on Android, whose manifest rules name excluded files.

**Peek/ack protocol:** `drain()` returns records without consuming them; the native side
consumes (Android: cursor advance, iOS: file delete) only when JS calls `ack(tokens)` after
the log write is flushed to disk. A crash between drain and ack replays the records on the
next launch instead of losing them; entry `id`s are stable across replays for dedup.

- **iOS:** every MetricKit diagnostic in a payload: `MXCrashDiagnostic` (→ `crash`, or
  `killed` for a SIGKILL with no reason), `MXHangDiagnostic` (→ `hang`), and CPU, disk-write
  and slow-launch reports (→ `other`). From iOS 27 the reports come from `MetricManager`, which
  adds the memory-limit report (→ `memory`); `DiagnosticReportConverter` writes them in the older
  JSON shape, so one reader serves both. Only one of the two APIs is subscribed, so a crash is
  not reported twice. One payload can carry several kinds, and
  `DiagnosticPayload` reads each list. Its time is the end of the reporting period, not the
  moment of the crash; `pid=` in the summary names the process, as `launch.started` does in
  the app log. Payloads are persisted atomically to
  `Application Support/diagnostics-inbox/` on delivery; unreadable or oversized files are
  quarantined as `.bad`, never silently deleted. Does not fire on Simulator — verify via
  TestFlight/release.
  The detail leads with `CallStackCompactor`'s attributed-thread stack (`#NN binary
+0xOFFSET (uuid)` — symbolicate offline with the build's dSYMs) followed by the FULL
  diagnostic JSON (metadata, virtual-memory info, all threads), so the 1MB detail cap can
  only truncate the raw tail, never the crashed thread. Between the two, `our code by thread`
  lists the app's own frames on every thread. Both platforms cap at 1MB, sized to
  keep every thread of a several-hundred-thread payload, because a hang is diagnosed from
  the thread holding what the blocked one waits on. Verify with
  the scripts in `ios/scripts/` (standalone swiftc scripts — no XCTest target).

  **Exception messages.** `ExceptionRecorder` saves an uncaught Objective-C exception's name,
  message and stack to the same inbox (→ `other`), then calls the handler that was there before.
  `MessageCleaner` masks addresses, paths and numbers with the rules of `cleanMessage` in
  `src/utils/logEvent.ts`, here and in MetricKit's own copy of the message. The system's report
  of the same crash, matched by `pid=`, is the one that raises the prompt.

  **Run notes.** `RunJournal` keeps a small file per process in
  `Application Support/diagnostics-runs/` (50 newest, 14 days): the route pattern, the app state
  and the memory warnings. A report whose `pid` matches a note ends with it, such as
  `screen=(tabs)/quran state=active memory-warnings=2 footprint=1024MB`. An earlier run that had
  memory warnings gives one `memory` entry.

- **Android:** `ApplicationExitInfo` (API 30+): crash/native-crash/init-failure → `crash`,
  `REASON_ANR` → `anr`, low-memory, Android 17's memory limiter and SIGKILL-signalled (LMK
  fallback) → `memory`, routine closes such as a user stop or an app update → `exit`, which
  is logged at info, and every remaining reason → `other`. No reason is skipped
  (`ExitReason`). AOSP — works on HMS builds. Below API 30
  there are no exit records: only uncaught JVM exceptions are reported, from the records the
  app saves itself (`JvmCrashFormatter.savedEntry`). Native crashes, ANRs and memory kills
  go unreported there.

  **Each process carries a stamp** (`RunStamp`), such as
  `build=3.0.1 (596) store=google screen=(tabs)/quran`. `RunState` keeps it in memory for the JVM record and hands it to
  `setProcessStateSummary` (API 30+, 128 bytes at most), which Android returns on the exit
  record, so a crash names the build it happened in, even after an update. JS calls
  `setScreen` with the route PATTERN, never a concrete route. Verify the reasons and the
  stamp with `android/scripts/ExitReportTest.kt` (standalone kotlinc script).

  `getTraceInputStream()` is format-polymorphic: text for ANRs, a binary tombstone protobuf
  (AOSP `debuggerd/proto/tombstone.proto`) for native crashes, from API 31. `TombstoneParser` decodes the
  latter into a debuggerd-style summary (signal, abort message, causes, crashing-thread
  backtrace with `rel_pc` + BuildId); unparseable tombstones are kept as base64 for offline
  decoding. Verify the parser with `android/scripts/TombstoneParserTest.kt` (standalone
  kotlinc script — no Android test target in this module).

  **The app's own system log.** A `crash` or `anr` ends with the last lines the dead process
  wrote to logcat (`SystemLogReader`), which an app may read for its own uid without a
  permission. `SystemLog` keeps up to 150 lines from the last ten minutes and masks addresses,
  paths and numbers. A device that refuses the read gives a report without this part. Verify
  with `android/scripts/SystemLogTest.kt` (standalone kotlinc script).

  **JVM crashes carry no platform Java stack.** `REASON_CRASH` (an unhandled Java/Kotlin
  exception) records the exit but attaches no exception stack — a `REASON_CRASH` record can
  still carry a _recovered-ANR_ dump, which is why the JVM path falls back to
  `getTraceInputStream()` — so the stack has to be captured in process.

  `JvmCrashRecorder` installs a `Thread.setDefaultUncaughtExceptionHandler` that writes the
  stack to `filesDir/diagnostics-jvm/jvm-<pid>-<ms>.txt`, delegates to the previous handler
  so the process still dies and the exit record is still written, and kills the process
  itself if that handler returns instead. Details that matter:
  - The stack goes through a **capped writer**, so an arbitrarily deep cause chain cannot
    drive a second allocation failure in a process that is already dying.
  - The record is written under a `partial-` name and **renamed into place**, so a
    truncated write is never matched to an exit.
  - `install()` does **no I/O** — it runs on the main thread at process start. Pruning
    (14 days / 10 records) happens on the `drain()` path instead.
  - `toEntry` matches a record to its exit by **pid plus write time**: pids are recycled,
    and the exit time is a hard upper bound because the record is always written first.
  - `ack` advances the cursor with **`commit()`, not `apply()`**, and deletes stack files
    only once that succeeded — `apply()` writes in the background and reports no failure,
    so a rollback would strand an entry whose stack had already been deleted.

  `DiagnosticsInitProvider` (a ContentProvider in this module's manifest) installs the
  handler and starts the stamp at process start, which covers processes launched only for a broadcast or a
  widget update, where no React context exists. A future component with an
  `android:process` override would need its own provider entry. Threads that set their own
  uncaught handler bypass this, as Java dispatches to those first.

  Verify the record shape with `android/scripts/JvmCrashFormatterTest.kt` (standalone
  kotlinc script), and the whole path on device with the "JVM crash (Java)"
  trigger on the diagnostics debug screen.

  Entry summaries spell out the reason and the importance (`reason=4 (jvm-crash) …
importance=400 (cached)`): the integers alone decide what a crash was and where it ran.

## Consumption

`src/utils/nativeDiagnostics.ts` calls `drain()` at startup (best-effort, non-blocking),
logs each entry into the `crash` log domain, and writes the crash sentinel (via
`writeNativePendingReport`) for `crash`/`anr` so `CrashReportPrompt` shows this launch.

## Privacy manifest

No change required for this module. Diagnostics stay on-device; nothing leaves until the
future feedback-submit feature ships (which will update `NSPrivacyCollectedDataTypes`). File
access and UserDefaults are already declared in `ios/nedaa/PrivacyInfo.xcprivacy`. MetricKit is
not a required-reason API, and App Attest is a capability/entitlement, not a required-reason API.

## Attestation (separate `@expo/app-integrity` wrapper in `src/utils/attestation.ts`)

Attestation is NOT part of this native module — it wraps the official `@expo/app-integrity`
package. Setup:

- **iOS:** NOT enabled. The `com.apple.developer.devicecheck.appattest-environment` entitlement
  fails App Store signing until App Attest is enabled on the `dev.nedaa.app` App ID in the Apple
  Developer portal and the provisioning profile is regenerated. Do all three together when
  attestation is actually wired: enable the capability, regenerate the profile, add the
  entitlement to `ios/nedaa/nedaa.entitlements`. `attest()` resolves `null` until then.
- **Android:** Play Integrity — enable in Play Console, set `CLOUD_PROJECT_NUMBER` in
  `src/constants/Attestation.ts` to the Google Cloud project number. Requires GMS; resolves
  `null` on HMS/no-GMS builds by design.
- The Android wrapper uses the **standard** Play Integrity request flow (challenge as request
  hash) — the backend verifier must decode standard-flow tokens accordingly.
