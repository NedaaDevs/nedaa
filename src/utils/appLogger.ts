import { File, Directory, Paths } from "expo-file-system";
import * as Application from "expo-application";
import * as Device from "expo-device";
import * as Clipboard from "expo-clipboard";
import * as Localization from "expo-localization";

import { useDebugModeStore } from "@/stores/debugMode";
import * as Sharing from "expo-sharing";
import { AppState, Platform } from "react-native";

import { APP_STATE } from "@/constants/AppState";
import {
  LOG_EVENT,
  LOG_LEVEL,
  type LogEvent,
  type LogEventNamed,
  type LogEventFields,
  type LogEventSpec,
  type LogLevel,
} from "@/constants/LogEvents";
import { sessionMarker, pruneByAge, pruneGlobalBySize, buildBundle } from "@/utils/logBundle";
import { formatEvent, formatLogError } from "@/utils/logEvent";
import { readWidgetReport, WIDGET_REPORT_SECTION } from "@/utils/widgetReport";
import { appendFileSync, writeFileSync } from "@/utils/writeFileSync";

// Logging convention (keep shared diagnostic bundles signal, not noise):
//   ERROR — a failure that breaks a user-visible operation; pass the Error.
//   WARN  — a recovered failure or data-integrity anomaly worth seeing in a report.
//   INFO  — low-frequency lifecycle that builds a diagnostic timeline (download
//           start/done, session start/stop, resets). NOT per-frame/per-tap/per-track.
//   DEBUG — dev-only, never persisted: routine/high-frequency chatter and traces.
// `tag` is a short area label ("Download", "Player"); the message says what happened,
// the identifier, and the outcome.

const FLUSH_INTERVAL = 5000; // 5 seconds
const FLUSH_THRESHOLD = 20; // entries
const MAX_TOTAL_BYTES = 5 * 1024 * 1024; // global cap across all logs/*.log (no per-domain cap)
const MAX_AGE_DAYS = 30;

const registry: Map<string, DomainLogger> = new Map();

// Extra report sections from other subsystems (e.g. the background-task SQLite log).
// Providers are registered at module load and rendered into every full bundle.
const sectionProviders = new Map<string, () => Promise<string>>([
  [WIDGET_REPORT_SECTION, readWidgetReport],
]);

// The folder handle is built on first use, so importing the logger touches
// no file system. A failed build is retried on the next call.
let logDirHandle: Directory | null = null;
const logDir = (): Directory => (logDirHandle ??= new Directory(Paths.document, "logs"));

let dirReady = false;

function ensureLogDir(): void {
  if (dirReady) return;
  const dir = logDir();
  if (!dir.exists) {
    dir.create({ intermediates: true });
  }
  dirReady = true;
}

// All domains with a .log file on disk, merged with the in-session registry. Reports
// must not depend on the registry alone: after a restart, domains of lazily-loaded
// features (quran, athkar player) have files on disk but no logger yet — a crash
// bundle built from the registry would silently omit the crashing domain's log.
function listDomains(): string[] {
  const domains = new Set(registry.keys());
  try {
    ensureLogDir();
    for (const entry of logDir().list()) {
      if (entry instanceof File && entry.name.endsWith(".log")) {
        domains.add(entry.name.slice(0, -".log".length));
      }
    }
  } catch {
    // fall back to registry-only
  }
  return [...domains];
}

export function getInstallSource(): string {
  if (__DEV__) return "Development";
  if (Platform.OS === "ios") return "App Store";
  return "Production";
}

// The OS name and version, as the report header and every session marker state it.
const osLabel = (): string => `${Platform.OS} ${Device.osVersion ?? "unknown"}`;

function formatTime(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  const s = String(date.getSeconds()).padStart(2, "0");
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return `${h}:${m}:${s}.${ms}`;
}

function formatDateTime(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${mo}-${d} ${formatTime(date)}`;
}

// Marker written once per session at the head of that session's entries. Enables age
// pruning and stamps the build and OS that wrote the session.
function sessionMarkerNow(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  return sessionMarker(
    stamp,
    Application.nativeApplicationVersion ?? "unknown",
    Application.nativeBuildVersion ?? "?",
    osLabel()
  );
}

// Write a report bundle to the cache dir and hand it to the OS share sheet as a file
// (so both platforms attach a .log instead of pasting text into the body).
function writeReportFile(text: string, baseName: string): string {
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  // A real .log file; share/attach with an explicit public.plain-text UTI so iOS knows
  // the type despite the .log extension having no standard UTI of its own.
  const fileName = `nedaa-${baseName}-${ts}.log`;
  const file = new File(Paths.cache, fileName);
  try {
    file.create();
  } catch {
    // may already exist
  }
  writeFileSync(file, text);
  return file.uri;
}

async function shareReportFile(text: string, baseName: string): Promise<void> {
  if (!text) return;
  const uri = writeReportFile(text, baseName);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: "text/plain",
      UTI: "public.plain-text",
      dialogTitle: uri.split("/").pop(),
    });
  }
}

// One shared flush interval drives every domain. It clears itself on the first tick
// that finds every buffer empty, so an idle logger keeps no timer alive.
let flushTimer: ReturnType<typeof setInterval> | null = null;

const flushTick = (): void => {
  AppLogger.flushAll();
  const pending = [...registry.values()].some((logger) => logger.hasPending());
  if (pending || !flushTimer) return;
  clearInterval(flushTimer);
  flushTimer = null;
};

const ensureFlushTimer = (): void => {
  if (flushTimer) return;
  flushTimer = setInterval(flushTick, FLUSH_INTERVAL);
};

class DomainLogger {
  private domain: string;
  private buffer: string[] = [];
  // Reset per process (= per session): the first flush of a session writes a marker.
  private sessionMarked = false;
  // Set when an append threw: it may have left a cut line at the end of the file.
  private lastAppendFailed = false;
  private flushing = false;

  constructor(domain: string) {
    this.domain = domain;
  }

  d(tag: string, msg: string) {
    this.writeLine(LOG_LEVEL.DEBUG, tag, msg);
  }

  i(tag: string, msg: string) {
    this.writeLine(LOG_LEVEL.INFO, tag, msg);
  }

  w(tag: string, msg: string, error?: unknown) {
    this.writeLine(LOG_LEVEL.WARN, tag, msg, error);
  }

  e(tag: string, msg: string, error?: unknown) {
    this.writeLine(LOG_LEVEL.ERROR, tag, msg, error);
  }

  private writeLine(level: LogLevel, tag: string, msg: string, error?: unknown): void {
    try {
      if (error !== undefined) msg += `: ${formatLogError(error)}`;
    } catch {
      // Keep the line if the error cannot be read.
    }

    try {
      this.record(level, `${tag}: ${msg}`, tag, msg);
    } catch {
      // Logging failures leave the caller running.
    }
  }

  // `record` is private: entries come only through d/i/w/e or `AppLogger.event`.
  // Never throws: events are written amid work such as alert booking, which a
  // logging failure must not stop. An error that cannot be read is left off.
  static writeEvent(
    spec: LogEventSpec,
    fields: Readonly<Record<string, unknown>>,
    error?: unknown
  ): void {
    try {
      let text: string;
      try {
        text = formatEvent(spec, fields, error);
      } catch {
        text = formatEvent(spec, fields);
      }
      // The console tag already names the event.
      const msg = text.slice(spec.name.length).trimStart();
      AppLogger.create(spec.area).record(spec.level, text, spec.name, msg);
    } catch {
      // The line is lost; the caller goes on.
    }
  }

  private record(level: LogLevel, text: string, tag: string, msg: string) {
    // DEBUG is verbose per-tick detail: dev builds always have it; production
    // keeps shareable logs lean unless the hidden debug mode is on — the support
    // flow is "enable debug mode, reproduce, share logs" for a full trace.
    if (level === LOG_LEVEL.DEBUG && !__DEV__ && !useDebugModeStore.getState().isEnabled) return;

    // Each entry carries its date: one file holds sessions from many days.
    const when = formatDateTime(new Date());
    this.buffer.push(`${when} [${level}] ${text}`);
    // Every entry arms the flush timer, including one written on the call: a write that
    // fails is retried on the next tick.
    ensureFlushTimer();

    // Console output is dev-only. In production we still persist INFO/WARN/
    // ERROR to file (for the in-app "share log" diagnostic) but emit nothing
    // to the native console.
    if (__DEV__) {
      const prefix = `[${tag}]`;
      switch (level) {
        case LOG_LEVEL.DEBUG:
          console.debug(prefix, msg);
          break;
        case LOG_LEVEL.INFO:
          console.info(prefix, msg);
          break;
        case LOG_LEVEL.WARN:
          console.warn(prefix, msg);
          break;
        case LOG_LEVEL.ERROR:
          console.error(prefix, msg);
          break;
      }
    }

    // WARN and ERROR reach the file on the call: the failure that follows one
    // can end the process before any timer runs.
    if (
      level === LOG_LEVEL.WARN ||
      level === LOG_LEVEL.ERROR ||
      this.buffer.length >= FLUSH_THRESHOLD
    ) {
      this.flush();
    }
  }

  hasPending(): boolean {
    return this.buffer.length > 0;
  }

  // Synchronous: adds a session marker (first flush of a session) and the buffered
  // entries to the end of logs/<domain>.log. Text already in the file is neither read
  // nor written again, so a kill during the write cannot cut an earlier session.
  // No per-file header, no size rotation — retention is handled globally by prune().
  flush(): void {
    if (this.buffer.length === 0 || this.flushing) return;
    this.flushing = true;

    const entries = [...this.buffer];
    this.buffer = [];

    try {
      ensureLogDir();
      const logFile = new File(logDir(), `${this.domain}.log`);
      const marker = this.sessionMarked ? "" : sessionMarkerNow() + "\n";
      // A chunk after a possible cut line starts a fresh one; a new file opens
      // on its marker, so prune finds nothing before it to drop.
      const mayFollowCut = !this.sessionMarked || this.lastAppendFailed;
      const lead = mayFollowCut && logFile.exists ? "\n" : "";
      appendFileSync(logFile, lead + marker + entries.join("\n") + "\n");
      // Counted only once it is in the file: a write that fails keeps the marker for the retry.
      this.sessionMarked = true;
      this.lastAppendFailed = false;
    } catch (error) {
      this.lastAppendFailed = true;
      this.buffer.unshift(...entries);
      console.error(`[AppLogger] Flush failed for ${this.domain}:`, error);
    } finally {
      this.flushing = false;
    }
  }

  async getLogText(): Promise<string> {
    this.flush();
    try {
      const logFile = new File(logDir(), `${this.domain}.log`);
      return logFile.exists ? logFile.textSync() : "";
    } catch {
      return "";
    }
  }

  clear(): void {
    this.buffer = [];
    this.sessionMarked = false;
    try {
      const logFile = new File(logDir(), `${this.domain}.log`);
      if (logFile.exists) logFile.delete();
    } catch {
      // ignore
    }
  }

  async shareLog(): Promise<void> {
    try {
      const report = await AppLogger.buildReport({ domains: [this.domain] });
      await shareReportFile(report, `${this.domain}-log`);
    } catch (error) {
      console.error(`[AppLogger] Share failed for ${this.domain}:`, error);
    }
  }

  async copyLog(): Promise<void> {
    try {
      const report = await AppLogger.buildReport({ domains: [this.domain] });
      await Clipboard.setStringAsync(report);
    } catch (error) {
      console.error(`[AppLogger] Copy failed for ${this.domain}:`, error);
    }
  }
}

AppState.addEventListener("change", (state) => {
  if (state === APP_STATE.BACKGROUND) {
    AppLogger.flushAll();
    AppLogger.prune();
  }
});

export interface BuildReportOptions {
  domains?: string[];
  category?: string;
  description?: string;
}

const EVENT_BY_NAME: ReadonlyMap<string, LogEvent> = new Map(
  Object.values(LOG_EVENT).map((member) => [member.name, member])
);

export const AppLogger = {
  create(domain: string): DomainLogger {
    const existing = registry.get(domain);
    if (existing) return existing;

    const logger = new DomainLogger(domain);
    registry.set(domain, logger);
    return logger;
  },

  /**
   * Writes a named event to its area's file. Only the fields the event declares
   * compile, and each takes only its declared kind. Only a `LOG_EVENT` member
   * compiles, so every event written is one the privacy test covers.
   */
  event<E extends LogEvent, F extends LogEventFields<LogEventNamed<E["name"]>>>(
    event: E,
    fields: F & Record<Exclude<keyof F, keyof LogEventNamed<E["name"]>["fields"]>, never>,
    error?: unknown
  ): void {
    // The member is looked up by name, so a spec that borrows a name writes
    // only the member's fields, in its area and at its level.
    const member = EVENT_BY_NAME.get(event.name);
    if (member) DomainLogger.writeEvent(member, fields, error);
  },

  flushAll(): void {
    for (const logger of registry.values()) {
      logger.flush();
    }
  },

  // flush() is already synchronous; this is the explicit name the crash handler uses
  // to force everything to disk before the app dies.
  flushAllSync(): void {
    AppLogger.flushAll();
  },

  // Bound logs by age (30 days) then by a single global size cap (5 MB), trimming the
  // oldest session segments across all domains first. Run on startup and on background.
  // A file is written only when pruning removed something from it.
  prune(): void {
    AppLogger.flushAll();
    try {
      ensureLogDir();
    } catch {
      return;
    }
    const domains = listDomains();
    const files = domains.map((domain) => {
      const f = new File(logDir(), `${domain}.log`);
      return { domain, text: f.exists ? f.textSync() : "" };
    });
    const now = new Date();
    const byAge = files.map((f) => ({
      domain: f.domain,
      text: pruneByAge(f.text, now, MAX_AGE_DAYS),
    }));
    const pruned = pruneGlobalBySize(byAge, MAX_TOTAL_BYTES);
    // Rewriting a file puts every kept line at risk, so one that lost nothing is left as it is.
    pruned.forEach(({ domain, text }, i) => {
      if (text === files[i].text) return;
      try {
        const f = new File(logDir(), `${domain}.log`);
        if (!text) {
          if (f.exists) f.delete();
          return;
        }
        if (!f.exists) f.create();
        writeFileSync(f, text);
      } catch (e) {
        console.error(`[AppLogger] prune write failed for ${domain}:`, e);
      }
    });
  },

  // Register an extra bundle section sourced outside the file logger (e.g. the
  // background-task SQLite history). Included in full reports; a failing provider
  // renders as an error line rather than dropping the section silently.
  registerReportSection(name: string, provider: () => Promise<string>): void {
    sectionProviders.set(name, provider);
  },

  // Build the shareable diagnostic bundle: one authoritative header (current version,
  // device, OS, locale, source) + optional category/description + selected domains.
  // Domain discovery is disk-based so pre-restart logs are never omitted.
  async buildReport(opts: BuildReportOptions = {}): Promise<string> {
    AppLogger.flushAll();
    const domains = opts.domains ?? listDomains();
    const sections = domains.map((domain) => {
      const f = new File(logDir(), `${domain}.log`);
      return { domain, text: f.exists ? f.textSync() : "" };
    });
    // Full (unscoped) reports also carry the registered external sections.
    if (!opts.domains) {
      for (const [name, provider] of sectionProviders) {
        const text = await provider().catch((e) => `(section failed: ${e?.message ?? e})`);
        const existing = sections.find(({ domain }) => domain === name);
        if (existing?.text.trim()) existing.text = `${existing.text.trimEnd()}\n\n${text}`;
        else if (existing) existing.text = text;
        else sections.push({ domain: name, text });
      }
    }
    return buildBundle({
      header: [
        [
          "App",
          `${Application.nativeApplicationVersion ?? "unknown"} (${Application.nativeBuildVersion ?? "?"})`,
        ],
        ["Device", `${Device.brand ? `${Device.brand} ` : ""}${Device.modelName ?? "unknown"}`],
        ["OS", osLabel()],
        ["Locale", Localization.getLocales?.()[0]?.languageCode ?? "unknown"],
        ["Source", getInstallSource()],
        ["Created", formatDateTime(new Date())],
      ],
      category: opts.category,
      description: opts.description,
      sections,
    });
  },

  // Build a (optionally scoped) report bundle and open the OS share sheet with the
  // .log file attached. Default = all domains.
  async shareReport(opts: BuildReportOptions = {}): Promise<void> {
    try {
      const report = await AppLogger.buildReport(opts);
      const base = opts.category ? opts.category.toLowerCase().replace(/\s+/g, "-") : "logs";
      await shareReportFile(report, base);
    } catch (error) {
      console.error("[AppLogger] Share report failed:", error);
    }
  },

  async shareAllLogs(): Promise<void> {
    return AppLogger.shareReport();
  },

  // Write arbitrary report text to a cache .log file and return its uri (for an email
  // attachment, etc.). Used by the report sheet with caller-built content.
  writeReport(text: string, baseName = "report"): string {
    return writeReportFile(text, baseName);
  },

  // Share arbitrary report text as a .log file via the OS share sheet.
  /** Rejects where the phone has no share sheet, so the caller can say so. */
  async shareText(text: string, baseName = "report"): Promise<void> {
    if (!(await Sharing.isAvailableAsync())) throw new Error("No share sheet");
    return shareReportFile(text, baseName);
  },

  // A short text summary for channels that can't take the file (WhatsApp/Telegram):
  // the user's note + app/device line + the most recent WARN/ERROR lines.
  async buildSummary(opts: BuildReportOptions = {}): Promise<string> {
    AppLogger.flushAll();
    const domains = opts.domains ?? listDomains();
    const issues: string[] = [];
    for (const domain of domains) {
      const f = new File(logDir(), `${domain}.log`);
      if (!f.exists) continue;
      for (const line of f.textSync().split("\n")) {
        if (line.includes("[ERROR]") || line.includes("[WARN]"))
          issues.push(`${domain}: ${line.trim()}`);
      }
    }
    const recent = issues.slice(-10);
    const head = `Nedaa ${Application.nativeApplicationVersion ?? "?"} (${Application.nativeBuildVersion ?? "?"}) · ${Device.modelName ?? "?"} · ${Platform.OS} ${Device.osVersion ?? "?"}`;
    return [opts.description?.trim(), head, recent.length ? "Recent issues:" : "", ...recent]
      .filter(Boolean)
      .join("\n");
  },
};
