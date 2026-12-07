import { MINUTE_MS, SECOND_MS, TIMER_ITEM, TIMER_KIND } from "@/constants/AudioPlayer";
import { clockTarget, timerLeftMs, usePlaybackTimerStore } from "@/stores/playbackTimer";

const START = new Date(2026, 11, 7, 21, 0, 0).getTime();
const store = () => usePlaybackTimerStore.getState();
const left = (at: number) => timerLeftMs(store().timer, at);

describe("the playback timer store", () => {
  beforeEach(() => usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false }));

  it("keeps the player each timer was set on, until the timer ends", () => {
    store().setMinutes(30, TIMER_ITEM.ATHKAR, START);
    expect(store().owner).toBe(TIMER_ITEM.ATHKAR);
    store().setItemEnd(TIMER_ITEM.SURAH);
    expect(store().owner).toBe(TIMER_ITEM.SURAH);
    store().setClock(START + MINUTE_MS, TIMER_ITEM.ATHKAR);
    expect(store().owner).toBe(TIMER_ITEM.ATHKAR);

    store().cancel();
    expect(store().owner).toBeNull();
  });

  it("counts a length only while the audio plays", () => {
    store().setMinutes(30, TIMER_ITEM.SURAH, START);
    expect(left(START + 10 * MINUTE_MS)).toBe(30 * MINUTE_MS);

    store().setPlaying(true, START + 10 * MINUTE_MS);
    expect(left(START + 22 * MINUTE_MS)).toBe(18 * MINUTE_MS);
  });

  it("holds the count through a pause in the middle", () => {
    store().setPlaying(true, START);
    store().setMinutes(30, TIMER_ITEM.SURAH, START);

    store().setPlaying(false, START + 10 * MINUTE_MS);
    expect(left(START + 50 * MINUTE_MS)).toBe(20 * MINUTE_MS);

    store().setPlaying(true, START + 50 * MINUTE_MS);
    expect(left(START + 55 * MINUTE_MS)).toBe(15 * MINUTE_MS);
  });

  it("starts a length at once when set while the audio plays", () => {
    store().setPlaying(true, START);
    store().setMinutes(15, TIMER_ITEM.SURAH, START + MINUTE_MS);

    expect(left(START + 6 * MINUTE_MS)).toBe(10 * MINUTE_MS);
  });

  it("ignores a repeated report of the same state", () => {
    store().setPlaying(true, START);
    store().setMinutes(30, TIMER_ITEM.SURAH, START);

    store().setPlaying(true, START + 10 * MINUTE_MS);
    expect(left(START + 10 * MINUTE_MS)).toBe(20 * MINUTE_MS);
  });

  it("counts a clock time down whether the audio plays or not", () => {
    store().setClock(START + 90 * MINUTE_MS, TIMER_ITEM.SURAH);

    expect(left(START + 30 * MINUTE_MS)).toBe(60 * MINUTE_MS);
    store().setPlaying(true, START + 30 * MINUTE_MS);
    expect(left(START + 60 * MINUTE_MS)).toBe(30 * MINUTE_MS);
  });

  it("has no count for the item's end", () => {
    store().setItemEnd(TIMER_ITEM.SURAH);

    expect(store().timer).toEqual({ kind: TIMER_KIND.ITEM_END });
    expect(left(START)).toBeNull();
  });

  it("forgets the timer on cancel and keeps the audio's state", () => {
    store().setPlaying(true, START);
    store().setMinutes(30, TIMER_ITEM.SURAH, START);

    store().cancel();

    expect(store().timer).toBeNull();
    expect(store().playing).toBe(true);
    expect(left(START)).toBeNull();
  });

  it("replaces one timer with the next", () => {
    store().setMinutes(30, TIMER_ITEM.SURAH, START);
    store().setItemEnd(TIMER_ITEM.SURAH);

    expect(store().timer?.kind).toBe(TIMER_KIND.ITEM_END);
  });
});

describe("a clock time's target", () => {
  it("is later today when the time is still ahead", () => {
    const target = clockTarget(22, 30, START);

    expect(target).toEqual({ at: new Date(2026, 11, 7, 22, 30).getTime(), tomorrow: false });
  });

  it("is tomorrow when the time already passed", () => {
    const target = clockTarget(6, 0, START);

    expect(target).toEqual({ at: new Date(2026, 11, 8, 6, 0).getTime(), tomorrow: true });
  });

  it("is tomorrow for the minute that is now", () => {
    expect(clockTarget(21, 0, START + 30 * SECOND_MS).tomorrow).toBe(true);
  });
});
