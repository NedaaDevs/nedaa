import { act, screen, userEvent } from "@testing-library/react-native";
import { createRef, type ReactNode } from "react";
import { Pressable, StyleSheet, type ViewInstance } from "react-native";

import type { ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import SimpleChrome, { SIMPLE_CHROME_PART } from "@/components/quran/engine/chrome/SimpleChrome";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { QuranTheme } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { refTestID } from "@/test-helpers/hostRef";
import { renderWithTheme } from "@/test-helpers/theme";
import { juzForPage } from "@/utils/juz";
import { formatNumberToLocale } from "@/utils/number";
import { CHROME_HIDE_AFTER_MS } from "@/utils/readerGestures";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ open, children }: { open?: boolean; children: ReactNode }) =>
    open === false ? null : children,
}));
// Go to's index, as one row that picks page 50.
jest.mock("@/app/quran-browse", () => {
  const { Pressable: MockPressable, Text: MockText } = jest.requireActual("react-native");
  return {
    BrowseIndex: ({ onNavigate }: { onNavigate: (page: number) => void }) => (
      <MockPressable accessibilityRole="button" onPress={() => onNavigate(50)}>
        <MockText>surah 3</MockText>
      </MockPressable>
    ),
  };
});

const PAGE = 42;
const PAGE_LABEL = "page";
const STATUS_BAR_HEIGHT = 47;
const SIMPLE_BUTTON_HEIGHT = 64;

const actions = (): ChromeActions => ({
  onBack: jest.fn(),
  onSearch: jest.fn(),
  onShownChange: jest.fn(),
  tray: { [TrayItem.INDEX]: jest.fn(), [TrayItem.SETTINGS]: jest.fn() },
});

const chromeWith = (chromeActions = actions(), onGoTo = jest.fn(), notice?: ReactNode) => (
  <SimpleChrome
    page={PAGE}
    quranTheme={QuranTheme.LIGHT}
    onGoTo={onGoTo}
    actions={chromeActions}
    notice={notice}>
    {(onTap) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={PAGE_LABEL}
        onPress={() => onTap()}
      />
    )}
  </SimpleChrome>
);

const titleName = () =>
  i18n.t("a11y.quran.chromeTitle", {
    surah: localizedSurahName(2),
    juz: formatNumberToLocale(String(juzForPage(PAGE))),
    page: formatNumberToLocale(String(PAGE)),
  });

const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const indexName = () => i18n.t("quran.library.index");
const settingsName = () => i18n.t("settings.title");

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("SimpleChrome", () => {
  it("shows the notice over the page", async () => {
    const notice = <Pressable accessibilityRole="button" accessibilityLabel="back" />;
    await renderWithTheme(chromeWith(actions(), jest.fn(), notice));
    expect(screen.getByRole("button", { name: "back" })).toBeOnTheScreen();
  });

  it("hands a sheet's opener the large button that opened it", async () => {
    const opener = createRef<ViewInstance>();
    const trayOpeners = { [TrayItem.SETTINGS]: opener };
    await renderWithTheme(chromeWith({ ...actions(), trayOpeners }));

    expect(refTestID(opener.current)).toBe(`${TRAY_PART.ACTIONS}-${TrayItem.SETTINGS}`);
  });

  it("keeps its bars through taps and time", async () => {
    await renderWithTheme(chromeWith());

    await user().press(screen.getByRole("button", { name: PAGE_LABEL }));
    await act(() => jest.advanceTimersByTime(CHROME_HIDE_AFTER_MS * 2));

    expect(screen.getByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeOnTheScreen();
    expect(screen.getByTestId(SIMPLE_CHROME_PART.BOTTOM_BAR)).toBeOnTheScreen();
  });

  it("sets the page between its bars rather than under them", async () => {
    await renderWithTheme(chromeWith());

    for (const part of [SIMPLE_CHROME_PART.TOP_BAR, SIMPLE_CHROME_PART.BOTTOM_BAR]) {
      const style = StyleSheet.flatten(screen.getByTestId(part).props.style) ?? {};
      expect(style.position).not.toBe("absolute");
    }
  });

  // The bars run to the screen's edges, so no corner is rounded.
  it("draws its bars square, edge to edge", async () => {
    await renderWithTheme(chromeWith());

    for (const part of [SIMPLE_CHROME_PART.TOP_BAR, SIMPLE_CHROME_PART.BOTTOM_BAR]) {
      const style = StyleSheet.flatten(screen.getByTestId(part).props.style) ?? {};
      expect(style.borderRadius ?? 0).toBe(0);
    }
  });

  it("tells the screen its bars show, and that it left", async () => {
    const chromeActions = actions();
    const { unmount } = await renderWithTheme(chromeWith(chromeActions));
    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(true);

    await act(() => unmount());

    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(null);
  });

  it("leaves Search to the Index", async () => {
    await renderWithTheme(chromeWith());

    expect(screen.queryByRole("button", { name: i18n.t("a11y.quran.chromeSearch") })).toBeNull();
  });

  it("names each large button by its visible word and runs its action", async () => {
    const chromeActions = actions();
    await renderWithTheme(chromeWith(chromeActions));

    for (const [name, item] of [
      [indexName(), TrayItem.INDEX],
      [settingsName(), TrayItem.SETTINGS],
    ] as const) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveTextContent(name);
      expect(StyleSheet.flatten(button.props.style).minHeight).toBe(SIMPLE_BUTTON_HEIGHT);
      await user().press(button);
      expect(chromeActions.tray[item]).toHaveBeenCalledTimes(1);
    }
  });

  it("opens Go to from the title and jumps to the page picked", async () => {
    const onGoTo = jest.fn();
    await renderWithTheme(chromeWith(actions(), onGoTo));

    await user().press(screen.getByRole("button", { name: titleName() }));
    await user().press(screen.getByRole("button", { name: "surah 3" }));

    expect(onGoTo).toHaveBeenCalledWith(50, undefined);
  });

  it("reads the top bar, then the page, then the large buttons", async () => {
    await renderWithTheme(chromeWith());

    const names = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);

    expect(names).toEqual([
      i18n.t("common.back"),
      titleName(),
      PAGE_LABEL,
      indexName(),
      settingsName(),
    ]);
  });

  it("reads the player row before the large buttons, in its bottom bar", async () => {
    const bar = <Pressable accessibilityRole="button" accessibilityLabel="player" />;
    await renderWithTheme(
      chromeWith({ ...actions(), player: ({ children }) => children({ bar, shows: true }) })
    );

    const names = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);
    expect(names.slice(-3)).toEqual(["player", indexName(), settingsName()]);
    expect(screen.getByTestId(SIMPLE_CHROME_PART.BOTTOM_BAR)).toContainElement(
      screen.getByLabelText("player")
    );
  });

  it.each([
    ["pads its own top", null, 0],
    ["draws under the status bar", STATUS_BAR_HEIGHT, STATUS_BAR_HEIGHT],
  ])("clears the status bar when the screen %s", async (_case, context, padding) => {
    await renderWithTheme(
      <UnderStatusBarContext value={context}>{chromeWith()}</UnderStatusBarContext>
    );

    const style = StyleSheet.flatten(screen.getByTestId(SIMPLE_CHROME_PART.TOP_BAR).props.style);
    expect(style.paddingTop).toBe(padding);
  });
});
