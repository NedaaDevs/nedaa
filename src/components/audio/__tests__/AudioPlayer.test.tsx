import { Component, createContext, createRef, type ReactElement } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";
import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { getTokenValue } from "tamagui";
import { House } from "lucide-react-native";

import { AudioPlayer, type AudioPlayerHandle } from "@/components/audio/AudioPlayer";
import {
  AUDIO_CONTROL,
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_PLACEMENT,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
  TIMER_ITEM,
  TIMER_PART,
} from "@/constants/AudioPlayer";
import { ListeningPlayerLayout } from "@/components/quran/listen/ListeningPlayerLayout";
import { SkyOccluderContext } from "@/components/ui/sky-background/occluder";
import { QURAN_PLAYBACK_RATES } from "@/constants/QuranListen";
import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { TAB_BAR_SIDE_GAP } from "@/constants/TabBar";
import { ScreenContent } from "@/components/ui/screen-content";
import { TAB_BAR_ITEM_PART, TabBar, TabBarDock, TabBarItem } from "@/components/ui/tab-bar-item";
import { AppDirection, PlatformType } from "@/enums/app";
import { EXPANDED_MIN_DP } from "@/hooks/useDeviceClass";
import i18n from "@/localization/i18n";
import { Text } from "@/components/ui/text";
import { HOST_SECTION_TEST_ID, liveView } from "@/test-helpers/audioPlayerView";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, setWindow, WINDOWS, WINDOW_ROWS } from "@/test-helpers/window";
import { layOutHost, YOGA_ERRATA } from "@/test-helpers/yogaPlacement";
import { type AudioLiveState, type AudioPlayerView, type AudioSource } from "@/types/audioPlayer";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

// Each mount reads its own screen's focus from the tree around it.
const MockFocus = createContext(true);
jest.mock("expo-router", () => ({
  useIsFocused: () => jest.requireActual<typeof import("react")>("react").useContext(MockFocus),
}));

const mockView: { current: AudioPlayerView | null } = { current: null };
jest.mock("@/hooks/useAudioPlayerView", () => ({ useAudioPlayerView: () => mockView.current }));

const playing = (source: AudioSource, state: AudioLiveState = AUDIO_PLAYER_STATE.PLAYING) =>
  liveView(state, {
    source,
    title: "Al-Kahf",
    progress: { kind: AUDIO_PROGRESS.ITEMS, fraction: 0.5, caption: "Half" },
  });

beforeEach(() => {
  mockView.current = null;
});

describe("AudioPlayer", () => {
  it("draws nothing while no audio plays", async () => {
    await renderWithTheme(<AudioPlayer />);

    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();
  });

  // Only the reader passes a section; every other mount's sheet has none.
  it("hands a host's section to its sheet, and draws none without one", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const section = <Text testID={HOST_SECTION_TEST_ID}>Host</Text>;
    const { rerender } = await renderWithTheme(<AudioPlayer />);
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(screen.queryByTestId(HOST_SECTION_TEST_ID)).toBeNull();
    expect(screen.queryByText(i18n.t("quran.reader.reciter"))).toBeNull();

    await rerender(<AudioPlayer section={section} />);
    expect(screen.getByTestId(HOST_SECTION_TEST_ID)).toBeOnTheScreen();
  });

  it("closes its sheet from the handle, and a second close changes nothing", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const handle = createRef<AudioPlayerHandle>();
    const onOpenChange = jest.fn();
    await renderWithTheme(<AudioPlayer ref={handle} onOpenChange={onOpenChange} />);

    await act(() => {
      handle.current?.open();
    });
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await act(() => handle.current?.close());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    const calls = onOpenChange.mock.calls.length;
    await act(() => handle.current?.close());
    expect(onOpenChange).toHaveBeenCalledTimes(calls);
  });

  it("opens the sheet from the bar's body", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await renderWithTheme(<AudioPlayer />);

    expect(screen.queryByLabelText("Half")).toBeNull();
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(screen.getByLabelText("Half")).toBeOnTheScreen();
  });

  // A host that leaves the full player out keeps its bar, at any width.
  it("trades the bar for the full player only where the host draws it", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const host = (drawsPanel: boolean) => (
      <AudioPlayer>
        {({ bar, panel }) => (
          <>
            {bar}
            {drawsPanel ? panel : null}
          </>
        )}
      </AudioPlayer>
    );
    const { rerender } = await renderWithTheme(host(false));
    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR)).toBeOnTheScreen();
    expect(screen.queryByLabelText("Half")).toBeNull();

    await rerender(host(true));
    expect(screen.getByLabelText("Half")).toBeOnTheScreen();
    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();

    await rerender(host(false));
    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR)).toBeOnTheScreen();
  });

  it("hands reader focus back to the bar once the sheet closes", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockClear();
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await renderWithTheme(<AudioPlayer />);
    const body = screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY);
    await userEvent.press(body);

    await userEvent.press(screen.getByLabelText(i18n.t("common.close")));

    // jest's View mock hands a ref its component, props included.
    const [node, event] = focus.mock.lastCall ?? [];
    expect(event).toBe("focus");
    expect(node instanceof Component && node.props.testID).toBe(AUDIO_PLAYER_PART.BAR_BODY);
  });

  it("opens its sheet from the screen's handle, and only while audio plays", async () => {
    const handle = createRef<AudioPlayerHandle>();
    const { rerender } = await renderWithTheme(<AudioPlayer ref={handle} />);
    await act(() => {
      handle.current?.open();
    });
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await rerender(<AudioPlayer ref={handle} />);
    expect(screen.queryByLabelText("Half")).toBeNull();

    await act(() => {
      handle.current?.open();
    });
    expect(screen.getByLabelText("Half")).toBeOnTheScreen();
  });

  it("says whether the handle opened the sheet: never for Athkar in the tray", async () => {
    const handle = createRef<AudioPlayerHandle>();
    mockView.current = playing(AUDIO_SOURCE.ATHKAR);
    await renderWithTheme(<AudioPlayer ref={handle} placement={AUDIO_PLAYER_PLACEMENT.TRAY} />);
    let opened: boolean | undefined;
    await act(() => {
      opened = handle.current?.open();
    });

    expect(opened).toBe(false);
    expect(screen.queryByLabelText("Half")).toBeNull();
  });

  // A host draws the bar where it wants; the sheet stays with the player.
  it("keeps its sheet open while its host leaves the bar out", async () => {
    const onOpenChange = jest.fn();
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const hosted = (drawBar: boolean) => (
      <AudioPlayer placement={AUDIO_PLAYER_PLACEMENT.TRAY} onOpenChange={onOpenChange}>
        {({ bar, shows }) => (drawBar && shows ? bar : null)}
      </AudioPlayer>
    );
    const { rerender } = await renderWithTheme(hosted(true));
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await rerender(hosted(false));
    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();
    expect(screen.getByLabelText("Half")).toBeOnTheScreen();
    await userEvent.press(screen.getByLabelText(i18n.t("common.close")));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("starts closed after the audio that had the sheet open stops", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const { rerender } = await renderWithTheme(<AudioPlayer />);
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));

    mockView.current = null;
    await rerender(<AudioPlayer />);
    mockView.current = playing(AUDIO_SOURCE.ATHKAR);
    await rerender(<AudioPlayer />);
    expect(screen.queryByLabelText("Half")).toBeNull();
  });

  it("returns to player controls after playback stops on the options page", async () => {
    const view = {
      ...playing(AUDIO_SOURCE.QURAN),
      speed: { rates: QURAN_PLAYBACK_RATES, rate: AUDIO_NORMAL_RATE, onSelect: jest.fn() },
    };
    mockView.current = view;
    const { rerender } = await renderWithTheme(<AudioPlayer />);
    const openPlayer = () => userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    await openPlayer();
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.OPTIONS));
    expect(screen.getByRole("button", { name: i18n.t("common.back") })).toBeOnTheScreen();

    mockView.current = null;
    await rerender(<AudioPlayer />);
    mockView.current = view;
    await rerender(<AudioPlayer />);
    await openPlayer();

    expect(screen.getByTestId(AUDIO_PLAYER_PART.OPTIONS)).toBeOnTheScreen();
  });

  it("remeasures sky occluders when the listening pane settles after scrolling", async () => {
    const remeasure = jest.fn();
    await setWindow(WINDOWS.freeForm);
    try {
      mockView.current = playing(AUDIO_SOURCE.QURAN);
      await renderWithTheme(
        <SkyOccluderContext value={{ report: jest.fn(), epoch: 0, remeasure }}>
          <ListeningPlayerLayout>
            <View />
          </ListeningPlayerLayout>
        </SkyOccluderContext>
      );
      await fireEvent(screen.getByLabelText("Half"), "momentumScrollEnd");
      expect(remeasure).toHaveBeenCalledTimes(1);
    } finally {
      await setWindow(PHONE);
    }
  });

  it("leaves the Quran out where the reader fills the screen", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const { rerender } = await renderWithTheme(<AudioPlayer hideQuran />);
    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();

    mockView.current = playing(AUDIO_SOURCE.ATHKAR);
    await rerender(<AudioPlayer hideQuran />);
    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR)).toBeOnTheScreen();
  });

  it("shows only the Quran in the reader's tray", async () => {
    const tray = () => <AudioPlayer placement={AUDIO_PLAYER_PLACEMENT.TRAY} />;
    mockView.current = playing(AUDIO_SOURCE.ATHKAR);
    const { rerender } = await renderWithTheme(tray());
    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();

    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await rerender(tray());
    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR)).toBeOnTheScreen();
  });

  it("draws its bar as a row of the tray's card, with no card of its own", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await renderWithTheme(<AudioPlayer placement={AUDIO_PLAYER_PLACEMENT.TRAY} />);
    const card = StyleSheet.flatten(screen.getByTestId(AUDIO_PLAYER_PART.BAR_CARD).props.style);
    expect(card.backgroundColor).toBeUndefined();
    expect(card.borderWidth ?? 0).toBe(0);
  });

  it.each([
    ["offers", undefined, true],
    ["leaves out", [AUDIO_CONTROL.SET_TIMER], false],
  ] as const)("%s the timer's control as its hides say", async (_, hides, shown) => {
    mockView.current = { ...playing(AUDIO_SOURCE.QURAN), timer: TIMER_ITEM.SURAH };
    await renderWithTheme(<AudioPlayer hides={hides} />);
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(screen.queryByTestId(TIMER_PART.CONTROL) !== null).toBe(shown);
  });

  it.each([PlatformType.IOS, PlatformType.ANDROID])(
    "speaks and is reached only on the screen in front, on %s",
    async (os) => {
      jest.replaceProperty(Platform, "OS", os);
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      const both = () => (
        <>
          <MockFocus.Provider value={false}>
            <AudioPlayer />
          </MockFocus.Provider>
          <AudioPlayer padBottomInset />
        </>
      );
      mockView.current = playing(AUDIO_SOURCE.QURAN);
      const { rerender } = await renderWithTheme(both());
      // TalkBack's regions speak once laid out.
      const voices = () =>
        screen.queryAllByTestId(AUDIO_PLAYER_PART.VOICE, { includeHiddenElements: true });
      for (const voice of voices()) {
        await fireEvent(voice, "layout", { nativeEvent: { layout: {} } });
      }

      mockView.current = playing(AUDIO_SOURCE.QURAN, AUDIO_PLAYER_STATE.PAUSED);
      await rerender(both());

      const paused = i18n.t("audioPlayer.pausedOnly");
      const spoken =
        os === PlatformType.IOS
          ? announce.mock.calls.filter(([said]) => said === paused)
          : voices().filter((voice) => voice.props.accessibilityLabel === paused);
      expect(spoken).toHaveLength(1);
      const [behind, front] = screen.getAllByTestId(AUDIO_PLAYER_PART.BAR, {
        includeHiddenElements: true,
      });
      expect(behind).not.toBeVisible();
      expect(front).toBeVisible();
    }
  );
  describe.each([PlatformType.IOS, PlatformType.ANDROID])("its one voice, on %s", (os) => {
    const paused = i18n.t("audioPlayer.pausedOnly");
    const all = { includeHiddenElements: true };
    const voices = () => screen.queryAllByTestId(AUDIO_PLAYER_PART.VOICE, all);
    const layOut = async () => {
      for (const voice of voices()) {
        await fireEvent(voice, "layout", { nativeEvent: { layout: {} } });
      }
    };
    /** Each place the player said it from: the bar, the sheet, or iOS. */
    const saidFrom = (announce: jest.SpyInstance, said: string) => {
      if (os === PlatformType.IOS) return announce.mock.calls.filter(([s]) => s === said).length;
      const bar = within(screen.getByTestId(AUDIO_PLAYER_PART.BAR, all));
      const inBar = bar.queryAllByTestId(AUDIO_PLAYER_PART.VOICE, all);
      return voices()
        .filter((voice) => voice.props.accessibilityLabel === said)
        .map((voice) => (inBar.includes(voice) ? "bar" : "sheet"));
    };

    beforeEach(() => jest.replaceProperty(Platform, "OS", os));

    it("speaks from the sheet while it is open", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      mockView.current = playing(AUDIO_SOURCE.QURAN);
      const { rerender } = await renderWithTheme(<AudioPlayer />);
      await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
      await layOut();

      mockView.current = playing(AUDIO_SOURCE.QURAN, AUDIO_PLAYER_STATE.PAUSED);
      await rerender(<AudioPlayer />);

      expect(saidFrom(announce, paused)).toEqual(os === PlatformType.IOS ? 1 : ["sheet"]);
    });

    it("says nothing new as the sheet opens and closes", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      mockView.current = playing(AUDIO_SOURCE.QURAN, AUDIO_PLAYER_STATE.PAUSED);
      await renderWithTheme(<AudioPlayer />);
      await layOut();
      announce.mockClear();
      const before = os === PlatformType.IOS ? 0 : ["bar"];
      expect(saidFrom(announce, paused)).toEqual(before);

      await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
      await layOut();
      expect(saidFrom(announce, paused)).toEqual(os === PlatformType.IOS ? 0 : []);

      await userEvent.press(screen.getByLabelText(i18n.t("common.close")));
      await layOut();
      expect(saidFrom(announce, paused)).toEqual(os === PlatformType.IOS ? 0 : []);
    });

    it("speaks from the bar again once the sheet is closed", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      mockView.current = playing(AUDIO_SOURCE.QURAN);
      const { rerender } = await renderWithTheme(<AudioPlayer />);
      await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
      await userEvent.press(screen.getByLabelText(i18n.t("common.close")));
      await layOut();

      mockView.current = playing(AUDIO_SOURCE.QURAN, AUDIO_PLAYER_STATE.PAUSED);
      await rerender(<AudioPlayer />);

      expect(saidFrom(announce, paused)).toEqual(os === PlatformType.IOS ? 1 : ["bar"]);
    });
  });
});

describe("AudioPlayer's width on every window", () => {
  const ROOT = "root";
  const ROWS = WINDOW_ROWS.flatMap((window) => [false, true].map((isRTL) => ({ window, isRTL })));
  const NAME = "on $window.name $window.orientation ($window.width x $window.height), RTL $isRTL";

  const laidOut = async (
    ui: ReactElement,
    window: { width: number; height: number },
    isRTL: boolean
  ) => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await setWindow(window);
    await renderWithTheme(<View testID={ROOT}>{ui}</View>, { isRTL });
    return layOutHost(screen.getByTestId(ROOT), {
      width: window.width,
      direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
  };

  afterAll(() => setWindow(PHONE));

  // With no tab bar below it, the bar is the page's own: a listening page, or the Quran tab.
  describe.each([
    { place: "a page", player: <AudioPlayer padBottomInset /> },
    {
      place: "a tab with the tab bar hidden",
      player: (
        <TabBarDock fade={false} overBar={false}>
          <AudioPlayer padBottomInset />
        </TabBarDock>
      ),
    },
  ])("at the foot of $place", ({ player }) => {
    const CARD = "card";
    const NEAR_CAP = [561, 575, 587, 588, 599].flatMap((width) =>
      [false, true].map((isRTL) => ({
        window: { name: "near the cap", orientation: "upright", width, height: 800 },
        isRTL,
      }))
    );

    it.each([...ROWS, ...NEAR_CAP])(
      `lines up with the cards ${NAME}`,
      async ({ window, isRTL }) => {
        const page = (
          <>
            <ScreenContent>
              <View testID={CARD} />
            </ScreenContent>
            {player}
          </>
        );
        const layout = await laidOut(page, window, isRTL);
        const phoneGap = getTokenValue(TAB_BAR_SIDE_GAP, "space");

        // A narrower window keeps the bar's own gap.
        expect(layout.span(screen.getByTestId(AUDIO_PLAYER_PART.BAR))).toEqual(
          window.width >= EXPANDED_MIN_DP
            ? layout.span(screen.getByTestId(CARD))
            : { left: phoneGap, width: window.width - 2 * phoneGap }
        );
      }
    );
  });

  it.each(ROWS)(`lines up with the tab bar under it ${NAME}`, async ({ window, isRTL }) => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await setWindow(window);
    await renderWithTheme(
      <View testID={ROOT}>
        <TabBarDock fade={false}>
          <AudioPlayer />
        </TabBarDock>
        <TabBar selectedIndex={0} count={1}>
          <TabBarItem label="Home" icon={House} selected onPress={jest.fn()} />
        </TabBar>
      </View>,
      { isRTL }
    );
    const layout = await layOutHost(screen.getByTestId(ROOT), {
      width: window.width,
      direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });

    expect(layout.span(screen.getByTestId(AUDIO_PLAYER_PART.BAR))).toEqual(
      layout.span(screen.getByTestId(TAB_BAR_ITEM_PART.TRACK))
    );
  });

  // The tray's card sets the row's width.
  it.each(ROWS)(`fills the reader's tray ${NAME}`, async ({ window, isRTL }) => {
    const tray = <AudioPlayer placement={AUDIO_PLAYER_PLACEMENT.TRAY} />;

    const layout = await laidOut(tray, window, isRTL);
    expect(layout.span(screen.getByTestId(AUDIO_PLAYER_PART.BAR))).toEqual({
      left: 0,
      width: window.width,
    });
  });
});
