import * as Linking from "expo-linking";
import { LogBox } from "react-native";
import { router as expoRouter } from "expo-router";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { getPreset } from "@/screenshot-mode/presets";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { launchShotUrl } from "@/screenshot-mode/launchShotUrl";
import { parseScreenshotDeepLink } from "@/screenshot-mode/parseScreenshotDeepLink";
import {
  clearRingingAlarm,
  ringingAtFajr,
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
import { pinScreenshotDhikr } from "@/screenshot-mode/screenshotDhikrRng";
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
import { useQuranStore } from "@/stores/quran";
import {
  ALARM_SCREENSHOT_SCREENS,
  SCREENSHOT_ALARM_TASK,
  type ScreenshotPlace,
} from "@/constants/Screenshot";
import { TODAY_STYLE } from "@/constants/Today";
import { AppMode } from "@/enums/app";
import { ScheduledAlarmType } from "@/enums/alarm";

// How long to let the target screen mount and settle before re-arming the
// readiness marker. Keeps a single long-lived app session from letting the
// capture fire against the previous screen during an in-place navigation.
const SETTLE_MS = 900;

// The pending settle; a shot opened again replaces it, so only the last counts.
let settleTimer: ReturnType<typeof setTimeout> | undefined;
// Counts shots opened; a scenario's load that finds a later shot drops its own.
let opened = 0;
// The city whose day this router last loaded; times can't name their city.
let loadedFor: ScreenshotPlace | undefined;
// The alarm rang this long before the shot's clock.
const RANG_FOR_MS = 60_000;

/** The moment as HH:mm on the shot city's wall clock. */
const wallClock = (ms: number) =>
  formatInTimeZone(ms, useLocationStore.getState().locationDetails.timezone, "HH:mm");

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
    open(link, payload);
    return;
  }
  // The day is fetched; then a scenario's alarm can ring at its Fajr.
  // A failed fetch may leave another city's stored day: no shot is opened then.
  loadedFor = undefined;
  void usePrayerTimesStore
    .getState()
    .loadPrayerTimesAtCurrentPlace()
    .catch((error: unknown) => {
      console.error(`[screenshot] the shot's times failed:`, error);
      return false;
    })
    .then((loaded) => {
      if (shot !== opened) return;
      const day = usePrayerTimesStore.getState().todayTimings;
      if (!loaded || day === null) {
        console.error(`[screenshot] no prayer times for ${place}; the shot is not opened`);
        return;
      }
      loadedFor = place;
      if (scenario === undefined) {
        open(link, payload);
        return;
      }
      if (isAlarmShot(link)) {
        const seed = ringingAtFajr(payload as ReliableAlarmsSeed, day);
        pinScreenshotMoment(seed.ringsAt + RANG_FOR_MS);
        open(link, seed, wallClock(seed.ringsAt + RANG_FOR_MS));
        return;
      }
      open(link, payload, wallClock(moment));
    });
}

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

/** Opens the shot's screen, then marks it ready once it has settled. */
const open = (link: ScreenshotDeepLink, payload: unknown, clock?: string) => {
  pinScreenshotDhikr(link.screen, payload);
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
  (launched ? Promise.resolve(launched) : Linking.getInitialURL())
    .then(handleUrl)
    .catch((e) => console.error(`[screenshot] initial URL failed:`, e));
  const sub = Linking.addEventListener("url", ({ url }) => handleUrl(url));
  return () => sub.remove();
}
