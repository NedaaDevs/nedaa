import { readListenVoices, useListenVoices } from "@/services/quran-audio/listenVoices";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { LISTEN_VOICE, listenVoice } from "@/test-helpers/listenPlace";

jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    fetchReciters: jest.fn(),
  },
}));

const registry = jest.mocked(quranReciterRegistry);
const VOICE = listenVoice(LISTEN_VOICE.MINSHAWI);

const flush = () => new Promise((resolve) => setImmediate(resolve));

const OTHER = listenVoice(LISTEN_VOICE.HUSARY);

/** The catalogue lists the voice. */
const listed = () => registry.fetchReciters.mockResolvedValue([OTHER.reciter, VOICE.reciter]);

/** The catalogue is read, and the voice is not in it. */
const unlisted = () => registry.fetchReciters.mockResolvedValue([OTHER.reciter]);

/** The catalogue cannot be read: the manifest fetch failed. */
const unreadable = () => registry.fetchReciters.mockResolvedValue([]);

const state = () => useListenVoices.getState();

describe("readListenVoices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useListenVoices.setState({ voices: {}, failed: {} });
  });

  it("keeps a voice the catalogue lists", async () => {
    listed();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(state().voices[LISTEN_VOICE.MINSHAWI]).toEqual(VOICE);
    expect(state().failed[LISTEN_VOICE.MINSHAWI]).toBeUndefined();
  });

  it("keeps none for a voice the catalogue no longer lists, and reads it once", async () => {
    unlisted();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(state().voices[LISTEN_VOICE.MINSHAWI]).toBeNull();
    expect(state().failed[LISTEN_VOICE.MINSHAWI]).toBeUndefined();
    expect(registry.fetchReciters).toHaveBeenCalledTimes(1);
  });

  // Two reads could disagree: a failed one would pass for "not listed".
  it("reads the voice and the catalogue's state from one catalogue read", async () => {
    listed();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(state().voices[LISTEN_VOICE.MINSHAWI]).toEqual(VOICE);
    expect(registry.fetchReciters).toHaveBeenCalledTimes(1);
  });

  it("marks a voice whose catalogue could not be read, and reads it again later", async () => {
    unreadable();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(state().voices[LISTEN_VOICE.MINSHAWI]).toBeNull();
    expect(state().failed[LISTEN_VOICE.MINSHAWI]).toBe(true);

    listed();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(state().voices[LISTEN_VOICE.MINSHAWI]).toEqual(VOICE);
    expect(state().failed[LISTEN_VOICE.MINSHAWI]).toBeUndefined();
  });

  it("marks a voice whose read throws", async () => {
    registry.fetchReciters.mockRejectedValue(new Error("offline"));
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(state().voices[LISTEN_VOICE.MINSHAWI]).toBeNull();
    expect(state().failed[LISTEN_VOICE.MINSHAWI]).toBe(true);
  });

  it.each(["constructor", "__proto__"])("reads a voice whose id is %s", async (id) => {
    unlisted();
    readListenVoices([id]);
    await flush();
    expect(registry.fetchReciters).toHaveBeenCalledTimes(1);
    expect(Object.hasOwn(state().voices, id)).toBe(true);
    expect(state().voices[id]).toBeNull();
  });

  it("starts one read for a voice already being read", async () => {
    listed();
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    readListenVoices([LISTEN_VOICE.MINSHAWI]);
    await flush();
    expect(registry.fetchReciters).toHaveBeenCalledTimes(1);
  });
});
