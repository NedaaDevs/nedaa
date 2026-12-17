import * as Linking from "expo-linking";
import { LogBox } from "react-native";
import { router as expoRouter } from "expo-router";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { getPreset } from "@/screenshot-mode/presets";
import { announceScreenshotReady } from "@/screenshot-mode/announceScreenshotReady";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { launchShotUrl } from "@/screenshot-mode/launchShotUrl";
import { parseScreenshotDeepLink } from "@/screenshot-mode/parseScreenshotDeepLink";
import {
  clearRingingAlarm,
  ringingAtFajr,
  RANG_FOR_MS,
  seedRingingAlarm,
} from "@/screenshot-mode/seedRingingAlarm";
import { seedScreenshotState } from "@/screenshot-mode/seedScreenshotState";
import { SCREENSHOT_PLACES, placeOfPreset } from "@/screenshot-mode/places";
import {
  SCREENSHOT_NOW_MS,
  pinScreenshotMoment,
  stopScreenshotClock,
} from "@/screenshot-mode/clock";
import { SCREENSHOT_SCENARIOS, scenarioMoment } from "@/screenshot-mode/scenarios";
import type { ScreenshotDeepLink } from "@/screenshot-mode/parseScreenshotDeepLink";
import { formatInTimeZone } from "date-fns-tz";
import { pinScreenshotDraw } from "@/screenshot-mode/screenshotTaskRng";
import type { ReliableAlarmsSeed } from "@/screenshot-mode/presets/reliable-alarms";
import {
  hijriCalendarParams,
  type HijriCalendarSeed,
} from "@/screenshot-mode/presets/hijri-calendar";
import { SCREEN_TO_PATH } from "@/screenshot-mode/screenPaths";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useQuranStore } from "@/stores/quran";
import {
  ALARM_SCREENSHOT_SCREENS,
  SCREENSHOT_ALARM_TASK,
  SCREENSHOT_STAGE,
  type ScreenshotPlace,
} from "@/constants/Screenshot";
import { TODAY_STYLE } from "@/constants/Today";
import { AppMode } from "@/enums/app";
import { ScheduledAlarmType } from "@/enums/alarm";
import { focusCount } from "@/utils/focusCount";

// How long to let the target screen mount and settle before re-arming the
// readiness marker. Keeps a single long-lived app session from letting the
// capture fire against the previous screen during an in-place navigation.
export const SETTLE_MS = 900;
// A store still loading after this long fails the shot: a failed read never
// finishes, and a slow one would overwrite the shot once it opened.
export const SAVED_SETTINGS_WAIT_MS = 10_000;

// The pending settle; a shot opened again replaces it, so only the last counts.
let settleTimer: ReturnType<typeof setTimeout> | undefined;
// Counts shots opened; a scenario's load that finds a later shot drops its own.
let opened = 0;
// The city whose day this router last loaded; times can't name their city.
let loadedFor: ScreenshotPlace | undefined;

/** The moment as HH:mm on a wall clock, the shot city's by default. */
const wallClock = (ms: number, timezone = useLocationStore.getState().locationDetails.timezone) =>
  formatInTimeZone(ms, timezone, "HH:mm");

function handleUrl(url: string | null | undefined) {
  if (!url) return;
  console.log(`[screenshot] received URL: ${url}`);
  const link = parseScreenshotDeepLink(url);
  if (!link) {
    console.error(`[screenshot] rejected URL: ${url}`);
    return;
  }
  const payload = getPreset(link.screen, link.seed);
  if (payload === null) {
    console.error(`[screenshot] no preset for ${link.screen}/${link.seed}`);
    return;
  }
  // Clear the readiness marker first so a single long-lived app session can
  // never let the capture fire against the previous screen mid-navigation.
  clearTimeout(settleTimer);
  useScreenshotStore.getState().reset();
  stopScreenshotClock();
  const { scenario } = link;
  const moment = scenario === undefined ? SCREENSHOT_NOW_MS : scenarioMoment(scenario);
  pinScreenshotMoment(moment);

  // Location is seeded with city/country localized for the target locale.
  const place =
    scenario === undefined ? placeOfPreset(payload) : SCREENSHOT_SCENARIOS[scenario].place;
  seedScreenshotState(link.locale, place);
  calculateAsPlace(place);

  if (useAppStore.getState().locale !== link.locale) {
    console.log(`[screenshot] switching i18n locale to ${link.locale}`);
    useAppStore.getState().setLocale(link.locale);
  }

  // Force a fixed theme so shots are deterministic; default light when omitted.
  const targetMode = link.theme === "dark" ? AppMode.DARK : AppMode.LIGHT;
  if (useAppStore.getState().mode !== targetMode) {
    console.log(`[screenshot] switching theme to ${targetMode}`);
    useAppStore.getState().setMode(targetMode);
  }
  // The reader's paper theme honours an explicit user pick over the app scheme,
  // so a device with a saved reader theme would ignore ?theme= and capture the
  // wrong paper while still reporting success. Drop the override so the URL wins.
  useQuranStore.getState().setQuranThemeAuto();
  // Today draws the default bowl, whatever style the device last saved.
  usePreferencesStore.getState().setTodayStyle(TODAY_STYLE.BOWL);

  const shot = ++opened;
  if (scenario === undefined && holdsDayOf(place, moment)) {
    open(link, payload, presetClock(link, payload));
    return;
  }
  // Fetched anew, so no other method's row stands; an alarm then rings at Fajr.
  // A failed fetch may leave another city's stored day: no shot is opened then.
  loadedFor = undefined;
  void usePrayerTimesStore
    .getState()
    .loadPrayerTimesAtCurrentPlace(true)
    .catch((error: unknown) => {
      console.error(`[screenshot] the shot's times failed:`, error);
      return false;
    })
    .then((loaded) => {
      if (shot !== opened) return;
      const day = usePrayerTimesStore.getState().todayTimings;
      if (!loaded || day === null) {
        // Reported to the capture tool, which would otherwise wait out its timeout.
        failLink(link, `no prayer times for ${place}: the fetch failed, the shot is not opened`);
        return;
      }
      const wrongCalc = calcMismatch(place);
      if (wrongCalc !== undefined) {
        failShot(url, new Error(wrongCalc));
        return;
      }
      loadedFor = place;
      if (scenario === undefined) {
        open(link, payload, presetClock(link, payload));
        return;
      }
      if (isAlarmShot(link)) {
        const seed = ringingAtFajr(payload as ReliableAlarmsSeed, day);
        pinScreenshotMoment(seed.ringsAt + RANG_FOR_MS);
        open(link, seed, ringingClock(seed));
        return;
      }
      const promised = SCREENSHOT_SCENARIOS[scenario].next;
      const named = namedNextAt(moment);
      if (promised !== undefined && named !== promised) {
        const shown = named ?? "no prayer";
        failShot(url, new Error(`${scenario}: Today names ${shown} next, not ${promised}`));
        return;
      }
      open(link, payload, wallClock(moment));
    });
}

/** The prayer Today names as next at `moment`; null when one has just come in. */
const namedNextAt = (moment: number) => {
  const { yesterdayTimings, todayTimings, tomorrowTimings } = usePrayerTimesStore.getState();
  const days = { yesterday: yesterdayTimings, today: todayTimings, tomorrow: tomorrowTimings };
  const count = focusCount(new Date(moment), days, { seconds: false }, false);
  return count === null || count.current ? null : count.named.id;
};

/**
 * Applies the place's method and Asr school, whatever the device saved.
 * The capture device keeps them after the shot. A change counts as a move,
 * so a load begun under the old settings is dropped at its next guard.
 */
const calculateAsPlace = (place: ScreenshotPlace) => {
  const { method, school } = SCREENSHOT_PLACES[place].calc;
  const held = useProviderSettingsStore.getState().getCurrentSettings();
  if (held?.method !== method || held.madhab !== school) {
    useLocationStore.setState((state) => ({ placeRevision: state.placeRevision + 1 }));
  }
  useProviderSettingsStore.setState((state) => ({
    allSettings: {
      ...state.allSettings,
      [state.currentProviderId]: {
        ...state.allSettings[state.currentProviderId],
        method,
        madhab: school,
      },
    },
  }));
};

/** Whether the stored day is the one loaded here for this place and date. */
const holdsDayOf = (place: ScreenshotPlace, moment: number) => {
  const day = usePrayerTimesStore.getState().todayTimings;
  const { timezone } = SCREENSHOT_PLACES[place];
  return (
    loadedFor === place &&
    day?.timezone === timezone &&
    day.date === Number(formatInTimeZone(moment, timezone, "yyyyMMdd"))
  );
};

const isAlarmShot = (link: ScreenshotDeepLink) => ALARM_SCREENSHOT_SCREENS.has(link.screen);

/** A ringing alarm's status bar: its own time, a minute after it rang. */
const ringingClock = (seed: ReliableAlarmsSeed) =>
  wallClock(seed.ringsAt + RANG_FOR_MS, seed.timezone);

/** A preset shot's status bar: an alarm's own time, else the pinned moment's. */
const presetClock = (link: ScreenshotDeepLink, payload: unknown) =>
  isAlarmShot(link) ? ringingClock(payload as ReliableAlarmsSeed) : wallClock(SCREENSHOT_NOW_MS);

/** Opens the shot's screen, then marks it ready once it has settled. */
const open = (link: ScreenshotDeepLink, payload: unknown, clock: string) => {
  pinScreenshotDraw(link.screen, payload);
  console.log(`[screenshot] navigating to ${SCREEN_TO_PATH[link.screen]}`);
  if (isAlarmShot(link)) {
    // The alarm route opens only for a ringing alarm, so one is left ringing first.
    const alarmId = seedRingingAlarm(payload as ReliableAlarmsSeed, Date.now());
    const task = link.screen === "alarm-challenge" ? SCREENSHOT_ALARM_TASK.OPEN : undefined;
    expoRouter.replace({
      pathname: SCREEN_TO_PATH[link.screen],
      params: { alarmId, alarmType: ScheduledAlarmType.FAJR, task },
    } as never);
  } else {
    clearRingingAlarm();
    // A calendar preset may open another month, with one of its days picked.
    const params =
      link.screen === "hijri-calendar"
        ? hijriCalendarParams(payload as HijriCalendarSeed)
        : undefined;
    const path = SCREEN_TO_PATH[link.screen];
    expoRouter.replace((params ? { pathname: path, params } : path) as never);
  }

  // Re-arm the readiness marker only after the target screen has had time to
  // mount. The marker is keyed by screen+locale so the Maestro flow waits for
  // *this* capture specifically, even across an in-place navigation.
  settleTimer = setTimeout(() => {
    // A load begun before the shot may have stored since the first check.
    const wrongCalc = loadedFor === undefined ? undefined : calcMismatch(loadedFor);
    if (wrongCalc !== undefined) {
      failLink(link, wrongCalc);
      return;
    }
    useScreenshotStore.getState().setShot({
      screen: link.screen,
      locale: link.locale,
      seed: link.seed,
      payload: payload as Record<string, unknown>,
      token: link.shot,
      id: link.id,
      steps: link.steps,
      clock,
    });
  }, SETTLE_MS);
};

// The stores a shot writes that load their saved state from disk after launch.
const DISK_STORES = [
  useAppStore,
  useQuranStore,
  usePreferencesStore,
  usePrayerTimesStore,
  useProviderSettingsStore,
];

/**
 * Resolves once every store a shot writes has loaded its saved state. Rejects,
 * naming the stores, if any is still loading after the wait: one that loaded
 * after the shot opened would overwrite what the shot set.
 */
const savedSettingsLoaded = (): Promise<void> => {
  const pending = new Set(DISK_STORES.filter((store) => !store.persist.hasHydrated()));
  if (pending.size === 0) return Promise.resolve();
  console.log(`[screenshot] waiting for saved settings`);
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => {
      const names = [...pending].map((store) => store.persist.getOptions().name).join(", ");
      reject(
        new Error(`saved settings still loading after ${SAVED_SETTINGS_WAIT_MS} ms: ${names}`)
      );
    }, SAVED_SETTINGS_WAIT_MS);
    for (const store of pending) {
      const stop = store.persist.onFinishHydration(() => {
        stop();
        pending.delete(store);
        if (pending.size > 0) return;
        clearTimeout(late);
        resolve();
      });
    }
  });
};

/**
 * Fails a link's shot where the capture tool reads it. The capture takes a
 * still as soon as a shot is ready, so a shot that cannot be trusted is
 * never opened.
 */
const failShot = (url: string | null | undefined, error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const link = url ? parseScreenshotDeepLink(url) : null;
  if (link === null) {
    console.error(`[screenshot] ${message}`);
    return;
  }
  failLink(link, message);
};

/** Fails a parsed link's shot where the capture tool reads it. */
const failLink = (link: ScreenshotDeepLink, message: string) => {
  console.error(`[screenshot] ${message}`);
  if (link.shot === undefined) return;
  announceScreenshotReady({
    token: link.shot,
    screen: link.screen,
    locale: link.locale,
    stage: SCREENSHOT_STAGE.STEPS_FAILED,
    error: message,
  });
};

/**
 * Names how the stored times' method or school differs from the place's, as
 * the API reported what it applied: it can apply other settings than asked.
 */
const calcMismatch = (place: ScreenshotPlace): string | undefined => {
  const applied = useProviderSettingsStore.getState().inEffect;
  const { method, school } = SCREENSHOT_PLACES[place].calc;
  if (applied?.method === method && applied.madhab === school) return undefined;
  const got = `method ${applied?.method}, school ${applied?.madhab}`;
  return `${place}: times fetched under ${got}, not method ${method}, school ${school}`;
};

/** Opens a link's shot once the saved settings have loaded, else fails it. */
const applyWhenLoaded = (url: string | null | undefined) =>
  savedSettingsLoaded().then(
    () => handleUrl(url),
    (error: unknown) => failShot(url, error)
  );

export function installScreenshotRouter(): (() => void) | undefined {
  console.log(
    `[screenshot] installScreenshotRouter called, IS_SCREENSHOT_MODE=${IS_SCREENSHOT_MODE}`
  );
  if (!IS_SCREENSHOT_MODE) return undefined;
  // A development build's log toasts would sit over the capture.
  LogBox.ignoreAllLogs();
  // iOS capture tools pass the shot as a launch argument, which shows no
  // prompt; a deep link still works on both platforms.
  const launched = launchShotUrl();
  // The saved settings load after the root mounts and would overwrite what
  // the shot sets, so each link waits for them.
  (launched ? Promise.resolve(launched) : Linking.getInitialURL())
    .then(applyWhenLoaded)
    .catch((e) => console.error(`[screenshot] initial URL failed:`, e));
  const sub = Linking.addEventListener("url", ({ url }) => {
    applyWhenLoaded(url).catch((e) => console.error(`[screenshot] URL failed:`, e));
  });
  return () => sub.remove();
}
