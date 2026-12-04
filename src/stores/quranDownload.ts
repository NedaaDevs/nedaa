import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import Storage from "expo-sqlite/kv-store";
import { NetworkStateType, addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import type { DownloadPauseState } from "expo-file-system";

import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { QuranManifestService } from "@/services/quran-manifest";
import { AppLogger } from "@/utils/appLogger";
import type { QuranRecitation } from "@/types/quran-audio";

const log = AppLogger.create("quran-download");

const KEY_SEPARATOR = ":";

// Download state is keyed per reciter: a transfer outlives its screen, and one
// surah number is a different file in each voice.
export const downloadKey = (recitationId: string, surah: number): string =>
  `${recitationId}${KEY_SEPARATOR}${surah}`;

/** The start shared by every key of one reciter. */
const keyPrefix = (recitationId: string): string => `${recitationId}${KEY_SEPARATOR}`;

/** The reciter and surah a composite key names. */
export const splitKey = (key: string): { recitationId: string; surah: number } => {
  const sep = key.lastIndexOf(KEY_SEPARATOR);
  return { recitationId: key.slice(0, sep), surah: Number(key.slice(sep + 1)) };
};

// The surah numbers among composite `recitationId:surah` keys for one reciter.
export const surahsForReciter = (keys: string[], recitationId: string | null): number[] => {
  if (!recitationId) return [];
  const prefix = keyPrefix(recitationId);
  return keys.filter((k) => k.startsWith(prefix)).map((k) => Number(k.slice(prefix.length)));
};

// The per-surah progress fractions for one reciter, re-keyed by surah number.
export const progressForReciter = (
  progress: Record<string, number>,
  recitationId: string | null
): Record<number, number> => {
  const out: Record<number, number> = {};
  if (!recitationId) return out;
  const prefix = keyPrefix(recitationId);
  for (const k of Object.keys(progress)) {
    if (k.startsWith(prefix)) out[Number(k.slice(prefix.length))] = progress[k];
  }
  return out;
};

/** A copy of `record` without `keys`. */
const omit = <T>(record: Record<string, T>, keys: readonly string[]): Record<string, T> => {
  const out = { ...record };
  for (const k of keys) delete out[k];
  return out;
};

export type DownloadOptions = {
  // Held in the queue until the phone is off mobile data.
  waitForWifi?: boolean;
};

type QuranDownloadState = {
  // The reciter currently DISPLAYED (filesystem is the source of truth for its
  // `downloaded`/`bytes`; this store caches them for reactive UI).
  recitationId: string | null;
  downloaded: number[]; // surah numbers saved for the displayed reciter
  downloading: string[]; // composite keys in flight, across ALL reciters
  queued: string[]; // composite keys waiting their turn, in order
  failed: Record<string, true>; // composite keys whose last transfer failed
  wifiWait: Record<string, true>; // queued keys held until Wi-Fi
  bytes: number; // bytes used by the displayed reciter
  allActive: boolean; // a "download all" run is in progress
  batchRecitationId: string | null; // the recitation that run downloads
  batch: string[]; // the "download all" keys not yet finished
  allDone: number;
  allTotal: number;
  revision: number; // counts every file saved or deleted, for inventories
  progress: Record<string, number>; // composite key -> 0..1
  // Persisted so an interrupted transfer resumes from its byte offset instead of
  // restarting (like the mushaf image download).
  resumeStates: Record<string, DownloadPauseState>;
  // Composite keys deleted/paused before their task finished — their runOne must
  // discard results instead of saving them.
  aborted: Record<string, true>;

  refresh: (recitation: QuranRecitation) => void;
  downloadOne: (recitation: QuranRecitation, surah: number, options?: DownloadOptions) => void;
  pauseOne: (recitation: QuranRecitation, surah: number) => void;
  deleteOne: (recitation: QuranRecitation, surah: number) => void;
  downloadAll: (recitation: QuranRecitation, surahs: number[], options?: DownloadOptions) => void;
  pauseAll: () => void;
  cancelAll: () => void;
  deleteAll: (recitation: QuranRecitation) => void;
};

// The recitation each queued key downloads from; the queue holds keys only.
const queuedRecitations = new Map<string, QuranRecitation>();
// Batch keys still pausing when the batch restarted; they queue again on settle.
const rejoining = new Set<string>();
let batchOptions: DownloadOptions | undefined;
let wifiSubscription: ReturnType<typeof addNetworkStateListener> | null = null;

/** Wi-Fi or Ethernet: a connection that does not spend mobile data. */
const isUnmetered = (type: NetworkStateType | undefined): boolean =>
  type === NetworkStateType.WIFI || type === NetworkStateType.ETHERNET;

const onWifi = async (): Promise<boolean> => {
  try {
    const { type } = await getNetworkStateAsync();
    return isUnmetered(type);
  } catch {
    return false;
  }
};

export const useQuranDownloadStore = create<QuranDownloadState>()(
  persist(
    (set, get) => {
      const storageBytes = (recitation: QuranRecitation): number =>
        quranAudioDownload.surahStorageBytes(recitation.id, recitation.fileFormat);

      // A batch key that ends, by finishing, failing or pausing, moves the count on.
      const settleBatchItem = (k: string) =>
        set((s) => {
          if (!s.batch.includes(k)) return {};
          const batch = s.batch.filter((x) => x !== k);
          return { batch, allDone: s.allDone + 1, allActive: batch.length > 0 };
        });

      // Takes keys out of the queue; a dropped batch key leaves the batch's total.
      const dequeue = (keys: readonly string[]) => {
        set((s) => {
          const queued = new Set(s.queued);
          const dropped = new Set(keys.filter((k) => queued.has(k)));
          const batch = s.batch.filter((k) => !dropped.has(k));
          return {
            queued: s.queued.filter((k) => !dropped.has(k)),
            wifiWait: omit(s.wifiWait, [...dropped]),
            batch,
            allTotal: s.allTotal - (s.batch.length - batch.length),
            allActive: batch.length > 0,
          };
        });
        syncWifiListener();
      };

      // Listens for the network only while a surah waits for Wi-Fi.
      const syncWifiListener = () => {
        const waiting = Object.keys(get().wifiWait).length > 0;
        if (waiting && !wifiSubscription) {
          wifiSubscription = addNetworkStateListener(({ type }) => {
            if (isUnmetered(type)) void startNext();
          });
        } else if (!waiting && wifiSubscription) {
          wifiSubscription.remove();
          wifiSubscription = null;
        }
      };

      // Ends a key's run: it rejoins a batch that restarted while it paused, or
      // the batch counts it.
      const endRun = (recitation: QuranRecitation, k: string, saved: boolean) => {
        const rejoin = rejoining.delete(k) && !saved && get().batch.includes(k);
        if (rejoin) enqueue(recitation, [k], batchOptions);
        else settleBatchItem(k);
      };

      // Runs one transfer from its saved resume point; a transfer aborted in
      // flight has its result discarded.
      const runOne = async (recitation: QuranRecitation, surah: number, baseUrl: string) => {
        const k = downloadKey(recitation.id, surah);

        // Paused or deleted before its task existed.
        if (get().aborted[k]) {
          set((s) => ({
            aborted: omit(s.aborted, [k]),
            downloading: s.downloading.filter((x) => x !== k),
            // A paused surah keeps its fraction; a deleted one has no resume point.
            progress: s.resumeStates[k] ? s.progress : omit(s.progress, [k]),
          }));
          endRun(recitation, k, false);
          return;
        }

        const { done, resume, failed } = await quranAudioDownload.downloadSurahFile(
          recitation,
          surah,
          baseUrl,
          get().resumeStates[k],
          (frac) => {
            if (!get().aborted[k]) set((s) => ({ progress: { ...s.progress, [k]: frac } }));
          }
        );

        const wasAborted = !!get().aborted[k];
        const saved = done && !wasAborted;
        set((s) => {
          const resumeStates = { ...s.resumeStates };
          const progress = { ...s.progress };
          // A paused transfer keeps its fraction; only resume state survives a relaunch.
          if (wasAborted || done || !resume) {
            delete resumeStates[k];
            delete progress[k];
          } else resumeStates[k] = resume;
          const isCurrent = s.recitationId === recitation.id;
          return {
            downloading: s.downloading.filter((x) => x !== k),
            progress,
            resumeStates,
            aborted: omit(s.aborted, [k]),
            failed: failed && !wasAborted ? { ...s.failed, [k]: true } : s.failed,
            revision: saved ? s.revision + 1 : s.revision,
            downloaded:
              isCurrent && saved ? Array.from(new Set([...s.downloaded, surah])) : s.downloaded,
            bytes: isCurrent ? storageBytes(recitation) : s.bytes,
          };
        });
        // Aborted while in flight — remove whatever the task left on disk.
        if (wasAborted) {
          quranAudioDownload.deleteSurahFile(recitation.id, surah, recitation.fileFormat);
          if (get().recitationId === recitation.id) set({ bytes: storageBytes(recitation) });
        }
        endRun(recitation, k, saved);
      };

      // Starts the first queued surah that may run now, one transfer at a time.
      // A surah held for Wi-Fi is passed over while the phone is on mobile data.
      const startNext = async (): Promise<void> => {
        if (get().downloading.length > 0) return;
        const wifi = Object.keys(get().wifiWait).length > 0 ? await onWifi() : false;
        const s = get();
        if (s.downloading.length > 0) return;
        const next = s.queued.find((k) => wifi || !s.wifiWait[k]);
        const recitation = next ? queuedRecitations.get(next) : undefined;
        if (!next || !recitation) {
          syncWifiListener();
          return;
        }
        set((st) => ({
          queued: st.queued.filter((x) => x !== next),
          wifiWait: omit(st.wifiWait, [next]),
          downloading: [...st.downloading, next],
        }));
        syncWifiListener();
        // A surah paused or deleted meanwhile has not failed.
        const failNext = () => {
          set((st) => ({
            downloading: st.downloading.filter((x) => x !== next),
            aborted: omit(st.aborted, [next]),
            failed: st.aborted[next] ? st.failed : { ...st.failed, [next]: true },
          }));
          rejoining.delete(next);
          settleBatchItem(next);
        };
        try {
          const manifest = await QuranManifestService.fetchManifest();
          if (manifest) await runOne(recitation, splitKey(next).surah, manifest.baseUrl);
          else failNext();
        } catch (error) {
          // A throw outside the transfer would otherwise hold the queue for good.
          log.w("Download", `${next} stopped: ${(error as Error)?.message}`);
          failNext();
        }
        void startNext();
      };

      // Queues keys at the back, clearing a past failure.
      const enqueue = (recitation: QuranRecitation, keys: string[], options?: DownloadOptions) => {
        for (const k of keys) queuedRecitations.set(k, recitation);
        set((s) => ({
          queued: [...s.queued, ...keys],
          failed: omit(s.failed, keys),
          aborted: omit(s.aborted, keys),
          wifiWait: options?.waitForWifi
            ? { ...s.wifiWait, ...Object.fromEntries(keys.map((k) => [k, true as const])) }
            : omit(s.wifiWait, keys),
        }));
        void startNext();
      };

      // Pauses a running transfer; with no task yet, it is flagged to bail. The key
      // stays in `downloading` until its run ends, so no second run can start.
      const pauseKey = (k: string, discard: boolean) => {
        // A surah the reader stops does not rejoin the batch.
        rejoining.delete(k);
        const { recitationId, surah } = splitKey(k);
        const paused = quranAudioDownload.pauseSurahDownload(recitationId, surah);
        if (discard || !paused) set((s) => ({ aborted: { ...s.aborted, [k]: true } }));
      };

      // Ends a "download all": drops its waiting surahs, then stops the running one.
      const stopBatch = (discard: boolean) => {
        const { batch, downloading } = get();
        dequeue(batch);
        set({ batch: [], allActive: false, batchRecitationId: null });
        for (const k of batch) if (downloading.includes(k)) pauseKey(k, discard);
      };

      return {
        recitationId: null,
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
        revision: 0,
        progress: {},
        resumeStates: {},
        aborted: {},

        refresh: (recitation) => {
          set({
            recitationId: recitation.id,
            downloaded: quranAudioDownload.downloadedSurahs(recitation.id, recitation.fileFormat),
            bytes: storageBytes(recitation),
          });
        },

        downloadOne: (recitation, surah, options) => {
          const k = downloadKey(recitation.id, surah);
          const s = get();
          if (s.downloading.includes(k) || s.queued.includes(k)) return;
          if (s.recitationId === recitation.id && s.downloaded.includes(surah)) return;
          enqueue(recitation, [k], options);
        },

        pauseOne: (recitation, surah) => {
          const k = downloadKey(recitation.id, surah);
          if (get().queued.includes(k)) return dequeue([k]);
          pauseKey(k, false);
        },

        deleteOne: (recitation, surah) => {
          const k = downloadKey(recitation.id, surah);
          dequeue([k]);
          // Cancel a live task; its runOne clears the partial and its state.
          if (get().downloading.includes(k)) pauseKey(k, true);
          quranAudioDownload.deleteSurahFile(recitation.id, surah, recitation.fileFormat);
          set((s) => {
            const isCurrent = s.recitationId === recitation.id;
            return {
              downloaded: isCurrent ? s.downloaded.filter((n) => n !== surah) : s.downloaded,
              resumeStates: omit(s.resumeStates, [k]),
              failed: omit(s.failed, [k]),
              progress: s.downloading.includes(k) ? s.progress : omit(s.progress, [k]),
              revision: s.revision + 1,
              bytes: isCurrent ? storageBytes(recitation) : s.bytes,
            };
          });
        },

        downloadAll: (recitation, surahs, options) => {
          if (get().allActive) return; // re-entry guard (rapid double-tap)
          const saved = new Set(
            quranAudioDownload.downloadedSurahs(recitation.id, recitation.fileFormat)
          );
          const s = get();
          const unsaved = surahs
            .filter((n) => !saved.has(n))
            .map((n) => downloadKey(recitation.id, n));
          const keys = unsaved.filter((k) => !s.downloading.includes(k) && !s.queued.includes(k));
          // A surah still pausing from the last batch joins this one once it settles.
          const pausing = unsaved.filter((k) => s.downloading.includes(k));
          const batch = [...keys, ...pausing];
          if (batch.length === 0) return;
          log.i("Download", `download-all ${batch.length} surahs for ${recitation.id}`);
          for (const k of pausing) rejoining.add(k);
          batchOptions = options;
          set({
            batch,
            allActive: true,
            batchRecitationId: recitation.id,
            allDone: 0,
            allTotal: batch.length,
          });
          if (keys.length > 0) enqueue(recitation, keys, options);
        },

        // Keeps the running surah's resume point.
        pauseAll: () => stopBatch(false),

        // Discards the running surah's partial file.
        cancelAll: () => stopBatch(true),

        deleteAll: (recitation) => {
          const prefix = keyPrefix(recitation.id);
          dequeue(get().queued.filter((k) => k.startsWith(prefix)));
          // Abort in-flight downloads for this reciter so they don't resurrect.
          for (const k of get().downloading) if (k.startsWith(prefix)) pauseKey(k, true);
          quranAudioDownload.deleteAllSurahs(recitation.id, recitation.fileFormat);
          // Paused surahs keep a partial file beside the saved ones, also one whose
          // resume was waiting on the manifest.
          for (const k of Object.keys(get().resumeStates)) {
            if (k.startsWith(prefix)) {
              quranAudioDownload.deleteSurahFile(
                recitation.id,
                splitKey(k).surah,
                recitation.fileFormat
              );
            }
          }
          set((s) => {
            const mine = (record: Record<string, unknown>) =>
              Object.keys(record).filter((k) => k.startsWith(prefix));
            const isCurrent = s.recitationId === recitation.id;
            return {
              downloaded: isCurrent ? [] : s.downloaded,
              bytes: isCurrent ? 0 : s.bytes,
              resumeStates: omit(s.resumeStates, mine(s.resumeStates)),
              failed: omit(s.failed, mine(s.failed)),
              progress: omit(
                s.progress,
                mine(s.progress).filter((k) => !s.downloading.includes(k))
              ),
              revision: s.revision + 1,
            };
          });
        },
      };
    },
    {
      name: "quran-download-storage",
      storage: createJSONStorage(() => Storage),
      // Only the resume states persist; downloaded/bytes are re-read from disk.
      partialize: (s) => ({ resumeStates: s.resumeStates }),
    }
  )
);
