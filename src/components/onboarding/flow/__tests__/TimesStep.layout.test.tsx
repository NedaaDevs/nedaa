import { act, screen } from "@testing-library/react-native";
import { View } from "react-native";

import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import { FRAME_MODE, ONBOARDING_PART, ONBOARDING_STEP } from "@/constants/Onboarding";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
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
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () =>
    jest.requireActual("@/test-helpers/safeAreaInsets").DYNAMIC_ISLAND_INSETS,
}));
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));

const WINDOW = { width: 393, height: 852 };
const TimesStep = STEP_COMPONENT[ONBOARDING_STEP.TIMES];
const noop = () => {};

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(riyadhAt("14:00")) });
  usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY });
  await setWindow(WINDOW);
});

it.each([
  { locale: AppLocale.EN, direction: AppDirection.LTR },
  { locale: AppLocale.AR, direction: AppDirection.RTL },
])("$locale: the whole card stands above the foot bar", async ({ locale, direction }) => {
  await act(() => i18n.changeLanguage(locale));
  useAppStore.setState({ locale });
  await renderWithTheme(
    <View testID="root">
      <OnboardingFrame
        mode={FRAME_MODE.CHROME}
        progress="2 of 3"
        fraction={0.66}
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
    width: WINDOW.width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  const card = rows(
    screen.getByRole("button", { name: new RegExp(`^${i18n.t("settings.hijri.date.title")}`) })
  );
  const bar = rows(screen.getByTestId(ONBOARDING_PART.BOTTOM_BAR));
  const barTop = WINDOW.height - DYNAMIC_ISLAND_INSETS.bottom - bar.height;
  const body = screen.getByText(i18n.t("onboarding.times.body"));
  // Every text is laid out one line tall; the body takes a second at this width.
  const wrap = [body.props.style].flat(9).reduce((h, s) => s?.lineHeight ?? h, 0);

  expect(wrap).toBeGreaterThan(0);
  expect(card.top + card.height + wrap).toBeLessThanOrEqual(barTop);
});
