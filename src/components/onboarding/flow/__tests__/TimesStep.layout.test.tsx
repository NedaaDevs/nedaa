import { act, screen } from "@testing-library/react-native";
import { View } from "react-native";
import type { EdgeInsets } from "react-native-safe-area-context";
import type { HostElement } from "@/test-helpers/text";

import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import { FRAME_MODE, ONBOARDING_PART, ONBOARDING_STEP } from "@/constants/Onboarding";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { stepProps } from "@/test-helpers/onboardingStepProps";
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { DYNAMIC_ISLAND_INSETS } from "@/test-helpers/safeAreaInsets";
import { renderWithTheme } from "@/test-helpers/theme";
import { setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHostRows } from "@/test-helpers/yogaPlacement";

jest.mock("@/constants/Onboarding", () => ({
  ...jest.requireActual("@/constants/Onboarding"),
  FOUR_STEP_ONBOARDING: true,
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
const mockInsets: EdgeInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));

const IPHONE_393 = { width: 393, height: 852, insets: DYNAMIC_ISLAND_INSETS };
/** The iPhone 18 Pro the screen was pictured on. */
const IPHONE_402 = { width: 402, height: 874, insets: { ...DYNAMIC_ISLAND_INSETS, top: 62 } };
type Phone = typeof IPHONE_393;

const LOCALES = [
  { locale: AppLocale.EN, direction: AppDirection.LTR },
  { locale: AppLocale.AR, direction: AppDirection.RTL },
];
const CASES = [IPHONE_393, IPHONE_402].flatMap((phone) =>
  LOCALES.map((language) => ({ ...language, phone, width: phone.width }))
);

const TimesStep = STEP_COMPONENT[ONBOARDING_STEP.TIMES];
const noop = () => {};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(riyadhAt("14:00")) });
  usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY });
  useLocationStore.setState({ localizedLocation: { city: "Makkah", country: "Saudi Arabia" } });
});

/** The step in its frame, laid out as tall as the phone. */
const layOutStep = async ({ locale, direction }: (typeof LOCALES)[number], phone: Phone) => {
  Object.assign(mockInsets, phone.insets);
  await setWindow(phone);
  await act(() => i18n.changeLanguage(locale));
  useAppStore.setState({ locale });
  await renderWithTheme(
    <View testID="root" style={{ height: phone.height }}>
      <OnboardingFrame
        mode={FRAME_MODE.CHROME}
        progress="2 of 4"
        fraction={0.5}
        canGoBack
        busy={false}
        showPrimary
        primaryLabel={i18n.t("onboarding.continue")}
        onPrimary={noop}
        onBack={noop}
        onSkip={noop}>
        <TimesStep {...stepProps()} />
      </OnboardingFrame>
    </View>,
    { isRTL: direction === AppDirection.RTL }
  );
  const rows = await layOutHostRows(screen.getByTestId("root"), {
    width: phone.width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  const row = (titleKey: string) =>
    screen.getByRole("button", { name: new RegExp(`^${i18n.t(titleKey)}`) });
  const body = screen.getByText(i18n.t("onboarding.times.body"));
  return {
    rows,
    row,
    bottom: (view: HostElement) => rows(view).top + rows(view).height,
    barTop: rows(screen.getByTestId(ONBOARDING_PART.BOTTOM_BAR)).top,
    // Every text is laid out one line tall; the body can take a second.
    bodyLine: [body.props.style].flat(9).reduce((height, s) => s?.lineHeight ?? height, 0),
  };
};

// Read off the device pictures: where the card starts, and the body's line count.
it.each([
  { ...LOCALES[0], methodTop: 499, bodyLines: 2 },
  { ...LOCALES[1], methodTop: 477, bodyLines: 1 },
])("$locale: the layout matches the device", async ({ methodTop, bodyLines, ...language }) => {
  const { rows, row, bodyLine } = await layOutStep(language, IPHONE_402);
  const top = rows(row("providers.aladhan.method.title")).top + (bodyLines - 1) * bodyLine;

  expect(bodyLine).toBeGreaterThan(0);
  expect(Math.abs(top - methodTop)).toBeLessThanOrEqual(4);
});

it.each(CASES)(
  "$locale at $width: the calculation rows stand above the foot bar",
  async ({ phone, ...language }) => {
    const { row, bottom, barTop, bodyLine } = await layOutStep(language, phone);

    for (const key of ["providers.aladhan.method.title", "settings.calculation.asr.title"]) {
      expect(bottom(row(key)) + bodyLine).toBeLessThanOrEqual(barTop);
    }
  }
);

it.each(CASES)(
  "$locale at $width: the last row scrolls clear of the foot bar",
  async ({ phone, ...language }) => {
    const { rows, row, bottom, barTop } = await layOutStep(language, phone);
    const last = row("settings.hijri.date.title");
    let scroller = last;
    while (scroller.type !== "RCTScrollView") scroller = scroller.parent!;
    const [content] = scroller.children.filter((child) => typeof child !== "string");

    // The scrolling area ends where the bar starts, so nothing scrolls under it;
    // its content holds every row.
    expect(bottom(scroller.parent!)).toBeLessThanOrEqual(barTop);
    expect(bottom(last)).toBeLessThanOrEqual(rows(content).top + rows(content).height);
  }
);
