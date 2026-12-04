import { NetworkStateType, addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import type { DownloadPauseState } from "expo-file-system";

import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { QuranManifestService } from "@/services/quran-manifest";
import { downloadKey, useQuranDownloadStore } from "@/stores/quranDownload";
import { later, until } from "@/test-helpers/promises";
import { QURAN_GRANULARITY, type QuranRecitation } from "@/types/quran-audio";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("expo-network", () => ({
  NetworkStateType: { NONE: "NONE", WIFI: "WIFI", CELLULAR: "CELLULAR", ETHERNET: "ETHERNET" },
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn(),
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: jest.fn() },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: {
    downloadSurahFile: jest.fn(),
    pauseSurahDownload: jest.fn(() => true),
    deleteSurahFile: jest.fn(),
    deleteAllSurahs: jest.fn(),
    downloadedSurahs: jest.fn(() => []),
    surahStorageBytes: jest.fn(() => 0),
  },
}));

type Result = { done: boolean; resume: DownloadPauseState | null; failed?: boolean };

const REC: QuranRecitation = {
  id: "minshawi-murattal",
  style: "Murattal",
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.SURAH,
  basePath: "audio/minshawi-murattal/",
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  published: true,
};
const OTHER: QuranRecitation = { ...REC, id: "husary-murattal" };
const RESUME = { url: "https://cdn/2.mp3", fileUri: "file:///2.part" } as DownloadPauseState;

/** One pending transfer per surah, settled by the test. */
let transfers: Map<number, ReturnType<typeof later<Result>>>;
let networkListener: ((event: { type: string }) => void) | null;

const store = () => useQuranDownloadStore.getState();
const settle = () => until(() => false);
const finish = async (surah: number, result: Result) => {
  transfers.get(surah)?.release(result);
  await settle();
};
const started = () => jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls.map((c) => c[1]);

beforeEach(() => {
  jest.clearAllMocks();
  transfers = new Map();
  networkListener = null;
  jest.mocked(QuranManifestService.fetchManifest).mockResolvedValue({
    baseUrl: "https://cdn",
  } as Awaited<ReturnType<typeof QuranManifestService.fetchManifest>>);
  jest.mocked(quranAudioDownload.downloadSurahFile).mockImplementation((_rec, surah) => {
    const transfer = later<Result>();
    transfers.set(surah, transfer);
    return transfer.promise;
  });
  jest.mocked(quranAudioDownload.downloadedSurahs).mockReturnValue([]);
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.WIFI });
  jest.mocked(addNetworkStateListener).mockImplementation((listener) => {
    networkListener = listener as typeof networkListener;
    return { remove: jest.fn() } as unknown as ReturnType<typeof addNetworkStateListener>;
  });
  useQuranDownloadStore.setState({
    recitationId: REC.id,
    downloaded: [],
    downloading: [],
    queued: [],
    failed: {},
    wifiWait: {},
    bytes: 0,
    allActive: false,
    batchRecitationId: null,
    batch: [],
    allDone: 0,
    allTotal: 0,
    progress: {},
    resumeStates: {},
    aborted: {},
    revision: 0,
  });
});

describe("the download queue", () => {
  it("runs one transfer at a time and holds the next as waiting", async () => {
    store().downloadOne(REC, 1);
    store().downloadOne(REC, 2);
    await settle();

    expect(started()).toEqual([1]);
    expect(store().queued).toEqual([downloadKey(REC.id, 2)]);

    await finish(1, { done: true, resume: null });

    expect(started()).toEqual([1, 2]);
    expect(store().queued).toEqual([]);
    expect(store().downloaded).toEqual([1]);
  });

  it("drops a waiting surah when it is paused, without starting it", async () => {
    store().downloadOne(REC, 1);
    store().downloadOne(REC, 2);
    await settle();

    store().pauseOne(REC, 2);
    await finish(1, { done: true, resume: null });

    expect(started()).toEqual([1]);
    expect(store().queued).toEqual([]);
  });

  it("marks a transfer that fails, and a retry clears the mark and resumes it", async () => {
    store().downloadOne(REC, 2);
    await settle();
    await finish(2, { done: false, resume: RESUME, failed: true });

    const k = downloadKey(REC.id, 2);
    expect(store().failed[k]).toBe(true);
    expect(store().resumeStates[k]).toEqual(RESUME);

    store().downloadOne(REC, 2);
    await settle();

    expect(store().failed[k]).toBeUndefined();
    expect(jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[1][3]).toEqual(RESUME);
  });

  it("marks a surah as failed when the manifest can't be read", async () => {
    jest.mocked(QuranManifestService.fetchManifest).mockResolvedValue(null);
    store().downloadOne(REC, 3);
    await settle();

    expect(store().failed[downloadKey(REC.id, 3)]).toBe(true);
    expect(store().downloading).toEqual([]);
  });

  it("counts each change on disk in the revision", async () => {
    store().downloadOne(REC, 1);
    await settle();
    await finish(1, { done: true, resume: null });
    const afterSave = store().revision;
    store().deleteOne(REC, 1);

    expect(afterSave).toBe(1);
    expect(store().revision).toBe(2);
  });
});

describe("waiting for Wi-Fi", () => {
  it("holds a surah on mobile data and starts it when Wi-Fi returns", async () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();

    expect(started()).toEqual([]);
    expect(store().wifiWait[downloadKey(REC.id, 4)]).toBe(true);

    jest.mocked(quranAudioDownload.downloadedSurahs).mockReturnValue([]);
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.WIFI });
    networkListener?.({ type: NetworkStateType.WIFI });
    await settle();

    expect(started()).toEqual([4]);
    expect(store().wifiWait).toEqual({});
  });

  it("lets a surah started now pass one held for Wi-Fi", async () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    store().downloadOne(REC, 4, { waitForWifi: true });
    store().downloadOne(REC, 5);
    await settle();

    expect(started()).toEqual([5]);
  });
});

describe("downloading all", () => {
  it("queues the surahs not yet saved and counts them as they finish", async () => {
    jest.mocked(quranAudioDownload.downloadedSurahs).mockReturnValue([1]);
    store().downloadAll(REC, [1, 2, 3]);
    await settle();

    expect(store().allActive).toBe(true);
    expect(store().allTotal).toBe(2);
    expect(started()).toEqual([2]);

    await finish(2, { done: true, resume: null });
    await finish(3, { done: true, resume: null });

    expect(store().allDone).toBe(2);
    expect(store().allActive).toBe(false);
  });

  it("pauses the running surah and drops the rest, keeping the resume point", async () => {
    store().downloadAll(REC, [1, 2, 3]);
    await settle();

    store().pauseAll();
    await finish(1, { done: false, resume: RESUME });

    expect(quranAudioDownload.pauseSurahDownload).toHaveBeenCalledWith(REC.id, 1);
    expect(store().queued).toEqual([]);
    expect(store().allActive).toBe(false);
    expect(store().resumeStates[downloadKey(REC.id, 1)]).toEqual(RESUME);
    expect(started()).toEqual([1]);
  });

  it("cancels the running surah, discarding its partial file", async () => {
    store().downloadAll(REC, [1, 2]);
    await settle();

    store().cancelAll();
    await finish(1, { done: false, resume: RESUME });

    expect(store().queued).toEqual([]);
    expect(store().resumeStates[downloadKey(REC.id, 1)]).toBeUndefined();
    expect(quranAudioDownload.deleteSurahFile).toHaveBeenCalledWith(REC.id, 1, REC.fileFormat);
  });
});

describe("download all across a pause", () => {
  it("takes back the surah still pausing when the rest is downloaded at once", async () => {
    store().downloadAll(REC, [1, 2]);
    await settle();
    store().pauseAll();
    store().downloadAll(REC, [1, 2]);
    expect(store().allTotal).toBe(2);

    await finish(1, { done: false, resume: RESUME });
    await finish(2, { done: true, resume: null });
    await finish(1, { done: true, resume: null });

    expect(started()).toEqual([1, 2, 1]);
    expect(jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[2][3]).toEqual(RESUME);
    expect(store().allDone).toBe(2);
    expect(store().allActive).toBe(false);
  });

  it("names the recitation a download all belongs to", async () => {
    store().downloadAll(REC, [1, 2]);
    await settle();
    expect(store().batchRecitationId).toBe(REC.id);
  });

  it("leaves the batch's total when a waiting surah of it is paused", async () => {
    store().downloadAll(REC, [1, 2, 3]);
    await settle();
    store().pauseOne(REC, 3);
    expect(store().allTotal).toBe(2);
  });
});

describe("deleting", () => {
  it("removes the partial file of a paused surah with Delete all", () => {
    useQuranDownloadStore.setState({ resumeStates: { [downloadKey(REC.id, 5)]: RESUME } });
    store().deleteAll(REC);

    expect(quranAudioDownload.deleteSurahFile).toHaveBeenCalledWith(REC.id, 5, REC.fileFormat);
    expect(store().resumeStates).toEqual({});
  });

  it("discards a surah deleted while it downloads, saving nothing", async () => {
    store().downloadOne(REC, 2);
    await settle();
    store().deleteOne(REC, 2);
    const revision = store().revision;
    await finish(2, { done: true, resume: null });

    expect(store().downloading).toEqual([]);
    expect(store().downloaded).toEqual([]);
    expect(store().revision).toBe(revision);
    expect(quranAudioDownload.deleteSurahFile).toHaveBeenLastCalledWith(REC.id, 2, REC.fileFormat);
  });

  it("aborts a running surah of the voice Delete all removes", async () => {
    store().downloadOne(REC, 2);
    await settle();
    store().deleteAll(REC);
    await finish(2, { done: true, resume: null });

    expect(store().downloading).toEqual([]);
    expect(store().downloaded).toEqual([]);
  });
});

describe("a transfer that throws", () => {
  it("marks the surah failed and moves on to the next", async () => {
    jest.mocked(quranAudioDownload.downloadSurahFile).mockRejectedValueOnce(new Error("disk full"));
    store().downloadOne(REC, 1);
    store().downloadOne(REC, 2);
    await settle();

    expect(store().failed[downloadKey(REC.id, 1)]).toBe(true);
    expect(store().downloading).toEqual([downloadKey(REC.id, 2)]);
  });
});

describe("what persists", () => {
  it("keeps only the resume points across a relaunch", () => {
    const { partialize } = useQuranDownloadStore.persist.getOptions();
    useQuranDownloadStore.setState({
      queued: ["a:1"],
      failed: { "a:2": true },
      resumeStates: { "a:3": RESUME },
    });
    expect(partialize?.(store())).toEqual({ resumeStates: { "a:3": RESUME } });
  });
});

describe("a pause before the transfer starts", () => {
  // The manifest is still loading, so the surah has no task to pause yet.
  const holdManifest = () => {
    const manifest = later<{ baseUrl: string } | null>();
    jest
      .mocked(QuranManifestService.fetchManifest)
      .mockReturnValue(manifest.promise as ReturnType<typeof QuranManifestService.fetchManifest>);
    jest.mocked(quranAudioDownload.pauseSurahDownload).mockReturnValueOnce(false);
    return manifest;
  };

  it("counts the paused surah, so Download all ends", async () => {
    const manifest = holdManifest();
    store().downloadAll(REC, [1, 2]);
    await settle();
    store().pauseOne(REC, 1);
    manifest.release({ baseUrl: "https://cdn" });
    await settle();
    await finish(2, { done: true, resume: null });

    expect(started()).toEqual([2]);
    expect(store().batch).toEqual([]);
    expect(store().allActive).toBe(false);
  });

  it("does not mark the paused surah failed when the manifest then fails", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 3);
    await settle();
    store().pauseOne(REC, 3);
    manifest.release(null);
    await settle();

    expect(store().failed).toEqual({});
    expect(store().downloading).toEqual([]);
  });

  it("starts no second transfer when the surah is tapped again meanwhile", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 2);
    await settle();
    store().pauseOne(REC, 2);
    store().downloadOne(REC, 2);
    manifest.release({ baseUrl: "https://cdn" });
    await settle();

    expect(started().filter((surah) => surah === 2).length).toBeLessThanOrEqual(1);
    expect(store().downloading).toEqual([]);
  });
});

describe("leaving no trace", () => {
  it("stops listening for Wi-Fi when the last held surah is paused", async () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    const subscription = jest.mocked(addNetworkStateListener).mock.results[0]?.value;

    store().pauseOne(REC, 4);

    expect(subscription?.remove).toHaveBeenCalled();
  });

  it("keeps the displayed voice's saved list when another voice's surah is deleted", () => {
    useQuranDownloadStore.setState({ downloaded: [2, 5] });
    store().deleteOne(OTHER, 2);

    expect(store().downloaded).toEqual([2, 5]);
  });

  it("forgets a discarded surah's progress", () => {
    const k = downloadKey(REC.id, 6);
    useQuranDownloadStore.setState({ progress: { [k]: 0.4 }, resumeStates: { [k]: RESUME } });
    store().deleteOne(REC, 6);

    expect(store().progress[k]).toBeUndefined();
  });

  it("forgets the progress of every paused surah Delete all removes", () => {
    const k = downloadKey(REC.id, 7);
    useQuranDownloadStore.setState({ progress: { [k]: 0.4 }, resumeStates: { [k]: RESUME } });
    store().deleteAll(REC);

    expect(store().progress).toEqual({});
  });
});

describe("a surah started alone, then taken into Download all", () => {
  const k2 = downloadKey(REC.id, 2);
  const joinBatch = async () => {
    store().downloadOne(REC, 2);
    await settle();
    store().downloadAll(REC, [2]);
  };

  it("does not download again after Delete all", async () => {
    await joinBatch();
    store().deleteAll(REC);
    await finish(2, { done: false, resume: null });

    expect(started()).toEqual([2]);
    expect(store().queued).toEqual([]);
    expect(store().allActive).toBe(false);
  });

  it("does not download again after it is deleted", async () => {
    await joinBatch();
    store().deleteOne(REC, 2);
    await finish(2, { done: false, resume: null });

    expect(started()).toEqual([2]);
    expect(store().queued).toEqual([]);
    expect(store().allActive).toBe(false);
  });

  it("stays paused when it is paused", async () => {
    await joinBatch();
    store().pauseOne(REC, 2);
    await finish(2, { done: false, resume: RESUME });

    expect(started()).toEqual([2]);
    expect(store().queued).not.toContain(k2);
    expect(store().resumeStates[k2]).toEqual(RESUME);
  });
});
