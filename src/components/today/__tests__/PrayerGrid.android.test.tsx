import { screen, within } from "@testing-library/react-native";

import { PrayerGrid } from "@/components/today/PrayerGrid";
import { TEXT_END_ROOM } from "@/components/ui/text";
import { PRAYER_ID } from "@/constants/Prayer";
import { PANE_WIDTH } from "@/constants/Panes";
import { PanePairedContext } from "@/contexts/PaneWidthContext";
import { AppLocale, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { DEVICE_CLASS, type DeviceClass } from "@/hooks/useDeviceClass";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { UTC_DAY } from "@/test-helpers/prayerDay";
import { pairLineOf, ROW_WIDTH, rowLineOf } from "@/test-helpers/prayerRow";
import { renderWithTheme } from "@/test-helpers/theme";
import { formatPrayerTime } from "@/utils/date";

/** Widths two cards share: a common narrow phone, the narrowest pane. */
const PAIR_WIDTH = { PHONE: 360, PANE: PANE_WIDTH.MIN } as const;

// Text reads the platform once, at load; this file runs as Android.
jest.mock("react-native", () => {
  const native = jest.requireActual("react-native");
  const { PlatformType } = jest.requireActual("@/enums/app");
  native.Platform.OS = PlatformType.ANDROID;
  return native;
});
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useDeviceClass", () => {
  const actual = jest.requireActual("@/hooks/useDeviceClass");
  return { ...actual, useDeviceClass: () => mockDevice ?? actual.DEVICE_CLASS.EXPANDED };
});

let mockDevice: DeviceClass | undefined;

const DHUHR = UTC_DAY.timings[PRAYER_ID.DHUHR];

/** Dhuhr's card on Today, with its figure and period. */
const renderDhuhr = async (paired = false) => {
  jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: UTC_DAY,
    tomorrowTimings: null,
  });
  await renderWithTheme(
    <PanePairedContext value={paired}>
      <PrayerGrid onSelect={jest.fn()} />
    </PanePairedContext>
  );
  const time = formatPrayerTime(DHUHR, "UTC", { locale: AppLocale.EN, use24HourTime: false });
  const card = screen.getByRole("button", {
    name: i18n.t("a11y.today.prayerCard", {
      prayer: i18n.t(`prayerTimes.${PRAYER_ID.DHUHR}`),
      time,
    }),
  });
  const [figure, period] = time.split(" ");
  return {
    card,
    figure: within(card).getByText(figure),
    period: within(card).getByText(period),
  };
};

describe("PrayerGrid on Android", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
    usePreferencesStore.setState({
      use24HourTime: false,
      useWesternNumerals: true,
      textSize: TextSize.DEFAULT,
    });
  });
  afterEach(() => {
    mockDevice = undefined;
    jest.useRealTimers();
  });

  it("keeps the end room on the period alone", async () => {
    const { figure, period } = await renderDhuhr();

    expect(figure).not.toHaveStyle({ paddingEnd: TEXT_END_ROOM });
    expect(period).toHaveStyle({ paddingEnd: TEXT_END_ROOM });
  });

  it("keeps the widest time and its period on one line in the widest column", async () => {
    const { card, figure, period } = await renderDhuhr();
    const { line, room } = rowLineOf(card, figure, period, ROW_WIDTH.WIDEST);

    expect(line).toBeLessThanOrEqual(room);
  });

  // At the narrowest window the period's end room wraps it under the figure.
  it("fits the widest time, less its end room, at the narrowest window", async () => {
    const { card, figure, period } = await renderDhuhr();
    const { line, room } = rowLineOf(card, figure, period, ROW_WIDTH.NARROWEST);

    expect(line - TEXT_END_ROOM).toBeLessThanOrEqual(room);
  });

  it("keeps the widest time and its period on one line in a phone's two columns", async () => {
    mockDevice = DEVICE_CLASS.COMPACT;
    const { card, figure, period } = await renderDhuhr();
    const { line, room } = pairLineOf(card, figure, period, PAIR_WIDTH.PHONE);

    expect(line).toBeLessThanOrEqual(room);
  });

  it("keeps the widest time and its period on one line in the narrowest pane", async () => {
    const { card, figure, period } = await renderDhuhr(true);
    const { line, room } = pairLineOf(card, figure, period, PAIR_WIDTH.PANE);

    expect(line).toBeLessThanOrEqual(room);
  });
});
