import { use, useEffect } from "react";
import { Text, View } from "react-native";
import { screen, userEvent, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";
import { router } from "expo-router";

import type { VerticalBarEdgeIOS } from "expo-status-bar";
import {
  SIDE_RAIL_PART,
  SideRail,
  TabsBesideContext,
  TabsRoom,
  railFrameWidth,
  sideTabsWidth,
  tabPlacement,
  usePageTabButtons,
  useTabBarButtons,
} from "@/components/ui/side-rail";
import { APPLE_EDGE, TAB_EDGE, TAB_PLACE, type TabPlacement } from "@/constants/TabPlacement";
import { TAB_BAR_ITEM_PART, TabBarItem } from "@/components/ui/tab-bar-item";
import { tabIcon } from "@/components/ui/tab-bar-item/tabIcon";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import { AppDirection, OpeningTab } from "@/enums/app";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { paneLayout, type PaneLayout } from "@/utils/paneLayout";
import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import type { Fold, FoldBand } from "@/hooks/useFold";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

let mockEdge: VerticalBarEdgeIOS | null = null;
jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  useVerticalBarEdgeIOS: () => mockEdge,
}));

// The fold the app reports; none unless a test sets one.
let mockFold: Fold = { state: FOLD_STATE.NONE };
jest.mock("@/hooks/useFold", () => ({
  ...jest.requireActual("@/hooks/useFold"),
  useFold: () => mockFold,
}));

const NO_INSETS = { left: 0, right: 0 } as const;
const RAIL = getTokenValue("$20", "size");

const BAR: TabPlacement = { place: TAB_PLACE.BAR };
const RAIL_START: TabPlacement = { place: TAB_PLACE.RAIL, edge: TAB_EDGE.START };
const COLUMN_START: TabPlacement = { place: TAB_PLACE.COLUMN, edge: TAB_EDGE.START };
const COLUMN_END: TabPlacement = { place: TAB_PLACE.COLUMN, edge: TAB_EDGE.END };

/** Real windows, and where the tabs go when no side column is reported. */
const WINDOW_TABLE = [
  { name: "phone", width: 375, height: 812, tabs: BAR },
  { name: "Duo closed", width: 466, height: 678, tabs: BAR },
  { name: "foldable upright", width: 674, height: 841, tabs: BAR },
  { name: "foldable turned", width: 841, height: 674, tabs: RAIL_START },
  { name: "Duo open upright", width: 669, height: 951, tabs: BAR },
  { name: "Duo open turned", width: 951, height: 669, tabs: RAIL_START },
  { name: "iPad 11 turned", width: 1210, height: 834, tabs: RAIL_START },
  { name: "iPad 13 turned", width: 1376, height: 1032, tabs: RAIL_START },
  { name: "Android tablet turned", width: 1280, height: 800, tabs: RAIL_START },
] as const;

const DUO_TURNED = { width: 951, height: 669 };
// Apple's side column's width, as a side inset.
const DUO_COLUMN = 20;

/** Apple's column on each side, in each direction, and its physical side. */
const DUO_SIDES = [
  { edge: APPLE_EDGE.LEADING, direction: AppDirection.LTR, atLeft: true },
  { edge: APPLE_EDGE.TRAILING, direction: AppDirection.LTR, atLeft: false },
  { edge: APPLE_EDGE.LEADING, direction: AppDirection.RTL, atLeft: false },
  { edge: APPLE_EDGE.TRAILING, direction: AppDirection.RTL, atLeft: true },
] as const;

/** A hinge across the window's middle. */
const hingeAt = (width: number, axis: FoldBand["axis"]): FoldBand => ({
  axis,
  start: Math.floor(width / 2),
  size: 0,
});

const DIRECTIONS = [AppDirection.LTR, AppDirection.RTL] as const;

const ROWS = WINDOW_TABLE.flatMap((window) =>
  DIRECTIONS.map((direction) => ({ ...window, direction }))
);

const PROBE = "pane-probe";

// No safe area: a plain window with nothing cut out of it.
const NO_SAFE_AREA = {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};

// What the probe read on its last render.
const seen: { layout: PaneLayout | null; place: TabPlacement | null } = {
  layout: null,
  place: null,
};

/** The panes a screen beside the tabs reads, and the tabs' placement. */
const Probe = () => {
  const layout = usePaneLayout();
  const beside = use(TabsBesideContext);
  useEffect(() => {
    seen.layout = layout;
    seen.place = beside?.placement ?? null;
  });
  return <Text testID={PROBE}>{layout.panes}</Text>;
};

const probe = () => {
  const { layout, place } = seen;
  if (layout === null) throw new Error("the probe has not rendered");
  return { layout, place };
};

afterEach(async () => {
  seen.layout = null;
  seen.place = null;
  mockEdge = null;
  mockFold = { state: FOLD_STATE.NONE };
  await setWindow(PHONE);
});

describe("where the tabs go", () => {
  it.each(ROWS)(
    "$name ($width x $height, $direction): the rail only where two panes fit beside it",
    ({ width, tabs }) => {
      const room = { width, insets: NO_INSETS, textScale: 1 };
      const placement = tabPlacement({
        ...room,
        verticalBarEdge: null,
        isRTL: false,
        quran: false,
      });

      expect(placement).toEqual(tabs);
      // The rule is the pane rule, run on the room left beside the rail.
      const beside = paneLayout({ ...room, width: width - RAIL });
      expect(placement.place === TAB_PLACE.RAIL).toBe(beside.panes === PANES.TWO);
    }
  );

  it("starts the rail about 776 wide: two panes and the rail", () => {
    const at = (width: number) =>
      tabPlacement({
        width,
        insets: NO_INSETS,
        textScale: 1,
        verticalBarEdge: null,
        isRTL: false,
        quran: false,
      }).place;

    expect(at(775)).toBe(TAB_PLACE.BAR);
    expect(at(776)).toBe(TAB_PLACE.RAIL);
  });

  // Apple's side column holds the tabs wherever it is reported, closed or turned.
  it.each([
    { name: "Duo closed", width: 466, edge: APPLE_EDGE.TRAILING, side: TAB_EDGE.END },
    { name: "Duo closed", width: 466, edge: APPLE_EDGE.LEADING, side: TAB_EDGE.START },
    { name: "Duo turned", width: 951, edge: APPLE_EDGE.LEADING, side: TAB_EDGE.START },
    { name: "Duo turned", width: 951, edge: APPLE_EDGE.TRAILING, side: TAB_EDGE.END },
  ] as const)("$name with a $edge side column: the tabs go in it", ({ width, edge, side }) => {
    expect(
      tabPlacement({
        width,
        insets: NO_INSETS,
        textScale: 1,
        verticalBarEdge: edge,
        isRTL: false,
        quran: false,
      })
    ).toEqual({ place: TAB_PLACE.COLUMN, edge: side });
  });

  it.each(WINDOW_TABLE)("$name: none on the Quran tab", ({ width }) => {
    for (const verticalBarEdge of [null, APPLE_EDGE.LEADING] as const) {
      expect(
        tabPlacement({
          width,
          insets: NO_INSETS,
          textScale: 1,
          verticalBarEdge,
          isRTL: false,
          quran: true,
        })
      ).toEqual({ place: TAB_PLACE.NONE });
    }
  });

  // A vertical hinge splits the panes; a rail would move them off it.
  it.each([841, 951, 1210])("keeps the bar on a vertical hinge, %i wide", (width) => {
    const fold = hingeAt(width, FOLD_AXIS.VERTICAL);
    const room = {
      width,
      insets: NO_INSETS,
      textScale: 1,
      verticalBarEdge: null,
      isRTL: false,
      quran: false,
    };
    expect(tabPlacement({ ...room, fold })).toEqual(BAR);
    expect(tabPlacement({ ...room, fold: hingeAt(width, FOLD_AXIS.HORIZONTAL) })).toEqual(
      RAIL_START
    );
    expect(
      tabPlacement({
        ...room,
        fold: { ...hingeAt(width, FOLD_AXIS.HORIZONTAL), occludesContent: true },
      })
    ).toEqual(BAR);
  });

  // A hinge keeps the bar only where the tabs need more than the column's inset.
  it.each([
    { edge: APPLE_EDGE.LEADING, left: 20, right: 0, tabs: COLUMN_START, hinged: BAR },
    { edge: APPLE_EDGE.TRAILING, left: 0, right: 20, tabs: COLUMN_END, hinged: BAR },
    { edge: APPLE_EDGE.LEADING, left: 0, right: 0, tabs: COLUMN_START, hinged: BAR },
    { edge: APPLE_EDGE.LEADING, left: 84, right: 0, tabs: COLUMN_START, hinged: COLUMN_START },
    { edge: APPLE_EDGE.TRAILING, left: 0, right: 84, tabs: COLUMN_END, hinged: COLUMN_END },
  ] as const)(
    "Duo turned, $edge column, insets $left/$right: the column, and on a hinge $hinged.place",
    ({ edge, left, right, tabs, hinged }) => {
      const room = {
        width: 951,
        insets: { left, right },
        textScale: 1,
        isRTL: false,
        quran: false,
      };
      const fold = hingeAt(951 - left - right, FOLD_AXIS.VERTICAL);
      expect(tabPlacement({ ...room, verticalBarEdge: edge })).toEqual(tabs);
      expect(tabPlacement({ ...room, fold, verticalBarEdge: edge })).toEqual(hinged);
      const occluding = { ...hingeAt(951, FOLD_AXIS.HORIZONTAL), occludesContent: true } as const;
      expect(tabPlacement({ ...room, fold: occluding, verticalBarEdge: edge })).toEqual(BAR);
    }
  );

  // Apple's column keeps the phone's side when the app reads the other way.
  it.each([
    { edge: APPLE_EDGE.TRAILING, left: 0, right: 84, isRTL: true, tabs: COLUMN_START },
    { edge: APPLE_EDGE.LEADING, left: 84, right: 0, isRTL: true, tabs: COLUMN_END },
    { edge: APPLE_EDGE.TRAILING, left: 84, right: 0, isRTL: true, tabs: COLUMN_END },
    { edge: APPLE_EDGE.LEADING, left: 0, right: 84, isRTL: false, tabs: COLUMN_END },
  ] as const)(
    "a $edge column, insets $left/$right, RTL $isRTL: the tabs go where the inset is",
    ({ edge, left, right, isRTL, tabs }) => {
      expect(
        tabPlacement({
          width: 951,
          insets: { left, right },
          textScale: 1,
          verticalBarEdge: edge,
          isRTL,
          quran: false,
        })
      ).toEqual(tabs);
    }
  );

  // Apple's column is wider than a rail, so it takes nothing more.
  it.each([
    { inset: 84, taken: 0 },
    { inset: 20, taken: RAIL - 20 },
    { inset: 0, taken: RAIL },
  ])("takes $taken beside a column inset of $inset", ({ inset, taken }) => {
    const insets = { left: 0, right: inset };
    expect(sideTabsWidth(insets, COLUMN_END)).toBe(taken);
    expect(railFrameWidth({ width: 951, insets }, COLUMN_END)).toBe(951 - inset - taken);
  });

  it("keeps the bar where larger text leaves no room for two panes beside the rail", () => {
    expect(
      tabPlacement({
        width: 841,
        insets: NO_INSETS,
        textScale: 1.3,
        verticalBarEdge: null,
        isRTL: false,
        quran: false,
      })
    ).toEqual(BAR);
  });
});

// The rule and the panes a screen draws read one room, so they agree.
describe("the panes beside the tabs", () => {
  it.each(ROWS)("$name ($width x $height, $direction)", async ({ width, height, direction }) => {
    await setWindow({ width, height });
    await renderWithTheme(
      <SafeAreaProvider initialMetrics={NO_SAFE_AREA}>
        <TabsRoom quran={false}>
          <Probe />
        </TabsRoom>
      </SafeAreaProvider>,
      { isRTL: direction === AppDirection.RTL }
    );

    const { layout, place } = probe();
    const placement = tabPlacement({
      width,
      insets: NO_INSETS,
      textScale: 1,
      verticalBarEdge: null,
      isRTL: false,
      quran: false,
    });
    expect(place).toEqual(placement);
    const frame = railFrameWidth({ width, insets: NO_INSETS }, placement);
    expect(layout).toEqual(paneLayout({ width: frame, insets: NO_INSETS, textScale: 1 }));
    if (placement.place === TAB_PLACE.RAIL) expect(layout.panes).toBe(PANES.TWO);
  });

  it.each([
    { state: FOLD_STATE.HALF_OPEN, width: 841, height: 701 },
    { state: FOLD_STATE.FLAT, width: 951, height: 669 },
    { state: FOLD_STATE.HALF_OPEN, width: 1210, height: 834 },
  ] as const)(
    "$width x $height, hinge $state: the panes split on the hinge",
    async ({ state, width, height }) => {
      const band = hingeAt(width, FOLD_AXIS.VERTICAL);
      mockFold = { state, band };
      await setWindow({ width, height });
      await renderWithTheme(
        <SafeAreaProvider initialMetrics={NO_SAFE_AREA}>
          <TabsRoom quran={false}>
            <Probe />
          </TabsRoom>
        </SafeAreaProvider>
      );

      expect(probe().place).toEqual(BAR);
      expect(probe().layout).toEqual(
        paneLayout({ width, insets: NO_INSETS, textScale: 1, fold: band })
      );
    }
  );

  // On a hinge the panes split on it, with the tabs in the column where it holds them.
  it.each(DUO_SIDES.flatMap((side) => [0, DUO_COLUMN, 84].map((inset) => ({ ...side, inset }))))(
    "Duo on a hinge, $edge column, inset $inset ($direction): the panes keep the hinge",
    async ({ edge, direction, atLeft, inset }) => {
      const width = DUO_TURNED.width;
      const insets = atLeft ? { left: inset, right: 0 } : { left: 0, right: inset };
      const band = hingeAt(width - inset, FOLD_AXIS.VERTICAL);
      mockEdge = edge;
      mockFold = { state: FOLD_STATE.FLAT, band };
      await setWindow(DUO_TURNED);
      await renderWithTheme(
        <SafeAreaProvider
          initialMetrics={{ ...NO_SAFE_AREA, insets: { ...NO_SAFE_AREA.insets, ...insets } }}>
          <TabsRoom quran={false}>
            <Probe />
          </TabsRoom>
        </SafeAreaProvider>,
        { isRTL: direction === AppDirection.RTL }
      );

      expect(probe().place).toMatchObject({
        place: inset === 84 ? TAB_PLACE.COLUMN : TAB_PLACE.BAR,
      });
      expect(probe().layout).toEqual(paneLayout({ width, insets, textScale: 1, fold: band }));
    }
  );
});

describe("SideRail", () => {
  const LABELS = ["Today", "Quran", "Athkar", "More"] as const;
  const NAMES = [OpeningTab.HOME, OpeningTab.QURAN, OpeningTab.ATHKAR, OpeningTab.TOOLS] as const;
  const onPress = jest.fn();

  const renderRail = (selectedIndex: number, isRTL = false) =>
    renderWithTheme(
      <SafeAreaProvider initialMetrics={NO_SAFE_AREA}>
        <View testID="row" style={{ flexDirection: "row", height: 600 }}>
          <SideRail selectedIndex={selectedIndex}>
            {NAMES.map((name, index) => (
              <TabBarItem
                key={name}
                label={LABELS[index]}
                icon={tabIcon(name)}
                selected={index === selectedIndex}
                onPress={onPress}
              />
            ))}
          </SideRail>
          <View testID="content" style={{ flex: 1 }} />
        </View>
      </SafeAreaProvider>,
      { isRTL }
    );

  beforeEach(() => onPress.mockClear());

  // One tab item draws both the bar's tabs and the rail's.
  it("draws the bar's own tab items, with role, name and selected state", async () => {
    await renderRail(2);

    expect(screen.getByTestId(SIDE_RAIL_PART.RAIL)).toHaveProp("accessibilityRole", "tablist");
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(LABELS);
    expect(screen.getByRole("tab", { name: "Athkar", selected: true })).toBeOnTheScreen();
    expect(screen.getAllByRole("tab", { selected: false })).toHaveLength(3);
    expect(screen.getAllByTestId(TAB_BAR_ITEM_PART.ICON)).toHaveLength(LABELS.length);
    expect(controlProblems()).toEqual([]);
  });

  it("is about 80 wide, with each tab a 64 square", async () => {
    await renderRail(0);

    expect(screen.getByTestId(SIDE_RAIL_PART.RAIL)).toHaveStyle({ width: RAIL });
    for (const slot of screen.getAllByTestId(SIDE_RAIL_PART.TAB)) {
      expect(slot).toHaveStyle({
        width: getTokenValue("$16", "size"),
        height: getTokenValue("$16", "size"),
      });
    }
  });

  it("tints the chosen tab's place, and only that one", async () => {
    await renderRail(1);

    const tinted = screen
      .getAllByTestId(SIDE_RAIL_PART.TAB)
      .map((slot) => slot.props.style?.backgroundColor !== undefined);
    expect(tinted).toEqual([false, true, false, false]);
  });

  it("fires the tab's press", async () => {
    await renderRail(0);

    await userEvent.setup().press(screen.getByRole("tab", { name: "More" }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each(DIRECTIONS)("sits at the reading start (%s)", async (direction) => {
    const rtl = direction === AppDirection.RTL;
    await renderRail(0, rtl);

    const layout = await layOutHost(screen.getByTestId("row"), {
      width: 1210,
      direction,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    const rail = layout.span(screen.getByTestId(SIDE_RAIL_PART.RAIL));
    const content = layout.span(screen.getByTestId("content"));
    expect(rail.width).toBe(RAIL);
    if (rtl) expect(rail.left).toBeGreaterThanOrEqual(content.left + content.width);
    else expect(rail.left + rail.width).toBeLessThanOrEqual(content.left);
    expect(within(screen.getByTestId(SIDE_RAIL_PART.RAIL)).getAllByRole("tab")).toHaveLength(4);
  });
});

describe("the tab buttons", () => {
  const BarButtons = () => <View>{useTabBarButtons(OpeningTab.HOME).items}</View>;
  const PageButtons = () => <View>{usePageTabButtons(OpeningTab.HOME).items}</View>;
  const pressChosen = () => userEvent.setup().press(screen.getByRole("tab", { selected: true }));

  afterEach(() => jest.restoreAllMocks());

  it("keeps the open tab still on the tab bar", async () => {
    const navigate = jest.spyOn(router, "navigate").mockImplementation(() => {});
    await renderWithTheme(<BarButtons />);

    await pressChosen();

    expect(navigate).not.toHaveBeenCalled();
  });

  it("leaves a page through the tab open under it", async () => {
    const dismissTo = jest.spyOn(router, "dismissTo").mockImplementation(() => {});
    await renderWithTheme(<PageButtons />);

    await pressChosen();

    expect(dismissTo).toHaveBeenCalledTimes(1);
    expect(dismissTo).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
  });
});
