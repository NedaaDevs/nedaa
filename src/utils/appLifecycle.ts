import { AppState, AppStateStatus, Platform } from "react-native";
import { File, Directory, Paths } from "expo-file-system";

import { ExpoDiagnosticsModule } from "../../modules/expo-diagnostics/src";

import { APP_STATE } from "@/constants/AppState";
import { LAUNCH_KIND, LOG_AREA, LOG_EVENT } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";
import { appVersionLabel } from "@/utils/appVersion";
import { readPendingReport } from "@/utils/crashHandler";
import { writeFileSync } from "@/utils/writeFileSync";

// Lifecycle breadcrumbs for diagnostic bundles: launch, foreground/background
// transitions, and version updates go to the `app` domain — the timeline that
// anchors every other domain's entries.
//
// Unclean-exit detection: a small state file records whether the app was last seen
// foreground or background. Finding "active" at launch means the previous session
// died in the foreground without the JS crash handler firing — a native crash, OOM
// kill, or force kill. Logged as a WARN in the `crash` domain (no user prompt:
// force kills and battery deaths make it too false-positive-prone to alarm on).

const appLog = AppLogger.create(LOG_AREA.APP);
const crashLog = AppLogger.create(LOG_AREA.CRASH);

type SessionState = {
  state: typeof APP_STATE.ACTIVE | typeof APP_STATE.BACKGROUND;
  version: string;
};

const stateFile = () => new File(new Directory(Paths.document, "logs"), ".session-state.json");

const readSessionState = (): SessionState | null => {
  try {
    const f = stateFile();
    return f.exists ? (JSON.parse(f.textSync()) as SessionState) : null;
  } catch {
    return null;
  }
};

const writeSessionState = (state: SessionState["state"], version: string): void => {
  try {
    const dir = new Directory(Paths.document, "logs");
    if (!dir.exists) dir.create({ intermediates: true });
    const f = stateFile();
    if (!f.exists) f.create();
    writeFileSync(f, JSON.stringify({ state, version } satisfies SessionState));
  } catch {
    // best-effort — breadcrumbs must never break startup
  }
};

let installed = false;

export const installLifecycleLogging = (): void => {
  if (installed) return;
  installed = true;

  const version = appVersionLabel();
  const previous = readSessionState();

  // Previous session ended while foreground with no JS crash sentinel → the JS
  // handler never saw it die (native crash / OOM / force kill). Any sentinel counts here,
  // including one from an older build: it still records that the death was captured, so the
  // warning would only repeat it.
  if (previous?.state === APP_STATE.ACTIVE && !readPendingReport()) {
    crashLog.w(
      "Session",
      `previous session (${previous.version}) ended while foreground without a JS crash — native crash, OOM, or force kill`
    );
  }
  if (previous && previous.version !== version) {
    appLog.i("Session", `updated ${previous.version} -> ${version}`);
  }
  // iOS launches the app into the background for background-refresh, and such a session never
  // fires an AppState change — so the launch itself has to record the real state, or a
  // background process the OS later reclaims looks like a foreground death. Only an explicit
  // `background` counts: iOS reports `inactive` while a normal cold launch is still settling.
  // Android is excluded: its AppState constant reads `background` until the host reaches
  // RESUMED, which would mislabel ordinary cold launches, and a headless Android task never
  // mounts the tree to reach this code at all.
  const launchedInBackground =
    Platform.OS === "ios" && AppState.currentState === APP_STATE.BACKGROUND;
  AppLogger.event(LOG_EVENT.LAUNCH_STARTED, {
    kind: launchedInBackground ? LAUNCH_KIND.BACKGROUND : LAUNCH_KIND.FOREGROUND,
    pid: ExpoDiagnosticsModule.processId(),
  });
  writeSessionState(launchedInBackground ? APP_STATE.BACKGROUND : APP_STATE.ACTIVE, version);

  AppState.addEventListener("change", (next: AppStateStatus) => {
    // `inactive` fires on every iOS control-center/app-switcher peek — noise.
    if (next === APP_STATE.BACKGROUND || next === APP_STATE.ACTIVE) {
      appLog.i("State", next);
      writeSessionState(next, version);
      // AppLogger's own listener runs first — it is registered at module scope, before
      // this one — so its background flush happens before this line is buffered. Android
      // freezes cached processes, so the buffered line has no later chance to reach disk:
      // flush it here or lose the marker that opens every background crash window.
      if (next === APP_STATE.BACKGROUND) AppLogger.flushAllSync();
    }
  });
};
