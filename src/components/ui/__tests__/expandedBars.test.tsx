import type { ReactElement } from "react";
import { View } from "react-native";
import { screen } from "@testing-library/react-native";
import { House, Settings } from "lucide-react-native";
import { getTokenValue } from "tamagui";

import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { ScreenContent } from "@/components/ui/screen-content";
import { VStack } from "@/components/ui/vstack";
import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { TAB_BAR_ITEM_PART, TabBar, TabBarItem } from "@/components/ui/tab-bar-item";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { FRAME_MODE, ONBOARDING_PART } from "@/constants/Onboarding";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { AppDirection } from "@/enums/app";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { renderWithTheme } from "@/test-helpers/theme";
import { WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const ROOT = "root";
const noop = () => {};

/** How far in from each side of the screen each bar's capped part sits. */
const EDGE = {
  STICKY: getTokenValue("$group", "space"),
  TAB_BAR: getTokenValue("$3.5", "space"),
  NONE: 0,
} as const;

type Window = (typeof WINDOW_ROWS)[number];

const spanOf = async (ui: ReactElement, testID: string, window: Window, isRTL: boolean) => {
  await setWindow(window);
  await renderWithTheme(<View testID={ROOT}>{ui}</View>, { isRTL });
  const layout = await layOutHost(screen.getByTestId(ROOT), {
    width: window.width,
    direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  return layout.span(screen.getByTestId(testID));
};

const stickyBar = (
  <StickyActionBar
    state={STICKY_ACTION_STATE.READY}
    label="Apply"
    busyStatus="Applying"
    onPress={noop}
  />
);

const tabBar = (
  <TabBar selectedIndex={0} count={2}>
    <TabBarItem label="Home" icon={House} selected onPress={noop} />
    <TabBarItem label="Settings" icon={Settings} selected={false} onPress={noop} />
  </TabBar>
);

const onboardingFrame = (bar?: ReactElement) => (
  <OnboardingFrame
    bar={bar}
    mode={FRAME_MODE.CHROME}
    progress="1 of 6"
    fraction={0}
    canGoBack
    busy={false}
    showPrimary
    primaryLabel="Continue"
    onPrimary={noop}
    onBack={noop}
    onSkip={noop}>
    {null}
  </OnboardingFrame>
);

const BARS = [
  {
    bar: "tab bar",
    ui: tabBar,
    part: TAB_BAR_ITEM_PART.TRACK,
    cap: EXPANDED_WIDTH.TAB_BAR,
    edge: EDGE.TAB_BAR,
  },
  {
    bar: "onboarding top bar",
    ui: onboardingFrame(),
    part: ONBOARDING_PART.TOP_BAR,
    cap: EXPANDED_WIDTH.COLUMN,
    edge: EDGE.NONE,
  },
  {
    bar: "onboarding bottom bar",
    ui: onboardingFrame(),
    part: ONBOARDING_PART.BOTTOM_BAR,
    cap: EXPANDED_WIDTH.COLUMN,
    edge: EDGE.NONE,
  },
  {
    bar: "onboarding step's own bottom bar",
    ui: onboardingFrame(<View />),
    part: ONBOARDING_PART.BOTTOM_BAR,
    cap: EXPANDED_WIDTH.COLUMN,
    edge: EDGE.NONE,
  },
] as const;

const ROWS = BARS.flatMap((bar) =>
  WINDOW_ROWS.flatMap((window) => [false, true].map((isRTL) => ({ ...bar, window, isRTL })))
);

describe("bars on every window", () => {
  it.each(ROWS)(
    "$bar on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ ui, part, cap, edge, window, isRTL }) => {
      expect(await spanOf(ui, part, window, isRTL)).toEqual(cappedSpan(window, cap, edge));
    }
  );
});

// 600 is the column's outer width; the action sits inside its gutter, as a card does.
describe("sticky action on every window", () => {
  const CARD = "card";
  const screenWithBar = (
    <>
      <ScreenContent>
        <View testID={CARD} />
      </ScreenContent>
      {stickyBar}
    </>
  );

  it.each(WINDOW_ROWS.flatMap((window) => [false, true].map((isRTL) => ({ ...window, isRTL }))))(
    "$name $orientation ($width x $height), RTL $isRTL",
    async ({ isRTL, ...window }) => {
      const action = await spanOf(screenWithBar, STICKY_ACTION_PART.ACTION, window, isRTL);
      const expanded = resolveDeviceClass(window) === DEVICE_CLASS.EXPANDED;

      if (expanded) {
        expect(action).toEqual(await spanOf(screenWithBar, CARD, window, isRTL));
      } else {
        expect(action).toEqual(cappedSpan(window, EXPANDED_WIDTH.COLUMN, EDGE.STICKY));
      }
    }
  );
});

// A screen whose body spans the window keeps its action across the same width.
describe("full-width sticky action on every window", () => {
  const CARD = "card";
  const screenWithBar = (
    <>
      <VStack padding="$group">
        <View testID={CARD} />
      </VStack>
      <StickyActionBar
        fullWidth
        state={STICKY_ACTION_STATE.READY}
        label="Start"
        busyStatus="Starting"
        onPress={noop}
      />
    </>
  );

  it.each(WINDOW_ROWS.flatMap((window) => [false, true].map((isRTL) => ({ ...window, isRTL }))))(
    "$name $orientation ($width x $height), RTL $isRTL",
    async ({ isRTL, ...window }) => {
      const action = await spanOf(screenWithBar, STICKY_ACTION_PART.ACTION, window, isRTL);

      expect(action).toEqual(await spanOf(screenWithBar, CARD, window, isRTL));
    }
  );
});

it("keeps the sticky bar's surface full width under its capped action", async () => {
  const window = WINDOW_ROWS.find((row) => row.name === "tabletLarge")!;

  expect(await spanOf(stickyBar, STICKY_ACTION_PART.ROOT, window, false)).toEqual({
    left: 0,
    width: window.width,
  });
});
