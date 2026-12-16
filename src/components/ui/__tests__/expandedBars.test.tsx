import type { ReactElement } from "react";
import { View } from "react-native";
import { screen } from "@testing-library/react-native";
import { useSharedValue } from "react-native-reanimated";
import { House, Settings } from "lucide-react-native";
import { getTokenValue } from "tamagui";

import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { ScreenContent } from "@/components/ui/screen-content";
import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { TAB_BAR_ITEM_PART, TabBar, TabBarDock, TabBarItem } from "@/components/ui/tab-bar-item";
import { UmrahStepBar } from "@/components/umrah/UmrahStepBar";
import { AUDIO_PLAYER_PART, AUDIO_PLAYER_STATE } from "@/constants/AudioPlayer";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { FRAME_MODE, ONBOARDING_PART } from "@/constants/Onboarding";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { TAB_BAR_SIDE_GAP } from "@/constants/TabBar";
import { AppDirection } from "@/enums/app";
import { EXPANDED_MIN_DP } from "@/hooks/useDeviceClass";
import { liveView } from "@/test-helpers/audioPlayerView";
import { renderWithTheme } from "@/test-helpers/theme";
import { WINDOWS, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("expo-router", () => ({ useIsFocused: () => true }));
const mockView = liveView(AUDIO_PLAYER_STATE.PLAYING);
jest.mock("@/hooks/useAudioPlayerView", () => ({ useAudioPlayerView: () => mockView }));

const ROOT = "root";
const noop = () => {};

/** How far in from each side of the screen each bar's capped part sits. */
const EDGE = {
  ACTION: getTokenValue("$group", "space"),
  TAB_BAR: getTokenValue(TAB_BAR_SIDE_GAP, "space"),
  NONE: 0,
} as const;

type Window = (typeof WINDOW_ROWS)[number];

const spanOf = async (
  ui: ReactElement,
  testID: string,
  window: Pick<Window, "width" | "height">,
  isRTL: boolean
) => {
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

const DIRECTED_WINDOWS = WINDOW_ROWS.flatMap((window) =>
  [false, true].map((isRTL) => ({ window, isRTL }))
);

const STEP_ACTION = "step-action";
const ACTION_BARS = [
  { bar: "sticky action", ui: stickyBar, part: STICKY_ACTION_PART.ACTION },
  {
    bar: "Umrah step bar",
    ui: (
      <UmrahStepBar>
        <View testID={STEP_ACTION} />
      </UmrahStepBar>
    ),
    part: STEP_ACTION,
  },
] as const;

/** Windows around the column's cap, tall ones expanded and short ones compact. */
const NEAR_CAP = [560, 561, 575, 591, 592, 596, 599].flatMap((width) =>
  [500, 800].flatMap((height) =>
    [false, true].map((isRTL) => ({
      window: { name: "near the cap", orientation: "upright", width, height },
      isRTL,
    }))
  )
);

describe("action bars on every window", () => {
  const CARD = "card";
  const ROWS = [...DIRECTED_WINDOWS, ...NEAR_CAP];

  it.each(ACTION_BARS.flatMap((bar) => ROWS.map((row) => ({ ...bar, ...row }))))(
    "$bar on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ ui, part, window, isRTL }) => {
      const screenWithBar = (
        <>
          <ScreenContent>
            <View testID={CARD} />
          </ScreenContent>
          {ui}
        </>
      );
      const action = await spanOf(screenWithBar, part, window, isRTL);

      // A narrower window keeps the action's own gutter.
      expect(action).toEqual(
        window.width >= EXPANDED_MIN_DP
          ? await spanOf(screenWithBar, CARD, window, isRTL)
          : { left: EDGE.ACTION, width: window.width - 2 * EDGE.ACTION }
      );
    }
  );
});

// The cap holds in compact windows wider than it, not only in expanded ones.
describe("bars in a window between a phone and an expanded one", () => {
  it.each([
    { name: "phone", tab: { left: 14, width: 347 }, action: { left: 16, width: 343 } },
    { name: "phoneLarge", tab: { left: 14, width: 402 }, action: { left: 16, width: 398 } },
    { name: "duoOuter", tab: { left: 23, width: 420 }, action: { left: 16, width: 434 } },
    { name: "duoInnerHalf", tab: { left: 28, width: 420 }, action: { left: 16, width: 443 } },
    { name: "phoneSmallDisplay", tab: { left: 33, width: 420 }, action: { left: 16, width: 453 } },
    { name: "compactMax", tab: { left: 70, width: 420 }, action: { left: 16, width: 527 } },
  ] as const)("draws the tab bar and an action on $name", async ({ name, tab, action }) => {
    const window = WINDOWS[name];

    expect(await spanOf(tabBar, TAB_BAR_ITEM_PART.TRACK, window, false)).toEqual(tab);
    expect(await spanOf(stickyBar, STICKY_ACTION_PART.ACTION, window, false)).toEqual(action);
  });
});

describe("mini player over the tab bar on every window", () => {
  const BESIDE_GAP = getTokenValue("$2", "space");

  const DockedBar = ({ folded, fade }: { folded: boolean; fade: boolean }) => {
    const progress = useSharedValue(folded ? 1 : 0);
    return (
      <>
        <TabBarDock progress={progress} fade={fade}>
          <AudioPlayer />
        </TabBarDock>
        <TabBar
          selectedIndex={0}
          count={1}
          fold={{
            progress,
            fade,
            button: { icon: House, label: "Show", hint: "", onPress: noop },
          }}>
          <TabBarItem label="Home" icon={House} selected onPress={noop} />
        </TabBar>
      </>
    );
  };

  it.each(DIRECTED_WINDOWS.flatMap((row) => [false, true].map((fade) => ({ ...row, fade }))))(
    "lines up with the open bar on $window.name $window.orientation, RTL $isRTL, fade $fade",
    async ({ window, isRTL, fade }) => {
      const ui = <DockedBar folded={false} fade={fade} />;

      expect(await spanOf(ui, AUDIO_PLAYER_PART.BAR, window, isRTL)).toEqual(
        cappedSpan(window, EXPANDED_WIDTH.TAB_BAR, EDGE.TAB_BAR)
      );
    }
  );

  it.each(DIRECTED_WINDOWS)(
    "ends with the bar, beside the button, on $window.name $window.orientation, RTL $isRTL",
    async ({ window, isRTL }) => {
      const ui = <DockedBar folded fade={false} />;
      const bar = cappedSpan(window, EXPANDED_WIDTH.TAB_BAR, EDGE.TAB_BAR);
      const taken = getTokenValue("$16", "size") + BESIDE_GAP;

      expect(await spanOf(ui, AUDIO_PLAYER_PART.BAR, window, isRTL)).toEqual({
        left: isRTL ? bar.left : bar.left + taken,
        width: bar.width - taken,
      });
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
