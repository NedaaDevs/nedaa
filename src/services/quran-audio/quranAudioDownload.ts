import { File, Directory, Paths, DownloadTask } from "expo-file-system";
import type { DownloadPauseState, DownloadTaskOptions } from "expo-file-system";
import { unzip } from "react-native-zip-archive";
import type { QuranRecitation } from "@/types/quran-audio";
import { remoteSurahUrl } from "@/services/quran-audio/quranAudioUrl";
import { AppLogger } from "@/utils/appLogger";
import { downloadFraction, type NativeDownloadProgress } from "@/utils/downloadProgress";
import { getUserAgent } from "@/utils/userAgent";

const log = AppLogger.create("quran-download");
const ROOT = "quran-audio";

const recitationDir = (recitationId: string): Directory =>
  new Directory(Paths.document, ROOT, recitationId);

// Local filenames mirror the remote ones, so the extension must track the
// recitation's fileFormat (not every recitation is mp3).
const ayahFile = (recitationId: string, surah: number, ayah: number, fileFormat: string): File =>
  new File(recitationDir(recitationId), `${surah}_${ayah}.${fileFormat}`);

const getLocalPath = async (
  recitationId: string,
  surah: number,
  ayah: number,
  fileFormat: string
): Promise<string | null> => {
  const file = ayahFile(recitationId, surah, ayah, fileFormat);
  return file.exists ? file.uri : null;
};

// Memoizes hasSurah's per-ayah stat loop, keyed by (recitation, surah, format).
// Invalidated wherever ayah files for a surah are added or removed — see
// downloadSurah and deleteAyahSurah.
const hasSurahCache = new Map<string, boolean>();
const hasSurahCacheKey = (recitationId: string, surah: number, fileFormat: string): string =>
  `${recitationId}:${surah}:${fileFormat}`;

const hasSurah = async (
  recitationId: string,
  surah: number,
  ayahCount: number,
  fileFormat: string
): Promise<boolean> => {
  const key = hasSurahCacheKey(recitationId, surah, fileFormat);
  const cached = hasSurahCache.get(key);
  if (cached !== undefined) return cached;
  let result = true;
  for (let ayah = 1; ayah <= ayahCount; ayah++) {
    if (!ayahFile(recitationId, surah, ayah, fileFormat).exists) {
      result = false;
      break;
    }
  }
  hasSurahCache.set(key, result);
  return result;
};

// The per-surah bundle URL: `${baseUrl}/${basePath}bundles/<surah>.zip`.
const surahBundleUrl = (baseUrl: string, recitation: QuranRecitation, surah: number): string =>
  `${baseUrl.replace(/\/+$/, "")}/${recitation.basePath.replace(/^\/+|\/+$/g, "")}/bundles/${surah}.zip`;

// Download one surah's ZIP bundle and extract it into the per-ayah files the
// player reads (<surah>_<ayah>.mp3). Idempotent: a fully-present surah is skipped.
const downloadSurah = async (
  recitation: QuranRecitation,
  surah: number,
  ayahCount: number,
  baseUrl: string
): Promise<void> => {
  if (await hasSurah(recitation.id, surah, ayahCount, recitation.fileFormat)) return;
  const dir = recitationDir(recitation.id);
  if (!dir.exists) dir.create({ intermediates: true });
  const zipFile = new File(dir, `${surah}.zip`);
  try {
    await File.downloadFileAsync(surahBundleUrl(baseUrl, recitation, surah), zipFile, {
      headers: { "User-Agent": getUserAgent() },
    });
    log.i(
      "Download",
      `surah ${surah} zip=${zipFile.exists ? zipFile.size : "MISSING"}b → unzip to ${dir.uri}`
    );
    await unzip(zipFile.uri, dir.uri); // extracts <surah>_<ayah>.mp3 into dir
    hasSurahCache.delete(hasSurahCacheKey(recitation.id, surah, recitation.fileFormat));
    const ok = await hasSurah(recitation.id, surah, ayahCount, recitation.fileFormat);
    log.i("Download", `surah ${surah} unzipped, hasSurah=${ok}`);
  } catch (error) {
    log.w("Download", `surah ${surah} bundle failed: ${(error as Error)?.message}`);
    return;
  } finally {
    if (zipFile.exists) zipFile.delete();
  }
  log.i("Download", `surah ${surah} cached for ${recitation.id}`);
};

// Surahs with saved per-ayah files (parses `<surah>_<ayah>.<ext>`), with their
// total bytes — the reader's offline inventory.
const downloadedAyahSurahs = (
  recitationId: string,
  fileFormat: string
): { surah: number; bytes: number }[] => {
  const dir = recitationDir(recitationId);
  if (!dir.exists) return [];
  const re = new RegExp(`^(\\d+)_\\d+\\.${fileFormat}$`);
  const bySurah = new Map<number, number>();
  for (const entry of dir.list()) {
    const m = (entry.uri.split("/").pop() ?? "").match(re);
    if (m) {
      const surah = Number(m[1]);
      bySurah.set(surah, (bySurah.get(surah) ?? 0) + ((entry as File).size ?? 0));
    }
  }
  return [...bySurah.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([surah, bytes]) => ({ surah, bytes }));
};

// Delete a surah's per-ayah files (reader offline copy).
const deleteAyahSurah = (recitationId: string, surah: number, fileFormat: string): void => {
  const dir = recitationDir(recitationId);
  if (!dir.exists) return;
  const re = new RegExp(`^${surah}_\\d+\\.${fileFormat}$`);
  for (const entry of dir.list()) {
    if (re.test(entry.uri.split("/").pop() ?? "")) (entry as File).delete();
  }
  hasSurahCache.delete(hasSurahCacheKey(recitationId, surah, fileFormat));
  log.i("Download", `surah ${surah} ayah files deleted for ${recitationId}`);
};

// ── Gapless (Listen) offline files ────────────────────────────────────────────
// One MP3 per surah at `<surah>.<fileFormat>`, distinct from the reader's
// per-ayah `<surah>_<ayah>` files, so both can share a recitation directory.

const surahFile = (recitationId: string, surah: number, fileFormat: string): File =>
  new File(recitationDir(recitationId), `${surah}.${fileFormat}`);

// In-progress downloads write here and are promoted to `surahFile` only on
// completion, so a paused/partial transfer is never mistaken for a saved surah
// by `downloadedSurahs` (which matches the bare `<n>.<ext>` name).
const partFile = (recitationId: string, surah: number, fileFormat: string): File =>
  new File(recitationDir(recitationId), `${surah}.${fileFormat}.part`);

// Local uri if this surah is saved, else null (sync — .exists is a getter).
const getSurahFilePath = (
  recitationId: string,
  surah: number,
  fileFormat: string
): string | null => {
  const file = surahFile(recitationId, surah, fileFormat);
  return file.exists ? file.uri : null;
};

// In-flight tasks, keyed `${recitationId}:${surah}`, so a running download can be
// paused (which resolves its downloadAsync to null and yields a resumable state).
const activeTasks = new Map<string, DownloadTask>();
const taskKey = (recitationId: string, surah: number): string => `${recitationId}:${surah}`;

// The point a later call can resume from. iOS can end a transfer with no
// resume data; the point the task was restored from then stands.
const resumePointAfter = (
  task: DownloadTask | null,
  earlier: DownloadPauseState | null
): DownloadPauseState | null => {
  let state: DownloadPauseState | null = null;
  try {
    state = task?.savable() ?? null;
  } catch {
    state = null;
  }
  return state?.resumeData ? state : earlier;
};

// Download one gapless surah file, resumable like the mushaf image download.
// `resume` is a previously-captured pause state; on interruption the returned
// `resume` lets a later call continue from the byte offset instead of restarting.
// `failed` tells an error apart from a pause; both can leave a resume point.
// `onTransferEnd` runs once the transfer has ended, before the file is moved
// into place: from then on there is no task left to pause.
// `allowsCellularAccess` false keeps the iOS system transfer, new or resumed,
// off mobile data while the app is away; it waits for Wi-Fi instead.
type SurahDownloadOptions = {
  allowsCellularAccess: boolean;
  resume?: DownloadPauseState | null;
  onProgress?: (fraction: number) => void;
  onTransferEnd?: () => void;
};
type SurahDownloadResult = { done: boolean; resume: DownloadPauseState | null; failed?: boolean };
const downloadSurahFile = async (
  recitation: QuranRecitation,
  surah: number,
  baseUrl: string,
  { allowsCellularAccess, resume, onProgress, onTransferEnd }: SurahDownloadOptions
): Promise<SurahDownloadResult> => {
  const file = surahFile(recitation.id, surah, recitation.fileFormat);
  if (file.exists) return { done: true, resume: null };
  const dir = recitationDir(recitation.id);
  const part = partFile(recitation.id, surah, recitation.fileFormat);
  const url = remoteSurahUrl(baseUrl, recitation, surah);
  const key = taskKey(recitation.id, surah);
  const options: DownloadTaskOptions = {
    headers: { "User-Agent": getUserAgent() },
    allowsCellularAccess,
    onProgress: ({ bytesWritten, totalBytes }: NativeDownloadProgress) =>
      onProgress?.(downloadFraction(bytesWritten, totalBytes) ?? 0),
  };
  let task: DownloadTask | null = null;
  // The resume point the current task was restored from, if any.
  let resumedFrom = resume ?? null;
  try {
    if (!dir.exists) dir.create({ intermediates: true });
    let result: File | null;
    if (resume) {
      try {
        task = DownloadTask.fromSavable(resume, options);
        activeTasks.set(key, task);
        result = await task.resumeAsync();
      } catch {
        // Stale resume state — discard the partial and restart fresh.
        if (part.exists) part.delete();
        resumedFrom = null;
        task = new DownloadTask(url, part, options);
        activeTasks.set(key, task);
        result = await task.downloadAsync();
      }
    } else {
      // A leftover partial with no resume state can't be continued — start clean.
      if (part.exists) part.delete();
      task = new DownloadTask(url, part, options);
      activeTasks.set(key, task);
      result = await task.downloadAsync();
    }
    activeTasks.delete(key);
    onTransferEnd?.();
    if (result) {
      resumedFrom = null;
      // Promote the completed partial to its final, countable name.
      if (file.exists) file.delete();
      await part.move(file);
      log.i("Download", `surah ${surah} saved for ${recitation.id}`);
      return { done: true, resume: null };
    }
    // Paused via pauseAsync — keep the partial file and hand back a resume state.
    log.i("Download", `surah ${surah} paused for ${recitation.id}`);
    return { done: false, resume: resumePointAfter(task, resumedFrom) };
  } catch (error) {
    activeTasks.delete(key);
    log.w("Download", `surah ${surah} download failed: ${(error as Error)?.message}`);
    return { done: false, resume: resumePointAfter(task, resumedFrom), failed: true };
  }
};

// Pause an in-flight download (its downloadAsync resolves to null → resume state).
// Returns whether a live task existed to pause — false means nothing was in
// flight yet (e.g. the manifest fetch hasn't resolved), so the caller must
// prevent the download another way.
const pauseSurahDownload = (recitationId: string, surah: number): boolean => {
  const task = activeTasks.get(taskKey(recitationId, surah));
  if (!task) return false;
  void task.pauseAsync();
  return true;
};

// Remove a surah's saved file AND any in-progress partial.
const deleteSurahFile = (recitationId: string, surah: number, fileFormat: string): void => {
  const file = surahFile(recitationId, surah, fileFormat);
  if (file.exists) file.delete();
  const part = partFile(recitationId, surah, fileFormat);
  if (part.exists) part.delete();
  log.i("Download", `surah ${surah} deleted for ${recitationId}`);
};

// Surah numbers saved for a reciter (parses `<n>.<ext>` filenames).
const downloadedSurahs = (recitationId: string, fileFormat: string): number[] => {
  const dir = recitationDir(recitationId);
  if (!dir.exists) return [];
  const re = new RegExp(`^(\\d+)\\.${fileFormat}$`);
  const out: number[] = [];
  for (const entry of dir.list()) {
    const m = (entry.uri.split("/").pop() ?? "").match(re);
    if (m) out.push(Number(m[1]));
  }
  return out;
};

// Each saved surah with its size on disk, in surah order, from one listing.
const savedSurahs = (
  recitationId: string,
  fileFormat: string
): { surah: number; bytes: number }[] => {
  const dir = recitationDir(recitationId);
  if (!dir.exists) return [];
  const re = new RegExp(`^(\\d+)\\.${fileFormat}$`);
  const out: { surah: number; bytes: number }[] = [];
  for (const entry of dir.list()) {
    const m = (entry.uri.split("/").pop() ?? "").match(re);
    if (m) out.push({ surah: Number(m[1]), bytes: (entry as File).size ?? 0 });
  }
  return out.sort((a, b) => a.surah - b.surah);
};

// Total bytes used by a reciter's saved surahs.
const surahStorageBytes = (recitationId: string, fileFormat: string): number =>
  savedSurahs(recitationId, fileFormat).reduce((sum, file) => sum + file.bytes, 0);

const deleteAllSurahs = (recitationId: string, fileFormat: string): void => {
  for (const n of downloadedSurahs(recitationId, fileFormat)) {
    deleteSurahFile(recitationId, n, fileFormat);
  }
};

export const quranAudioDownload = {
  getLocalPath,
  hasSurah,
  downloadSurah,
  downloadedAyahSurahs,
  deleteAyahSurah,
  getSurahFilePath,
  downloadSurahFile,
  pauseSurahDownload,
  deleteSurahFile,
  downloadedSurahs,
  savedSurahs,
  surahStorageBytes,
  deleteAllSurahs,
};
