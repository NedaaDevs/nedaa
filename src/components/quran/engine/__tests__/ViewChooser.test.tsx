import { act, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, Text } from "react-native";

import config from "../../../../../tamagui.config";

import SimpleChrome from "@/components/quran/engine/chrome/SimpleChrome";
import { TRAY_ORDER, TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import ViewChooser, { VIEW_TILE } from "@/components/quran/engine/ViewChooser";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { MushafVersion, QuranTheme, type QuranThemeType } from "@/enums/quran";
import { AppLocale, AppMode, TextSize } from "@/enums/app";
import { ReaderView, TrayItem } from "@/enums/quranReader";
import { useReaderView } from "@/hooks/useReaderView";
import { useScreenReader } from "@/hooks/useScreenReader";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { BOTTOM_SHEET_PART, modalProps } from "@/test-helpers/bottomSheetMock";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { modalAround } from "@/test-helpers/screenReaderModal";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));

const t = i18n.t.bind(i18n);
const SHOWN = "reader-view-shown";
// The reader behind the open sheet, hidden from a screen reader.
const behind = { includeHiddenElements: true };
const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) });
const selected = (name: string) => radio(name).props.accessibilityState?.selected;
const sheetScrolls = () =>
  screen.container.queryAll((node) => node.props.nativeID === "bottom-sheet-scroll-view").length >
  0;

// The reader behind the chooser, showing the view it draws.
const Reader = () => {
  const reader = useReaderView();
  return (
    <>
      <Text testID={SHOWN}>{reader.view}</Text>
      <ViewChooser choice={reader} />
    </>
  );
};

const openReader = async (theme: TestTheme = AppMode.LIGHT) => {
  await act(() => useQuranReaderStore.persist.rehydrate());
  return renderWithTheme(<Reader />, { theme });
};

beforeEach(() => {
  mockFontScale = 1;
  jest.mocked(useScreenReader).mockReturnValue(false);
  usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
  useQuranReaderStore.setState({ view: null, pageTone: null });
  useQuranStore.setState({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
  resetMemoryKv();
});

describe("ViewChooser", () => {
  it("opens over the reader while no view is chosen", async () => {
    await openReader();

    expect(screen.getByRole("button", { name: t("quran.reader.view.start") })).toBeOnTheScreen();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("draws Simple with the tray buttons Simple shows", async () => {
    await openReader();
    // The drawing is hidden from screen readers; the query looks past that.
    const tiles = screen.getAllByTestId(VIEW_TILE.SIMPLE, { includeHiddenElements: true });

    // Simple itself, offered every tray action, Hide ayahs too.
    const tray = Object.fromEntries(TRAY_ORDER.map((item) => [item, jest.fn()]));
    await renderWithTheme(
      <SimpleChrome
        page={1}
        quranTheme={QuranTheme.SEPIA}
        onGoTo={jest.fn()}
        actions={{ onBack: jest.fn(), tray }}>
        {() => null}
      </SimpleChrome>
    );
    const buttons = TRAY_ORDER.filter((item) =>
      screen.queryByTestId(`${TRAY_PART.ACTIONS}-${item}`)
    );

    expect(buttons).toHaveLength(tiles.length);
    expect(buttons).not.toContain(TrayItem.HIDE);
  });

  it("stays shut once a view is chosen", async () => {
    useQuranReaderStore.setState({ view: ReaderView.FULL });
    await openReader();

    expect(screen.queryByRole("button", { name: t("quran.reader.view.start") })).toBeNull();
    expect(screen.getByTestId(SHOWN)).toHaveTextContent(ReaderView.FULL);
  });

  it("selects Full first, and marks it suggested in words", async () => {
    await openReader();

    expect(selected(t("quran.reader.view.full"))).toBe(true);
    expect(radio(t("quran.reader.view.full"))).toHaveTextContent(
      new RegExp(t("quran.reader.view.suggestedView"))
    );
    expect(radio(t("quran.reader.view.simple"))).not.toHaveTextContent(
      new RegExp(t("quran.reader.view.suggestedView"))
    );
  });

  // The view is feminine in Arabic, and the label agrees with it.
  it("says it suggests the view in the way Arabic does", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await openReader();

      expect(radio(t("quran.reader.view.full"))).toHaveTextContent(/ننصح بها/);
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  it.each([
    ["large phone text", () => (mockFontScale = 1.3)],
    ["a screen reader", () => jest.mocked(useScreenReader).mockReturnValue(true)],
    ["the largest app text", () => usePreferencesStore.setState({ textSize: TextSize.MAX })],
  ])("selects Simple first for %s", async (_case, given) => {
    given();
    await openReader();

    expect(selected(t("quran.reader.view.simple"))).toBe(true);
    expect(screen.getByTestId(SHOWN, behind)).toHaveTextContent(ReaderView.SIMPLE);
  });

  it("holds its suggestion while open, though the phone's text size changes", async () => {
    await openReader();

    mockFontScale = 1.3;
    await screen.rerender(<Reader />);

    expect(selected(t("quran.reader.view.full"))).toBe(true);
    expect(radio(t("quran.reader.view.full"))).toHaveTextContent(
      new RegExp(t("quran.reader.view.suggestedView"))
    );
  });

  // A kept view ends the hold, so a later question suggests afresh.
  it("lets its suggestion go once a view is kept", async () => {
    await openReader();
    await act(() => useQuranReaderStore.setState({ view: ReaderView.FULL }));
    await screen.rerender(<Reader />);

    mockFontScale = 1.3;
    await act(() => useQuranReaderStore.setState({ view: null }));
    await screen.rerender(<Reader />);

    expect(selected(t("quran.reader.view.simple"))).toBe(true);
  });

  it.each<[TestTheme, QuranThemeType, TestTheme]>([
    [AppMode.DARK, QuranTheme.SEPIA, AppMode.LIGHT],
    [AppMode.LIGHT, QuranTheme.NEDAA_DARK, AppMode.DARK],
  ])("on a %s phone with %s paper reads in the %s scheme", async (phone, quranTheme, expected) => {
    useQuranStore.setState({ quranTheme, quranThemeOverride: true });
    await openReader(phone);

    const title = screen.getByRole("header", { name: t("quran.reader.view.title") });
    expect(StyleSheet.flatten(title.props.style).color).toBe(config.themes[expected].fg.val);
  });

  it("tries a pick on the reader behind it before it is kept", async () => {
    await openReader();

    await userEvent.setup().press(radio(t("quran.reader.view.simple")));

    expect(screen.getByTestId(SHOWN, behind)).toHaveTextContent(ReaderView.SIMPLE);
    expect(useQuranReaderStore.getState().view).toBeNull();
  });

  it("keeps the pick on Start reading", async () => {
    await openReader();
    const user = userEvent.setup();

    await user.press(radio(t("quran.reader.view.simple")));
    await user.press(screen.getByRole("button", { name: t("quran.reader.view.start") }));

    expect(useQuranReaderStore.getState().view).toBe(ReaderView.SIMPLE);
  });

  it("keeps the selected view when swiped away", async () => {
    await openReader();

    await act(() => modalProps.mock.lastCall?.[0].onDismiss?.());

    expect(useQuranReaderStore.getState().view).toBe(ReaderView.FULL);
  });

  // Today's reader shows Sepia here, as the edition's dark pages are not saved.
  it("wears the engine's Night page on a dark pick", async () => {
    useQuranStore.setState({
      quranTheme: QuranTheme.NEDAA_DARK,
      quranThemeOverride: true,
      currentVersion: MushafVersion.V4,
      versionDownloads: {},
    });
    await openReader();

    expect(screen.getByTestId(BOTTOM_SHEET_PART.BACKGROUND)).toHaveStyle({
      backgroundColor: QURAN_THEME_COLORS[QuranTheme.NEDAA_DARK].background,
    });
  });

  it("scrolls at the largest app text, and fits its content otherwise", async () => {
    await openReader();
    expect(sheetScrolls()).toBe(false);

    await act(() => usePreferencesStore.setState({ textSize: TextSize.MAX }));

    expect(sheetScrolls()).toBe(true);
    expect(screen.getByRole("button", { name: t("quran.reader.view.start") })).toBeOnTheScreen();
  });

  it("says where to switch later", async () => {
    await openReader();

    expect(screen.getByText(t("quran.reader.view.foot"))).toBeOnTheScreen();
  });

  it("keeps a screen reader inside, starting at its title", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockClear();
    await openReader();
    const title = screen.getByRole("header", { name: t("quran.reader.view.title") });

    expect(modalAround(title)).not.toBeNull();
    expect(focus.mock.calls.map(([node]) => node)).toContainEqual(
      expect.objectContaining({ props: expect.objectContaining({ accessibilityRole: "header" }) })
    );
    focus.mockRestore();
  });
});
