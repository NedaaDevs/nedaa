// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { renderRouter, screen } from "expo-router/testing-library";
import { act, fireEvent, within } from "@testing-library/react-native";
import { getTokenValue } from "tamagui";
import type { VerticalBarEdgeIOS } from "expo-status-bar";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { PANE_PART } from "@/components/ui/pane-pair";
import { RouteTabs, SIDE_RAIL_PART, TabsBesideContext } from "@/components/ui/side-rail";
import { APPLE_EDGE, TAB_PLACE } from "@/constants/TabPlacement";
import { TAB_BAR_ITEM_PART } from "@/components/ui/tab-bar-item";
import { ScreenSky } from "@/components/ui/sky-background";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { REGION_KIND } from "@/constants/Fold";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { usePaneWidth } from "@/hooks/usePaneLayout";
import { FoldProvider } from "@/hooks/useFold";
import { reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { AppHiddenContext } from "@/contexts/AppHiddenContext";
import i18n from "@/localization/i18n";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { AppDirection, OpeningTab } from "@/enums/app";
import { useToastFloorStore } from "@/stores/toastFloor";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);

let mockEdge: VerticalBarEdgeIOS | null = null;
jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  useVerticalBarEdgeIOS: () => mockEdge,
}));

const { UMRAH, UMRAH_PREPARE, UMRAH_MIQAT } = BACK_DESTINATION;
const LAYOUT = "_layout";
const IPAD_TURNED = { width: WINDOWS.ipad11.height, height: WINDOWS.ipad11.width };
const DUO_TURNED = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };

/** The prepare list and one of its pages, as their files draw them. */
const renderPage = ({
  isRTL = false,
  withFold = false,
}: { isRTL?: boolean; withFold?: boolean } = {}) =>
  renderRouter(
    {
      [LAYOUT]: () => (
        <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
      ),
      [UMRAH.route]: () => <Text>{UMRAH.route}</Text>,
      [UMRAH_PREPARE.route]: () => (
        <ScreenSky>
          <Text>{UMRAH_PREPARE.route}</Text>
        </ScreenSky>
      ),
      [UMRAH_MIQAT.route]: () => (
        <UmrahPrepareTopic>
          <ScreenSky>
            <Text>{UMRAH_MIQAT.route}</Text>
          </ScreenSky>
        </UmrahPrepareTopic>
      ),
    },
    {
      initialUrl: UMRAH_MIQAT.href as string,
      wrapper: ({ children }) => (
        <ThemeProvider isRTL={isRTL}>
          <View testID={ROOT} style={{ flex: 1, direction: isRTL ? "rtl" : "ltr" }}>
            {withFold ? (
              <SafeAreaInsetsContext value={{ top: 0, bottom: 0, left: 0, right: 0 }}>
                <FoldProvider>{children}</FoldProvider>
              </SafeAreaInsetsContext>
            ) : (
              children
            )}
          </View>
        </ThemeProvider>
      ),
    }
  );

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel);
const BAR_TABS = [
  i18n.t("a11y.tab.home"),
  i18n.t("a11y.tab.quran"),
  i18n.t("a11y.tab.athkar"),
  i18n.t("a11y.tab.tools"),
];

const RAIL = getTokenValue("$20", "size");
const ROOT = "route-root";

const spans = (width: number, direction: AppDirection) =>
  layOutHost(screen.getByTestId(ROOT), { width, direction, errata: YOGA_ERRATA.REACT_NATIVE });

afterEach(async () => {
  resetRegions();
  mockEdge = null;
  useToastFloorStore.setState({ floor: 0 });
  await setWindow(PHONE);
});

describe("the tabs while a page is open beside its list", () => {
  it("gives a pushed page the whole compact frame after folding with a system bar edge", async () => {
    const { HOME, SETTINGS_FEEDBACK } = BACK_DESTINATION;
    const DRAFT = "feedback draft";
    const SCROLL = "feedback scroll";
    const ROOM = "feedback pane width";
    const MESSAGE = "Window closes over the form";
    const Detail = () => {
      const [draft, setDraft] = useState("");
      const width = usePaneWidth();
      const deviceClass = useDeviceClass();
      return (
        <ScrollView testID={SCROLL}>
          <Text>{deviceClass}</Text>
          <Text testID={ROOM}>{width}</Text>
          <TextInput testID={DRAFT} value={draft} onChangeText={setDraft} />
        </ScrollView>
      );
    };

    mockEdge = APPLE_EDGE.TRAILING;
    await setWindow(WINDOWS.duoInner);
    await renderRouter(
      {
        [LAYOUT]: () => (
          <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
        ),
        [HOME.route]: () => <Text>{HOME.route}</Text>,
        [SETTINGS_FEEDBACK.route]: Detail,
      },
      {
        initialUrl: HOME.href,
        wrapper: ({ children }) => (
          <ThemeProvider>
            <View testID={ROOT} style={{ flex: 1 }}>
              {children}
            </View>
          </ThemeProvider>
        ),
      }
    );
    await act(() => router.push(SETTINGS_FEEDBACK.href));
    expect(screen.getByText(DEVICE_CLASS.EXPANDED)).toBeOnTheScreen();
    expect(screen.getByTestId(SIDE_RAIL_PART.COLUMN)).toBeOnTheScreen();
    expect(screen.getByTestId(ROOM)).toHaveTextContent(String(WINDOWS.duoInner.width - RAIL));
    const scroll = screen.getByTestId(SCROLL);
    await fireEvent.changeText(screen.getByTestId(DRAFT), MESSAGE);

    const { width } = WINDOWS.duoOuter;
    await setWindow(WINDOWS.duoOuter);
    expect(screen.getByText(DEVICE_CLASS.COMPACT)).toBeOnTheScreen();
    expect(screen.getByDisplayValue(MESSAGE)).toBeOnTheScreen();
    expect(screen.getByTestId(SCROLL)).toBe(scroll);
    expect({
      span: (await spans(width, AppDirection.LTR)).span(screen.getByTestId(PANE_PART.END)),
      room: screen.getByTestId(ROOM).props.children,
      sideTabs: screen.queryAllByRole("tab").length,
    }).toEqual({ span: { left: 0, width }, room: width, sideTabs: 0 });

    await setWindow(WINDOWS.duoInner);
    expect(screen.getByTestId(SIDE_RAIL_PART.COLUMN)).toBeOnTheScreen();
    expect(screen.getByDisplayValue(MESSAGE)).toBeOnTheScreen();
    expect(screen.getByTestId(SCROLL)).toBe(scroll);
  });

  // A second tabs screen over the page would leave the page under it.
  it.each([
    ["another tab", "a11y.tab.athkar", BACK_DESTINATION.ATHKAR],
    ["the open tab", "a11y.tab.home", BACK_DESTINATION.HOME],
  ] as const)("closes the page when %s is pressed", async (_name, label, tab) => {
    const { HOME, ATHKAR, SETTINGS_FEEDBACK } = BACK_DESTINATION;
    await setWindow(IPAD_TURNED);
    const app = await renderRouter(
      {
        [LAYOUT]: () => (
          <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
        ),
        [`${TAB_GROUP}/${LAYOUT}`]: () => (
          <Tabs tabBar={() => null}>
            <Tabs.Screen name="index" />
            <Tabs.Screen name={OpeningTab.ATHKAR} />
          </Tabs>
        ),
        [HOME.route]: () => <Text>{HOME.route}</Text>,
        [ATHKAR.route]: () => <Text>{ATHKAR.route}</Text>,
        [SETTINGS_FEEDBACK.route]: () => <Text>{SETTINGS_FEEDBACK.route}</Text>,
      },
      { initialUrl: HOME.href as string, wrapper: ThemeProvider }
    );
    await act(() => router.push(SETTINGS_FEEDBACK.href));
    const rail = within(screen.getByTestId(SIDE_RAIL_PART.RAIL));

    await act(() => fireEvent.press(rail.getByRole("tab", { name: i18n.t(label) })));

    const root = app.getRouterState()?.routes[0].state;
    expect(root?.routes.map(({ name }) => name)).toEqual([TAB_GROUP]);
    expect(screen.getByText(tab.route)).toBeOnTheScreen();
  });

  it("keeps them in a rail on a wide window", async () => {
    await setWindow(IPAD_TURNED);
    await renderPage();

    expect(screen.getByTestId(PANE_PART.END)).toBeOnTheScreen();
    const rail = within(screen.getByTestId(SIDE_RAIL_PART.RAIL));
    expect(rail.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(BAR_TABS);
    expect(screen.queryByTestId(TAB_BAR_ITEM_PART.TRACK)).toBeNull();
  });

  it.each([true, false])(
    "uses the bar for a horizontal division only when it occludes (%s)",
    async (occludesContent) => {
      await setWindow(IPAD_TURNED);
      await reportRegions([
        {
          kind: REGION_KIND.DIVISION,
          frame: { x: 0, y: IPAD_TURNED.height / 2, width: IPAD_TURNED.width, height: 24 },
          occludesContent,
        },
      ]);
      await renderPage({ withFold: true });

      if (occludesContent) {
        expect(screen.getByTestId(TAB_BAR_ITEM_PART.TRACK)).toBeOnTheScreen();
        expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
      } else {
        expect(screen.getByTestId(SIDE_RAIL_PART.RAIL)).toBeOnTheScreen();
      }
    }
  );

  it("keeps them in the bar where two panes fit but the rail does not", async () => {
    await setWindow(WINDOWS.pixelFold);
    await renderPage();

    expect(screen.getByTestId(PANE_PART.END)).toBeOnTheScreen();
    expect(screen.getByTestId(TAB_BAR_ITEM_PART.TRACK)).toBeOnTheScreen();
    expect(tabNames()).toEqual(BAR_TABS);
    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
  });

  it("puts them in Apple's side column on the Duo, not beside it", async () => {
    mockEdge = APPLE_EDGE.TRAILING;
    await setWindow(DUO_TURNED);
    await renderPage();

    expect(screen.getByTestId(SIDE_RAIL_PART.COLUMN)).toBeOnTheScreen();
    expect(tabNames()).toEqual(BAR_TABS);
    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
    expect(screen.queryByTestId(TAB_BAR_ITEM_PART.TRACK)).toBeNull();
  });

  it("draws no tabs on a phone, where the page stands alone", async () => {
    await renderPage();

    expect(screen.queryAllByRole("tab")).toEqual([]);
    expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
  });
  it.each([AppDirection.LTR, AppDirection.RTL])(
    "lays the rail on the reading start and the pair beside it (%s)",
    async (direction) => {
      const { width } = IPAD_TURNED;
      await setWindow(IPAD_TURNED);
      await renderPage({ isRTL: direction === AppDirection.RTL });

      const at = await spans(width, direction);
      const ltr = direction === AppDirection.LTR;
      expect(at.span(screen.getByTestId(SIDE_RAIL_PART.RAIL))).toEqual({
        left: ltr ? 0 : width - RAIL,
        width: RAIL,
      });
      const start = at.span(screen.getByTestId(PANE_PART.START));
      const end = at.span(screen.getByTestId(PANE_PART.END));
      expect(ltr ? start.left : end.left).toBeGreaterThanOrEqual(ltr ? RAIL : 0);
      expect(ltr ? end.left + end.width : start.left + start.width).toBeLessThanOrEqual(
        ltr ? width : width - RAIL
      );
    }
  );

  it.each([
    { edge: APPLE_EDGE.LEADING, direction: AppDirection.LTR, atLeft: true },
    { edge: APPLE_EDGE.TRAILING, direction: AppDirection.LTR, atLeft: false },
    { edge: APPLE_EDGE.LEADING, direction: AppDirection.RTL, atLeft: false },
    { edge: APPLE_EDGE.TRAILING, direction: AppDirection.RTL, atLeft: true },
  ] as const)(
    "puts the Duo's column on Apple's $edge side ($direction)",
    async ({ edge, direction, atLeft }) => {
      mockEdge = edge;
      const { width } = DUO_TURNED;
      await setWindow(DUO_TURNED);
      await renderPage({ isRTL: direction === AppDirection.RTL });

      const column = (await spans(width, direction)).span(
        screen.getByTestId(SIDE_RAIL_PART.COLUMN)
      );
      expect(column.left).toBe(atLeft ? 0 : width - column.width);
    }
  );

  it("keeps the live bar's floor when an inactive bar lays out and unmounts", async () => {
    const REMOVE = "remove outgoing bar";
    const Bars = () => {
      const [outgoing, setOutgoing] = useState(true);
      return (
        <TabsBesideContext value={{ placement: { place: TAB_PLACE.BAR } }}>
          <RouteTabs>
            <View />
          </RouteTabs>
          {outgoing && (
            <AppHiddenContext value>
              <RouteTabs>
                <View />
              </RouteTabs>
            </AppHiddenContext>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={REMOVE}
            onPress={() => setOutgoing(false)}
          />
        </TabsBesideContext>
      );
    };
    await setWindow(WINDOWS.pixelFold);
    await renderRouter({ index: Bars }, { wrapper: ThemeProvider });
    const [live, stale] = screen.getAllByTestId(SIDE_RAIL_PART.BAR);
    const layout = (height: number) => ({
      nativeEvent: { layout: { x: 0, y: 0, width: 701, height } },
    });
    await act(() => fireEvent(live, "layout", layout(90)));
    await act(() => fireEvent(stale, "layout", layout(60)));
    const afterLayout = useToastFloorStore.getState().floor;
    await act(() => fireEvent.press(screen.getByRole("button", { name: REMOVE })));
    expect([afterLayout, useToastFloorStore.getState().floor]).toEqual([90, 90]);
  });

  // The toast rises over the bar that floats over the page.
  it("lifts the toast over the bar over a page, and lets it down when the page goes", async () => {
    await setWindow(WINDOWS.pixelFold);
    await renderPage();

    await act(() =>
      fireEvent(screen.getByTestId(SIDE_RAIL_PART.BAR), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 701, height: 90 } },
      })
    );
    expect(useToastFloorStore.getState().floor).toBe(90);

    await screen.unmount();
    expect(useToastFloorStore.getState().floor).toBe(0);
  });
});
