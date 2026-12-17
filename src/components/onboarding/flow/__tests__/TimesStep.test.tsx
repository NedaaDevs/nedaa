import { act, fireEvent, screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";

import { walkFor } from "@/components/onboarding/column";
import { HijriAdjustmentEntry } from "@/components/hijri/HijriAdjustmentEntry";
import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import { NEW_SESSION, type OnboardingSession } from "@/components/onboarding/flow/types";
import { prayerCardId } from "@/components/today/PrayerGrid";
import { ONBOARDING_PATH, ONBOARDING_STEP } from "@/constants/Onboarding";
import { PRAYER_ID } from "@/constants/Prayer";
import { ASR_SCHOOL, MIDNIGHT_MODE, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { useNotificationStore } from "@/stores/notification";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { controlProblems } from "@/test-helpers/controls";
import { lastPrimary, stepProps } from "@/test-helpers/onboardingStepProps";
import { RIYADH_DAY, RIYADH_ZONE, riyadhAt } from "@/test-helpers/prayerDay";
import { later } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import type { SchedulingResult } from "@/types/notification";
import type { DayPrayerTimes } from "@/types/prayerTimes";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/utils/alarmScheduler", () => ({
  ...jest.requireActual("@/utils/alarmScheduler"),
  rescheduleAllAlarms: jest.fn(() => Promise.resolve()),
}));

const t = i18n.t.bind(i18n);
const ALADHAN = PRAYER_TIME_PROVIDERS.ALADHAN;
const MAKKAH = ALADHAN.methods.find(({ nameKey }) => nameKey === "makkah")!;
const MWL = ALADHAN.methods.find(({ nameKey }) => nameKey === "mwl")!;
const TimesStep = STEP_COMPONENT[ONBOARDING_STEP.TIMES];

/** The day the fetch brings after a change: Asr later. */
const REFETCHED: DayPrayerTimes = {
  ...RIYADH_DAY,
  timings: { ...RIYADH_DAY.timings, [PRAYER_ID.ASR]: riyadhAt("16:05") },
};
const load = jest.fn(async () => {
  usePrayerTimesStore.setState({ todayTimings: REFETCHED });
  return true;
});

const asrCard = () =>
  screen.getByTestId(prayerCardId(PRAYER_ID.ASR)).props.accessibilityLabel as string;
const row = (titleKey: string) =>
  screen.getByRole("button", { name: new RegExp(`^${t(titleKey)}`) });
const settings = () => useProviderSettingsStore.getState().allSettings[ALADHAN.id];
const render = async () => {
  const props = stepProps();
  await renderWithTheme(<TimesStep {...props} />);
  return props;
};
const press = async (role: "button" | "radio", name: string | RegExp) =>
  userEvent.press(screen.getByRole(role, { name }));
const chooseMwl = async () => {
  await userEvent.press(row("providers.aladhan.method.title"));
  await press("radio", t(`providers.aladhan.methods.${MWL.nameKey}`));
};

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(riyadhAt("14:00")) });
  await act(() => i18n.changeLanguage(AppLocale.EN));
  load.mockClear();
  useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
  usePreferencesStore.setState({ use24HourTime: false, useWesternNumerals: true });
  useLocationStore.setState({
    localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
    locationDetails: { ...useLocationStore.getState().locationDetails, timezone: RIYADH_ZONE },
  });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: RIYADH_DAY,
    tomorrowTimings: null,
    hasError: false,
    isLoading: false,
    loadPrayerTimes: load,
  });
  useNotificationStore.setState({
    scheduleAllNotifications: jest.fn(async (): Promise<SchedulingResult> => ({
      success: true,
      scheduledCount: 0,
    })),
  });
  useProviderSettingsStore.setState({
    currentProviderId: ALADHAN.id,
    allSettings: {
      [ALADHAN.id]: {
        method: MAKKAH.id,
        madhab: ASR_SCHOOL.SHAFI,
        midnightMode: MIDNIGHT_MODE.STANDARD,
      },
    },
    draft: null,
    isModified: false,
    pendingReapply: false,
    inEffect: null,
    applying: false,
    applyStep: null,
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("is a step of the walk under the switch", () => {
  expect(walkFor(ONBOARDING_PATH.FIRST_RUN).order).toContain(ONBOARDING_STEP.TIMES);
});

it("shows the chosen city's times, each read as one item", async () => {
  await render();

  expect(screen.getByText(t("onboarding.times.title", { city: "Riyadh" }))).toBeTruthy();
  expect(screen.getByText(t("onboarding.times.body"))).toBeTruthy();
  expect(asrCard()).toBe(
    t("a11y.today.prayerCardNext", { prayer: t("prayerTimes.asr"), time: "3:12 PM" })
  );
  // The cards only show: nothing opens from them.
  expect(screen.queryByRole("button", { name: asrCard() })).toBeNull();
  // No countdown: the card below the times has to fit the window.
  expect(screen.queryByText(t("today.focus.next"))).toBeNull();
});

it("titles the step without a city when none is known", async () => {
  useLocationStore.setState({ localizedLocation: { city: "", country: "" } });
  await render();

  expect(screen.getByText(t("onboarding.calculation.title"))).toBeTruthy();
});

it("offers another try when the times failed to load", async () => {
  usePrayerTimesStore.setState({ todayTimings: null, hasError: true });
  await render();

  await press("button", t("common.retry"));

  expect(load).toHaveBeenCalledWith(true);
});

it("saves a method on choosing it and shows the new times", async () => {
  const props = await render();
  const before = asrCard();

  await chooseMwl();

  await waitFor(() => expect(asrCard()).not.toBe(before));
  expect(settings()?.method).toBe(MWL.id);
  expect(useProviderSettingsStore.getState().isModified).toBe(false);
  expect(lastPrimary(props.setPrimary)).toBeNull();
});

it("saves the Asr calculation on choosing it and shows the new times", async () => {
  await render();
  const before = asrCard();

  await userEvent.press(row("settings.calculation.asr.title"));
  await press("radio", new RegExp(t("settings.calculation.asr.options.hanafi.name")));

  await waitFor(() => expect(asrCard()).not.toBe(before));
  expect(settings()?.madhab).toBe(ASR_SCHOOL.HANAFI);
});

it("fetches nothing when the choice stays", async () => {
  await render();

  await userEvent.press(row("providers.aladhan.method.title"));
  await press("radio", t(`providers.aladhan.methods.${MAKKAH.nameKey}`));

  expect(load).not.toHaveBeenCalled();
});

it("holds the rows, back and skip while a change applies", async () => {
  const fetch = later<boolean>();
  usePrayerTimesStore.setState({ loadPrayerTimes: jest.fn(() => fetch.promise) });
  const props = await render();

  await chooseMwl();

  await waitFor(() => expect(props.setBusy).toHaveBeenLastCalledWith(true));
  expect(row("providers.aladhan.method.title")).toBeDisabled();
  expect(row("settings.calculation.asr.title")).toBeDisabled();
  await act(async () => fetch.release(true));
  await waitFor(() => expect(props.setBusy).toHaveBeenLastCalledWith(false));
});

it("keeps the draft for a running apply when the step leaves", async () => {
  const fetch = later<boolean>();
  usePrayerTimesStore.setState({ loadPrayerTimes: jest.fn(() => fetch.promise) });
  const { unmount } = await renderWithTheme(<TimesStep {...stepProps()} />);
  await chooseMwl();
  await waitFor(() => expect(useProviderSettingsStore.getState().applying).toBe(true));

  await act(async () => unmount());
  expect(useProviderSettingsStore.getState().isModified).toBe(true);

  await act(async () => fetch.release(true));
  await waitFor(() => expect(useProviderSettingsStore.getState().applying).toBe(false));
  expect(settings()?.method).toBe(MWL.id);
  expect(useProviderSettingsStore.getState().isModified).toBe(false);
});

it("says once that the times are updating, and marks the row that opened the sheet", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const schedule = later<SchedulingResult>();
  useNotificationStore.setState({ scheduleAllNotifications: jest.fn(() => schedule.promise) });
  const fetch = later<boolean>();
  usePrayerTimesStore.setState({ loadPrayerTimes: jest.fn(() => fetch.promise) });
  await render();
  const updating = t("location.update.step.prayerTimes");
  announce.mockClear();

  await chooseMwl();

  await waitFor(() => expect(screen.getByText(updating)).toBeTruthy());
  expect(row("providers.aladhan.method.title").props.accessibilityState).toMatchObject({
    busy: true,
  });
  expect(row("settings.calculation.asr.title").props.accessibilityState?.busy).toBeFalsy();

  await act(async () => fetch.release(true));
  await waitFor(() =>
    expect(screen.getByText(t("location.update.step.notifications"))).toBeTruthy()
  );
  expect(announce.mock.calls).toEqual([[updating]]);

  await act(async () => schedule.release({ success: true, scheduledCount: 0 }));
  await waitFor(() =>
    expect(screen.queryByText(t("location.update.step.notifications"))).toBeNull()
  );
  expect(row("providers.aladhan.method.title").props.accessibilityState?.busy).toBeFalsy();
});

it("marks the Asr row busy when its own choice applies", async () => {
  const fetch = later<boolean>();
  usePrayerTimesStore.setState({ loadPrayerTimes: jest.fn(() => fetch.promise) });
  await render();

  await userEvent.press(row("settings.calculation.asr.title"));
  await press("radio", new RegExp(t("settings.calculation.asr.options.hanafi.name")));

  await waitFor(() =>
    expect(row("settings.calculation.asr.title").props.accessibilityState).toMatchObject({
      busy: true,
    })
  );
  expect(row("providers.aladhan.method.title").props.accessibilityState?.busy).toBeFalsy();
  await act(async () => fetch.release(true));
});

// Jest lays out no text, so what is pinned is that the line has no limit.
it("lets a long method name and the Asr name wrap, in Arabic", async () => {
  await act(() => i18n.changeLanguage(AppLocale.AR));
  useAppStore.setState({ locale: AppLocale.AR });
  const isna = ALADHAN.methods.find(({ nameKey }) => nameKey === "isna")!;
  useProviderSettingsStore.setState({
    allSettings: {
      [ALADHAN.id]: { ...settings()!, method: isna.id },
    },
  });
  await render();

  for (const name of [
    t(`providers.aladhan.methods.${isna.nameKey}`),
    t("settings.calculation.asr.options.shafi.name"),
  ]) {
    expect(screen.getByText(name).props.numberOfLines).toBeUndefined();
  }
});

it("offers the apply again after it fails", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  usePrayerTimesStore.setState({
    loadPrayerTimes: jest.fn(() => Promise.reject(new Error("offline"))),
  });
  const props = await render();

  await chooseMwl();

  await waitFor(() =>
    expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.calculation.apply"))
  );
  expect(screen.queryByText(t("location.update.step.prayerTimes"))).toBeNull();
  expect(row("providers.aladhan.method.title").props.accessibilityState?.busy).toBeFalsy();
  await act(() => usePrayerTimesStore.setState({ loadPrayerTimes: load }));
  await act(async () => lastPrimary(props.setPrimary)?.onPress());
  await waitFor(() => expect(props.onNext).toHaveBeenCalledTimes(1));
});

it("changes the clock the cards are written in", async () => {
  await render();

  await press("radio", t("settings.preferences.clock.spoken.24h"));

  expect(usePreferencesStore.getState().use24HourTime).toBe(true);
  expect(asrCard()).toContain("15:12");
});

it("changes the digits the cards are written in, in Arabic", async () => {
  await act(() => i18n.changeLanguage(AppLocale.AR));
  useAppStore.setState({ locale: AppLocale.AR });
  usePreferencesStore.setState({ useWesternNumerals: true });
  await render();
  // The card speaks its time in words, so the digits are read off its face.
  const face = () => within(screen.getByTestId(prayerCardId(PRAYER_ID.ASR)));
  expect(face().getByText("3:12")).toBeTruthy();

  await press("radio", t("settings.preferences.numerals.spoken.arabic"));

  expect(usePreferencesStore.getState().useWesternNumerals).toBe(false);
  expect(face().getByText("٣:١٢")).toBeTruthy();
});

it("offers no digit choice outside Arabic", async () => {
  await render();

  expect(
    screen.queryByRole("radio", { name: t("settings.preferences.numerals.spoken.arabic") })
  ).toBeNull();
});

it("moves the Hijri date from its row, under the line written for this step", async () => {
  // The real action reaches the widgets through an import jest cannot run.
  const save = jest.fn((days: number) => useAppStore.setState({ hijriDaysOffset: days }));
  useAppStore.setState({ setHijirOffset: save });
  await render();
  const before = row("settings.hijri.date.title").props.accessibilityLabel;

  await userEvent.press(row("settings.hijri.date.title"));

  expect(screen.getByText(t("onboarding.times.hijriHelp"))).toBeTruthy();
  expect(screen.queryByText(t("settings.hijri.date.moonHelp"))).toBeNull();
  await fireEvent(
    screen.getByRole("adjustable", { name: t("settings.hijri.date.adjustmentTitle") }),
    "accessibilityAction",
    { nativeEvent: { actionName: "increment" } }
  );
  expect(save).toHaveBeenCalledWith(1);
  // The open sheet hides the page from a reader.
  const moved = screen.getByRole("button", {
    name: new RegExp(`^${t("settings.hijri.date.title")}`),
    includeHiddenElements: true,
  });
  expect(moved.props.accessibilityLabel).not.toBe(before);
});

it("leaves the calendar's sheet its own help line", async () => {
  await renderWithTheme(<HijriAdjustmentEntry />);

  await press("button", t("settings.hijri.date.adjustmentTitle"));

  expect(screen.getByText(t("settings.hijri.date.moonHelp"))).toBeTruthy();
  expect(screen.queryByText(t("onboarding.times.hijriHelp"))).toBeNull();
});

it("gives every control a role, a name and a 44pt target, and each row a hint", async () => {
  await render();

  expect(controlProblems()).toEqual([]);
  for (const key of [
    "providers.aladhan.method.title",
    "settings.calculation.asr.title",
    "settings.hijri.date.title",
  ]) {
    expect(row(key).props.accessibilityHint).toBeTruthy();
  }
});

const offline = () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  usePrayerTimesStore.setState({
    loadPrayerTimes: jest.fn(() => Promise.reject(new Error("offline"))),
  });
};
const pendingLine = () => screen.queryByText(t("settings.calculation.today.pending"));

it("keeps a failed change marked and offered after the step is left and reopened", async () => {
  offline();
  const first = await renderWithTheme(<TimesStep {...stepProps()} />);
  await chooseMwl();
  await waitFor(() => expect(pendingLine()).toBeTruthy());
  await act(async () => first.unmount());

  const props = await render();

  expect(pendingLine()).toBeTruthy();
  expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.calculation.apply"));
  await act(async () => lastPrimary(props.setPrimary)?.onPress());
  expect(props.onNext).not.toHaveBeenCalled();

  await act(() => usePrayerTimesStore.setState({ loadPrayerTimes: load }));
  await act(async () => lastPrimary(props.setPrimary)?.onPress());

  await waitFor(() => expect(props.onNext).toHaveBeenCalledTimes(1));
  expect(pendingLine()).toBeNull();
});

it("keeps the pressed button, busy, while it applies again", async () => {
  offline();
  const props = await render();
  await chooseMwl();
  await waitFor(() => expect(pendingLine()).toBeTruthy());
  const fetch = later<boolean>();
  await act(() => usePrayerTimesStore.setState({ loadPrayerTimes: jest.fn(() => fetch.promise) }));

  await act(async () => lastPrimary(props.setPrimary)?.onPress());

  expect(lastPrimary(props.setPrimary)).toMatchObject({
    label: t("onboarding.calculation.apply"),
    busy: true,
  });
  expect(pendingLine()).toBeNull();
  await act(async () => fetch.release(true));
});

it("marks the changed row busy on a retry, whatever sheet was opened since", async () => {
  offline();
  const props = await render();
  await chooseMwl();
  await waitFor(() => expect(pendingLine()).toBeTruthy());
  await userEvent.press(row("settings.calculation.asr.title"));
  await press("button", t("common.close"));
  const fetch = later<boolean>();
  await act(() => usePrayerTimesStore.setState({ loadPrayerTimes: jest.fn(() => fetch.promise) }));

  await act(async () => lastPrimary(props.setPrimary)?.onPress());

  expect(row("providers.aladhan.method.title").props.accessibilityState).toMatchObject({
    busy: true,
  });
  expect(row("settings.calculation.asr.title").props.accessibilityState?.busy).toBeFalsy();
  await act(async () => fetch.release(true));
});

/** The step as the flow holds it on the upgrade path: the session outlives the step. */
const upgradeFlow = () => {
  const session = { ...NEW_SESSION };
  const setPrimary = jest.fn();
  const onNext = jest.fn();
  const Held = () => {
    const [held, setHeld] = useState(session);
    const setSession = (patch: Partial<OnboardingSession>) => {
      Object.assign(session, patch);
      setHeld({ ...session });
    };
    const path = ONBOARDING_PATH.UPGRADE;
    return <TimesStep {...stepProps({ path, session: held, setSession, setPrimary, onNext })} />;
  };
  return { setPrimary, onNext, open: () => renderWithTheme(<Held />) };
};

it("offers no apply on an upgrade whose reapply nobody asked for", async () => {
  useProviderSettingsStore.setState({ pendingReapply: true });
  const flow = upgradeFlow();

  await flow.open();

  expect(pendingLine()).toBeNull();
  expect(lastPrimary(flow.setPrimary)).toBeNull();
});

it("keeps an upgrader's failed change marked after the step is reopened", async () => {
  useProviderSettingsStore.setState({ pendingReapply: true });
  offline();
  const flow = upgradeFlow();
  const first = await flow.open();
  await chooseMwl();
  await waitFor(() => expect(pendingLine()).toBeTruthy());
  await act(async () => first.unmount());

  await flow.open();

  expect(pendingLine()).toBeTruthy();
  expect(lastPrimary(flow.setPrimary)?.label).toBe(t("onboarding.calculation.apply"));
});
