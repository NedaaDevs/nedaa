import { act, renderHook, waitFor } from "@testing-library/react-native";

import { ReaderSurahDownload } from "@/enums/quranReader";
import { useReaderSurahDownload } from "@/hooks/useReaderSurahDownload";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { useQuranAudioStore } from "@/stores/quranAudio";

let mockOffline = false;
const mockWarn = jest.fn();

jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => mockOffline }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ i: jest.fn(), w: (...args: unknown[]) => mockWarn(...args), e: jest.fn() }),
  },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { hasSurah: jest.fn(), downloadSurah: jest.fn() },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    getRecitationById: async (id: string) => ({ id, fileFormat: "mp3" }),
  },
}));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getSurah: async () => ({ ayahCount: 7 }) },
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));

const hasSurah = jest.mocked(quranAudioDownload.hasSurah);
const downloadSurah = jest.mocked(quranAudioDownload.downloadSurah);

// The surahs saved so far; a download adds its surah unless told to fail.
let saved: Set<number>;
let failNext: boolean;
// Holds a download open until the test lets it settle.
let settle: (() => void) | null;

beforeEach(() => {
  mockOffline = false;
  saved = new Set();
  failNext = false;
  settle = null;
  mockWarn.mockClear();
  useQuranAudioStore.setState({ readerRecitationId: "minshawi-murattal" });
  hasSurah.mockReset().mockImplementation(async (_id, surah) => saved.has(surah));
  downloadSurah.mockReset().mockImplementation(
    (_recitation, surah) =>
      new Promise<void>((resolve) => {
        settle = () => {
          if (!failNext) saved.add(surah);
          resolve();
        };
      })
  );
});

const mount = async (surah: number | null) => {
  const hook = await renderHook(
    (props: { surah: number | null }) => useReaderSurahDownload(props.surah),
    { initialProps: { surah } }
  );
  return hook;
};
const letSettle = () =>
  act(async () => {
    settle?.();
  });

// The module keeps downloads across mounts, so each case takes its own surah.
describe("useReaderSurahDownload", () => {
  it("has no state without a surah", async () => {
    const hook = await mount(null);
    expect(hook.result.current.state).toBeNull();
  });

  it("reads a saved surah as downloaded, offline too", async () => {
    saved.add(1);
    mockOffline = true;
    const hook = await mount(1);
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE));
  });

  it("downloads a missing surah and then reads it as downloaded", async () => {
    const hook = await mount(2);
    await waitFor(() => expect(hasSurah).toHaveBeenCalled());
    expect(hook.result.current.state).toBe(ReaderSurahDownload.NONE);

    await act(async () => hook.result.current.download());
    expect(hook.result.current.state).toBe(ReaderSurahDownload.DOWNLOADING);
    expect(downloadSurah).toHaveBeenCalledWith(
      expect.objectContaining({ id: "minshawi-murattal" }),
      2,
      7,
      "https://cdn.test"
    );

    await letSettle();
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE));
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it("shows a failed download as failed, logs it once, and downloads again on a second tap", async () => {
    failNext = true;
    const hook = await mount(3);
    await act(async () => hook.result.current.download());
    await letSettle();
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.FAILED));
    expect(mockWarn).toHaveBeenCalledTimes(1);

    failNext = false;
    await act(async () => hook.result.current.download());
    expect(hook.result.current.state).toBe(ReaderSurahDownload.DOWNLOADING);
    expect(downloadSurah).toHaveBeenCalledTimes(2);
    await letSettle();
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE));
    expect(mockWarn).toHaveBeenCalledTimes(1);
  });

  it("starts one download however often it is pressed", async () => {
    const hook = await mount(4);
    await act(async () => {
      hook.result.current.download();
      hook.result.current.download();
    });
    expect(downloadSurah).toHaveBeenCalledTimes(1);
    await letSettle();
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE));
  });

  it("keeps a running download through the sheet closing and opening", async () => {
    const first = await mount(5);
    await act(async () => first.result.current.download());
    await first.unmount();

    const again = await mount(5);
    expect(again.result.current.state).toBe(ReaderSurahDownload.DOWNLOADING);
    await letSettle();
    await waitFor(() => expect(again.result.current.state).toBe(ReaderSurahDownload.DONE));
  });

  it("asks for a connection before a download offline", async () => {
    mockOffline = true;
    const hook = await mount(6);
    await waitFor(() => expect(hasSurah).toHaveBeenCalled());
    expect(hook.result.current.state).toBe(ReaderSurahDownload.OFFLINE);
  });

  // Offline wins over a failure: a retry cannot work until the phone is back.
  it("ends a download cut off by going offline as needing a connection, then as failed", async () => {
    const hook = await mount(8);
    await act(async () => hook.result.current.download());
    mockOffline = true;
    await hook.rerender({ surah: 8 });
    expect(hook.result.current.state).toBe(ReaderSurahDownload.DOWNLOADING);

    failNext = true;
    await letSettle();
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.OFFLINE));

    mockOffline = false;
    await hook.rerender({ surah: 8 });
    expect(hook.result.current.state).toBe(ReaderSurahDownload.FAILED);
  });

  it("keeps another reciter's surah apart", async () => {
    const hook = await mount(9);
    await act(async () => hook.result.current.download());
    await act(async () => useQuranAudioStore.setState({ readerRecitationId: "husary-murattal" }));
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.NONE));
    await letSettle();
    await act(async () => useQuranAudioStore.setState({ readerRecitationId: "minshawi-murattal" }));
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE));
  });

  it("keeps a finished download when an older check answers after it", async () => {
    let answer: (has: boolean) => void = () => {};
    hasSurah.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const hook = await mount(10);
    await waitFor(() => expect(hasSurah).toHaveBeenCalledTimes(1));

    await act(async () => hook.result.current.download());
    await letSettle();
    await waitFor(() => expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE));

    await act(async () => answer(false));
    expect(hook.result.current.state).toBe(ReaderSurahDownload.DONE);
  });
});
