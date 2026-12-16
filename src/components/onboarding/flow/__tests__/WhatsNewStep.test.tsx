// The first page a person coming from 2.x sees: what changed and what stayed.
import { act, screen } from "@testing-library/react-native";

import { WhatsNewStep } from "@/components/onboarding/flow/steps/UpgradeWelcomeStep";
import { PRAYER_GRID_PART, prayerCardId } from "@/components/today/PrayerGrid";
import { ONBOARDING_PATH } from "@/constants/Onboarding";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { PRAYER_ID } from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { controlProblems } from "@/test-helpers/controls";
import { stepProps } from "@/test-helpers/onboardingStepProps";
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@/constants/Onboarding", () => ({
  ...jest.requireActual("@/constants/Onboarding"),
  FOUR_STEP_ONBOARDING: true,
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));

const t = i18n.t.bind(i18n);
const render = () =>
  renderWithTheme(<WhatsNewStep {...stepProps({ path: ONBOARDING_PATH.UPGRADE })} />);

beforeEach(async () => {
  await act(() => i18n.changeLanguage(AppLocale.EN));
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: null,
    tomorrowTimings: null,
  });
});
afterEach(() => jest.useRealTimers());

it("says where alerts are set, then the sky, then what stays, each as one item", async () => {
  await render();

  expect(screen.getByRole("header", { name: t("onboarding.upgrade.title") })).toBeOnTheScreen();
  const items = [
    ["alertsTitle", "alertsBody"],
    ["skyTitle", "skyBody"],
    ["keptTitle", "kept"],
  ].map(([title, body]) =>
    t("a11y.join", {
      first: t(`onboarding.upgrade.${title}`),
      second: t(`onboarding.upgrade.${body}`),
    })
  );
  const drawn = screen.getAllByLabelText(/.+/).map((node) => node.props.accessibilityLabel);
  expect(drawn.filter((label) => items.includes(label))).toEqual(items);
});

it("asks nothing and leaves the frame's Continue as the one way on", async () => {
  await render();

  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(controlProblems()).toEqual([]);
});

it("draws two of today's prayers to read, with no finger on them", async () => {
  jest.useFakeTimers({ now: new Date(riyadhAt("13:00")) });
  usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY });
  await render();

  expect(screen.getByLabelText(new RegExp(t("prayerTimes.dhuhr")))).toBeOnTheScreen();
  expect(screen.getByLabelText(new RegExp(t("prayerTimes.asr")))).toBeOnTheScreen();
  // Today's own cards, to read: none opens.
  expect(screen.getByTestId(prayerCardId(PRAYER_ID.DHUHR))).toBeOnTheScreen();
  expect(screen.getByTestId(prayerCardId(PRAYER_ID.ASR))).toBeOnTheScreen();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(
    screen.queryAllByTestId(PRAYER_GRID_PART.MARK, { includeHiddenElements: true })
  ).toHaveLength(0);
});

it("sets each row's body, straight on the sky, in the full text colour", async () => {
  await render();

  for (const body of ["alertsBody", "skyBody", "kept"]) {
    const text = screen.getByText(t(`onboarding.upgrade.${body}`), { includeHiddenElements: true });
    expect(text).toHaveStyle({ color: NEDAA_LIGHT.fg.hex });
  }
});

it("shows the day's first prayer alone, with none after it standing in", async () => {
  jest.useFakeTimers({ now: new Date(riyadhAt("03:00")) });
  usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY });
  await render();

  expect(screen.getByLabelText(new RegExp(t("prayerTimes.fajr")))).toBeOnTheScreen();
  expect(screen.queryByLabelText(new RegExp(t("prayerTimes.dhuhr")))).toBeNull();
});

it("draws no cards while no times are stored", async () => {
  await render();

  expect(screen.queryByLabelText(new RegExp(t("prayerTimes.asr")))).toBeNull();
});
