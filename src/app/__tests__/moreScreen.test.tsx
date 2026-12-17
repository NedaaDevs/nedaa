// First, before expo-router's testing library: that library re-mocks Reanimated
// as it loads, and the screen must bind to the mock below, not to its empty one.
import ToolsScreen from "@/app/(tabs)/tools";
import { Text } from "react-native";
import { useLocalSearchParams, usePathname } from "expo-router";
import { userEvent } from "@testing-library/react-native";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { controlProblems } from "@/test-helpers/controls";

import { PLAYBACK_MARK_PART } from "@/components/audio/PlaybackMark";
import { GRID_PART } from "@/components/ui/grid";
import { screenGutterWidth, spaceWidth } from "@/components/ui/screen-content";
import { SKY_PART } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppLocale, TextSize, type TextSizeValue } from "@/enums/app";
import i18n from "@/localization/i18n";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { PLACE_STATE } from "@/constants/QuranListen";
import { useContinuePlace } from "@/hooks/useContinuePlace";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { localizedSurahName } from "@/utils/surahName";
import { LISTEN_VOICE } from "@/test-helpers/listenPlace";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";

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
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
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
    const GAP = spaceWidth("$2");
    const WIDTHS = {
      phone: [393, 812],
      "split view": [507, 834],
      "split view wide": [678, 834],
      "Duo inner": [669, 951],
      "Duo inner turned": [951, 669],
      "iPad Pro 11": [834, 1194],
      "iPad Pro 11 turned": [1194, 834],
      "short wide window": [1000, 500],
    } as const;
    // The grid has the content column less both gutters; the column caps at COLUMN.
    const gridWidth = (window: number) =>
      Math.min(window, EXPANDED_WIDTH.COLUMN) - 2 * screenGutterWidth();

    const columnsAt = async (window: readonly [number, number], textSize: TextSizeValue) => {
      usePreferencesStore.setState({ textSize });
      await renderMore();
      const width = gridWidth(window[0]);
      await layOutGrid(width);
      const cells = screen.getAllByTestId(GRID_PART.ITEM);
      const cap = Object.assign({}, ...[cells[0].props.style].flat(Infinity)).maxWidth;
      return Math.round((width + GAP) / (cap + GAP));
    };

    afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

    // [window, text size, columns]
    it.each(
      Object.keys(WIDTHS).flatMap((name) => [
        [name, TextSize.DEFAULT, name === "phone" ? 2 : 4],
        [name, TextSize.MAX, 2],
      ])
    )("%s at %s text: %i columns", async (name, textSize, columns) => {
      expect(await columnsAt(WIDTHS[name as keyof typeof WIDTHS], textSize as TextSizeValue)).toBe(
        columns
      );
    });

    // Three columns would leave the fourth tool alone on a row.
    it.each(
      Object.keys(WIDTHS).flatMap((name) =>
        Object.keys(TEXT_SIZE_MULTIPLIERS).map((size) => [name, size])
      )
    )("%s at %s text: one row or two equal rows", async (name, size) => {
      const columns = await columnsAt(WIDTHS[name as keyof typeof WIDTHS], size as TextSizeValue);

      expect([2, 4]).toContain(columns);
    });

    it("keeps the alarm and listening rows after the tiles on a wide window", async () => {
      await columnsAt(WIDTHS["iPad Pro 11"], TextSize.DEFAULT);

      const names = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);
      const last = i18n.t(TILE_ORDER[TILE_ORDER.length - 1]);
      const listen = names.findIndex((name) => name?.startsWith(i18n.t("tools.quranListen.title")));
      expect(names.indexOf(last)).toBeGreaterThanOrEqual(0);
      expect(listen).toBeGreaterThan(names.indexOf(last));
    });

    it("keeps a 44pt target on every control on a wide window", async () => {
      await columnsAt(WIDTHS["Duo inner"], TextSize.DEFAULT);

      expect(controlProblems()).toEqual([]);
    });
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderMore();

    expect(controlProblems()).toEqual([]);
  });
});
