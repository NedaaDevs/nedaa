import { screen, userEvent } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import type { ReactNode } from "react";
import { View } from "react-native";

import QuranBrowseScreen, { BROWSE_INDEX_PART, BrowseIndex } from "@/app/quran-browse";
import { EXPANDED_WIDTH } from "@/components/ui/expanded";
import { QURAN_BROWSE_TAB } from "@/constants/Quran";
import { AppDirection } from "@/enums/app";
import i18n from "@/localization/i18n";
import { ThemeProvider, renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

const SHEET_LIST = "sheet-list";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
// Hizb 13 begins at 5:82, on V1 page 121, which begins on engine page 120.
const mockHizbs = [{ division: 13, surah: 5, ayah: 82, page: 121 }];
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAllSurahs: async () => [],
    getJuzStartPages: async () => [],
    getHizbStartPages: async () => mockHizbs,
    searchAyahs: async () => [],
  },
}));
// The sheet's own scroller, marked so a test can tell it from a plain one.
jest.mock("@gorhom/bottom-sheet", () => {
  const { View: MockView } = jest.requireActual("react-native");
  return {
    BottomSheetScrollView: ({
      testID,
      children,
      ...rest
    }: {
      testID: string;
      children: ReactNode;
    }) => (
      <MockView testID={testID} accessibilityHint={SHEET_LIST} {...rest}>
        {children}
      </MockView>
    ),
  };
});

const list = () => screen.getByTestId(BROWSE_INDEX_PART.LIST);

const ROOT = "root";
const ROUTE = "quran-browse";
const WINDOWS_BOTH_WAYS = WINDOW_ROWS.flatMap((window) =>
  [false, true].map((isRTL) => ({ window, isRTL }))
);

const layOut = (width: number, isRTL: boolean) =>
  layOutHost(screen.getByTestId(ROOT), {
    width,
    direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });

describe("QuranBrowseScreen", () => {
  afterEach(() => setWindow(PHONE));

  it.each(WINDOWS_BOTH_WAYS)(
    "keeps the back link and list in one column on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderRouter(
        {
          [ROUTE]: () => (
            <ThemeProvider isRTL={isRTL}>
              <View testID={ROOT} style={{ flex: 1 }}>
                <QuranBrowseScreen />
              </View>
            </ThemeProvider>
          ),
        },
        { initialUrl: `/${ROUTE}` }
      );
      const { span } = await layOut(window.width, isRTL);
      const column = cappedSpan(window, EXPANDED_WIDTH.COLUMN);
      const back = screen.getByRole("button", { name: i18n.t("common.back") });

      expect(span(list())).toEqual(column);
      expect(span(back.parent!)).toEqual(column);
      // The link stands at the column's start edge, which right-to-left mirrors.
      const fromStart = isRTL
        ? column.left + column.width - span(back).left - span(back).width
        : span(back).left - column.left;
      expect(fromStart).toBeGreaterThanOrEqual(0);
      expect(fromStart).toBeLessThanOrEqual(16);
    }
  );
});

describe("BrowseIndex", () => {
  it("scrolls a plain list inset from the screen's edges on its own screen", async () => {
    await renderWithTheme(<BrowseIndex onNavigate={jest.fn()} />);

    expect(list().props.accessibilityHint).toBeUndefined();
    expect(list().props.contentContainerStyle).toMatchObject({ paddingHorizontal: 12 });
  });

  // The reader's drawer and go-to sheet draw the index in their own width.
  it.each(WINDOWS_BOTH_WAYS)(
    "fills what holds it on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderWithTheme(
        <View testID={ROOT}>
          <BrowseIndex onNavigate={jest.fn()} />
        </View>,
        { isRTL }
      );
      const { span } = await layOut(window.width, isRTL);

      expect(span(list())).toEqual({ left: 0, width: window.width });
      await setWindow(PHONE);
    }
  );

  it("scrolls through the sheet and takes the sheet's inset inside one", async () => {
    await renderWithTheme(<BrowseIndex onNavigate={jest.fn()} inSheet />);

    expect(list().props.accessibilityHint).toBe(SHEET_LIST);
    expect(list().props.contentContainerStyle).toMatchObject({ paddingHorizontal: 0 });
  });

  it("opens a hizb on the engine page that prints its first ayah", async () => {
    const onNavigate = jest.fn();
    await renderWithTheme(
      <BrowseIndex onNavigate={onNavigate} initialTab={QURAN_BROWSE_TAB.HIZB} />
    );

    await userEvent.setup().press(await screen.findByLabelText(/^Hizb 13/));

    expect(onNavigate).toHaveBeenCalledWith(121, 121);
  });
});
