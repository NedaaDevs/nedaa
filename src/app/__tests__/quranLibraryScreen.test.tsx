import { act, within } from "@testing-library/react-native";
import { View } from "react-native";

import QuranHighlightsScreen from "@/app/quran-highlights";
import QuranLibraryScreen from "@/app/quran-library";
import { renderRouter, screen } from "expo-router/testing-library";

import i18n from "@/localization/i18n";
import { PANE_PART } from "@/components/ui/pane-pair";
import { PANES } from "@/constants/Panes";
import { paneLayout } from "@/utils/paneLayout";
import { EXPANDED_WIDTH } from "@/components/ui/expanded";
import { HIGHLIGHT_COLOR_ORDER, QURAN_LIBRARY_TAB } from "@/constants/Quran";
import { AppDirection } from "@/enums/app";
import { useQuranStore } from "@/stores/quran";
import { controlProblems } from "@/test-helpers/controls";
import { reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { styleOf } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";
import { DUO_FOLD, FoldingTheme, TURNED_DUO } from "@/test-helpers/wideWindows";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);
jest.mock("@/app/quran-browse", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return { BrowseIndex: () => <MockText>browse-index</MockText> };
});
jest.mock("@/components/quran/library/BookmarksTab", () => ({ BookmarksTab: () => null }));
jest.mock("@/components/quran/library/HighlightsTab", () => ({ HighlightsTab: () => null }));
jest.mock("@/components/quran/library/KhatmahTab", () => ({ KhatmahTab: () => null }));
jest.mock("@/components/quran/library/GuideTab", () => ({ GuideTab: () => null }));

const ROUTE = "quran-library";
const INDEX_TAB = QURAN_LIBRARY_TAB.INDEX;
const DRAWER_ONLY_TAB = QURAN_LIBRARY_TAB.REMINDERS;

const ROOT = "root";
const HIGHLIGHTS_ROUTE = "quran-highlights";
const WINDOWS_BOTH_WAYS = WINDOW_ROWS.flatMap((window) =>
  [false, true].map((isRTL) => ({ window, isRTL }))
);

const libraryWindows = [
  { ...PHONE, width: 390, name: "390-point phone", orientation: "upright" },
  ...WINDOW_ROWS,
].flatMap((window) =>
  [false, true].map((isRTL) => ({
    window,
    isRTL,
    layout: paneLayout({ width: window.width, insets: { left: 0, right: 0 }, textScale: 1 }),
  }))
);
const phoneLibraryWindows = libraryWindows.filter(({ layout }) => layout.panes === PANES.ONE);
const wideLibraryWindows = libraryWindows.filter(({ layout }) => layout.panes === PANES.TWO);

const renderRoute = (route: string, Screen: () => React.JSX.Element, isRTL = false) =>
  renderRouter(
    {
      [route]: () => (
        <ThemeProvider isRTL={isRTL}>
          <View testID={ROOT} style={{ flex: 1 }}>
            <Screen />
          </View>
        </ThemeProvider>
      ),
    },
    { initialUrl: `/${route}` }
  );

const renderLibrary = (isRTL = false) => renderRoute(ROUTE, QuranLibraryScreen, isRTL);

const layOut = (width: number, isRTL: boolean) =>
  layOutHost(screen.getByTestId(ROOT), {
    width,
    direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });

const back = () => screen.getByRole("button", { name: i18n.t("common.back") });

describe("QuranLibraryScreen", () => {
  afterEach(async () => {
    useQuranStore.setState({ libraryTab: INDEX_TAB });
    await setWindow(PHONE);
  });

  it.each(phoneLibraryWindows)(
    "keeps the header, content and tabs in one column on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderLibrary(isRTL);
      const { span } = await layOut(window.width, isRTL);
      const column = cappedSpan(window, EXPANDED_WIDTH.COLUMN);
      const tabs = screen.getAllByRole("tab");

      expect(span(back().parent!)).toEqual(column);
      expect(span(screen.getByText("browse-index").parent!)).toEqual(column);
      expect(span(tabs[0].parent!)).toEqual(column);
      // The first tab starts the row, at the right edge when right-to-left.
      const first = span(tabs[0]);
      expect(isRTL ? first.left + first.width : first.left).toBe(
        isRTL ? column.left + column.width : column.left
      );
    }
  );

  it.each(wideLibraryWindows)(
    "places the sections before the list on $window.name $window.orientation, RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderLibrary(isRTL);
      const { span } = await layOut(window.width, isRTL);
      const start = screen.getByTestId(PANE_PART.START);
      const end = screen.getByTestId(PANE_PART.END);
      expect(within(start).getAllByRole("tab")).toHaveLength(4);
      expect(within(start).getByRole("button", { name: i18n.t("common.back") })).toBe(back());
      expect(within(end).getByText("browse-index")).toBeTruthy();
      expect(within(end).queryByRole("tab")).toBeNull();
      const first = span(start);
      const last = span(end);
      expect(isRTL ? last.left + last.width : first.left + first.width).toBeLessThan(
        isRTL ? first.left : last.left
      );
    }
  );

  it.each(wideLibraryWindows)(
    "gives the list the room its sections do not need on $window.name $window.orientation, RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderLibrary(isRTL);
      const { span } = await layOut(window.width, isRTL);
      const sections = span(screen.getByTestId(PANE_PART.START)).width;
      const list = span(screen.getByTestId(PANE_PART.END)).width;

      expect(sections).toBe(200);
      expect(list).toBe(Math.min(window.width - 216, EXPANDED_WIDTH.COLUMN));
    }
  );

  it("parts the sections and the list at a fold", async () => {
    await setWindow(TURNED_DUO);
    await renderRouter(
      { [ROUTE]: QuranLibraryScreen },
      { initialUrl: `/${ROUTE}`, wrapper: FoldingTheme }
    );
    await reportRegions([DUO_FOLD]);

    expect(styleOf(screen.getByTestId(PANE_PART.START))?.width).toBe(455.5);
    expect(styleOf(screen.getByTestId(PANE_PART.PAIR))?.gap).toBe(40);
    expect(styleOf(screen.getByTestId(PANE_PART.END))?.width).toBe(455.5);
    expect(controlProblems()).toEqual([]);
    await act(async () => resetRegions());
  });

  it("reads back before the tabs, each tab at least 44 high", async () => {
    await renderLibrary();
    const tabs = screen.getAllByRole("tab");

    expect(screen.getAllByRole(/^(button|tab)$/)).toEqual([back(), ...tabs]);
    tabs.forEach((tab) => expect(styleOf(tab)?.minHeight).toBeGreaterThanOrEqual(44));
  });

  it("opens the index when the stored tab is one this screen does not show", async () => {
    useQuranStore.setState({ libraryTab: DRAWER_ONLY_TAB });
    await renderLibrary();

    expect(screen.getByText("browse-index")).toBeTruthy();
    expect(
      screen.getByRole("tab", { name: i18n.t("quran.library.index") }).props.accessibilityState
    ).toEqual({ selected: true });
  });
});

describe("QuranHighlightsScreen", () => {
  afterEach(() => setWindow(PHONE));

  const renameRows = () => screen.getAllByHintText(i18n.t("quran.highlight.renameHint"));

  it.each(WINDOWS_BOTH_WAYS)(
    "keeps the header and colour rows in one column on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderRoute(HIGHLIGHTS_ROUTE, QuranHighlightsScreen, isRTL);
      const { span } = await layOut(window.width, isRTL);
      const column = cappedSpan(window, EXPANDED_WIDTH.COLUMN);

      expect(span(back().parent!)).toEqual(column);
      expect(span(renameRows()[0].parent!)).toEqual(column);
    }
  );

  it("reads back, then one 44-high row for each colour", async () => {
    await renderRoute(HIGHLIGHTS_ROUTE, QuranHighlightsScreen);

    expect(renameRows()).toHaveLength(HIGHLIGHT_COLOR_ORDER.length);
    expect(screen.getAllByRole("button")).toEqual([back(), ...renameRows()]);
    renameRows().forEach((row) => expect(styleOf(row)?.minHeight).toBeGreaterThanOrEqual(44));
  });
});
