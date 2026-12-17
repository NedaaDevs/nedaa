// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { Text, View } from "react-native";
import { Stack } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { act, fireEvent, within } from "@testing-library/react-native";
import { getTokenValue } from "tamagui";
import type { VerticalBarEdgeIOS } from "expo-status-bar";

import { PANE_PART } from "@/components/ui/pane-pair";
import { APPLE_EDGE, SIDE_RAIL_PART } from "@/components/ui/side-rail";
import { TAB_BAR_ITEM_PART } from "@/components/ui/tab-bar-item";
import { ScreenSky } from "@/components/ui/sky-background";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import i18n from "@/localization/i18n";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { AppDirection } from "@/enums/app";
import { useToastFloorStore } from "@/stores/toastFloor";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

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
const renderPage = ({ isRTL = false }: { isRTL?: boolean } = {}) =>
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
            {children}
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
  mockEdge = null;
  useToastFloorStore.setState({ floor: 0 });
  await setWindow(PHONE);
});

describe("the tabs while a page is open beside its list", () => {
  it("keeps them in a rail on a wide window", async () => {
    await setWindow(IPAD_TURNED);
    await renderPage();

    expect(screen.getByTestId(PANE_PART.END)).toBeOnTheScreen();
    const rail = within(screen.getByTestId(SIDE_RAIL_PART.RAIL));
    expect(rail.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(BAR_TABS);
    expect(screen.queryByTestId(TAB_BAR_ITEM_PART.TRACK)).toBeNull();
  });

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
