import { parseTajweedEntries, type TajweedEntry } from "@/constants/tajweedFamilies";
import { ENGINE_FORMAT } from "@/constants/QuranEngine";
import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import {
  EngineInstallStep,
  EngineUpdate,
  isInstalledRelease,
  isSafeDataVersion,
  holdsListedFiles,
  planEngineInstall,
  type EngineMarker,
} from "@/services/quran-engine/engineDataPlan";
import { expoEngineIo } from "@/services/quran-engine/engineIo";
import {
  getEngineSource,
  parseFileList,
  type EngineSource,
} from "@/services/quran-engine/engineManifest";
import { createEngineOrnaments } from "@/services/quran-engine/engineOrnaments";
import { setShownMushaf } from "@/services/quran-engine/shownMushaf";
import { useQuranReaderStore } from "@/stores/quranReader";
import type { QuranAsset, QuranEngineData, QuranEngineFile, QuranEnginePages } from "@/types/quran";
import { LOG_EVENT } from "@/constants/LogEvents";
import { QuranDownloadAsset, QuranDownloadKind, QuranDownloadStep } from "@/enums/quranLogging";
import { parsePageWords, parseSpokenAyahs, type PageWords } from "@/utils/enginePageWords";
import { parseJson } from "@/utils/parseJson";
import { logQuranDownload } from "@/utils/quranLogging";

type InstallInfo = {
  mushaf: EngineMushaf;
  progress: number;
  dataVersion: string | null;
  // What the installed files take on the phone, from their records.
  bytes: number | null;
  // The reader paused or deleted the data; nothing starts it but their tap.
  held: boolean;
  // The reader's tap started the download in hand.
  byReader: boolean;
};

// An update to the installed data exists only beside whole installed data.
type InstallStatus =
  | { status: DownloadStatus.COMPLETE; update: EngineUpdate }
  | {
      status: Exclude<DownloadStatus, DownloadStatus.COMPLETE>;
      update: typeof EngineUpdate.NONE;
    };

export type EngineInstallState = InstallInfo & InstallStatus;

const complete = (update: EngineUpdate = EngineUpdate.NONE): InstallStatus => ({
  status: DownloadStatus.COMPLETE,
  update,
});
const incomplete = (status: Exclude<DownloadStatus, DownloadStatus.COMPLETE>): InstallStatus => ({
  status,
  update: EngineUpdate.NONE,
});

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
  // Moves a file over another; not atomic: the target may go first.
  move: (from: string, to: string) => void;
  // Renames a folder in place, in one step; fails when the name is taken.
  renameFolder: (uri: string, name: string) => void;
  // The names of the folders directly in a folder; none when it is absent.
  listFolders: (uri: string) => string[];
  // The names of the files directly in a folder; none when it is absent.
  listFiles: (uri: string) => string[];
  download: (a: {
    url: string;
    dest: string;
    resumeState: string | null;
    onProgress: (fraction: number | null, bytesWritten: number) => void;
  }) => EngineDownload;
  unzip: (zip: string, dir: string) => Promise<void>;
};

// Where each print is kept and published. The names of the 1441 print are on
// readers' phones already, so they stay as they are.
type MushafPlace = {
  folder: string;
  statePrefix: string;
  zipPrefix: string;
  pagesIn: (data: QuranEngineData) => QuranEnginePages | null;
};
const PLACES: Record<EngineMushaf, MushafPlace> = {
  [EngineMushaf.MADINAH_1441]: {
    folder: "quran/engine",
    statePrefix: "quran-engine-",
    zipPrefix: "engine-pages-",
    pagesIn: (data) => data.pages,
  },
  [EngineMushaf.MADINAH_1405]: {
    folder: "quran/engine-1405",
    statePrefix: "quran-engine-1405-",
    zipPrefix: "engine-1405-pages-",
    pagesIn: (data) => data.pages1405,
  },
};

// Files beside the data, in the documents folder, after the print's prefix.
const STATE_FILES = {
  MARKER: "installed.json",
  // The new marker, whole on disk before it moves over the marker.
  NEXT_MARKER: "installed.next.json",
  RESUME: "pages-resume.json",
  HELD: "held.json",
  // A verified release of the installed version, waiting in its staging
  // folder to replace that version's folder.
  STAGED: "staged.json",
} as const;

// Folders beside the versions, named so they never read as one: a release of
// the installed version while it stages, and the folder it replaces.
const ASIDE = {
  STAGING: "_staging-",
  REPLACED: "_replaced-",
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
} as const;

// The pages whose parsed tajweed entries stay in memory: a spread and its
// neighbours either side.
const PARSED_PAGES_KEPT = 6;

// An update's download that breaks off is tried again this many times in a
// launch; then it waits for the next launch.
const UPDATE_DOWNLOAD_TRIES = 3;

// A paused download, tied to the data version it fetches.
type ResumeFile = { dataVersion: string; sha256?: string; byReader: boolean; task: string };

// Names one published release: a version may be published again.
const releaseOf = (pages: QuranEnginePages) => `${pages.version}@${pages.sha256}`;

const IDLE_STATE: Omit<EngineInstallState, "mushaf"> & InstallStatus = {
  ...incomplete(DownloadStatus.IDLE),
  progress: 0,
  dataVersion: null,
  bytes: null,
  held: false,
  byReader: false,
};

const logEngineFailure = (step: QuranDownloadStep, error?: unknown, version?: string) =>
  logQuranDownload(
    LOG_EVENT.QURAN_DOWNLOAD_FAILED,
    QuranDownloadKind.ENGINE,
    QuranDownloadAsset.ENGINE,
    step,
    { version, error }
  );

type EngineOrnaments = ReturnType<typeof createEngineOrnaments>;

// The pages of one print: their download, their updates and their files.
const createMushafData = (
  mushaf: EngineMushaf,
  io: EngineIo,
  getSource: () => Promise<EngineSource | null>,
  ornaments: EngineOrnaments
) => {
  const { folder, statePrefix, zipPrefix, pagesIn } = PLACES[mushaf];
  // Holds engine data versions only: after an install, any folder here that
  // reads as a version and is not in use is removed.
  const root = `${io.documentDir}/${folder}`;
  const dirOf = (dataVersion: string) => `${root}/${dataVersion}`;
  const markerUri = `${io.documentDir}/${statePrefix}${STATE_FILES.MARKER}`;
  const nextMarkerUri = `${io.documentDir}/${statePrefix}${STATE_FILES.NEXT_MARKER}`;
  const resumeUri = `${io.documentDir}/${statePrefix}${STATE_FILES.RESUME}`;
  const heldUri = `${io.documentDir}/${statePrefix}${STATE_FILES.HELD}`;
  const stagedUri = `${io.documentDir}/${statePrefix}${STATE_FILES.STAGED}`;
  const asideDir = (aside: string, dataVersion: string) => `${root}/${aside}${dataVersion}`;
  const zipUri = (dataVersion: string) => `${io.cacheDir}/${zipPrefix}${dataVersion}.zip`;
  const listUriOf = ({ sha256 }: QuranAsset) => `${io.cacheDir}/engine-files-${sha256}.json`;

  const idle: EngineInstallState = { ...IDLE_STATE, mushaf };
  let state = idle;
  const listeners = new Set<() => void>();
  let active: EngineDownload | null = null;
  const listDownloads = new Set<EngineDownload>();
  let running: Promise<void> | null = null;
  // Set by a suspend; cleared by the next start the app or reader may make.
  let suspended = false;
  // The reader's tap started or joined the run in progress.
  let tapped = false;
  // A release that failed is not offered again until the app starts anew.
  let failedUpdate: string | null = null;
  // Downloads of an update that broke off in this launch.
  let brokenDownloads = { release: "", count: 0 };

  // A new status replaces status and update together; without one both stay.
  const set = (next: Partial<InstallInfo>, to?: InstallStatus) => {
    const kept: InstallStatus =
      state.status === DownloadStatus.COMPLETE ? complete(state.update) : incomplete(state.status);
    const merged = { ...state, ...next, ...(to ?? kept) };
    // The size follows the version, read from the phone, never the network.
    if ("dataVersion" in next) merged.bytes = bytesOf(merged.dataVersion);
    state = merged;
    listeners.forEach((l) => l());
  };

  // Null unless the file names a safe version and lists files.
  const parseRecord = (uri: string): EngineMarker | null => {
    const raw = parseJson(io.readText(uri)) as Partial<EngineMarker> | null;
    if (!raw || !isSafeDataVersion(raw.dataVersion) || !Array.isArray(raw.files)) return null;
    return raw as EngineMarker;
  };
  // A whole record of pages in a format the engine refuses.
  const isOtherFormat = (marker: EngineMarker): boolean => marker.format !== ENGINE_FORMAT.PAGES;
  const parseMarker = (uri: string): EngineMarker | null => {
    const marker = parseRecord(uri);
    return marker && !isOtherFormat(marker) ? marker : null;
  };

  // Every file the marker lists is on disk at its size. Digests are checked
  // once, at install; sizes once a launch per marker, kept once they match.
  let presentFor: string | null = null;
  const filesPresent = (marker: EngineMarker): boolean => {
    const key = `${marker.dataVersion}@${marker.installedAt}`;
    if (presentFor === key) return true;
    const dir = dirOf(marker.dataVersion);
    const present = marker.files.every((f) => io.size(`${dir}/${f.name}`) === f.bytes);
    if (present) presentFor = key;
    return present;
  };

  // A whole new marker wins: it is written only after its files were checked,
  // and the move over the marker may have been cut short.
  const readMarker = (): EngineMarker | null => {
    const next = parseMarker(nextMarkerUri);
    if (next && filesPresent(next)) return next;
    return parseMarker(markerUri);
  };

  const bytesOf = (version: string | null): number | null => {
    const marker = version ? readMarker() : null;
    if (marker?.dataVersion !== version) return null;
    return marker.files.reduce((sum, f) => sum + f.bytes, ornaments.bytes());
  };

  // The marker changes in two moves; a kill between them leaves a whole new
  // marker, the old one, or both, and readMarker takes the right one.
  const writeMarker = (marker: EngineMarker): void => {
    io.writeText(nextMarkerUri, JSON.stringify(marker));
  };
  const finishMarker = (): void => {
    const next = parseMarker(nextMarkerUri);
    if (next && filesPresent(next)) io.move(nextMarkerUri, markerUri);
    else io.remove(nextMarkerUri);
  };

  const readResume = (): ResumeFile | null => {
    const raw = parseJson(io.readText(resumeUri)) as Partial<ResumeFile> | null;
    if (!raw || !isSafeDataVersion(raw.dataVersion) || typeof raw.task !== "string") return null;
    const { dataVersion, sha256, task } = raw;
    return { dataVersion, sha256, byReader: raw.byReader === true, task };
  };

  // A version whose folder the open pages read from installs at the next
  // launch, so nothing unzips into or removes the folder in use.
  const waitsForLaunch = (version: string, installed: string | null): boolean =>
    served !== null && served !== installed && mayShareFolder(version, served);

  // The published release, staged to replace the installed folder.
  const isStaged = (pages: QuranEnginePages): boolean => {
    const staged = parseMarker(stagedUri);
    return staged !== null && isInstalledRelease(staged, pages);
  };

  const matches = async (uri: string, asset: QuranAsset): Promise<boolean> =>
    io.exists(uri) && io.size(uri) === asset.bytes && (await io.digest(uri)) === asset.sha256;

  // Each release's file list by its hash, read once for everyone who asks.
  // Null when paused.
  const listReads = new Map<string, Promise<QuranEngineFile[] | null>>();
  const downloadList = async (
    source: EngineSource,
    { fileList }: QuranEnginePages
  ): Promise<QuranEngineFile[] | null> => {
    const listUri = listUriOf(fileList);
    const download = io.download({
      url: source.assetUrl(fileList),
      dest: listUri,
      resumeState: null,
      onProgress: () => undefined,
    });
    listDownloads.add(download);
    try {
      const paused = (await download.done.finally(() => listDownloads.delete(download))) !== null;
      if (paused) return null;
      const files = (await matches(listUri, fileList)) ? parseFileList(io.readText(listUri)) : null;
      if (!files) throw new Error("File list failed its checksum");
      return files;
    } finally {
      tidy(() => io.remove(listUri));
    }
  };
  const readList = async (
    source: EngineSource,
    pages: QuranEnginePages
  ): Promise<QuranEngineFile[] | null> => {
    const { sha256 } = pages.fileList;
    const read = listReads.get(sha256) ?? downloadList(source, pages);
    listReads.set(sha256, read);
    // A list that was not read whole is asked for again.
    const forget = () => {
      if (listReads.get(sha256) === read) listReads.delete(sha256);
    };
    const files = await read.catch((error: unknown) => {
      forget();
      throw error;
    });
    if (!files) forget();
    return files;
  };

  // Records the published release on installed files that already hold all it
  // lists, so nothing downloads again. A list that cannot be read keeps nothing.
  const adoptRelease = async (
    installed: EngineMarker,
    source: EngineSource,
    pages: QuranEnginePages
  ): Promise<boolean> => {
    if (installed.dataVersion !== pages.version || isStaged(pages)) return false;
    const listed = await readList(source, pages).catch(() => null);
    if (!listed || !holdsListedFiles(installed.files, listed)) return false;
    // The data may have been removed or replaced while the list was on its way.
    if (readMarker()?.installedAt !== installed.installedAt) return false;
    writeMarker({ ...installed, sha256: pages.sha256 });
    finishMarker();
    return true;
  };

  // Whether the source publishes a release other than the installed one; the
  // installed pages stay in use whatever it answers.
  const checkUpdate = async (installed: EngineMarker): Promise<void> => {
    const source = await getSource().catch(() => null);
    if (running || state.dataVersion !== installed.dataVersion) return;
    if (state.status !== DownloadStatus.COMPLETE) return;
    const pages = source && pagesIn(source.data);
    const waiting =
      !!source &&
      !!pages &&
      !isInstalledRelease(installed, pages) &&
      releaseOf(pages) !== failedUpdate &&
      !waitsForLaunch(pages.version, installed.dataVersion) &&
      !isStaged(pages) &&
      !(await adoptRelease(installed, source, pages));
    if (running || state.status !== DownloadStatus.COMPLETE) return;
    set({}, complete(waiting ? EngineUpdate.WAITING : EngineUpdate.NONE));
  };

  const status = async (): Promise<EngineInstallState> => {
    tidyOnLaunch();
    const held = io.exists(heldUri);
    if (running) {
      set({ held });
      return state;
    }
    const marker = readMarker();
    const resume = readResume();
    if (marker && filesPresent(marker)) {
      const keep = state.status === DownloadStatus.COMPLETE ? state.update : EngineUpdate.NONE;
      set({ progress: 1, dataVersion: marker.dataVersion, held }, complete(keep));
      await checkUpdate(marker);
    } else if (resume) {
      set(
        { dataVersion: null, held, byReader: resume.byReader },
        incomplete(DownloadStatus.PAUSED)
      );
    } else if (state.status !== DownloadStatus.ERROR) {
      set({ ...idle, held }, incomplete(DownloadStatus.IDLE));
    }
    return state;
  };

  const verifyFiles = async (files: QuranEngineFile[], dir: string): Promise<boolean> => {
    for (const f of files) {
      const uri = `${dir}/${f.name}`;
      if (io.size(uri) !== f.bytes) return false;
      if ((await io.digest(uri)) !== f.sha256) return false;
    }
    return true;
  };

  // Each removal on its own, so one that throws leaves the rest to run.
  const tidy = (removal: () => void): void => {
    try {
      removal();
    } catch (error) {
      logEngineFailure(QuranDownloadStep.CLEANUP, error);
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

  // Every version folder but those kept: one an update replaced, and any a
  // killed install left half written. A listed name is built into a path
  // only when it reads as a data version.
  const removeOtherVersions = (keep: string[], replaced?: string): void => {
    if (replaced && !keep.some((k) => sameVersion(replaced, k))) {
      tidy(() => io.remove(dirOf(replaced)));
    }
    tidy(() => {
      const names = io.listFolders(root);
      // Listed under its own name, a kept folder is apart from its variants.
      const kept = (name: string) =>
        keep.some((k) => name === k || (!names.includes(k) && sameVersion(name, k)));
      for (const name of names) {
        if (kept(name) || !isSafeDataVersion(name)) continue;
        tidy(() => io.remove(dirOf(name)));
      }
    });
  };

  // The version this launch reads its pages from: the first one opened. An
  // update that lands meanwhile is read from the next launch, so pages on
  // screen keep their files and a page never mixes two versions.
  let served: string | null = null;
  const servedVersion = (): string | null => {
    if (!served && state.status === DownloadStatus.COMPLETE) {
      served = state.dataVersion;
      // Read here: a later update replaces the marker it comes from.
      readTajweed();
    }
    return served;
  };

  const filesIn = (dir: string, marker: EngineMarker): boolean =>
    marker.files.every((f) => io.size(`${dir}/${f.name}`) === f.bytes);

  // Moves a staged release into its version's folder while no page reads it.
  // Each move is one rename; a launch after a kill finishes or undoes it.
  const swapStaged = (): void => {
    const staged = parseMarker(stagedUri);
    if (!staged) return;
    const version = staged.dataVersion;
    const dir = dirOf(version);
    const staging = asideDir(ASIDE.STAGING, version);
    const replaced = asideDir(ASIDE.REPLACED, version);
    const clear = () => {
      io.remove(stagedUri);
      tidy(() => io.remove(staging));
      tidy(() => io.remove(replaced));
    };
    // A release staged for a version no longer installed replaces nothing.
    if (readMarker()?.dataVersion !== version) {
      clear();
      return;
    }
    try {
      if (filesIn(staging, staged)) {
        if (io.exists(dir)) {
          io.remove(replaced);
          io.renameFolder(dir, `${ASIDE.REPLACED}${version}`);
        }
        io.renameFolder(staging, version);
      }
      if (filesIn(dir, staged)) {
        writeMarker(staged);
        finishMarker();
      } else if (!io.exists(dir) && io.exists(replaced)) {
        io.renameFolder(replaced, version);
      }
      clear();
    } catch (error) {
      logEngineFailure(QuranDownloadStep.MOVE, error, version);
      // The installed files come back; the staged release tries next launch.
      if (!io.exists(dir) && io.exists(replaced)) {
        tidy(() => io.renameFolder(replaced, version));
      }
    }
  };

  // Removes the aside folders no staged release accounts for.
  const removeStrayAsides = (): void => {
    const staged = parseMarker(stagedUri);
    const prefixes = Object.values(ASIDE);
    const waiting = staged ? prefixes.map((p) => `${p}${staged.dataVersion}`) : [];
    for (const name of io.listFolders(root)) {
      if (waiting.includes(name) || !prefixes.some((p) => name.startsWith(p))) continue;
      tidy(() => io.remove(`${root}/${name}`));
    }
  };

  // Installed pages no engine here can read only take space. The record goes
  // last, so a launch cut short or a failed removal tries again.
  const removeOtherFormat = (): void => {
    const installed = parseRecord(markerUri);
    if (!installed || !isOtherFormat(installed)) return;
    removeOtherVersions([], installed.dataVersion);
    tidy(() => {
      if (!io.exists(dirOf(installed.dataVersion))) io.remove(markerUri);
    });
  };

  // Once a launch, before a page is read: a marker move a kill cut short is
  // finished, a staged release moves in, and stray folders and the folders of
  // other versions go.
  let tidied = false;
  const tidyOnLaunch = (): void => {
    if (tidied) return;
    tidied = true;
    tidy(finishMarker);
    tidy(swapStaged);
    tidy(removeStrayAsides);
    const marker = readMarker();
    if (marker && filesPresent(marker)) removeOtherVersions([marker.dataVersion]);
    else if (!marker) removeOtherFormat();
  };

  const install = async (): Promise<void> => {
    // Read inside the try, so a failed lookup or check ends as ERROR.
    let marker: EngineMarker | null = null;
    let wanted: string | null = null;
    let committed = false;
    // Whole installed data stays in use until a newer version replaces it.
    let installed: string | null = null;
    // A throw while this is set is the network's: the download broke off.
    let downloading = false;
    // A release of the installed version stages beside its folder.
    let staging: string | null = null;
    let release: string | null = null;
    let logStep: QuranDownloadStep = QuranDownloadStep.SOURCE;
    let logVersion: string | undefined;
    let expectedBytes = 0;
    let bytes = 0;
    const report = (event: Parameters<typeof logQuranDownload>[0], error?: unknown) =>
      logQuranDownload(event, QuranDownloadKind.ENGINE, QuranDownloadAsset.ENGINE, logStep, {
        version: logVersion,
        bytes,
        expectedBytes,
        error,
      });
    try {
      tidyOnLaunch();
      marker = readMarker();
      installed = marker && filesPresent(marker) ? marker.dataVersion : null;
      const source = await getSource();
      const zip = source && pagesIn(source.data);
      if (!source || !zip) {
        report(LOG_EVENT.QURAN_DOWNLOAD_FAILED);
        await status();
        return;
      }
      const { version } = zip;
      logVersion = version;
      expectedBytes = zip.bytes;
      const zipPath = zipUri(version);
      release = releaseOf(zip);
      if (installed && (waitsForLaunch(version, installed) || isStaged(zip))) {
        set({ progress: 1, dataVersion: installed }, complete());
        return;
      }
      if (marker && installed && !isInstalledRelease(marker, zip)) {
        if (await adoptRelease(marker, source, zip)) marker = readMarker();
      }

      // A pause on another release, or one that names none, starts over.
      let resume = readResume();
      if (resume && (resume.dataVersion !== version || resume.sha256 !== zip.sha256)) {
        io.remove(resumeUri);
        io.remove(zipUri(resume.dataVersion));
        resume = null;
      }
      if (resume?.byReader) tapped = true;

      logStep = QuranDownloadStep.VERIFY;
      const steps = planEngineInstall({
        marker,
        wanted: zip,
        zipOnDisk: !resume && (await matches(zipPath, zip)),
        filesVerified: installed !== null,
      });
      if (steps[0] === EngineInstallStep.NONE) {
        set({ progress: 1, dataVersion: marker?.dataVersion ?? null }, complete());
        return;
      }

      wanted = version;
      if (installed === version) staging = asideDir(ASIDE.STAGING, version);
      const dir = staging ?? dirOf(version);
      // An update leaves the reader on the installed pages until it is done.
      const waitAgain = () =>
        set(
          {},
          installed
            ? complete(EngineUpdate.WAITING)
            : incomplete(resume ? DownloadStatus.PAUSED : DownloadStatus.IDLE)
        );
      if (installed) {
        set({ progress: 1, dataVersion: installed }, complete(EngineUpdate.RUNNING));
      } else {
        set({ progress: 0, byReader: tapped }, incomplete(DownloadStatus.DOWNLOADING));
      }
      // The list comes first: it is small, and the zip is no use without it.
      if (suspended && steps[0] === EngineInstallStep.DOWNLOAD) {
        waitAgain();
        return;
      }
      logStep = QuranDownloadStep.DOWNLOAD;
      downloading = true;
      const files = await readList(source, zip);
      downloading = false;
      if (!files) {
        waitAgain();
        return;
      }
      for (const step of steps) {
        if (step === EngineInstallStep.DOWNLOAD) {
          // A suspend that came while looking up the source still counts.
          if (suspended) {
            waitAgain();
            return;
          }
          logStep = QuranDownloadStep.DOWNLOAD;
          report(resume ? LOG_EVENT.QURAN_DOWNLOAD_RESUMED : LOG_EVENT.QURAN_DOWNLOAD_PROGRESS);
          downloading = true;
          active = io.download({
            url: source.assetUrl(zip),
            dest: zipPath,
            resumeState: resume?.task ?? null,
            onProgress: (fraction, bytesWritten) => {
              bytes = bytesWritten;
              if (!installed && fraction !== null) set({ progress: fraction });
            },
          });
          const pausedAt = await active.done.finally(() => {
            try {
              bytes = io.size(zipPath) || bytes;
            } catch {
              // Archive size is diagnostic only.
            }
          });
          active = null;
          downloading = false;
          if (pausedAt !== null) {
            const next: ResumeFile = {
              dataVersion: version,
              sha256: zip.sha256,
              byReader: tapped,
              task: pausedAt,
            };
            logStep = QuranDownloadStep.WRITE_RESUME;
            io.writeText(resumeUri, JSON.stringify(next));
            logStep = QuranDownloadStep.DOWNLOAD;
            report(LOG_EVENT.QURAN_DOWNLOAD_PAUSED);
            set({}, installed ? complete(EngineUpdate.WAITING) : incomplete(DownloadStatus.PAUSED));
            return;
          }
          logStep = QuranDownloadStep.VERIFY;
          io.remove(resumeUri);
          if (!(await matches(zipPath, zip))) {
            io.remove(zipPath);
            throw new Error("Downloaded zip failed its checksum");
          }
        } else if (step === EngineInstallStep.UNZIP) {
          logStep = QuranDownloadStep.UNZIP;
          bytes = zip.bytes;
          report(LOG_EVENT.QURAN_DOWNLOAD_PROGRESS);
          // These files supersede a staged release; its record goes first.
          io.remove(stagedUri);
          if (staging) io.remove(staging);
          await io.unzip(zipPath, dir);
        } else if (step === EngineInstallStep.VERIFY) {
          logStep = QuranDownloadStep.VERIFY;
          report(LOG_EVENT.QURAN_DOWNLOAD_PROGRESS);
          if (!(await verifyFiles(files, dir))) {
            // A bad file means a bad zip: start again from the network.
            io.remove(zipPath);
            throw new Error("Installed file failed its checksum");
          }
        } else if (step === EngineInstallStep.MARK) {
          logStep = QuranDownloadStep.MARK;
          report(LOG_EVENT.QURAN_DOWNLOAD_PROGRESS);
          const next: EngineMarker = {
            format: ENGINE_FORMAT.PAGES,
            dataVersion: version,
            installedAt: Date.now(),
            sha256: zip.sha256,
            files,
          };
          if (staging) {
            io.writeText(stagedUri, JSON.stringify(next));
            committed = true;
            // Pages read from the installed folder swap at the next launch.
            if (served === null) swapStaged();
          } else {
            writeMarker(next);
            // The whole new marker is read from here on, moved or not.
            committed = true;
            finishMarker();
          }
        }
      }
      brokenDownloads = { release: "", count: 0 };
      set({ progress: 1, dataVersion: version, byReader: false }, complete());
      logStep = QuranDownloadStep.COMPLETE;
      report(LOG_EVENT.QURAN_DOWNLOAD_PROGRESS);
      logStep = QuranDownloadStep.CLEANUP;
      // Leftovers only: the new data is in place whatever happens here. The
      // folder this launch reads from stays until the next launch.
      tidy(() => io.remove(zipPath));
      const inUse = served;
      removeOtherVersions(inUse ? [version, inUse] : [version], marker?.dataVersion);
    } catch (error) {
      active = null;
      if (committed) {
        report(LOG_EVENT.QURAN_DOWNLOAD_FAILED, error);
        set({ progress: 1, dataVersion: wanted, byReader: false }, complete());
        return;
      }
      // A new marker goes only when it is this install's own; one a launch
      // could not move may be the only whole marker. A staged release writes
      // none, so a marker of its version is the installed one.
      tidy(() => {
        const next = parseMarker(nextMarkerUri);
        if (!next || (!staging && next.dataVersion === wanted)) io.remove(nextMarkerUri);
      });
      // A half-written folder of a version not yet installed goes.
      if (wanted && !(marker && mayShareFolder(wanted, marker.dataVersion))) {
        io.remove(dirOf(wanted));
      }
      if (staging) {
        const dir = staging;
        tidy(() => io.remove(dir));
      }
      report(LOG_EVENT.QURAN_DOWNLOAD_FAILED, error);
      if (installed) {
        // The installed pages stay. A download that broke off waits for the
        // network; a bad file waits for the next launch.
        const key = release ?? "";
        if (downloading) {
          const count = brokenDownloads.release === key ? brokenDownloads.count + 1 : 1;
          brokenDownloads = { release: key, count };
        }
        const retries = downloading && brokenDownloads.count < UPDATE_DOWNLOAD_TRIES;
        if (!retries) failedUpdate = release;
        const update = retries ? EngineUpdate.WAITING : EngineUpdate.NONE;
        set({ progress: 1, dataVersion: installed }, complete(update));
      } else {
        set({ progress: 0 }, incomplete(DownloadStatus.ERROR));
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
    listDownloads.forEach((download) => download.pause());
  };

  // The reader's pause: held until their tap.
  const pause = () => {
    io.writeText(heldUri, "{}");
    set({ held: true });
    suspend();
  };

  // Counts the saved size again, as when the ornaments have landed.
  const measure = () => set({ dataVersion: state.dataVersion });

  const remove = async () => {
    suspend();
    if (running) await running.catch(() => undefined);
    const resume = readResume();
    const version = state.dataVersion ?? readMarker()?.dataVersion;
    io.remove(root);
    io.remove(markerUri);
    io.remove(nextMarkerUri);
    io.remove(stagedUri);
    io.remove(resumeUri);
    for (const v of [version, resume?.dataVersion]) if (v) io.remove(zipUri(v));
    io.writeText(heldUri, "{}");
    served = null;
    presentFor = null;
    tajweedOf = null;
    state = { ...idle, held: true };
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
  // Read once for the version the pages come from. An update that lands
  // later replaces the marker, so the answer is kept from the first read.
  let tajweedOf: { dataVersion: string; has: boolean } | null = null;
  // A marker that could not be read is read again on the next call.
  const readTajweed = (): void => {
    const version = served;
    if (!version || tajweedOf?.dataVersion === version) return;
    const marker = readMarker();
    if (marker?.dataVersion !== version) return;
    tajweedOf = { dataVersion: version, has: carriesTajweed(marker) };
  };
  const hasTajweed = (): boolean => {
    const version = servedVersion();
    if (!version) return false;
    readTajweed();
    return tajweedOf?.dataVersion === version && tajweedOf.has;
  };

  const fileUri = (name: string) => {
    const version = servedVersion();
    return version ? `${dirOf(version)}/${name}` : "";
  };

  // A page's letter layer and entries are read from the folder its pages
  // come from, so files of another data version never pair with its pages;
  // the engine checks only that a layer belongs to the page. Each is read
  // once per version; the entries of the last few pages stay parsed.
  type PageReads = {
    dataVersion: string | null;
    letters: Map<number, string | undefined>;
    entries: Map<number, TajweedEntry[]>;
  };
  let pageReads: PageReads = { dataVersion: null, letters: new Map(), entries: new Map() };
  const readsOfVersion = () => {
    const version = servedVersion();
    if (pageReads.dataVersion !== version) {
      pageReads = { dataVersion: version, letters: new Map(), entries: new Map() };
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

  // A page's words file, or null: what is made from it is an extra, and its
  // callers go on without it.
  const readWords = (page: number): unknown => {
    const uri = fileUri(DATA_FILES.words(page));
    try {
      return uri ? parseJson(io.readText(uri)) : null;
    } catch {
      return null;
    }
  };
  const pageWords = (page: number): PageWords => parsePageWords(readWords(page));
  const spokenAyahs = (page: number): ReadonlyMap<string, string> =>
    parseSpokenAyahs(readWords(page));

  return {
    status,
    start,
    suspend,
    pause,
    remove,
    measure,
    snapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pageUri: (page: number) => fileUri(DATA_FILES.page(page)),
    lettersUri,
    hasTajweed,
    tajweedEntries,
    pageWords,
    spokenAyahs,
    atlasJsonUri: () => fileUri(DATA_FILES.ATLAS_JSON),
  };
};

// The print the reader chose, and word of a change to it.
export type MushafChoice = {
  get: () => EngineMushaf;
  subscribe: (listener: () => void) => () => void;
};

const ONLY_1441: MushafChoice = {
  get: () => EngineMushaf.MADINAH_1441,
  subscribe: () => () => undefined,
};

// Both prints on one phone, each with its own download, sharing one ornament
// set. Pages come from the chosen print once it is whole, and until then from
// the other when that one is.
export const createEngineData = (
  io: EngineIo,
  getSource: () => Promise<EngineSource | null> = getEngineSource,
  choice: MushafChoice = ONLY_1441
) => {
  const ornaments = createEngineOrnaments(io, getSource);
  const create = (mushaf: EngineMushaf) => createMushafData(mushaf, io, getSource, ornaments);
  const prints = {
    [EngineMushaf.MADINAH_1441]: create(EngineMushaf.MADINAH_1441),
    [EngineMushaf.MADINAH_1405]: create(EngineMushaf.MADINAH_1405),
  } satisfies Record<EngineMushaf, unknown>;
  const all = Object.values(prints);

  const isWhole = (print: (typeof all)[number]) =>
    print.snapshot().status === DownloadStatus.COMPLETE;
  const chosen = () => prints[choice.get()];
  const shown = () => {
    const wanted = chosen();
    return isWhole(wanted) ? wanted : (all.find(isWhole) ?? wanted);
  };

  const listeners = new Set<() => void>();
  const changed = () => {
    setShownMushaf(shown().snapshot().mushaf);
    listeners.forEach((l) => l());
  };
  all.forEach((print) => print.subscribe(changed));
  choice.subscribe(() => {
    // One print downloads at a time: the chosen one.
    all.filter((print) => print !== chosen()).forEach((print) => print.suspend());
    changed();
  });

  return {
    of: (mushaf: EngineMushaf) => prints[mushaf],
    // The chosen print is asked first.
    status: async (): Promise<EngineInstallState> => {
      const wanted = chosen();
      await Promise.all(
        [wanted, ...all.filter((print) => print !== wanted)].map((p) => p.status())
      );
      return shown().snapshot();
    },
    start: (options?: { byReader?: boolean }) => chosen().start(options),
    suspend: () => all.forEach((print) => print.suspend()),
    pause: () => chosen().pause(),
    // The ornaments go with the last print.
    remove: async (mushaf: EngineMushaf = choice.get()): Promise<void> => {
      const print = prints[mushaf];
      print.suspend();
      if (!all.some((other) => other !== print && isWhole(other))) await ornaments.remove();
      await print.remove();
    },
    // The ornaments that go with whole pages; whatever happens to them, the
    // pages stay as they are.
    fetchOrnaments: async (): Promise<void> => {
      const print = shown();
      if (!isWhole(print) || print.snapshot().held) return;
      if (await ornaments.fetch()) all.filter(isWhole).forEach((whole) => whole.measure());
    },
    // The print the pages come from, and the print the reader chose.
    snapshot: () => shown().snapshot(),
    chosenSnapshot: () => chosen().snapshot(),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pageUri: (page: number) => shown().pageUri(page),
    lettersUri: (page: number) => shown().lettersUri(page),
    hasTajweed: () => shown().hasTajweed(),
    tajweedEntries: (page: number) => shown().tajweedEntries(page),
    pageWords: (page: number) => shown().pageWords(page),
    spokenAyahs: (page: number) => shown().spokenAyahs(page),
    atlasJsonUri: () => shown().atlasJsonUri(),
    ornamentsUri: ornaments.uri,
  };
};

export type EngineDataService = ReturnType<typeof createEngineData>;

// The print the reader chose.
export const READER_CHOICE: MushafChoice = {
  get: () => useQuranReaderStore.getState().mushaf,
  subscribe: (listener) =>
    useQuranReaderStore.subscribe((now, before) => {
      if (now.mushaf !== before.mushaf) listener();
    }),
};

export const EngineData = createEngineData(expoEngineIo, getEngineSource, READER_CHOICE);
