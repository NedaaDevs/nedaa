import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { startListenPlaceRecorder } from "@/services/quran-audio/listenPlace";
import { useListenVoices } from "@/services/quran-audio/listenVoices";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useListenPlaceStore } from "@/stores/quranListenPlace";
import { finishedPlace, LISTEN_VOICE, stoppedPlace } from "@/test-helpers/listenPlace";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND, type QuranPlayerState } from "@/types/quran-audio";

jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: { fetchReciters: jest.fn(async () => []) },
}));
jest.mock("expo-sqlite/kv-store", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const VOICE = LISTEN_VOICE.MINSHAWI;
let clock = 1;

const surahQueue = (surah: number, recitationId: string = VOICE) => ({
  kind: QURAN_QUEUE_KIND.SURAH,
  surah,
  fromAyah: 1,
  toAyah: 1,
  recitationId,
});

/** The service's sequence for a tap: the target at once, then loading. */
const tap = (surah: number, recitationId: string = VOICE) => {
  const s = useQuranAudioStore.getState();
  s.setCurrentAyah(surah, 1);
  s.setPlayerState(QURAN_PLAYER_STATE.LOADING);
  s.setQueue(surahQueue(surah, recitationId));
};

const state = (playerState: QuranPlayerState) =>
  useQuranAudioStore.getState().setPlayerState(playerState);

/** A progress sample, as the player reports it. */
const tick = (position: number, duration = 1000) =>
  useQuranAudioStore.getState().setProgress(position, duration, ++clock, AUDIO_NORMAL_RATE);

/** The service's first PLAYING restarts the clock from the stored sample. */
const startPlaying = () => {
  const { position, duration } = useQuranAudioStore.getState();
  useQuranAudioStore.getState().setProgress(position, duration, ++clock, AUDIO_NORMAL_RATE);
  state(QURAN_PLAYER_STATE.PLAYING);
};

const recent = () => useListenPlaceStore.getState().recent;

describe("listen place recorder", () => {
  let stop: () => void;

  beforeEach(() => {
    jest.clearAllMocks();
    // The store reads the clock the reports are stamped on.
    jest.spyOn(Date, "now").mockImplementation(() => clock);
    useListenVoices.setState({ voices: {} });
    useQuranAudioStore.getState().resetPlayback();
    useListenPlaceStore.setState({ recent: [] });
    stop = startListenPlaceRecorder();
  });
  afterEach(() => {
    stop();
    jest.mocked(Date.now).mockRestore();
  });

  it("keeps where a surah stopped, in the voice it played in", () => {
    tap(18);
    startPlaying();
    tick(30);
    tick(760);
    useQuranAudioStore.getState().resetPlayback();
    expect(recent()).toEqual([stoppedPlace(18, { position: 760 })]);
  });

  it("keeps the position a pause holds", () => {
    tap(18);
    startPlaying();
    tick(30);
    tick(32);
    state(QURAN_PLAYER_STATE.PAUSED);
    expect(recent()[0]).toMatchObject({ surah: 18, position: 32 });
  });

  it("keeps a pause at the very end, as the timer leaves it, as finished", () => {
    tap(18);
    startPlaying();
    tick(500);
    tick(1000);
    state(QURAN_PLAYER_STATE.PAUSED);
    expect(recent()).toEqual([finishedPlace(18)]);
  });

  it("keeps a pause as finished when the very end is reported after it", () => {
    tap(18);
    startPlaying();
    tick(500);
    tick(999);
    state(QURAN_PLAYER_STATE.PAUSED);
    tick(1000);
    expect(recent()).toEqual([finishedPlace(18)]);
  });

  it("keeps a pause just short of the end as a place to continue", () => {
    tap(18);
    startPlaying();
    tick(500);
    tick(995);
    state(QURAN_PLAYER_STATE.PAUSED);
    expect(recent()[0]).toMatchObject({ surah: 18, position: 995 });
  });

  it("saves while playing, so an app kill keeps a recent place", () => {
    tap(18);
    startPlaying();
    tick(30);
    tick(120);
    expect(recent()[0]).toMatchObject({ surah: 18, position: 120 });
  });

  it("keeps a surah that played to its end as finished", () => {
    tap(18);
    startPlaying();
    tick(500);
    tick(995);
    useQuranAudioStore.getState().resetPlayback();
    expect(recent()).toEqual([finishedPlace(18)]);
  });

  it("keeps a surah that played out into the next one as finished", () => {
    tap(18);
    startPlaying();
    tick(500);
    tick(998);
    useQuranAudioStore.getState().setCurrentAyah(19, 1);
    expect(recent()[0]).toEqual(finishedPlace(18));
  });

  it("keeps a finished surah finished until it plays again for a while", () => {
    useListenPlaceStore.setState({ recent: [finishedPlace(18)] });
    tap(18);
    startPlaying();
    tick(1);
    tick(4);
    useQuranAudioStore.getState().resetPlayback();
    expect(recent()).toEqual([finishedPlace(18)]);

    tap(18);
    startPlaying();
    tick(1);
    tick(40);
    expect(recent()).toEqual([stoppedPlace(18, { position: 40 })]);
  });

  it("keeps a stopped surah's place when it starts over, until it plays for a while", () => {
    useListenPlaceStore.setState({ recent: [stoppedPlace(18, { position: 760 })] });
    tap(18);
    startPlaying();
    tick(0.4);
    tick(4);
    state(QURAN_PLAYER_STATE.PAUSED);
    expect(recent()).toEqual([stoppedPlace(18, { position: 760 })]);

    state(QURAN_PLAYER_STATE.PLAYING);
    tick(12);
    expect(recent()).toEqual([stoppedPlace(18, { position: 12 })]);
  });

  it("never takes a stop early in a short surah for its end", () => {
    useListenPlaceStore.setState({ recent: [stoppedPlace(108, { position: 10, duration: 14 })] });
    tap(108);
    startPlaying();
    tick(0.5, 14);
    tick(1, 14);
    useQuranAudioStore.getState().resetPlayback();
    expect(recent()).toEqual([stoppedPlace(108, { position: 10, duration: 14 })]);
  });

  it("reads the voice of a surah as it keeps its place", () => {
    tap(18);
    startPlaying();
    tick(30);
    expect(quranReciterRegistry.fetchReciters).toHaveBeenCalled();
  });

  it("keeps the known length when the player reports none", () => {
    useListenPlaceStore.setState({
      recent: [stoppedPlace(18, { position: 760, duration: 1640 })],
    });
    tap(18);
    useQuranAudioStore.getState().setProgress(760, 0, ++clock, AUDIO_NORMAL_RATE);
    state(QURAN_PLAYER_STATE.PLAYING);
    useQuranAudioStore.getState().setProgress(761, 0, ++clock, AUDIO_NORMAL_RATE);
    state(QURAN_PLAYER_STATE.PAUSED);
    expect(recent()).toEqual([stoppedPlace(18, { position: 761, duration: 1640 })]);
  });

  it("never takes the last surah's position for the one just tapped", () => {
    tap(18);
    startPlaying();
    tick(30);
    tick(760);
    tap(36);
    startPlaying();
    useQuranAudioStore.getState().resetPlayback();
    expect(recent()).toEqual([stoppedPlace(18, { position: 760 })]);
  });

  it("adds a newly played surah only once it has played for a while", () => {
    tap(18);
    startPlaying();
    tick(30);
    tick(760);
    tap(36);
    startPlaying();
    tick(1);
    tick(4);
    expect(recent().map((e) => e.surah)).toEqual([18]);
    tick(40);
    expect(recent()).toEqual([
      stoppedPlace(36, { position: 40 }),
      stoppedPlace(18, { position: 760 }),
    ]);
  });

  it("ignores the reader's ayah playback", () => {
    const s = useQuranAudioStore.getState();
    s.setCurrentAyah(2, 255);
    s.setQueue({ ...surahQueue(2), kind: QURAN_QUEUE_KIND.AYAH, fromAyah: 255, toAyah: 255 });
    state(QURAN_PLAYER_STATE.PLAYING);
    tick(20);
    tick(60);
    s.resetPlayback();
    expect(recent()).toEqual([]);
  });
});
