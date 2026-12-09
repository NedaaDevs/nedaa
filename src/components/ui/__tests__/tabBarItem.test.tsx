import type { ReactElement } from "react";
import { House } from "lucide-react-native";
import { Platform, StyleSheet } from "react-native";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { withSpring, type SharedValue } from "react-native-reanimated";
import { getTokenValue } from "tamagui";

import config from "../../../../tamagui.config";
import { materialTintId } from "@/components/ui/material";
import { TAB_BAR_ITEM_PART, TabBar, TabBarDock, TabBarItem } from "@/components/ui/tab-bar-item";
import { ELEVATION } from "@/constants/Elevation";
import { SPRING } from "@/constants/Motion";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { renderWithTheme } from "@/test-helpers/theme";
import { FOLD, PHONE, setWindow } from "@/test-helpers/window";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { Text } from "@/components/ui/text";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const BLUR_VIEW = "blur-view";
jest.mock("expo-blur", () => {
  const { createElement } = jest.requireActual("react");
  const { View: NativeView } = jest.requireActual("react-native");
  return {
    BlurView: (props: object) => createElement(NativeView, { testID: "blur-view", ...props }),
  };
});

let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));

const LIGHT = config.themes.light;
const LABEL = "Today";

const renderItem = (selected: boolean, onPress = jest.fn()) =>
  renderWithTheme(<TabBarItem label={LABEL} icon={House} selected={selected} onPress={onPress} />);

const tab = () => screen.getByRole("tab", { name: LABEL });

const styleOfId = (id: string) =>
  StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style);

const scaleOf = () =>
  (styleOfId(TAB_BAR_ITEM_PART.ICON).transform as { scale: number }[] | undefined)?.[0]?.scale;

beforeEach(() => {
  mockReduced = false;
  jest.mocked(withSpring).mockClear();
});

describe("TabBarItem", () => {
  it.each([true, false])("is a tab that reports selected: %s", async (selected) => {
    await renderItem(selected);

    expect(screen.getByRole("tab", { name: LABEL, selected })).toBeOnTheScreen();
  });

  it("fires on press", async () => {
    const onPress = jest.fn();
    await renderItem(false, onPress);

    await userEvent.setup().press(tab());

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  // The tab bar sits above the 44pt floor every other control holds.
  it("holds the tab touch floor", async () => {
    await renderItem(false);

    expect(tab()).toHaveStyle({ minHeight: config.tokens.size.targetTab.val });
  });

  // A tab fills the 64pt bar inside its 4pt inset.
  it("fills the bar's height inside its inset", async () => {
    await renderItem(false);

    expect(tab()).toHaveStyle({
      minHeight: getTokenValue("$16", "size") - 2 * getTokenValue("$1", "space"),
      borderTopLeftRadius: getTokenValue("$pill", "radius"),
    });
  });

  it.each([
    ["selected", true, LIGHT.accentText.val],
    ["idle", false, LIGHT.muted.val],
  ])("draws a %s label in its colour", async (_state, selected, colour) => {
    await renderItem(selected);

    expect(screen.getByText(LABEL)).toHaveStyle({ color: colour });
  });

  it("sets the label at 12", async () => {
    await renderItem(true);

    expect(screen.getByText(LABEL)).toHaveStyle({ fontSize: 12 });
  });

  describe("icon", () => {
    const select = async (rerender: (ui: ReactElement) => Promise<void>) =>
      rerender(<TabBarItem label={LABEL} icon={House} selected onPress={jest.fn()} />);

    it("rests at full size when the bar first draws", async () => {
      await renderItem(true);

      expect(scaleOf()).toBe(1);
      expect(withSpring).not.toHaveBeenCalled();
    });

    it("pops from .92 on the snap spring when its tab is chosen", async () => {
      const { rerender } = await renderItem(false);

      await select(rerender);

      expect(withSpring).toHaveBeenCalledWith(1, SPRING.SNAP);
      expect(scaleOf()).toBe(1);
    });

    it("does not scale under reduced motion", async () => {
      mockReduced = true;
      const { rerender } = await renderItem(false);

      await select(rerender);

      expect(withSpring).not.toHaveBeenCalled();
      expect(scaleOf()).toBe(1);
    });
  });
});

const TABS = ["Today", "Quran", "Athkar", "More"] as const;
const TRACK_LABEL = "Tabs";
const PAD = 4;
const TRACK_WIDTH = 362;
/** 4 tabs in a 362 track: (362 - 2 x 4 pad) / 4 = 88.5 each. */
const TAB_WIDTH = (TRACK_WIDTH - 2 * PAD) / TABS.length;

const bar = (selected: number) => (
  <TabBar accessibilityLabel={TRACK_LABEL} selectedIndex={selected} count={TABS.length}>
    {TABS.map((label, index) => (
      <TabBarItem
        key={label}
        label={label}
        icon={House}
        selected={index === selected}
        onPress={jest.fn()}
      />
    ))}
  </TabBar>
);

const renderBar = (selected = 0, { isRTL = false } = {}) =>
  renderWithTheme(bar(selected), { isRTL });

const layOut = (width: number = TRACK_WIDTH) =>
  act(() =>
    fireEvent(screen.getByTestId(TAB_BAR_ITEM_PART.SLOT), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 64 } },
    })
  );

const TRACK_TINT = materialTintId(TAB_BAR_ITEM_PART.TRACK);

const indicator = () => styleOfId(TAB_BAR_ITEM_PART.INDICATOR);
const translateOf = () =>
  (indicator().transform as { translateX: number }[] | undefined)?.[0]?.translateX;

const originalOS = Platform.OS;
const originalVersion = Platform.Version;
const setPlatform = (os: string, version: string | number) => {
  Object.defineProperty(Platform, "OS", { configurable: true, get: () => os });
  Object.defineProperty(Platform, "Version", { configurable: true, get: () => version });
};

describe("TabBar", () => {
  afterEach(() => setPlatform(originalOS, originalVersion));

  it("is a tab list", async () => {
    await renderBar();

    expect(screen.getByTestId(TAB_BAR_ITEM_PART.TRACK).props).toMatchObject({
      accessibilityRole: "tablist",
      accessibilityLabel: TRACK_LABEL,
    });
    expect(screen.getAllByRole("tab")).toHaveLength(TABS.length);
  });

  it("floats as a 64pt pill on the blurred float material, lifted by e2", async () => {
    await renderBar();

    expect(screen.getByTestId(BLUR_VIEW)).toBeTruthy();
    expect(styleOfId(TAB_BAR_ITEM_PART.TRACK)).toMatchObject({
      height: getTokenValue("$16", "size"),
      padding: PAD,
      borderRadius: getTokenValue("$pill", "radius"),
      boxShadow: ELEVATION.e2.boxShadow.light,
    });
    expect(styleOfId(TRACK_TINT).backgroundColor).toBe(NEDAA_LIGHT.surfaceFloat.hex);
  });

  // Over a bright sky the pill keeps a faint edge of its own.
  it("rings its edge with a hairline inside", async () => {
    await renderBar();

    expect(styleOfId(TRACK_TINT).boxShadow).toBe(`inset 0 0 0 0.5px ${NEDAA_LIGHT.hairline.hex}`);
  });

  it("draws no rule along its top", async () => {
    await renderBar();

    expect(styleOfId(TAB_BAR_ITEM_PART.TRACK).borderTopWidth ?? 0).toBe(0);
  });

  // Blurring the screen behind would mean wrapping every screen in a target.
  it("keeps the opaque float colour on Android", async () => {
    setPlatform("android", 34);
    await renderBar();

    expect(screen.queryByTestId(BLUR_VIEW)).toBeNull();
    expect(styleOfId(TRACK_TINT).backgroundColor).toBe(
      `${NEDAA_LIGHT.surfaceFloat.hex.slice(0, 7)}FF`
    );
  });

  // Nothing is measured before layout, so no pill can sit in the wrong place.
  it("draws the selected pill once the bar is laid out, one tab wide", async () => {
    await renderBar();

    expect(
      screen.queryByTestId(TAB_BAR_ITEM_PART.INDICATOR, { includeHiddenElements: true })
    ).toBeNull();

    await layOut();

    expect(indicator()).toMatchObject({
      width: TAB_WIDTH,
      top: PAD,
      bottom: PAD,
      start: PAD,
      borderRadius: getTokenValue("$pill", "radius"),
      backgroundColor: NEDAA_LIGHT.accentTint.hex,
    });
  });

  it("hides the pill from the screen reader; the tab carries the state", async () => {
    await renderBar();
    await layOut();

    expect(screen.queryByTestId(TAB_BAR_ITEM_PART.INDICATOR)).toBeNull();
  });

  it.each([0, 1, 2, 3])("sits under tab %s, counted from the start", async (index) => {
    await renderBar(index);
    await layOut();

    expect(translateOf()).toBe(index * TAB_WIDTH);
  });

  // The pill is placed from the start edge, so RTL runs the other way.
  it.each([0, 1, 2, 3])("sits under tab %s in RTL", async (index) => {
    await renderBar(index, { isRTL: true });
    await layOut();

    expect(styleOfId(TAB_BAR_ITEM_PART.TRACK)).toMatchObject({ direction: "rtl" });
    expect(indicator()).toMatchObject({ start: PAD });
    expect(translateOf()).toBe(0 - index * TAB_WIDTH);
  });

  // The pill takes its width from its slot, so the slot can narrow it.
  it("keeps the slot's insets on the slot and no fixed width on the pill", async () => {
    await renderBar();

    expect(styleOfId(TAB_BAR_ITEM_PART.SLOT)).toMatchObject({
      marginStart: getTokenValue("$3.5", "space"),
      marginEnd: getTokenValue("$3.5", "space"),
    });
    const track = styleOfId(TAB_BAR_ITEM_PART.TRACK);
    for (const key of ["width", "maxWidth", "marginStart", "marginEnd", "marginBottom"]) {
      expect(track).not.toHaveProperty(key);
    }
  });

  it("re-measures the chosen tab when the pill narrows", async () => {
    const NARROW = 200;
    const narrowTab = (NARROW - 2 * PAD) / TABS.length;
    await renderBar(2);
    await layOut();
    await layOut(NARROW);

    expect(indicator()).toMatchObject({ width: narrowTab });
    expect(translateOf()).toBe(2 * narrowTab);
  });

  it("follows the selection on the snap spring", async () => {
    const { rerender } = await renderBar(0);
    await layOut();

    expect(withSpring).not.toHaveBeenCalled();

    await rerender(bar(2));

    expect(withSpring).toHaveBeenCalledWith(2 * TAB_WIDTH, SPRING.SNAP);
    expect(translateOf()).toBe(2 * TAB_WIDTH);
  });

  it("jumps to the new tab under reduced motion", async () => {
    mockReduced = true;
    const { rerender } = await renderBar(0);
    await layOut();

    await rerender(bar(3));

    expect(withSpring).not.toHaveBeenCalled();
    expect(translateOf()).toBe(3 * TAB_WIDTH);
  });
});

/** A fold held at one point: 0 open, 1 closed. */
const heldAt = (value: number) =>
  ({ get: () => value, set: jest.fn() }) as unknown as SharedValue<number>;

const SHOW = "Show tabs";
const HINT = "Current page: Athkar.";
const SIDE = getTokenValue("$16", "size");
const CHOSEN = 2;

type FoldOptions = { fade?: boolean; onPress?: () => void; isRTL?: boolean };

const foldedBar = (progress: number, { fade = false, onPress = jest.fn() }: FoldOptions = {}) => (
  <TabBar
    accessibilityLabel={TRACK_LABEL}
    selectedIndex={CHOSEN}
    count={TABS.length}
    fold={{
      progress: heldAt(progress),
      fade,
      button: { icon: House, label: SHOW, hint: HINT, onPress },
    }}>
    {TABS.map((label, index) => (
      <TabBarItem
        key={label}
        label={label}
        icon={House}
        selected={index === CHOSEN}
        onPress={jest.fn()}
      />
    ))}
  </TabBar>
);

const renderFolded = async (progress: number, options: FoldOptions = {}) => {
  await renderWithTheme(foldedBar(progress, options), { isRTL: options.isRTL ?? false });
  await layOut();
};

const propsOfId = (id: string) => screen.getByTestId(id, { includeHiddenElements: true }).props;
const places = () =>
  screen.getAllByTestId(TAB_BAR_ITEM_PART.PLACE, { includeHiddenElements: true });
const buttonFrame = () =>
  screen.getByTestId(TAB_BAR_ITEM_PART.BUTTON, { includeHiddenElements: true });

describe("TabBar folded", () => {
  it("offers a round button that opens the bar, named for what it does", async () => {
    const onPress = jest.fn();
    await renderFolded(1, { onPress });

    const round = screen.getByRole("button", { name: SHOW });
    expect(round.props.accessibilityHint).toBe(HINT);
    expect(round).toHaveStyle({ width: SIDE, height: SIDE });

    await userEvent.setup().press(round);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("closes the pill to the 64 pt circle at the start edge", async () => {
    await renderFolded(1);

    expect(styleOfId(TAB_BAR_ITEM_PART.PILL)).toMatchObject({
      width: SIDE,
      alignSelf: "flex-start",
    });
    expect(StyleSheet.flatten(buttonFrame()?.props.style)).toMatchObject({ start: 0, top: 0 });
    expect(StyleSheet.flatten(buttonFrame()?.props.style)).not.toHaveProperty("left");
  });

  it.each([false, true])("rests at the start edge with RTL %s", async (isRTL) => {
    await renderFolded(1, { isRTL });

    expect(styleOfId(TAB_BAR_ITEM_PART.SLOT)).toMatchObject({ direction: isRTL ? "rtl" : "ltr" });
    // The chosen tab travels to the start: leftward in LTR, rightward in RTL.
    const travel = SIDE / 2 - PAD - CHOSEN * TAB_WIDTH - TAB_WIDTH / 2;
    const moved = StyleSheet.flatten(places()[CHOSEN].props.style).transform?.[0];
    expect(moved).toEqual({ translateX: isRTL ? 0 - travel : travel });
  });

  it("rounds the indicator into the button's inner circle", async () => {
    await renderFolded(1);

    expect(indicator()).toMatchObject({
      width: SIDE - 2 * PAD,
      marginStart: 0 - CHOSEN * TAB_WIDTH,
    });
  });

  it("fades the labels and the other tabs, and keeps each tab's width", async () => {
    await renderFolded(1);

    places().forEach((place, index) => {
      const style = StyleSheet.flatten(place.props.style);
      expect(style.width).toBe(TAB_WIDTH);
      if (index !== CHOSEN) expect(style.opacity).toBe(0);
    });
    for (const label of screen.getAllByTestId(TAB_BAR_ITEM_PART.LABEL, {
      includeHiddenElements: true,
    })) {
      expect(StyleSheet.flatten(label.props.style).opacity).toBe(0);
    }
  });

  it("takes no touches on its hidden tabs and hides them from assistive tech", async () => {
    await renderFolded(1);

    expect(propsOfId(TAB_BAR_ITEM_PART.PILL)).toMatchObject({
      pointerEvents: "none",
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    });
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(buttonFrame()?.props.pointerEvents).toBe("auto");
  });

  it("open, keeps its tabs reachable and its button out of reach", async () => {
    await renderFolded(0);

    expect(screen.getAllByRole("tab")).toHaveLength(TABS.length);
    expect(propsOfId(TAB_BAR_ITEM_PART.PILL).pointerEvents).toBe("box-none");
    expect(screen.queryByRole("button", { name: SHOW })).toBeNull();
    expect(buttonFrame()?.props.pointerEvents).toBe("none");
    expect(styleOfId(TAB_BAR_ITEM_PART.PILL)).toMatchObject({ width: TRACK_WIDTH });
  });

  describe("fading in place", () => {
    it.each([0, 0.5, 1])("cross-fades pill and button at %s, with no travel", async (p) => {
      await renderFolded(p, { fade: true });

      const pill = styleOfId(TAB_BAR_ITEM_PART.PILL);
      expect(pill.opacity).toBe(1 - p);
      expect(pill).not.toHaveProperty("width");
      expect(StyleSheet.flatten(buttonFrame()?.props.style).opacity).toBe(p);
      expect(StyleSheet.flatten(places()[CHOSEN].props.style)).not.toHaveProperty("transform");
    });

    it("draws its own round surface with the chosen icon", async () => {
      await renderFolded(1, { fade: true });

      expect(
        screen.getByTestId(materialTintId(undefined), { includeHiddenElements: true })
      ).toBeOnTheScreen();
    });
  });
});

describe("TabBarDock", () => {
  const PLAYER_HEIGHT = 80;
  const renderDock = async (progress: number, fade = false) => {
    await renderWithTheme(
      <TabBarDock progress={heldAt(progress)} fade={fade}>
        <Text>Player</Text>
      </TabBarDock>
    );
    await act(() =>
      fireEvent(screen.getByTestId(TAB_BAR_ITEM_PART.DOCK), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: PLAYER_HEIGHT } },
      })
    );
  };

  it("sits above the bar while it is open", async () => {
    await renderDock(0);

    expect(styleOfId(TAB_BAR_ITEM_PART.DOCK)).toMatchObject({
      marginStart: 0,
      transform: [{ translateY: 0 }],
    });
  });

  it("drops into the bar's row beside the button when it folds", async () => {
    await renderDock(1);

    expect(styleOfId(TAB_BAR_ITEM_PART.DOCK)).toMatchObject({
      // The button and an 8 pt gap stand before it.
      marginStart: SIDE + getTokenValue("$2", "space"),
      transform: [{ translateY: (PLAYER_HEIGHT + SIDE) / 2 }],
    });
  });

  it("stays where it is when the bar cross-fades", async () => {
    await renderDock(1, true);

    const dock = styleOfId(TAB_BAR_ITEM_PART.DOCK);
    expect(dock).not.toHaveProperty("marginStart");
    expect(dock).not.toHaveProperty("transform");
  });
  describe("on a wide window", () => {
    afterEach(() => setWindow(PHONE));

    it("takes the bar's cap, so the player lands beside the button", async () => {
      await setWindow(FOLD);
      await renderDock(1);

      expect(styleOfId(TAB_BAR_ITEM_PART.DOCK)).toMatchObject({
        maxWidth: EXPANDED_WIDTH.TAB_BAR,
        alignSelf: "center",
      });
    });

    it("keeps the full width when the bar cross-fades", async () => {
      await setWindow(FOLD);
      await renderDock(1, true);

      expect(styleOfId(TAB_BAR_ITEM_PART.DOCK)).not.toHaveProperty("maxWidth");
    });
  });
});
