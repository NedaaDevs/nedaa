import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { createRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, type HostInstance } from "react-native";
import { getTokenValue } from "tamagui";

import config from "../../../../../../tamagui.config";

import EngineSettingsSheet from "@/components/quran/engine/settings/EngineSettingsSheet";
import { PAGE_COLOUR_PART } from "@/components/quran/engine/settings/PageColourRow";
import { READING_PART } from "@/components/quran/engine/settings/ReadingRow";
import ReaderControlsSection from "@/components/quran/settings/ReaderControlsSection";
import { PREFERENCES_STORE_KEY, QURAN_READER_STORE_KEY } from "@/constants/DB";
import { AppDirection, AppLocale, AppMode } from "@/enums/app";
import {
  DownloadStatus,
  MushafVersion,
  QuranTheme,
  ReaderViewMode,
  ScrollDirection,
  type QuranThemeType,
} from "@/enums/quran";
import { EngineMushaf, PageTone, ReaderView } from "@/enums/quranReader";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { QuranDownload } from "@/services/quran-download";
import { modalProps, sheetScrollerOf } from "@/test-helpers/bottomSheetMock";
import { mushafChoice } from "@/test-helpers/engineMushafChoices";
import { memoryKv } from "@/test-helpers/memoryKvStore";
import { hostNodesIn, styleOf } from "@/test-helpers/text";
import { modalAround } from "@/test-helpers/screenReaderModal";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";
import { layOutHost, YOGA_ERRATA } from "@/test-helpers/yogaPlacement";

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
const mockEngine = { status: jest.requireActual("@/enums/quran").DownloadStatus.COMPLETE };
jest.mock("@/hooks/useEngineData", () => ({
  useEngineData: () => ({
    state: { status: mockEngine.status, progress: 1 },
    sizeBytes: 0,
    spendsMobileData: false,
    offline: false,
    resumesOnline: true,
    download: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));
jest.mock("@/hooks/useSpendsMobileData", () => ({ useSpendsMobileData: () => false }));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => false }));
const mockMushafs: { mushafs: EngineMushafChoice[] } = { mushafs: [] };
jest.mock("@/hooks/useEngineMushafs", () => ({
  useEngineMushafs: () => ({
    ...mockMushafs,
    choose: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));
let mockAppIsDark = false;
const mockData = { tajweed: true };
const mockEngineState = {
  status: jest.requireActual("@/enums/quran").DownloadStatus.COMPLETE,
};
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    hasTajweed: () => mockData.tajweed,
    subscribe: () => () => {},
    snapshot: () => mockEngineState,
  },
}));
jest.mock("@/services/quran-download", () => ({
  QuranDownload: { deleteVersion: jest.fn(), deleteDark: jest.fn(), startDark: jest.fn() },
}));
jest.mock("@/hooks/useAppIsDark", () => ({ useAppIsDark: () => mockAppIsDark }));
// Whether two pages fit this screen; the rule has its own suite.
let mockTwoPagesFit = false;
jest.mock("@/hooks/useEngineReaderLayout", () => ({
  ...jest.requireActual("@/hooks/useEngineReaderLayout"),
  useEngineTwoPagesOffered: () => mockTwoPagesFit,
}));

const t = i18n.t.bind(i18n);
const radio = (name: string) => screen.getByRole("radio", { name });
const selected = (name: string) => radio(name).props.accessibilityState?.selected;

const renderSheet = () => renderWithTheme(<EngineSettingsSheet open onClose={jest.fn()} />);
const LegacyControls = () => <ReaderControlsSection chrome={useQuranChromeColors()} />;
const classicSwitch = () =>
  screen.getByRole("switch", { name: new RegExp(t("quran.settings.classicReader")) });
const sizeSwitch = () => screen.getByRole("switch", { name: t("quran.settings.largeControls") });
const statusBarSwitch = () =>
  screen.getByRole("switch", { name: new RegExp(`^${t("quran.settings.hideStatusBar")}`) });
const allSettings = () => screen.getByRole("button", { name: t("quran.settings.allSettings") });
const rows = () => {
  const header = screen.getByRole("header", { name: t("quran.settings.title") });
  const scroller = sheetScrollerOf(header)!;
  const sheet = within(scroller);
  const controls = [
    ...sheet.getAllByRole("header"),
    ...sheet.getAllByRole("switch"),
    ...sheet.queryAllByRole("button"),
  ];
  return hostNodesIn(scroller).filter((node) => controls.includes(node));
};

beforeEach(() => {
  mockAppIsDark = false;
  mockTwoPagesFit = false;
  mockEngine.status = DownloadStatus.COMPLETE;
  mockData.tajweed = true;
  mockMushafs.mushafs = [mushafChoice(EngineMushaf.MADINAH_1441, { chosen: true })];
  useQuranReaderStore.setState({ pageTone: null, view: ReaderView.FULL, hideStatusBar: true });
  usePreferencesStore.setState({ largeControls: false });
  useQuranStore.setState({
    quranTheme: QuranTheme.NEDAA_LIGHT,
    quranThemeOverride: false,
    readerMode: ReaderViewMode.MADINAH,
    scrollDirection: ScrollDirection.HORIZONTAL,
    fontSize: 24,
  });
});

// The phone's scheme against the page's colour: the text follows the page.
const PAGE_SCHEMES: [TestTheme, QuranThemeType, boolean, TestTheme][] = [
  [AppMode.DARK, QuranTheme.NEDAA_LIGHT, true, AppMode.LIGHT],
  [AppMode.DARK, QuranTheme.LIGHT, true, AppMode.LIGHT],
  [AppMode.DARK, QuranTheme.SEPIA, true, AppMode.LIGHT],
  [AppMode.LIGHT, QuranTheme.NEDAA_DARK, true, AppMode.DARK],
  [AppMode.DARK, QuranTheme.NEDAA_LIGHT, false, AppMode.DARK],
  [AppMode.LIGHT, QuranTheme.NEDAA_LIGHT, false, AppMode.LIGHT],
];

describe("EngineSettingsSheet text over its page", () => {
  it.each(PAGE_SCHEMES)(
    "on a %s phone with %s paper (picked: %s) reads in the %s scheme",
    async (phone, quranTheme, picked, expected) => {
      mockAppIsDark = phone === AppMode.DARK;
      useQuranStore.setState({ quranTheme, quranThemeOverride: picked });
      await renderWithTheme(<EngineSettingsSheet open onClose={jest.fn()} />, { theme: phone });
      const title = screen.getByRole("header", { name: t("quran.settings.title") });
      expect(StyleSheet.flatten(title.props.style).color).toBe(config.themes[expected].fg.val);
    }
  );
});

describe("EngineSettingsSheet", () => {
  it.each([ReaderView.SIMPLE, ReaderView.FULL])(
    "opens the %s rows with the choice of mushaf once there are two",
    async (view) => {
      useQuranReaderStore.setState({ view });
      const { unmount } = await renderSheet();
      const mushaf = { name: t("quran.mushaf.title") };
      expect(screen.queryByRole("header", mushaf)).toBeNull();
      await unmount();

      mockMushafs.mushafs.push(
        mushafChoice(EngineMushaf.MADINAH_1405, { status: DownloadStatus.IDLE })
      );
      await renderSheet();
      expect(screen.getAllByRole("header")[1]).toBe(screen.getByRole("header", mushaf));
    }
  );

  it("lists just the Simple rows in order and reveals the remaining settings in place", async () => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    await renderSheet();
    const user = userEvent.setup();
    const tajweed = screen.getByRole("switch", { name: t("quran.guide.category.tajweed") });
    const allName = t("quran.settings.allSettings");
    const all = screen.getByRole("button", { name: allName, expanded: false });
    expect(rows()).toEqual([...screen.getAllByRole("header"), tajweed, statusBarSwitch(), all]);
    expect(screen.getAllByRole("header").map((header) => header.children.join(""))).toEqual([
      t("quran.settings.title"),
      t("quran.reader.view.title"),
      t("quran.display.page"),
      t("quran.display.reading"),
    ]);

    await user.press(all);

    const back = screen.getByRole("button", { name: t("a11y.back"), expanded: true });
    expect(back).toBe(all);
    expect(rows().slice(4, 9)).toEqual([
      tajweed,
      statusBarSwitch(),
      back,
      screen.getByRole("switch", { name: t("quran.settings.showMutashabihatMarkers") }),
      screen.getByRole("switch", { name: t("quran.settings.largeControls") }),
    ]);
    expect(classicSwitch()).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: t("quran.settings.library") })).toBeOnTheScreen();
    expect(useQuranReaderStore.getState().view).toBe(ReaderView.SIMPLE);

    await user.press(back);

    expect(screen.getByRole("button", { name: allName, expanded: false })).toBe(all);
    expect(screen.getAllByRole("switch")).toEqual([tajweed, statusBarSwitch()]);
  });

  // Developer builds list their tools after these.
  it("lists the Full settings in order", async () => {
    await renderSheet();
    const headers = screen.getAllByRole("header").slice(0, 4);
    const expected = [
      ...headers,
      screen.getByRole("switch", { name: t("quran.guide.category.tajweed") }),
      statusBarSwitch(),
      screen.getByRole("switch", { name: t("quran.settings.showMutashabihatMarkers") }),
      sizeSwitch(),
      classicSwitch(),
    ];
    expect(rows().slice(0, expected.length)).toEqual(expected);
    expect(headers.map((header) => header.children.join(""))).toEqual([
      t("quran.settings.title"),
      t("quran.reader.view.title"),
      t("quran.display.page"),
      t("quran.display.reading"),
    ]);
  });

  it.each([ReaderView.SIMPLE, ReaderView.FULL])(
    "hides the status bar in the %s view until turned off",
    async (view) => {
      useQuranReaderStore.setState({ view });
      await renderSheet();
      expect(statusBarSwitch()).toBeChecked();
      expect(screen.getByText(t("quran.settings.hideStatusBarSummary"))).toBeOnTheScreen();

      await userEvent.setup().press(statusBarSwitch());

      expect(useQuranReaderStore.getState().hideStatusBar).toBe(false);
      expect(statusBarSwitch()).not.toBeChecked();
    }
  );

  it("resets the expanded list when switching views", async () => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    await renderSheet();
    const user = userEvent.setup();
    await user.press(allSettings());
    expect(screen.getByRole("button", { name: t("a11y.back"), expanded: true })).toBeOnTheScreen();

    await user.press(radio(t("quran.reader.view.full")));
    expect(useQuranReaderStore.getState().view).toBe(ReaderView.FULL);
    expect(sizeSwitch()).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: t("a11y.back") })).toBeNull();

    await user.press(radio(t("quran.reader.view.simple")));
    expect(allSettings()).not.toBeExpanded();
    expect(screen.queryByRole("switch", { name: t("quran.settings.largeControls") })).toBeNull();
  });

  it("reads the saved legacy choice and writes changes to the same preference", async () => {
    const { rerender } = await renderWithTheme(<LegacyControls />);
    await fireEvent(sizeSwitch(), "valueChange", true);
    const saved = memoryKv.get(PREFERENCES_STORE_KEY)!;
    expect(JSON.parse(saved).state.largeControls).toBe(true);
    const readerSettings = memoryKv.get(QURAN_READER_STORE_KEY);
    await act(async () => {
      usePreferencesStore.setState({ largeControls: false });
      memoryKv.set(PREFERENCES_STORE_KEY, saved);
      await usePreferencesStore.persist.rehydrate();
    });

    await rerender(<EngineSettingsSheet open onClose={jest.fn()} />);
    expect(sizeSwitch()).toBeChecked();
    await userEvent.setup().press(sizeSwitch());
    expect(sizeSwitch()).not.toBeChecked();
    expect(memoryKv.get(QURAN_READER_STORE_KEY)).toBe(readerSettings);
    await rerender(<LegacyControls />);
    expect(sizeSwitch()).not.toBeChecked();
  });

  it.each([
    { direction: AppDirection.LTR, locale: AppLocale.EN },
    { direction: AppDirection.RTL, locale: AppLocale.AR },
  ])("fits all expanded settings at 320 pt in $direction", async ({ direction, locale }) => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE, engineEnabled: true });
    const language = i18n.language;
    try {
      await i18n.changeLanguage(locale);
      await renderWithTheme(<EngineSettingsSheet open onClose={jest.fn()} />, {
        isRTL: direction === AppDirection.RTL,
      });
      const all = allSettings();
      expect(styleOf(all)).toMatchObject({
        minHeight: getTokenValue("$14", "size"),
        gap: getTokenValue("$3", "space"),
      });
      expect(styleOf(within(all).getByText(t("quran.settings.allSettings")))).toMatchObject({
        flex: 1,
      });
      const user = userEvent.setup();
      await user.press(radio(t("quran.settings.modeText")));
      await user.press(all);
      const scroller = sheetScrollerOf(all)!;
      expect(styleOf(scroller).direction).toBe(direction);
      // The native scroll view applies this padding inside the viewport.
      const { paddingHorizontal } = StyleSheet.flatten(scroller.props.contentContainerStyle);
      expect(paddingHorizontal).toBe(16);
      const title = screen.getByRole("header", { name: t("quran.settings.title") });
      const content = title.parent!;
      const width = 320;
      const layout = await layOutHost(content, {
        width: width - 2 * paddingHorizontal,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      expect(layout.span(sizeSwitch()).width).toBe(width - 2 * paddingHorizontal);
      for (const node of hostNodesIn(content)) {
        const span = layout.span(node);
        expect(span.left + paddingHorizontal).toBeGreaterThanOrEqual(0);
        expect(span.left + span.width + paddingHorizontal).toBeLessThanOrEqual(width);
      }
    } finally {
      await act(() => i18n.changeLanguage(language));
    }
  });

  // The sheet is the new reader's; the Classic reader comes back without it.
  it("closes when its Classic reader row turns the new reader off", async () => {
    useQuranReaderStore.setState({ engineEnabled: true });
    const onClose = jest.fn();
    await renderWithTheme(<EngineSettingsSheet open onClose={onClose} />);

    await userEvent.press(classicSwitch());

    expect(useQuranReaderStore.getState().engineEnabled).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The dark page's note makes it taller than a small phone's screen.
  it("draws its rows in the sheet's scroller and takes the top inset", async () => {
    useQuranStore.setState({ quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true });
    await renderSheet();
    const switches = screen.getAllByRole("switch");
    expect(sheetScrollerOf(switches[switches.length - 1])).not.toBeNull();
    expect(modalProps.mock.lastCall?.[0]).toMatchObject({
      enableDynamicSizing: true,
      topInset: getTokenValue("$5", "space"),
    });
  });

  it("lists Reader view, then Page, then Reading, under the sheet's title", async () => {
    await renderSheet();
    const headers = screen.getAllByRole("header");
    const at = (key: string) => headers.indexOf(screen.getByRole("header", { name: t(key) }));
    expect(at("quran.settings.title")).toBe(0);
    expect(at("quran.reader.view.title")).toBe(1);
    expect(at("quran.display.page")).toBe(2);
    expect(at("quran.display.reading")).toBe(3);
    expect(at("quran.settings.library")).toBe(4);
  });

  it("switches the reader view and keeps the choice", async () => {
    await renderSheet();
    expect(selected(t("quran.reader.view.full"))).toBe(true);

    await userEvent.setup().press(radio(t("quran.reader.view.simple")));

    expect(useQuranReaderStore.getState().view).toBe(ReaderView.SIMPLE);
    expect(selected(t("quran.reader.view.simple"))).toBe(true);
  });

  it("offers the three page colours that have complete values", async () => {
    await renderSheet();
    const group = screen.getByTestId(PAGE_COLOUR_PART.SWATCHES);
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(selected(t("quran.display.tone.nedaa"))).toBe(true);
  });

  it("paints a 2.x Sepia pick as Light and Sepia", async () => {
    useQuranStore.setState({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    await renderSheet();
    expect(selected(t("quran.settings.themeLight"))).toBe(true);
    expect(selected(t("quran.display.tone.sepia"))).toBe(true);
  });

  it("writes White in Light where today's reader reads it", async () => {
    useQuranStore.setState({ quranThemeOverride: true });
    await renderSheet();
    await userEvent.setup().press(radio(t("quran.display.tone.white")));

    expect(useQuranReaderStore.getState().pageTone).toBe(PageTone.WHITE);
    expect(useQuranStore.getState().quranTheme).toBe(QuranTheme.LIGHT);
    expect(selected(t("quran.display.tone.white"))).toBe(true);
  });

  it("dims the colours in dark, keeps them open, and says when they come back", async () => {
    mockAppIsDark = true;
    await renderSheet();
    expect(screen.getByText(t("quran.display.darkNote"))).toBeTruthy();
    expect(radio(t("quran.display.tone.sepia")).props.accessibilityHint).toBe(
      t("quran.display.darkNote")
    );

    await userEvent.setup().press(radio(t("quran.display.tone.sepia")));
    expect(useQuranReaderStore.getState().pageTone).toBe(PageTone.SEPIA);
  });

  it("says nothing about dark on a light page", async () => {
    await renderSheet();
    expect(screen.queryByText(t("quran.display.darkNote"))).toBeNull();
    expect(radio(t("quran.display.tone.sepia")).props.accessibilityHint).toBeUndefined();
  });

  it("offers Pages, Continuous and Text, and shows the font size in Text only", async () => {
    await renderSheet();
    const group = screen.getByTestId(READING_PART.CHOICE);
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(screen.queryByRole("adjustable", { name: t("quran.settings.fontSize") })).toBeNull();

    await userEvent.setup().press(radio(t("quran.settings.modeText")));

    expect(useQuranStore.getState().readerMode).toBe(ReaderViewMode.TEXT);
    expect(screen.getByRole("adjustable", { name: t("quran.settings.fontSize") })).toBeTruthy();
  });

  it("reads continuously from a tap on Continuous, and back on Pages", async () => {
    await renderSheet();
    const user = userEvent.setup();

    await user.press(radio(t("quran.settings.modeContinuous")));
    expect(useQuranStore.getState().scrollDirection).toBe(ScrollDirection.VERTICAL);
    expect(selected(t("quran.settings.modeContinuous"))).toBe(true);

    await user.press(radio(t("quran.display.pages")));
    expect(useQuranStore.getState().scrollDirection).toBe(ScrollDirection.HORIZONTAL);
    expect(selected(t("quran.display.pages"))).toBe(true);
  });

  describe("two pages", () => {
    // The switch is named by its label, then its summary.
    const twoPages = () =>
      screen.queryByRole("switch", { name: new RegExp(`^${t("quran.settings.twoPageSpread")}`) });

    it("offers two pages after the reading choice where they fit, on until turned off", async () => {
      mockTwoPagesFit = true;
      useQuranReaderStore.setState({ twoPages: true, view: ReaderView.SIMPLE });
      await renderSheet();
      const tajweed = screen.getByRole("switch", { name: t("quran.guide.category.tajweed") });
      expect(rows().slice(-4)).toEqual([twoPages(), tajweed, statusBarSwitch(), allSettings()]);
      expect(twoPages()?.props.accessibilityState?.checked).toBe(true);
      expect(screen.getByText(t("quran.settings.twoPagesSummary"))).toBeOnTheScreen();

      await userEvent.setup().press(twoPages()!);

      expect(useQuranReaderStore.getState().twoPages).toBe(false);
      expect(twoPages()?.props.accessibilityState?.checked).toBe(false);
    });

    it("leaves the choice out where two pages do not fit", async () => {
      await renderSheet();
      expect(twoPages()).toBeNull();
    });

    it("leaves the choice out while reading continuously or as text", async () => {
      mockTwoPagesFit = true;
      await renderSheet();
      const user = userEvent.setup();
      await user.press(radio(t("quran.settings.modeContinuous")));
      expect(twoPages()).toBeNull();
      await user.press(radio(t("quran.settings.modeText")));
      expect(twoPages()).toBeNull();
      await user.press(radio(t("quran.display.pages")));
      expect(twoPages()).toBeOnTheScreen();
    });
  });

  it("shows a 2.x scrolling reader on Continuous", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await renderSheet();
    expect(selected(t("quran.settings.modeContinuous"))).toBe(true);
    expect(useQuranStore.getState().scrollDirection).toBe(ScrollDirection.VERTICAL);
  });

  it("turns tajweed colours on and off after the reading choice, and keeps the choice", async () => {
    useQuranStore.setState({ currentVersion: MushafVersion.V2 });
    useQuranReaderStore.setState({ tajweedColours: null });
    await renderSheet();
    const tajweed = screen.getByRole("switch", { name: t("quran.guide.category.tajweed") });
    expect(tajweed.props.accessibilityState?.checked).toBe(false);

    await userEvent.setup().press(tajweed);

    expect(useQuranReaderStore.getState().tajweedColours).toBe(true);
    expect(
      screen.getByRole("switch", { name: t("quran.guide.category.tajweed") }).props
        .accessibilityState?.checked
    ).toBe(true);
  });

  it("leaves the tajweed switch out while the installed pages carry no tajweed", async () => {
    mockData.tajweed = false;
    await renderSheet();

    expect(screen.queryByRole("switch", { name: t("quran.guide.category.tajweed") })).toBeNull();
  });

  it("hands the screen reader back to the control that opened it", async () => {
    const opener = createRef<HostInstance>();
    const Screen = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Text ref={opener}>opener</Text>
          {open ? (
            <EngineSettingsSheet open onClose={() => setOpen(false)} finalFocus={opener} />
          ) : null}
        </>
      );
    };
    await renderWithTheme(<Screen />);
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockClear();
    const title = screen.getByRole("header", { name: t("quran.settings.title") });
    await act(async () => modalAround(title)?.props.onAccessibilityEscape());

    expect(focus).toHaveBeenCalledWith(opener.current, "focus");
    focus.mockRestore();
  });

  it("keeps a screen reader inside, starting at its title", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockClear();
    await renderSheet();
    const title = screen.getByRole("header", { name: t("quran.settings.title") });

    expect(modalAround(title)).not.toBeNull();
    expect(focus.mock.calls.map(([node]) => node)).toContainEqual(
      expect.objectContaining({ props: expect.objectContaining({ accessibilityRole: "header" }) })
    );
    focus.mockRestore();
  });
});

const COMPLETE = { status: DownloadStatus.COMPLETE, progress: null };

describe("EngineSettingsSheet's Library", () => {
  afterEach(() => Object.assign(globalThis, { __DEV__: true }));

  it("shows the Mushaf pages and each edition's images outside developer builds", async () => {
    Object.assign(globalThis, { __DEV__: false });
    useQuranStore.setState({
      versionDownloads: {
        [MushafVersion.V2]: COMPLETE,
        [MushafVersion.V4]: { status: DownloadStatus.DOWNLOADING, progress: null },
      },
    });
    await renderSheet();

    expect(screen.getByRole("header", { name: t("quran.settings.library") })).toBeTruthy();
    expect(screen.getByText(t("quran.engine.onPhone"))).toBeTruthy();
    expect(screen.getByText(t("quran.version.v2"))).toBeTruthy();
    expect(screen.queryByText(t("quran.version.v4"))).toBeNull();
    expect(screen.queryByRole("radio", { name: t("quran.version.v2") })).toBeNull();
    expect(screen.queryByRole("button", { name: t("quran.settings.downloadMore") })).toBeNull();
    expect(screen.queryByRole("header", { name: t("quran.engine.devSwitch") })).toBeNull();
  });

  // The engine reads the saved page by its edition's numbering, not its images.
  it("deletes an edition's images after asking, keeps the place and stays open", async () => {
    mockEngine.status = DownloadStatus.IDLE;
    useQuranStore.setState({ versionDownloads: { [MushafVersion.V2]: COMPLETE } });
    const onClose = jest.fn();
    await renderWithTheme(<EngineSettingsSheet open onClose={onClose} />);
    const name = t("quran.version.v2");

    await userEvent.press(
      screen.getByRole("button", { name: t("quran.settings.deleteVersion", { name }) })
    );
    expect(screen.getByText(t("quran.settings.deleteMessage", { name }))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));

    expect(QuranDownload.deleteVersion).toHaveBeenCalledWith(MushafVersion.V2, {
      keepsPlace: true,
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  // The edition's row goes with its images; the Library's title stays.
  it("takes a screen reader to the Library's title once an edition is deleted", async () => {
    mockEngine.status = DownloadStatus.IDLE;
    useQuranStore.setState({ versionDownloads: { [MushafVersion.V2]: COMPLETE } });
    await renderWithTheme(<EngineSettingsSheet open onClose={jest.fn()} />);
    const library = screen.getByRole("header", { name: t("quran.settings.library") });
    await fireEvent(library, "layout", { nativeEvent: { layout: {} } });
    const name = t("quran.version.v2");
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockClear();

    await userEvent.press(
      screen.getByRole("button", { name: t("quran.settings.deleteVersion", { name }) })
    );
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));

    const last = focus.mock.calls.at(-1)?.[0] as unknown as typeof library | undefined;
    expect({ role: last?.props.accessibilityRole, name: last?.props.children }).toEqual({
      role: "header",
      name: t("quran.settings.library"),
    });
    focus.mockRestore();
  });

  // The dark pages' row goes once the store drops them; the sheet stays open.
  it("takes a screen reader to the Library's title once dark pages are deleted", async () => {
    mockEngine.status = DownloadStatus.IDLE;
    useQuranStore.setState({
      versionDownloads: { [MushafVersion.V4]: { ...COMPLETE, dark: COMPLETE } },
    });
    jest
      .mocked(QuranDownload.deleteDark)
      .mockImplementationOnce((version) => useQuranStore.getState().removeDark(version));
    const onClose = jest.fn();
    await renderWithTheme(<EngineSettingsSheet open onClose={onClose} />);
    const library = screen.getByRole("header", { name: t("quran.settings.library") });
    await fireEvent(library, "layout", { nativeEvent: { layout: {} } });
    const name = t("quran.settings.darkMode");
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockClear();

    await userEvent.press(
      screen.getByRole("button", { name: t("quran.settings.deleteVersion", { name }) })
    );
    await userEvent.press(screen.getByRole("button", { name: t("common.delete") }));

    expect(screen.queryByText(name)).toBeNull();
    const last = focus.mock.calls.at(-1)?.[0] as unknown as typeof library | undefined;
    expect({ role: last?.props.accessibilityRole, name: last?.props.children }).toEqual({
      role: "header",
      name: t("quran.settings.library"),
    });
    expect(onClose).not.toHaveBeenCalled();
    focus.mockRestore();
  });

  it("offers a dark set's delete but not its download", async () => {
    const darkName = t("quran.settings.deleteVersion", { name: t("quran.settings.darkMode") });
    useQuranStore.setState({
      versionDownloads: { [MushafVersion.V4]: { ...COMPLETE, dark: COMPLETE } },
    });
    await renderSheet();
    expect(screen.getByRole("button", { name: darkName })).toBeTruthy();

    const idle = { status: DownloadStatus.IDLE, progress: null };
    await act(() =>
      useQuranStore.setState({
        versionDownloads: { [MushafVersion.V4]: { ...COMPLETE, dark: idle } },
      })
    );
    expect(screen.queryByRole("button", { name: darkName })).toBeNull();
    expect(screen.queryByText(t("quran.settings.darkMode"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("quran.onboarding.download") })).toBeNull();
  });
});
