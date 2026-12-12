import { renderHook } from "@testing-library/react-native";

import { ATHKAR_GROUP_ORDER, ATHKAR_TYPE, type AthkarGroupOrder } from "@/constants/Athkar";
import { PLAYBACK_RATE_OPTIONS } from "@/constants/AthkarAudio";
import { AppLocale } from "@/enums/app";
import { useAthkarPlayerView } from "@/hooks/useAthkarPlayerView";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { Athkar, AthkarState } from "@/types/athkar";
import { PLAYER_STATE, type PlayerState } from "@/types/athkar-audio";
import { AUDIO_PLAYER_STATE, AUDIO_PROGRESS, TIMER_ITEM } from "@/constants/AudioPlayer";
import { textIndexAt, textTurnAt, toSessionItems } from "@/utils/athkarSession";

const mockAthkar: { state: Partial<AthkarState> } = { state: {} };
jest.mock("@/stores/athkar", () => ({
  useAthkarStore: (select: (state: Partial<AthkarState>) => unknown) => select(mockAthkar.state),
}));
const mockAudio = { playbackRate: 1, selectedReciterId: "zahrani" };
jest.mock("@/stores/athkar-audio", () => ({
  useAthkarAudioStore: (select: (state: object) => unknown) => select(mockAudio),
}));
jest.mock("@/services/athkar-player", () => ({
  athkarPlayer: {
    play: jest.fn(),
    pause: jest.fn(),
    stop: jest.fn(),
    next: jest.fn(),
    previous: jest.fn(),
    setPlaybackRate: jest.fn(),
  },
}));
jest.mock("@/services/athkar-reciter-registry", () => ({
  reciterRegistry: {
    getCachedCatalog: () => ({ reciters: [{ id: "zahrani", name: { en: "Al-Zahrani" } }] }),
    getLocalizedName: (name: { en: string }) => name.en,
  },
}));

const { athkarPlayer: player } = jest.requireMock<{
  athkarPlayer: Record<string, jest.Mock>;
}>("@/services/athkar-player");

const t = i18n.t.bind(i18n);

const SETTINGS: AthkarState["settings"] = {
  autoMoveToNext: true,
  showStreak: true,
  showTranslation: true,
  look: null,
  groupOrder: ATHKAR_GROUP_ORDER.BY_ROUND,
};

const playing = (playerState: PlayerState = PLAYER_STATE.PLAYING) => {
  mockAthkar.state = {
    playerState,
    currentType: ATHKAR_TYPE.MORNING,
    sessionProgress: { current: 3, total: 24 },
    repeatProgress: { current: 2, total: 3 },
    groupProgress: null,
    settings: SETTINGS,
  };
};

const QULS: Athkar = {
  id: "2",
  title: "",
  text: "",
  count: 9,
  type: ATHKAR_TYPE.MORNING,
  order: 2,
  group: { texts: ["a", "b", "c"], audioIds: ["a", "b", "c"], itemsPerRound: 3 },
};
const COUNT = 3;

/** The Quls at COUNT, with the progress the turn rule gives that count. */
const playingQuls = (groupOrder: AthkarGroupOrder) => {
  const [item] = toSessionItems([QULS], groupOrder);
  const { turn, of } = textTurnAt(item, COUNT);
  playing();
  mockAthkar.state.settings = { ...SETTINGS, groupOrder };
  mockAthkar.state.groupProgress = {
    groupIndex: textIndexAt(item, COUNT),
    itemsPerRound: 3,
    round: turn,
    totalRounds: of,
    count: COUNT,
    totalCount: QULS.count,
  };
};

const view = async () => (await renderHook(() => useAthkarPlayerView())).result.current;

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
  mockAudio.playbackRate = 1;
});

describe("useAthkarPlayerView", () => {
  it.each([PLAYER_STATE.IDLE, PLAYER_STATE.ENDED])("has nothing to show when %s", async (s) => {
    playing(s);

    expect(await view()).toBeNull();
  });

  it("marks the silence between athkar, and not a dhikr that loads", async () => {
    playing(PLAYER_STATE.LOADING);
    mockAthkar.state.smartPausing = true;
    const silence = (await view())!;
    expect(silence.state).toBe(AUDIO_PLAYER_STATE.LOADING);
    expect(silence.between).toBe(true);

    mockAthkar.state.smartPausing = false;
    expect((await view())!.between).toBe(false);
  });

  it("names the set and where the session is", async () => {
    playing();
    const current = (await view())!;

    expect(current.state).toBe(AUDIO_PLAYER_STATE.PLAYING);
    expect(current.title).toBe(t("athkar.morning"));
    expect(current.titleIsSurah).toBe(false);
    expect(current.reciter).toBe("Al-Zahrani");
    const line =
      `${t("athkar.audio.thikrProgress", { current: "3", total: "24" })} · ` +
      t("athkar.audio.repeatCount", { current: "2", total: "3" });
    expect(current.line).toBe(line);
    expect(current.named).toBe(t("athkar.morning"));
    // The sheet writes the dhikr once: in the caption under its progress.
    expect(current.progress).toEqual({
      kind: AUDIO_PROGRESS.ITEMS,
      fraction: 3 / 24,
      caption: line,
    });
    expect(current.error).toBeUndefined();
    expect("onRetry" in current).toBe(false);
  });

  it("reads loading and paused from the session", async () => {
    playing(PLAYER_STATE.LOADING);
    expect((await view())!.state).toBe(AUDIO_PLAYER_STATE.LOADING);

    playing(PLAYER_STATE.PAUSED);
    expect((await view())!.state).toBe(AUDIO_PLAYER_STATE.PAUSED);
  });

  test("by round, names the round the group has reached", async () => {
    playingQuls(ATHKAR_GROUP_ORDER.BY_ROUND);

    expect((await view())!.line).toContain("Round 2/3");
  });

  test("each in full, names the repeat of the text playing", async () => {
    playingQuls(ATHKAR_GROUP_ORDER.EACH_IN_FULL);

    expect((await view())!.line).toContain("1 / 3 repeats");
  });

  it("steps, plays and stops through the Athkar player", async () => {
    playing();
    const current = (await view())!;

    current.next!.onPress();
    current.previous!.onPress();
    current.onPlay();
    current.onPause();
    current.onStop();
    expect(player.next).toHaveBeenCalled();
    expect(player.previous).toHaveBeenCalled();
    expect(player.play).toHaveBeenCalled();
    expect(player.pause).toHaveBeenCalled();
    expect(player.stop).toHaveBeenCalled();
    expect(current.onOpenInReader).toBeUndefined();
  });

  it("offers every speed it has, at the stored one, in place of any extra", async () => {
    playing();
    mockAudio.playbackRate = 1.25;
    const current = (await view())!;

    expect(current.extras).toEqual([]);
    expect(current.speed?.rates).toEqual(PLAYBACK_RATE_OPTIONS);
    expect(current.speed?.rate).toBe(1.25);

    current.speed?.onSelect(PLAYBACK_RATE_OPTIONS[0]);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(PLAYBACK_RATE_OPTIONS[0]);
  });

  it("offers the timer, which can wait for the end of the athkar", async () => {
    playing();
    expect((await view())!.timer).toBe(TIMER_ITEM.ATHKAR);
  });
});
