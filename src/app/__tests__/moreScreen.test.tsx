// First, before expo-router's testing library: that library re-mocks Reanimated
// as it loads, and the screen must bind to the mock below, not to its empty one.
import ToolsScreen from "@/app/(tabs)/tools";
import { StyleSheet, Text } from "react-native";
import { useLocalSearchParams, usePathname } from "expo-router";
import { userEvent } from "@testing-library/react-native";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { controlProblems } from "@/test-helpers/controls";

import { PLAYBACK_MARK_PART } from "@/components/audio/PlaybackMark";
import { PANE_PART } from "@/components/ui/pane-pair";
import { GRID_PART } from "@/components/ui/grid";
import { spaceWidth } from "@/components/ui/screen-content";
import { ROLE_RATIO } from "@/components/ui/text/sizing";
import { SKY_PART } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { FIX_SOURCE } from "@/constants/Location";
import { MORE_LARGE, MORE_PART } from "@/constants/MoreLarge";
import { FOLD, PHONE, setWindow, WINDOWS } from "@/test-helpers/window";
import { AppLocale, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { PLACE_STATE } from "@/constants/QuranListen";
import { useContinuePlace } from "@/hooks/useContinuePlace";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { useAppStore } from "@/stores/app";
import { useCompassStore } from "@/stores/compass";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { useQadaStore } from "@/stores/qada";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { initialLocationDetails } from "@/types/location";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { localizedSurahName } from "@/utils/surahName";
import { LISTEN_VOICE } from "@/test-helpers/listenPlace";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { DUO_FOLD, FoldingTheme, TURNED_DUO } from "@/test-helpers/wideWindows";

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);
// hijri-native is a native module; the calendar tile reads the day from it.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: {
    fromTimestamp: () => ({ year: 1448, month: 4, day: 3 }),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));
jest.mock("@/hooks/useAlarmSupported", () => ({ useAlarmSupported: () => true }));
jest.mock("@/hooks/useContinuePlace", () => ({ useContinuePlace: jest.fn(() => null) }));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;
const Params = () => <Text testID="params">{JSON.stringify(useLocalSearchParams())}</Text>;

const renderRoute = () =>
  renderRouter(
    {
      [BACK_DESTINATION.TOOLS.route]: () => (
        <>
          <ToolsScreen />
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.HIJRI_CALENDAR.route]: () => (
        <>
          <Pathname />
          <Params />
        </>
      ),
      [BACK_DESTINATION.SETTINGS.route]: () => <Pathname />,
    },
    {
      initialUrl: BACK_DESTINATION.TOOLS.href as string,
      wrapper: FoldingTheme,
    }
  );

// The tiles are drawn once the grid has a width; jest has no layout pass.
const layOutGrid = (width: number) =>
  act(() =>
    fireEvent(screen.getByTestId(GRID_PART.ROOT), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 200 } },
    })
  );

const PHONE_GRID_WIDTH = 353;

const renderMore = async () => {
  await renderRoute();
  await layOutGrid(PHONE_GRID_WIDTH);
};

// The playback marks are silent: the status line says the state.
const HIDDEN = { includeHiddenElements: true } as const;

const TILE_ORDER = [
  "tools.compass.title",
  "hijriCalendar.title",
  "tools.qada.title",
  "umrah.title",
];

describe("More", () => {
  beforeEach(() => {
    jest.mocked(useContinuePlace).mockReturnValue(null);
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE, currentSurah: null });
    useAppStore.setState({ locale: AppLocale.EN });
    useLocationStore.setState({ localizedLocation: { city: "Riyadh", country: "Saudi Arabia" } });
  });

  // More sits on the same sky as Today, never a plain canvas.
  it("draws the sky behind its content", async () => {
    await renderMore();

    expect(screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true }).length).toBe(1);
  });

  it("heads the screen with its name and the user's place", async () => {
    await renderMore();

    expect(screen.getByRole("header", { name: i18n.t("tools.title") })).toBeTruthy();
    expect(screen.getByText("Riyadh, Saudi Arabia")).toBeTruthy();
  });

  // The Settings root names the place with the same words.
  it.each([
    [{ city: "Riyadh", country: "" }, "Riyadh"],
    [{ city: "", country: "Saudi Arabia" }, "Saudi Arabia"],
  ])("names whichever part of the place is known: %o", async (localizedLocation, expected) => {
    useLocationStore.setState({ localizedLocation });
    await renderMore();

    expect(screen.getByText(expected)).toBeTruthy();
  });

  // The calendar converts dates and lists the coming occasions itself, so neither has a tile.
  it("lays out exactly the four tools in order, with no subtitles", async () => {
    await renderMore();

    const tiles = within(screen.getByTestId(GRID_PART.ROOT))
      .getAllByRole("button")
      .map((node) => node.props.accessibilityLabel);
    expect(tiles).toEqual(TILE_ORDER.map((key) => i18n.t(key)));
  });

  it("tells a screen reader where each tile leads", async () => {
    await renderMore();
    const hintOf = (key: string) =>
      screen.getByRole("button", { name: i18n.t(key) }).props.accessibilityHint;

    expect(hintOf("tools.compass.title")).toBe(
      i18n.t("a11y.opens", { name: i18n.t("tools.compass.title") })
    );
    expect(hintOf("hijriCalendar.title")).toBe(
      i18n.t("a11y.opens", { name: i18n.t("hijriCalendar.title") })
    );
  });

  it("opens the Hijri calendar on today from its tile", async () => {
    await renderMore();

    await userEvent.press(screen.getByRole("button", { name: i18n.t("hijriCalendar.title") }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.HIJRI_CALENDAR.href)
    );
    expect(JSON.parse(String(screen.getByTestId("params").props.children))).toEqual({});
  });

  it("opens Settings from the gateway at the foot", async () => {
    await renderMore();

    await userEvent.press(
      screen.getByRole("button", {
        name: `${i18n.t("settings.title")}, ${i18n.t("tools.settings.status")}`,
      })
    );

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.SETTINGS.href)
    );
  });

  it("shows the alarms and listening rows with their state", async () => {
    await renderMore();

    expect(
      screen.getByRole("button", { name: new RegExp(`^${i18n.t("tools.alarm.title")}, `) })
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: new RegExp(`^${i18n.t("tools.quranListen.title")}, `) })
    ).toBeTruthy();
  });

  it("offers to carry on a stopped surah from the listening row", async () => {
    jest.mocked(useContinuePlace).mockReturnValue({
      recitationId: LISTEN_VOICE.HUSARY,
      surah: 18,
      position: 760,
      duration: 1640,
      state: PLACE_STATE.STOPPED,
      reciter: "Mahmoud Khalil Al-Husary",
      style: "Murattal",
      summary: "Continue Al-Kahf from 12:40",
      spoken: "Continue Surah Al-Kahf from 12 minutes 40 seconds",
      resume: jest.fn(),
    });
    await renderMore();

    expect(screen.getByText("Continue Al-Kahf from 12:40")).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: `${i18n.t("tools.quranListen.title")}, Continue Surah Al-Kahf from 12 minutes 40 seconds`,
      })
    ).toBeTruthy();
  });

  it("says what listening offers before anything has played", async () => {
    await renderMore();

    expect(screen.getByText(i18n.t("tools.quranListen.never"))).toBeTruthy();
    expect(screen.queryByTestId(PLAYBACK_MARK_PART.PLAYING, HIDDEN)).toBeNull();
    expect(screen.queryByTestId(PLAYBACK_MARK_PART.PAUSED, HIDDEN)).toBeNull();
  });

  it("names the surah that plays, beside the playing bars", async () => {
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING, currentSurah: 18 });
    await renderMore();

    const surah = localizedSurahName(18);
    expect(screen.getByText(i18n.t("tools.quranListen.nowPlaying", { surah }))).toBeTruthy();
    expect(screen.getByTestId(PLAYBACK_MARK_PART.PLAYING, HIDDEN)).toBeTruthy();
  });

  it("names the paused surah, beside the pause mark", async () => {
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PAUSED, currentSurah: 18 });
    await renderMore();

    const surah = localizedSurahName(18);
    expect(screen.getByText(i18n.t("tools.quranListen.paused", { surah }))).toBeTruthy();
    expect(screen.getByTestId(PLAYBACK_MARK_PART.PAUSED, HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId(PLAYBACK_MARK_PART.PLAYING, HIDDEN)).toBeNull();
  });

  it("names the surah that loads, with no playback mark", async () => {
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.LOADING, currentSurah: 18 });
    await renderMore();

    const surah = localizedSurahName(18);
    expect(screen.getByText(i18n.t("tools.quranListen.preparing", { surah }))).toBeTruthy();
    expect(screen.queryByTestId(PLAYBACK_MARK_PART.PLAYING, HIDDEN)).toBeNull();
    expect(screen.queryByTestId(PLAYBACK_MARK_PART.PAUSED, HIDDEN)).toBeNull();
  });

  describe("tool columns", () => {
    const COMPACT_WINDOWS = Object.entries(WINDOWS).filter(
      ([, window]) => resolveDeviceClass(window) === DEVICE_CLASS.COMPACT
    );
    const GAP = spaceWidth("$2");

    const columns = () => {
      const cells = screen.getAllByTestId(GRID_PART.ITEM);
      const cap = Object.assign({}, ...[cells[0].props.style].flat(Infinity)).maxWidth;
      return Math.round((PHONE_GRID_WIDTH + GAP) / (cap + GAP));
    };

    afterEach(async () => {
      usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
      await setWindow(PHONE);
    });

    // An even count, so no tile lies where a display folds.
    it.each(
      COMPACT_WINDOWS.flatMap(([name, window]) =>
        Object.values(TextSize).map((textSize) => ({ name, window, textSize }))
      )
    )("two on $name at $textSize text", async ({ window, textSize }) => {
      usePreferencesStore.setState({ textSize });
      await setWindow(window);
      await renderMore();

      expect(columns()).toBe(2);
    });
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderMore();

    expect(controlProblems()).toEqual([]);
  });
});

/** Windows with room for the live cards: the tiles upright two by two, turned in one row. */
const LARGE_WINDOWS = [
  { name: "the upright Duo", window: FOLD, columns: 2 },
  { name: "the turned Duo", window: TURNED_DUO, columns: 4 },
  { name: "an Android foldable", window: WINDOWS.foldEmulator, columns: 2 },
  { name: "an upright tablet", window: WINDOWS.tabletLarge, columns: 2 },
  { name: "a turned tablet", window: WINDOWS.tabletLargeTurned, columns: 4 },
];

const label = (key: string) => i18n.t(key);
const namesIn = (part: string) =>
  within(screen.getByTestId(part))
    .getAllByRole("button")
    .map(({ props }) => props.accessibilityLabel);

describe("More on a large window", () => {
  const RIYADH = { latitude: 24.7136, longitude: 46.6753 };

  beforeEach(() => {
    jest.mocked(useContinuePlace).mockReturnValue(null);
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    useCompassStore.setState({ lastVerifiedFix: null });
    useUmrahGuideStore.setState({ activeProgress: null });
    useQadaStore.setState({
      loaded: true,
      hasError: false,
      privacyMode: false,
      totalOriginal: 12,
      totalMissed: 9,
      totalCompleted: 3,
    });
    const { locationDetails } = useLocationStore.getState();
    useLocationStore.setState({
      localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
      locationDetails: {
        ...locationDetails,
        coords: { ...locationDetails.coords, ...RIYADH },
        fix: { source: FIX_SOURCE.FRESH, at: 1 },
      },
    });
  });

  afterEach(async () => {
    await act(async () => resetRegions());
    await setWindow(PHONE);
  });

  const tileNames = () => namesIn(GRID_PART.ROOT);

  it.each(LARGE_WINDOWS)("sets $columns tiles a row on $name", async ({ window, columns }) => {
    await setWindow(window);
    await renderMore();

    const cap = StyleSheet.flatten(screen.getAllByTestId(GRID_PART.ITEM)[0].props.style)
      .maxWidth as number;
    const gap = spaceWidth(MORE_LARGE.gap.token);
    expect(Math.round((PHONE_GRID_WIDTH + gap) / (cap + gap))).toBe(columns);
    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    expect(controlProblems()).toEqual([]);
  });

  it("says something live on every tile", async () => {
    await setWindow(TURNED_DUO);
    await renderMore();

    // The day and month alone: the year is on the calendar itself.
    const hijriDay = `${label("hijriCalendar.title")}, 3 ${i18n.t("hijriMonths.3")}`;
    expect(tileNames()).toEqual([
      `${label("tools.compass.title")}, ${i18n.t("a11y.compass.degrees", { count: 244 })}`,
      hijriDay,
      `${label("tools.qada.title")}, 9 days left`,
      `${label("umrah.title")}, ${label("tools.umrah.notStarted")}`,
    ]);
    expect(screen.getByText(/244°.* SW/)).toBeTruthy();
  });

  it.each([
    ["no days", { totalOriginal: 0, totalMissed: 0, totalCompleted: 0 }, "tools.qada.empty"],
    [
      "every day made up",
      { totalOriginal: 3, totalMissed: 0, totalCompleted: 3 },
      "tools.qada.done",
    ],
  ])("names the Qada state with %s", async (_, totals, key) => {
    useQadaStore.setState(totals);
    await setWindow(TURNED_DUO);
    await renderMore();

    expect(tileNames()[2]).toBe(`${label("tools.qada.title")}, ${label(key)}`);
  });

  it("gives a tile's name a line tall enough for the dots under an Arabic letter", async () => {
    await setWindow(TURNED_DUO);
    await renderMore();

    const name = within(screen.getByTestId(GRID_PART.ROOT)).getByText(label("hijriCalendar.title"));
    const { fontSize, lineHeight } = StyleSheet.flatten(name.props.style);
    expect(lineHeight / fontSize).toBeGreaterThanOrEqual(ROLE_RATIO.body);
  });

  it("keeps a hidden Qada count off the tile", async () => {
    useQadaStore.setState({ privacyMode: true });
    await setWindow(TURNED_DUO);
    await renderMore();

    expect(tileNames()[2]).toBe(label("tools.qada.title"));
  });

  it("reads the Qada record when none is loaded, and says nothing until it is", async () => {
    const loadData = jest.fn(async () => {});
    useQadaStore.setState({ loaded: false, loadData });
    await setWindow(TURNED_DUO);
    await renderMore();

    expect(loadData).toHaveBeenCalledTimes(1);
    expect(tileNames()[2]).toBe(label("tools.qada.title"));
  });

  it("leaves the Qibla tile to its name before a place is known", async () => {
    useLocationStore.setState({ locationDetails: initialLocationDetails });
    await setWindow(TURNED_DUO);
    await renderMore();

    expect(tileNames()[0]).toBe(label("tools.compass.title"));
  });

  it("counts an Umrah under way on its tile, under its card", async () => {
    useUmrahGuideStore.getState().startUmrah();
    await setWindow(TURNED_DUO);
    await renderMore();

    expect(tileNames()[3]).toMatch(new RegExp(`^${label("umrah.title")}, 0/\\d+ done$`));
    expect(
      screen.getByRole("button", { name: new RegExp(label("tools.umrah.continue")) })
    ).toBeTruthy();
  });

  it("sets the alarm beside listening, with Settings under both", async () => {
    await setWindow(TURNED_DUO);
    await renderMore();

    const pair = namesIn(MORE_PART.REMINDERS);
    expect(pair).toHaveLength(2);
    expect(pair[0]).toMatch(new RegExp(`^${label("tools.alarm.title")}`));
    expect(pair[1]).toMatch(new RegExp(`^${label("tools.quranListen.title")}`));
    expect(
      screen.getByRole("button", { name: new RegExp(`^${label("settings.title")}, `) })
    ).toBeTruthy();
  });

  it("holds the rows beside the tiles while the display is half folded", async () => {
    await setWindow(TURNED_DUO);
    await renderMore();
    await reportRegions([DUO_FOLD]);
    await layOutGrid(PHONE_GRID_WIDTH);

    expect(namesIn(PANE_PART.START)).toEqual(TILE_ORDER.map(label));
    const end = namesIn(PANE_PART.END);
    expect(end).toHaveLength(3);
    expect(end[2]).toMatch(new RegExp(`^${label("settings.title")}`));
    expect(controlProblems()).toEqual([]);
  });
});

describe("More on a wide window too short for the cards", () => {
  afterEach(() => setWindow(PHONE));

  it("holds the rows beside the tiles", async () => {
    await setWindow(WINDOWS.freeForm);
    await renderMore();

    expect(namesIn(PANE_PART.START)).toEqual(TILE_ORDER.map(label));
    expect(namesIn(PANE_PART.END)).toHaveLength(3);
  });
});
