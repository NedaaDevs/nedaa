import { Component, createRef } from "react";
import { AccessibilityInfo, Platform, View, type ViewInstance } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import { PrayerDetailSheet } from "@/components/prayer-detail/PrayerDetailSheet";
import { OTHER_TIMING, PRAYER_ID, type PrayerId } from "@/constants/Prayer";
import { AppLocale, PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useNotificationStore } from "@/stores/notification";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { BOTTOM_SHEET_PART } from "@/test-helpers/bottomSheetMock";
import { renderWithTheme } from "@/test-helpers/theme";
import type { DayPrayerTimes } from "@/types/prayerTimes";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);

let mockAlarmSupported = true;
jest.mock("@/hooks/useAlarmSupported", () => ({ useAlarmSupported: () => mockAlarmSupported }));

const HEADER = "header";
// The open sheet hides its siblings from a reader, so queries look past that.
const hidden = { includeHiddenElements: true };

type Node = ReturnType<typeof screen.toJSON>;
/** Every visible string and spoken label or hint on screen. */
const wordsIn = (node: Node | string, out: string[] = []): string[] => {
  if (!node) return out;
  if (typeof node === "string") return [...out, node];
  if (Array.isArray(node)) return node.reduce((acc: string[], each) => wordsIn(each, acc), out);
  const { accessibilityLabel, accessibilityHint } = node.props;
  for (const said of [accessibilityLabel, accessibilityHint]) if (said) out.push(String(said));
  return (node.children ?? []).reduce((acc: string[], each) => wordsIn(each, acc), out);
};
// i18next shows a missing string as its own key.
const RAW_KEY = /\b(prayerDetail|a11y\.prayerDetail)\./;

/** A stored day in UTC; 25 September 2026 is a Friday. */
const day = (date: string): DayPrayerTimes => ({
  date: Number(date.replaceAll("-", "")),
  timezone: "UTC",
  timings: {
    [PRAYER_ID.FAJR]: `${date}T04:30:00.000Z`,
    [PRAYER_ID.DHUHR]: `${date}T12:00:00.000Z`,
    [PRAYER_ID.ASR]: `${date}T15:20:00.000Z`,
    [PRAYER_ID.MAGHRIB]: `${date}T18:05:00.000Z`,
    [PRAYER_ID.ISHA]: `${date}T19:25:00.000Z`,
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: `${date}T05:50:00.000Z`,
    [OTHER_TIMING.SUNSET]: `${date}T18:05:00.000Z`,
  } as DayPrayerTimes["otherTimings"],
});

const opener = createRef<ViewInstance>();

const renderOn = (date: string, prayerId?: PrayerId, onClose = jest.fn()) => {
  jest.useFakeTimers({ now: new Date(`${date}T10:00:00.000Z`) });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: day(date),
    tomorrowTimings: null,
  });
  return renderWithTheme(
    <>
      <View ref={opener} accessible accessibilityRole="button" />
      <PrayerDetailSheet prayerId={prayerId} onClose={onClose} finalFocusRef={opener} />
    </>
  );
};

const focusEvent = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");

describe("PrayerDetailSheet", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
    mockAlarmSupported = true;
    focusEvent.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("stays closed with no prayer chosen", async () => {
    await renderOn("2026-09-23");

    expect(screen.queryByTestId(BOTTOM_SHEET_PART.CONTENT, hidden)).toBeNull();
  });

  it("opens on the chosen prayer, headed by its name", async () => {
    await renderOn("2026-09-23", PRAYER_ID.ASR);

    expect(screen.getByRole(HEADER, { name: i18n.t("prayerTimes.asr") })).toBeOnTheScreen();
  });

  it("names Dhuhr as Jumuah on a Friday", async () => {
    await renderOn("2026-09-25", PRAYER_ID.DHUHR);

    expect(screen.getByRole(HEADER, { name: i18n.t("prayerTimes.jumuah") })).toBeOnTheScreen();
  });

  it("offers the reliable alarm for Fajr", async () => {
    await renderOn("2026-09-23", PRAYER_ID.FAJR);

    const alarms = { name: i18n.t("prayerDetail.sections.alarms"), ...hidden };
    expect(screen.getByRole(HEADER, alarms)).toBeOnTheScreen();
  });

  // This prayer's own settings first; the setting shared by all prayers last.
  it("sets the section for all prayers after the prayer's own", async () => {
    const platform = Platform.OS;
    Platform.OS = PlatformType.ANDROID;
    try {
      await renderOn("2026-09-23", PRAYER_ID.FAJR);
      const titles = screen
        .getAllByRole(HEADER, hidden)
        .map((header) => String(header.props.children));
      const at = (key: string) => titles.indexOf(i18n.t(key));

      expect(at("prayerDetail.sections.allPrayers")).toBeGreaterThan(
        at("prayerDetail.sections.calculation")
      );
      expect(at("prayerDetail.sections.calculation")).toBeGreaterThan(
        at("prayerDetail.sections.alarms")
      );
    } finally {
      Platform.OS = platform;
    }
  });

  it("offers no reliable alarm for Asr", async () => {
    await renderOn("2026-09-23", PRAYER_ID.ASR);

    const alarms = { name: i18n.t("prayerDetail.sections.alarms"), ...hidden };
    expect(screen.queryByRole(HEADER, alarms)).toBeNull();
  });

  it("offers no alarm on a device that cannot schedule one", async () => {
    mockAlarmSupported = false;
    await renderOn("2026-09-25", PRAYER_ID.FAJR);

    expect(
      screen.queryByRole(HEADER, { name: i18n.t("prayerDetail.sections.alarms"), ...hidden })
    ).toBeNull();
    expect(screen.queryByText(i18n.t("alarm.settings.fajrAlarm"), hidden)).toBeNull();
  });

  it.each(Object.values(AppLocale))("shows no raw string key in %s", async (locale) => {
    const settings = useNotificationStore.getState().settings;
    useNotificationStore.setState({
      settings: {
        ...settings,
        overrides: { fajr: { iqama: { enabled: true }, preAthan: { enabled: true } } },
      },
    });
    await act(() => i18n.changeLanguage(locale));
    useAppStore.setState({ locale });

    await renderOn("2026-09-25", PRAYER_ID.FAJR);

    expect(wordsIn(screen.toJSON()).filter((word) => RAW_KEY.test(word))).toEqual([]);
    await act(() => i18n.changeLanguage(AppLocale.EN));
    await act(() => useNotificationStore.setState({ settings }));
  });

  it("reports a close from the sheet itself", async () => {
    const onClose = jest.fn();
    await renderOn("2026-09-23", PRAYER_ID.ASR, onClose);

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.press(screen.getByRole("button", { name: i18n.t("a11y.dismiss") }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes from its own close button", async () => {
    const onClose = jest.fn();
    await renderOn("2026-09-23", PRAYER_ID.ASR, onClose);

    const button = screen.getByRole("button", { name: i18n.t("common.close") });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.press(button);

    expect(onClose).toHaveBeenCalled();
  });

  // It sits at the top end beside the hero, not on a row of its own.
  it("floats its close button at the top end, out of the flow", async () => {
    await renderOn("2026-09-23", PRAYER_ID.ASR);

    const button = screen.getByRole("button", { name: i18n.t("common.close") });
    expect(button).toHaveStyle({ position: "absolute", top: 0 });
  });

  it("keeps the prayer named when its times cannot be shown", async () => {
    await renderOn("2026-09-23", PRAYER_ID.ASR);
    await act(() => usePrayerTimesStore.setState({ todayTimings: null, isLoading: false }));

    expect(screen.getByRole(HEADER, { name: i18n.t("prayerTimes.asr") })).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("prayerDetail.states.unavailable.title"))).toBeOnTheScreen();
  });

  it("moves reader focus to the prayer's name when its times cannot be shown", async () => {
    usePrayerTimesStore.setState({ todayTimings: null, isLoading: false, hasError: false });
    await renderWithTheme(<PrayerDetailSheet prayerId={PRAYER_ID.ASR} onClose={jest.fn()} />);

    const [node, event] = focusEvent.mock.lastCall ?? [];
    expect(event).toBe("focus");
    expect(node instanceof Component && node.props.accessibilityRole).toBe(HEADER);
  });

  it("clears the error and reloads the times on a retry", async () => {
    const clearError = jest.fn();
    const loadPrayerTimes = jest.fn(() => Promise.resolve(true));
    await renderOn("2026-09-23", PRAYER_ID.ASR);
    await act(() =>
      usePrayerTimesStore.setState({
        todayTimings: null,
        isLoading: false,
        hasError: true,
        clearError,
        loadPrayerTimes,
      })
    );

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.press(screen.getByRole("button", { name: i18n.t("common.retry") }));

    expect(clearError).toHaveBeenCalled();
    expect(loadPrayerTimes).toHaveBeenCalledWith(true);
  });

  it("hands reader focus back to the opener once closed", async () => {
    await renderOn("2026-09-23", PRAYER_ID.ASR);

    await screen.rerender(
      <>
        <View ref={opener} accessible accessibilityRole="button" />
        <PrayerDetailSheet onClose={jest.fn()} finalFocusRef={opener} />
      </>
    );

    expect(focusEvent.mock.lastCall?.[0]).toBe(opener.current);
  });
});
