import { act, screen } from "@testing-library/react-native";

import { PRAYER_COUNT_SIZE, PrayerCount } from "@/components/today/PrayerCount";
import { COUNT_AXIS } from "@/constants/Countdown";
import { PRAYER_ID } from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { renderWithTheme } from "@/test-helpers/theme";
import type { FocusCount } from "@/utils/focusCount";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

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
