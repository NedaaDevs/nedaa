import { act, screen } from "@testing-library/react-native";

import { PRAYER_COUNT_SIZE, PrayerCount } from "@/components/today/PrayerCount";
import { COUNT_AXIS, type CountAxis } from "@/constants/Countdown";
import { RAMADAN_MONTH } from "@/constants/Hijri";
import { PRAYER_ID } from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { gregorianOf } from "@/test-helpers/hijriCalendarModel";
import { renderWithTheme } from "@/test-helpers/theme";
import type { FocusCount } from "@/utils/focusCount";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));

const ASR = { id: PRAYER_ID.ASR, time: new Date("2026-12-08T11:47:00Z"), timezone: "UTC" };
const COUNT: FocusCount = {
  axis: COUNT_AXIS.UNTIL,
  named: ASR,
  current: false,
  counted: ASR,
  seconds: 600,
  precise: false,
};

const HIDDEN = { includeHiddenElements: true };

const renderIn = async (locale: AppLocale) => {
  await act(() => i18n.changeLanguage(locale));
  useAppStore.setState({ locale });
  const name = i18n.t("prayerTimes.asr");
  await renderWithTheme(
    <PrayerCount count={COUNT} countedName={name} size={PRAYER_COUNT_SIZE.HERO} openKey={0} />
  );
  return name;
};

describe("PrayerCount's caption for the prayer named above it", () => {
  afterAll(() => i18n.changeLanguage(AppLocale.EN));

  it.each([AppLocale.EN, AppLocale.AR])("says only the athan in %s", async (locale) => {
    await renderIn(locale);

    expect(screen.getAllByText(i18n.t("today.focus.untilAthan"), HIDDEN).length).toBeGreaterThan(0);
  });

  // Until Crowdin has the short caption, its own words beat English.
  it.each([AppLocale.MS, AppLocale.UR])("names the prayer in %s's own words", async (locale) => {
    const name = await renderIn(locale);

    const caption = i18n.t("today.focus.until", { prayer: name });
    expect(screen.getAllByText(caption, HIDDEN).length).toBeGreaterThan(0);
    expect(
      screen.queryAllByText(i18n.t("today.focus.untilAthan", { lng: AppLocale.EN }), HIDDEN)
    ).toEqual([]);
  });
});

describe("PrayerCount's caption in Ramadan", () => {
  const SHABAN = RAMADAN_MONTH - 1;
  const HOURS_MS = 60 * 60 * 1000;
  // Six hours after the model's local noon: the evening of that day.
  const eveningOf = (month: number, day: number) =>
    new Date(gregorianOf(1448, month, day).getTime() + 6 * HOURS_MS);

  const countOf = (id: FocusCount["counted"]["id"], time: Date, axis: CountAxis): FocusCount => {
    const prayer = { id, time, timezone: "UTC" };
    return { axis, named: prayer, current: false, counted: prayer, seconds: 600, precise: false };
  };

  const captionFor = async (count: FocusCount, offset = 0) => {
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: offset });
    await renderWithTheme(
      <PrayerCount count={count} countedName="" size={PRAYER_COUNT_SIZE.HERO} openKey={0} />
    );
  };

  const shows = (key: string) =>
    expect(screen.getAllByText(i18n.t(key), HIDDEN).length).toBeGreaterThan(0);

  it("counts Maghrib down to iftar", async () => {
    await captionFor(countOf(PRAYER_ID.MAGHRIB, eveningOf(RAMADAN_MONTH, 14), COUNT_AXIS.UNTIL));

    shows("today.focus.untilIftar");
  });

  it("keeps the athan outside Ramadan", async () => {
    await captionFor(countOf(PRAYER_ID.MAGHRIB, eveningOf(SHABAN, 14), COUNT_AXIS.UNTIL));

    shows("today.focus.untilAthan");
  });

  it("keeps the athan for every other prayer and after Maghrib comes in", async () => {
    const evening = eveningOf(RAMADAN_MONTH, 14);
    await captionFor(countOf(PRAYER_ID.ISHA, evening, COUNT_AXIS.UNTIL));
    shows("today.focus.untilAthan");

    await captionFor(countOf(PRAYER_ID.MAGHRIB, evening, COUNT_AXIS.SINCE));
    shows("today.focus.sinceAthan");
  });

  // A +1 correction makes the model's last day of Sha'ban the first fast.
  it("follows the saved Hijri correction", async () => {
    const lastOfShaban = new Date(eveningOf(RAMADAN_MONTH, 1).getTime() - 24 * HOURS_MS);
    await captionFor(countOf(PRAYER_ID.MAGHRIB, lastOfShaban, COUNT_AXIS.UNTIL), 1);

    shows("today.focus.untilIftar");
  });
});
