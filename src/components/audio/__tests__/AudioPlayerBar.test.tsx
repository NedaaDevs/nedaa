import { AccessibilityInfo, Platform, StyleSheet } from "react-native";
import { screen, userEvent } from "@testing-library/react-native";

import { AudioPlayerBar } from "@/components/audio/AudioPlayerBar";
import { materialTintId } from "@/components/ui/material";
import {
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_SIZE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
  TIMER_ITEM,
  TIMER_PART,
} from "@/constants/AudioPlayer";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import { type AudioViewFields, failedView, liveView } from "@/test-helpers/audioPlayerView";
import { renderWithTheme } from "@/test-helpers/theme";
import { type AudioPlayerState } from "@/types/audioPlayer";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const mockGlassViewId = "glass-view";
let mockLiquidGlass = false;
jest.mock("expo-glass-effect", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    GlassView: (props: object) => createElement(View, { testID: mockGlassViewId, ...props }),
    isLiquidGlassAvailable: () => mockLiquidGlass,
    isGlassEffectAPIAvailable: () => mockLiquidGlass,
  };
});

let mockReduceTransparency = false;
jest.mock("@/hooks/useReduceTransparency", () => ({
  useReduceTransparency: () => mockReduceTransparency,
}));

const originalOS = Platform.OS;
const setOS = (os: string) =>
  Object.defineProperty(Platform, "OS", { configurable: true, get: () => os });

const t = i18n.t.bind(i18n);

const viewIn = (state: AudioPlayerState, more: Partial<AudioViewFields> = {}) =>
  state === AUDIO_PLAYER_STATE.ERROR ? failedView(more) : liveView(state, more);

const onOpen = jest.fn();

afterEach(() => {
  mockLiquidGlass = false;
  mockReduceTransparency = false;
  setOS(originalOS);
});

beforeEach(() => {
  jest.clearAllMocks();
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
});

describe("AudioPlayerBar", () => {
  it("is one audio player group whose body opens the sheet", async () => {
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.PLAYING)} onOpen={onOpen} />
    );

    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR).props.accessibilityLabel).toBe(
      t("audioPlayer.group")
    );
    await userEvent.press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    expect(onOpen).toHaveBeenCalled();
    expect(screen.getByText("Surah Al-Kahf")).toBeOnTheScreen();
    expect(screen.getByText("Abdullah Al-Zahrani")).toBeOnTheScreen();
  });

  // Where the system draws glass, it shares the tab bar's glass.
  it("sits on the tab bar's glass where the device draws it", async () => {
    setOS(PlatformType.IOS);
    mockLiquidGlass = true;
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.PLAYING)} onOpen={onOpen} />
    );

    expect(screen.getByTestId(mockGlassViewId)).toBeOnTheScreen();
    // The glass holds the toolbar; the card inside it draws no edge or fill.
    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR).props).toMatchObject({
      accessibilityRole: "toolbar",
      accessibilityLabel: t("audioPlayer.group"),
    });
    const card = StyleSheet.flatten(screen.getByTestId(AUDIO_PLAYER_PART.BAR_CARD).props.style);
    expect(card.borderTopWidth ?? 0).toBe(0);
    expect(card.backgroundColor).toBeUndefined();
  });

  // Elsewhere it is the opaque raised card, edged in the outline colour.
  it.each([
    { name: "iOS without glass", os: PlatformType.IOS, glass: false, reduce: false },
    { name: "Android", os: PlatformType.ANDROID, glass: false, reduce: false },
    { name: "Reduce Transparency", os: PlatformType.IOS, glass: true, reduce: true },
  ])("draws the opaque raised card on $name", async ({ os, glass, reduce }) => {
    setOS(os);
    mockLiquidGlass = glass;
    mockReduceTransparency = reduce;
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.PLAYING)} onOpen={onOpen} />
    );

    expect(screen.queryByTestId(mockGlassViewId)).toBeNull();
    expect(screen.queryByTestId(materialTintId(AUDIO_PLAYER_PART.BAR))).toBeNull();
    const style = StyleSheet.flatten(screen.getByTestId(AUDIO_PLAYER_PART.BAR).props.style);
    expect(style).toMatchObject({
      borderTopWidth: AUDIO_PLAYER_SIZE.BAR_EDGE,
      backgroundColor: NEDAA_LIGHT.raised.hex,
    });
  });

  it("pauses while playing and plays while paused, saying so", async () => {
    const view = viewIn(AUDIO_PLAYER_STATE.PLAYING);
    const { rerender } = await renderWithTheme(<AudioPlayerBar view={view} onOpen={onOpen} />);
    await userEvent.press(screen.getByLabelText(t("audioPlayer.pause")));
    expect(view.onPause).toHaveBeenCalled();

    const paused = viewIn(AUDIO_PLAYER_STATE.PAUSED);
    await rerender(<AudioPlayerBar view={paused} onOpen={onOpen} />);
    await userEvent.press(screen.getByLabelText(t("audioPlayer.play")));
    expect(paused.onPlay).toHaveBeenCalled();
    expect(
      screen.getByText(t("audioPlayer.paused", { line: "Abdullah Al-Zahrani" }))
    ).toBeOnTheScreen();
  });

  it("says the audio is being prepared and holds play until it is", async () => {
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.LOADING)} onOpen={onOpen} />
    );

    expect(screen.getByText(t("audioPlayer.preparing"))).toBeOnTheScreen();
    expect(screen.getByTestId(AUDIO_PLAYER_PART.PLAY)).toBeDisabled();
  });

  it("rests silently between items, with play held as it was", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    const { rerender } = await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.PLAYING)} onOpen={onOpen} />
    );
    await rerender(
      <AudioPlayerBar
        view={viewIn(AUDIO_PLAYER_STATE.LOADING, { between: true })}
        onOpen={onOpen}
      />
    );

    expect(screen.queryByText(t("audioPlayer.preparing"))).toBeNull();
    expect(screen.getByText("Abdullah Al-Zahrani")).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
    const play = screen.getByTestId(AUDIO_PLAYER_PART.PLAY);
    expect(play).toBeDisabled();
    expect(play.props.accessibilityLabel).toBe(t("audioPlayer.play"));
  });

  it("turns play into Try again when the audio could not play", async () => {
    const view = viewIn(AUDIO_PLAYER_STATE.ERROR);
    await renderWithTheme(<AudioPlayerBar view={view} onOpen={onOpen} />);

    expect(screen.getByText(t("audioPlayer.couldNotPlay"))).toBeOnTheScreen();
    await userEvent.press(screen.getByLabelText(t("audioPlayer.tryAgain")));
    expect(view.error!.onRetry).toHaveBeenCalled();
  });

  it("writes Paused alone when there is no line to follow it", async () => {
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.PAUSED, { line: "" })} onOpen={onOpen} />
    );

    expect(screen.getByText(t("audioPlayer.pausedOnly"))).toBeOnTheScreen();
  });

  it("tells a reader how far the audio has come", async () => {
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.PLAYING)} onOpen={onOpen} />
    );

    // 30 of 600 seconds.
    expect(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY).props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 5,
    });
  });

  it("speaks a change of state once, and not each new line", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    const athkar = (state: AudioPlayerState, line: string) =>
      viewIn(state, {
        source: AUDIO_SOURCE.ATHKAR,
        line,
        progress: { kind: AUDIO_PROGRESS.ITEMS, fraction: 0.1, caption: line },
      });
    const { rerender } = await renderWithTheme(
      <AudioPlayerBar view={athkar(AUDIO_PLAYER_STATE.PLAYING, "Thikr 1 of 24")} onOpen={onOpen} />
    );
    await rerender(
      <AudioPlayerBar view={athkar(AUDIO_PLAYER_STATE.PLAYING, "Thikr 2 of 24")} onOpen={onOpen} />
    );
    expect(announce).not.toHaveBeenCalled();

    await rerender(
      <AudioPlayerBar view={athkar(AUDIO_PLAYER_STATE.PAUSED, "Thikr 2 of 24")} onOpen={onOpen} />
    );
    expect(announce).toHaveBeenLastCalledWith(t("audioPlayer.pausedOnly"));

    await rerender(<AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.ERROR)} onOpen={onOpen} />);
    await rerender(<AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.ERROR)} onOpen={onOpen} />);
    expect(
      announce.mock.calls.filter(([said]) => said === t("audioPlayer.couldNotPlay"))
    ).toHaveLength(1);
    // The written line is not a live region of its own.
    expect(
      screen.getByText(t("audioPlayer.couldNotPlay")).props.accessibilityLiveRegion
    ).toBeUndefined();
  });

  it("stops from the bar", async () => {
    const view = viewIn(AUDIO_PLAYER_STATE.PLAYING);
    await renderWithTheme(<AudioPlayerBar view={view} onOpen={onOpen} />);

    await userEvent.press(screen.getByLabelText(t("common.stop")));
    expect(view.onStop).toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("writes a passing note in place of its line", async () => {
    const note = "Athkar audio stopped. Now playing: Surah Al-Kahf.";
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.LOADING, { note })} onOpen={onOpen} />
    );

    expect(screen.getByText(note)).toBeOnTheScreen();
    expect(screen.queryByText(t("audioPlayer.preparing"))).toBeNull();
  });

  it("writes and says a failure over a passing note", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    const note = "Athkar audio stopped. Now playing: Surah Al-Kahf.";
    await renderWithTheme(
      <AudioPlayerBar view={viewIn(AUDIO_PLAYER_STATE.ERROR, { note })} onOpen={onOpen} />
    );

    expect(screen.getByText(t("audioPlayer.couldNotPlay"))).toBeOnTheScreen();
    expect(screen.queryByText(note)).toBeNull();
    expect(announce).toHaveBeenLastCalledWith(t("audioPlayer.couldNotPlay"));
  });

  it("shows a running timer's line with its cancel, under its body", async () => {
    usePlaybackTimerStore.getState().setItemEnd(TIMER_ITEM.SURAH);
    await renderWithTheme(
      <AudioPlayerBar
        view={viewIn(AUDIO_PLAYER_STATE.PLAYING, { timer: TIMER_ITEM.SURAH })}
        onOpen={onOpen}
      />
    );

    expect(screen.getByTestId(TIMER_PART.LINE)).toHaveTextContent(
      t("audioPlayer.timer.stopsSurahEnd"),
      { exact: false }
    );
    await userEvent.press(screen.getByRole("button", { name: t("audioPlayer.timer.cancel") }));
    expect(usePlaybackTimerStore.getState().timer).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("leaves the timer's line out without a timer", async () => {
    await renderWithTheme(
      <AudioPlayerBar
        view={viewIn(AUDIO_PLAYER_STATE.PLAYING, { timer: TIMER_ITEM.SURAH })}
        onOpen={onOpen}
      />
    );
    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });
});
