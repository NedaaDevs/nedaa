import { parseTajweedEntries, type TajweedEntry } from "@/constants/tajweedFamilies";
import { DownloadStatus } from "@/enums/quran";
import {
  EngineInstallStep,
  EngineUpdate,
  isSafeDataVersion,
  planEngineInstall,
  type EngineMarker,
} from "@/services/quran-engine/engineDataPlan";
import { expoEngineIo } from "@/services/quran-engine/engineIo";
import { getEngineSource, type EngineSource } from "@/services/quran-engine/engineManifest";
import type { QuranEngineZip } from "@/types/quran";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-engine");

export type EngineInstallState = {
  status: DownloadStatus;
  progress: number;
  dataVersion: string | null;
  // The reader paused or deleted the data; nothing starts it but their tap.
  held: boolean;
  // The reader's tap started the download in hand.
  byReader: boolean;
  // A newer version for the installed data, fetched behind its pages.
  update: EngineUpdate;
};

export type EngineDownload = {
  // Resolves null when finished, or the state to resume from when paused.
  done: Promise<string | null>;
  pause: () => void;
};

// The file system and network the service runs on; URIs are file:// strings.
export type EngineIo = {
  documentDir: string;
  cacheDir: string;
  exists: (uri: string) => boolean;
  size: (uri: string) => number;
  digest: (uri: string) => Promise<string>;
  readText: (uri: string) => string | null;
  writeText: (uri: string, text: string) => void;
  // Deletes a file or a folder; nothing when absent.
  remove: (uri: string) => void;
  // The names of the folders directly in a folder; none when it is absent.
  listFolders: (uri: string) => string[];
  download: (a: {
    url: string;
    dest: string;
    resumeState: string | null;
    onProgress: (fraction: number) => void;
  }) => EngineDownload;
  unzip: (zip: string, dir: string) => Promise<void>;
};

// Files beside the data, in the documents folder.
const STATE_FILES = {
  MARKER: "quran-engine-installed.json",
  RESUME: "quran-engine-pages-resume.json",
  HELD: "quran-engine-held.json",
} as const;

// Files inside an installed data folder.
const pad = (page: number) => String(page).padStart(3, "0");
const DATA_FILES = {
  page: (page: number) => `${pad(page)}.qvp`,
  words: (page: number) => `${pad(page)}.words.json`,
  // The letter layer and its tajweed entries; data without tajweed has neither.
  letters: (page: number) => `${pad(page)}.qvl`,
  tajweed: (page: number) => `${pad(page)}.tajweed.json`,
  ATLAS_JSON: "atlas.json",
  ORNAMENTS: "ornaments.qvo",
} as const;

// The pages whose parsed tajweed entries stay in memory: a spread and its
// neighbours either side.
const PARSED_PAGES_KEPT = 6;

// A paused download, tied to the data version it fetches.
type ResumeFile = { dataVersion: string; byReader: boolean; task: string };

const IDLE_STATE: EngineInstallState = {
  status: DownloadStatus.IDLE,
  progress: 0,
  dataVersion: null,
  held: false,
  byReader: false,
  update: EngineUpdate.NONE,
};

const parseJson = (text: string | null): unknown => {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

export const createEngineData = (
  io: EngineIo,
  getSource: () => Promise<EngineSource | null> = getEngineSource
) => {
  // Holds engine data versions only: after an install, any folder here that
  // reads as a version and is not in use is removed.
  const root = `${io.documentDir}/quran/engine`;
  const dirOf = (dataVersion: string) => `${root}/${dataVersion}`;
  const markerUri = `${io.documentDir}/${STATE_FILES.MARKER}`;
  const resumeUri = `${io.documentDir}/${STATE_FILES.RESUME}`;
  const heldUri = `${io.documentDir}/${STATE_FILES.HELD}`;
  const zipUri = (dataVersion: string) => `${io.cacheDir}/engine-pages-${dataVersion}.zip`;

  let state: EngineInstallState = IDLE_STATE;
  const listeners = new Set<() => void>();
  let active: EngineDownload | null = null;
  let running: Promise<void> | null = null;
  // Set by a suspend; cleared by the next start the app or reader may make.
  let suspended = false;
  // The reader's tap started or joined the run in progress.
  let tapped = false;
  // An update that failed is not offered again until the app starts anew.
  let failedUpdate: string | null = null;

  const set = (next: Partial<EngineInstallState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  // Null unless the marker names a safe version and lists files.
  const readMarker = (): EngineMarker | null => {
    const raw = parseJson(io.readText(markerUri)) as Partial<EngineMarker> | null;
    if (!raw || !isSafeDataVersion(raw.dataVersion) || !Array.isArray(raw.files)) return null;
    return raw as EngineMarker;
  };

  const readResume = (): ResumeFile | null => {
    const raw = parseJson(io.readText(resumeUri)) as Partial<ResumeFile> | null;
    if (!raw || !isSafeDataVersion(raw.dataVersion) || typeof raw.task !== "string") return null;
    return { dataVersion: raw.dataVersion, byReader: raw.byReader === true, task: raw.task };
  };

  // Every file the marker lists is on disk at its size. Digests are checked
  // once, at install; a size check is cheap enough for every open.
  const filesPresent = (marker: EngineMarker) =>
    marker.files.every((f) => io.size(`${dirOf(marker.dataVersion)}/${f.name}`) === f.bytes);

  // Whether the source publishes a version other than the installed one; the
  // installed pages stay in use whatever it answers.
  const checkUpdate = async (installed: string): Promise<void> => {
    const source = await getSource().catch(() => null);
    if (running || state.dataVersion !== installed) return;
    const published = source?.data.dataVersion;
    const waiting =
      published !== undefined && published !== installed && published !== failedUpdate;
    set({ update: waiting ? EngineUpdate.WAITING : EngineUpdate.NONE });
  };

  const status = async (): Promise<EngineInstallState> => {
    const held = io.exists(heldUri);
    if (running) {
      set({ held });
      return state;
    }
    const marker = readMarker();
    const resume = readResume();
    if (marker && filesPresent(marker)) {
      set({ status: DownloadStatus.COMPLETE, progress: 1, dataVersion: marker.dataVersion, held });
      await checkUpdate(marker.dataVersion);
    } else if (resume) {
      set({
        status: DownloadStatus.PAUSED,
        dataVersion: null,
        held,
        byReader: resume.byReader,
        update: EngineUpdate.NONE,
      });
    } else if (state.status !== DownloadStatus.ERROR) {
      set({ ...IDLE_STATE, held });
    }
    return state;
  };

  const verifyFiles = async (zip: QuranEngineZip, dir: string): Promise<boolean> => {
    for (const f of zip.files) {
      const uri = `${dir}/${f.name}`;
      if (io.size(uri) !== f.bytes) return false;
      if ((await io.digest(uri)) !== f.sha256) return false;
    }
    return true;
  };

  // Each removal on its own, so one that throws leaves the rest to run.
  const tidy = (what: string, removal: () => void): void => {
    try {
      removal();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.w("Install", `Engine leftover ${what} not removed: ${message}`);
    }
  };

  // A file system that ignores case holds both spellings in one folder.
  const sameVersion = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

  // Two spellings are two folders only when the listing shows both. With no
  // listing, a case variant may be the installed folder, so it stays.
  const mayShareFolder = (version: string, installed: string): boolean => {
    if (version === installed) return true;
    if (!sameVersion(version, installed)) return false;
    try {
      const names = io.listFolders(root);
      return !(names.includes(version) && names.includes(installed));
    } catch {
      return true;
    }
  };

  // The zip, and every version folder but the one in use: the one it
  // replaces, and any a killed install left half written. A listed name is
  // built into a path only when it reads as a data version.
  const removeLeftovers = (zipPath: string, inUse: string, replaced?: string): void => {
    tidy("zip", () => io.remove(zipPath));
    if (replaced && !sameVersion(replaced, inUse)) tidy(replaced, () => io.remove(dirOf(replaced)));
    tidy("version list", () => {
      const names = io.listFolders(root);
      // Listed under its own name, the folder in use is apart from its variants.
      const listed = names.includes(inUse);
      for (const name of names) {
        if (name === inUse || (!listed && sameVersion(name, inUse))) continue;
        if (!isSafeDataVersion(name)) continue;
        tidy(name, () => io.remove(dirOf(name)));
      }
    });
  };

  const zipVerified = async (uri: string, zip: QuranEngineZip): Promise<boolean> =>
    io.exists(uri) && io.size(uri) === zip.bytes && (await io.digest(uri)) === zip.sha256;

  const install = async (): Promise<void> => {
    // Read inside the try, so a failed lookup or check ends as ERROR.
    let marker: EngineMarker | null = null;
    let wanted: string | null = null;
    let committed = false;
    // Whole installed data stays in use until a newer version replaces it.
    let installed: string | null = null;
    try {
      marker = readMarker();
      installed = marker && filesPresent(marker) ? marker.dataVersion : null;
      const source = await getSource();
      if (!source) {
        log.w("Install", "No engine data published");
        await status();
        return;
      }
      const zip = source.data.pages;
      const version = source.data.dataVersion;
      const zipPath = zipUri(version);

      // A pause on an older version cannot resume into this one.
      let resume = readResume();
      if (resume && resume.dataVersion !== version) {
        io.remove(resumeUri);
        io.remove(zipUri(resume.dataVersion));
        resume = null;
      }
      if (resume?.byReader) tapped = true;

      const steps = planEngineInstall({
        marker,
        wanted: version,
        zipOnDisk: !resume && (await zipVerified(zipPath, zip)),
        filesVerified: installed !== null,
      });
      if (steps[0] === EngineInstallStep.NONE) {
        set({
          status: DownloadStatus.COMPLETE,
          progress: 1,
          dataVersion: marker?.dataVersion,
          update: EngineUpdate.NONE,
        });
        return;
      }

      wanted = version;
      const dir = dirOf(version);
      // An update leaves the reader on the installed pages until it is done.
      const waitAgain = () =>
        set(
          installed
            ? { update: EngineUpdate.WAITING }
            : { status: resume ? DownloadStatus.PAUSED : DownloadStatus.IDLE }
        );
      set(
        installed
          ? {
              status: DownloadStatus.COMPLETE,
              progress: 1,
              dataVersion: installed,
              update: EngineUpdate.RUNNING,
            }
          : { status: DownloadStatus.DOWNLOADING, progress: 0, byReader: tapped }
      );
      for (const step of steps) {
        if (step === EngineInstallStep.DOWNLOAD) {
          // A suspend that came while looking up the source still counts.
          if (suspended) {
            waitAgain();
            return;
          }
          active = io.download({
            url: source.zipUrl(zip),
            dest: zipPath,
            resumeState: resume?.task ?? null,
            onProgress: (fraction) => {
              if (!installed) set({ progress: fraction });
            },
          });
          const pausedAt = await active.done;
          active = null;
          if (pausedAt !== null) {
            const next: ResumeFile = { dataVersion: version, byReader: tapped, task: pausedAt };
            io.writeText(resumeUri, JSON.stringify(next));
            if (installed) set({ update: EngineUpdate.WAITING });
            else set({ status: DownloadStatus.PAUSED });
            return;
          }
          io.remove(resumeUri);
          if (!(await zipVerified(zipPath, zip))) {
            io.remove(zipPath);
            throw new Error("Downloaded zip failed its checksum");
          }
        } else if (step === EngineInstallStep.UNZIP) {
          await io.unzip(zipPath, dir);
        } else if (step === EngineInstallStep.VERIFY) {
          if (!(await verifyFiles(zip, dir))) {
            // A bad file means a bad zip: start again from the network.
            io.remove(zipPath);
            throw new Error("Installed file failed its checksum");
          }
        } else if (step === EngineInstallStep.MARK) {
          const next: EngineMarker = {
            dataVersion: version,
            installedAt: Date.now(),
            files: zip.files,
          };
          io.writeText(markerUri, JSON.stringify(next));
          committed = true;
        }
      }
      set({
        status: DownloadStatus.COMPLETE,
        progress: 1,
        dataVersion: version,
        byReader: false,
        update: EngineUpdate.NONE,
      });
      log.i("Install", `Engine pages ${version} installed`);
      // Leftovers only: the new data is in place whatever happens here.
      removeLeftovers(zipPath, version, marker?.dataVersion);
    } catch (error) {
      active = null;
      const message = error instanceof Error ? error : undefined;
      if (committed) {
        log.w("Install", `Engine leftovers not removed: ${message?.message ?? ""}`);
        return;
      }
      // A half-written folder of a version not yet installed goes.
      if (wanted && !(marker && mayShareFolder(wanted, marker.dataVersion))) {
        io.remove(dirOf(wanted));
      }
      log.e("Install", "Engine pages failed", message);
      if (installed) {
        // The installed pages stay; this version waits for the next launch.
        failedUpdate = wanted;
        set({
          status: DownloadStatus.COMPLETE,
          progress: 1,
          dataVersion: installed,
          update: EngineUpdate.NONE,
        });
      } else {
        set({ status: DownloadStatus.ERROR, progress: 0 });
      }
    }
  };

  // The app's own start does nothing while the reader holds the data; the
  // reader's tap lifts the hold.
  const start = ({ byReader = false }: { byReader?: boolean } = {}): Promise<void> => {
    if (byReader) {
      io.remove(heldUri);
      set({ held: false });
    } else if (io.exists(heldUri)) {
      return Promise.resolve();
    }
    suspended = false;
    if (byReader && !tapped) {
      tapped = true;
      if (running) set({ byReader: true });
    }
    if (running) return running;
    running = install().finally(() => {
      running = null;
      tapped = false;
    });
    return running;
  };

  // Pauses without a hold: the app resumes it when it may.
  const suspend = () => {
    suspended = true;
    active?.pause();
  };

  // The reader's pause: held until their tap.
  const pause = () => {
    io.writeText(heldUri, "{}");
    set({ held: true });
    suspend();
  };

  const remove = async () => {
    suspend();
    if (running) await running.catch(() => undefined);
    const resume = readResume();
    const version = state.dataVersion ?? readMarker()?.dataVersion;
    io.remove(root);
    io.remove(markerUri);
    io.remove(resumeUri);
    for (const v of [version, resume?.dataVersion]) if (v) io.remove(zipUri(v));
    io.writeText(heldUri, "{}");
    state = { ...IDLE_STATE, held: true };
    listeners.forEach((l) => l());
  };

  // Data with tajweed lists a letter layer and entries beside every page.
  const carriesTajweed = (marker: EngineMarker): boolean => {
    const names = new Set(marker.files.map((f) => f.name));
    const pages = [...names].filter((n) => n.endsWith(".qvp")).map((n) => Number(n.slice(0, -4)));
    return (
      pages.length > 0 &&
      pages.every((p) => names.has(DATA_FILES.letters(p)) && names.has(DATA_FILES.tajweed(p)))
    );
  };
  // Read once per installed version: the marker does not change under it.
  let tajweedOf: { dataVersion: string; has: boolean } | null = null;
  const hasTajweed = (): boolean => {
    const version = state.dataVersion;
    if (!version) return false;
    if (tajweedOf?.dataVersion === version) return tajweedOf.has;
    // A marker that could not be read is read again on the next call.
    const marker = readMarker();
    if (marker?.dataVersion !== version) return false;
    tajweedOf = { dataVersion: version, has: carriesTajweed(marker) };
    return tajweedOf.has;
  };

  const fileUri = (name: string) =>
    state.dataVersion ? `${dirOf(state.dataVersion)}/${name}` : "";

  // A page's letter layer and entries are read from the installed version's
  // folder, so files of another data version never pair with its pages; the
  // engine checks only that a layer belongs to the page. Each is read once
  // per version; the entries of the last few pages stay parsed.
  let pageReads = {
    dataVersion: state.dataVersion,
    letters: new Map<number, string | undefined>(),
    entries: new Map<number, TajweedEntry[]>(),
  };
  const readsOfVersion = () => {
    if (pageReads.dataVersion !== state.dataVersion) {
      pageReads = { dataVersion: state.dataVersion, letters: new Map(), entries: new Map() };
    }
    return pageReads;
  };

  const lettersUri = (page: number): string | undefined => {
    const { letters } = readsOfVersion();
    if (!letters.has(page)) {
      const uri = fileUri(DATA_FILES.letters(page));
      letters.set(page, uri && io.exists(uri) ? uri : undefined);
    }
    return letters.get(page);
  };

  const tajweedEntries = (page: number): TajweedEntry[] => {
    const { entries } = readsOfVersion();
    const kept = entries.get(page);
    if (kept) return kept;
    const uri = fileUri(DATA_FILES.tajweed(page));
    const read = (uri && parseTajweedEntries(parseJson(io.readText(uri)))) || [];
    if (entries.size >= PARSED_PAGES_KEPT) {
      const oldest = entries.keys().next();
      if (!oldest.done) entries.delete(oldest.value);
    }
    entries.set(page, read);
    return read;
  };

  return {
    status,
    start,
    suspend,
    pause,
    remove,
    snapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pageUri: (page: number) => fileUri(DATA_FILES.page(page)),
    wordsUri: (page: number) => fileUri(DATA_FILES.words(page)),
    lettersUri,
    hasTajweed,
    tajweedEntries,
    atlasJsonUri: () => fileUri(DATA_FILES.ATLAS_JSON),
    ornamentsUri: () => fileUri(DATA_FILES.ORNAMENTS),
  };
};

export type EngineDataService = ReturnType<typeof createEngineData>;

export const EngineData = createEngineData(expoEngineIo);
