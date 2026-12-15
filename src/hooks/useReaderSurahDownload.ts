import { useEffect, useSyncExternalStore } from "react";

import { ReaderSurahDownload } from "@/enums/quranReader";
import { useIsOffline } from "@/hooks/useIsOffline";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { QuranContentDB } from "@/services/quran-content-db";
import { QuranManifestService } from "@/services/quran-manifest";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("ReaderSurahDownload");

// Downloads live here, not in the sheet, so they outlast its closing.
const running = new Set<string>();
const failed = new Set<string>();
// Whether each reciter's surah is saved, as last checked.
const saved = new Map<string, boolean>();
// Each check or download takes the key's next ticket; only the newest writes.
const tickets = new Map<string, number>();
const listeners = new Set<() => void>();

const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const keyOf = (recitationId: string, surah: number) => `${recitationId}#${surah}`;

const ticketFor = (key: string) => {
  const ticket = (tickets.get(key) ?? 0) + 1;
  tickets.set(key, ticket);
  return ticket;
};
const isNewest = (key: string, ticket: number) => tickets.get(key) === ticket;

const surahOf = async (recitationId: string, surah: number) => {
  const [recitation, meta] = await Promise.all([
    quranReciterRegistry.getRecitationById(recitationId),
    QuranContentDB.getSurah(surah),
  ]);
  return recitation && meta ? { recitation, ayahCount: meta.ayahCount } : null;
};

const check = async (recitationId: string, surah: number) => {
  const target = await surahOf(recitationId, surah);
  if (!target) return false;
  const { recitation, ayahCount } = target;
  return quranAudioDownload.hasSurah(recitation.id, surah, ayahCount, recitation.fileFormat);
};

// The download service keeps its errors, so the files decide the outcome.
const run = async (recitationId: string, surah: number) => {
  const key = keyOf(recitationId, surah);
  const ticket = ticketFor(key);
  running.add(key);
  failed.delete(key);
  changed();
  let ok = false;
  try {
    const [target, manifest] = await Promise.all([
      surahOf(recitationId, surah),
      QuranManifestService.fetchManifest(),
    ]);
    if (target && manifest) {
      const { recitation, ayahCount } = target;
      await quranAudioDownload.downloadSurah(recitation, surah, ayahCount, manifest.baseUrl);
      ok = await check(recitationId, surah);
    }
  } catch {
    ok = false;
  }
  running.delete(key);
  if (isNewest(key, ticket)) saved.set(key, ok);
  if (!ok) {
    failed.add(key);
    log.w("Download", "A surah download ended without its files");
  }
  changed();
};

// Offline wins over a failure: a retry cannot work until the phone is back.
const stateOf = (key: string, offline: boolean): ReaderSurahDownload =>
  saved.get(key)
    ? ReaderSurahDownload.DONE
    : running.has(key)
      ? ReaderSurahDownload.DOWNLOADING
      : offline
        ? ReaderSurahDownload.OFFLINE
        : failed.has(key)
          ? ReaderSurahDownload.FAILED
          : ReaderSurahDownload.NONE;

/** The reader's surah download: its state for a row, and a way to start it. */
export const useReaderSurahDownload = (surah: number | null) => {
  const recitationId = useQuranAudioStore((s) => s.readerRecitationId);
  const offline = useIsOffline();
  const key = surah != null && recitationId ? keyOf(recitationId, surah) : null;
  // A primitive snapshot, so a change to the module's sets renders again.
  const known = useSyncExternalStore(subscribe, () => (key == null ? null : stateOf(key, offline)));

  useEffect(() => {
    if (surah == null || !recitationId) return;
    const at = keyOf(recitationId, surah);
    // A download under way reports its own result.
    if (running.has(at)) return;
    let alive = true;
    const ticket = ticketFor(at);
    void check(recitationId, surah).then((has) => {
      if (!alive || running.has(at) || !isNewest(at, ticket)) return;
      saved.set(at, has);
      changed();
    });
    return () => {
      alive = false;
    };
  }, [recitationId, surah]);

  const download = () => {
    if (surah == null || !recitationId || running.has(keyOf(recitationId, surah))) return;
    void run(recitationId, surah);
  };

  return { state: known, download };
};
