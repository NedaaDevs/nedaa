// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import type { VerticalBarEdgeIOS } from "expo-status-bar";

import { PANE_FAMILIES } from "@/components/navigation/paneFamilies";
import { PANE_PART } from "@/components/ui/pane-pair";
import { SIDE_RAIL_PART } from "@/components/ui/side-rail";
import { ScreenSky } from "@/components/ui/sky-background";
import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { TAB_BAR_ITEM_PART } from "@/components/ui/tab-bar-item";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { APPLE_EDGE } from "@/constants/TabPlacement";
import { AppDirection } from "@/enums/app";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));

let mockEdge: VerticalBarEdgeIOS | null = null;
jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  useVerticalBarEdgeIOS: () => mockEdge,
}));

let mockSides = { left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, ...mockSides }),
}));

const LAYOUT = "_layout";
const ROOT = "route-root";
const PAGE = "route-page";
const SIDE = 44;
/** The Duo's camera strip, wide enough to hold Apple's column. */
const STRIP = 84;
const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});

/** A page whose own file supplies the list beside it. */
type Drawn = BackDestination & { topic?: boolean };

const PAGES: Drawn[] = [
  ...PANE_FAMILIES.flatMap(({ pages, List }) => pages.map((page) => ({ ...page, topic: !List }))),
  BACK_DESTINATION.SETTINGS_FEEDBACK,
  BACK_DESTINATION.SETTINGS_PROVIDER,
];
const LISTS: Drawn[] = PANE_FAMILIES.map(({ list }) => list);

const StandIn = () => (
  <ScreenSky>
    <View testID={PAGE} style={{ flex: 1 }}>
      <Text>page</Text>
    </View>
    <StickyActionBar
      state={STICKY_ACTION_STATE.READY}
      label="Send"
      busyStatus=""
      onPress={jest.fn()}
    />
  </ScreenSky>
);

const renderRoute = ({ route, href, topic }: Drawn, direction: AppDirection) =>
  renderRouter(
    {
      [LAYOUT]: () => (
        <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
      ),
      [route]: () =>
        topic ? (
          <UmrahPrepareTopic>
            <StandIn />
          </UmrahPrepareTopic>
        ) : (
          <StandIn />
        ),
    },
    {
      initialUrl: href as string,
      wrapper: ({ children }) => (
        <ThemeProvider isRTL={direction === AppDirection.RTL}>
          <View testID={ROOT} style={{ flex: 1, direction }}>
            {children}
          </View>
        </ThemeProvider>
      ),
    }
  );

const { LTR, RTL } = AppDirection;

/** `room` is what the bar may cross on each side of the route's content. */
const PLACES = [
  {
    name: "one pane beside a camera strip",
    window: WINDOWS.duoOuter,
    sides: { left: 0, right: STRIP },
    edge: APPLE_EDGE.TRAILING,
    tabs: null,
    direction: LTR,
    room: { start: 0, end: STRIP },
  },
  {
    name: "one pane beside a camera strip, right to left",
    window: WINDOWS.duoOuter,
    sides: { left: 0, right: STRIP },
    edge: APPLE_EDGE.LEADING,
    tabs: null,
    direction: RTL,
    room: { start: STRIP, end: 0 },
  },
  {
    name: "one pane between two insets",
    window: PHONE,
    sides: { left: SIDE, right: SIDE },
    edge: null,
    tabs: null,
    direction: LTR,
    room: { start: SIDE, end: SIDE },
  },
  {
    name: "two panes beside Apple's column",
    window: turned(WINDOWS.duoInner),
    sides: { left: 0, right: STRIP },
    edge: APPLE_EDGE.TRAILING,
    tabs: SIDE_RAIL_PART.COLUMN,
    direction: LTR,
    room: { start: 0, end: 0 },
  },
  {
    name: "two panes beside a rail",
    window: turned(WINDOWS.ipad11),
    sides: { left: SIDE, right: SIDE },
    edge: null,
    tabs: SIDE_RAIL_PART.RAIL,
    direction: LTR,
    // The rail stands at the start, between the content and the window.
    room: { start: 0, end: SIDE },
  },
  {
    name: "two panes over the tab bar",
    window: WINDOWS.pixelProFold,
    sides: { left: SIDE, right: SIDE },
    edge: null,
    tabs: TAB_BAR_ITEM_PART.TRACK,
    direction: LTR,
    room: { start: SIDE, end: SIDE },
  },
] as const;

afterEach(async () => {
  mockEdge = null;
  mockSides = { left: 0, right: 0 };
  await setWindow(PHONE);
});

/** Draws the route, then compares its bar with the pane that holds it. */
const checkBar = async (
  drawn: Drawn,
  { window, sides, edge, tabs, direction, room }: (typeof PLACES)[number],
  pane: typeof PANE_PART.START | typeof PANE_PART.END
) => {
  mockEdge = edge;
  mockSides = sides;
  await setWindow(window);
  await renderRoute(drawn, direction);
  if (tabs) expect(screen.getByTestId(tabs)).toBeOnTheScreen();

  const two = [PANE_PART.START, PANE_PART.END].every((id) => screen.queryByTestId(id));
  const start = two && pane === PANE_PART.END ? 0 : room.start;
  const end = two && pane === PANE_PART.START ? 0 : room.end;

  const bar = screen.getByTestId(STICKY_ACTION_PART.ROOT);
  const style = StyleSheet.flatten(bar.props.style);
  expect({
    marginStart: (style.marginStart ?? 0) + 0,
    marginEnd: (style.marginEnd ?? 0) + 0,
    paddingStart: style.paddingStart ?? 0,
    paddingEnd: style.paddingEnd ?? 0,
  }).toEqual({
    marginStart: 0 - start,
    marginEnd: 0 - end,
    paddingStart: start,
    paddingEnd: end,
  });

  const at = await layOutHost(screen.getByTestId(ROOT), {
    width: window.width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  const box = at.span(screen.getByTestId(pane));
  const [left, right] = direction === LTR ? [start, end] : [end, start];
  // The page keeps the pane's width: nothing pads its sides again.
  expect(at.span(screen.getByTestId(PAGE))).toEqual(box);
  expect(at.span(bar)).toEqual({ left: box.left - left, width: box.width + left + right });
  // The ground ends on the window's edge wherever it leaves the pane.
  if (left > 0) expect(box.left - left).toBe(0);
  if (right > 0) expect(box.left + box.width + right).toBe(window.width);
  const content = at.span(screen.getByTestId(STICKY_ACTION_PART.CONTENT));
  expect(content.left).toBeGreaterThanOrEqual(box.left);
  expect(content.left + content.width).toBeLessThanOrEqual(box.left + box.width);
};

describe.each(PLACES)("a bar in a pane route: $name", (place) => {
  it.each(PAGES)("$route reaches the free window sides", async (page) => {
    await checkBar(page, place, PANE_PART.END);
  });

  it.each(LISTS)("$route reaches the free window sides", async (list) => {
    await checkBar(list, place, PANE_PART.START);
  });
});
