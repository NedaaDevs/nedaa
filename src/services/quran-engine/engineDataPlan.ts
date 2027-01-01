import { DownloadStatus } from "@/enums/quran";
import type { QuranEngineFile, QuranEnginePages } from "@/types/quran";

export const EngineInstallStep = {
  DOWNLOAD: "download",
  UNZIP: "unzip",
  VERIFY: "verify",
  MARK: "mark",
  NONE: "none",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EngineInstallStep = (typeof EngineInstallStep)[keyof typeof EngineInstallStep];

// A newer data version than the installed one: none, published and not yet
// fetched, or being fetched while the installed pages stay in use.
export const EngineUpdate = {
  NONE: "none",
  WAITING: "waiting",
  RUNNING: "running",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EngineUpdate = (typeof EngineUpdate)[keyof typeof EngineUpdate];

// Written only after every file's SHA-256 matched; its file list lets the
// installed data be checked offline.
export type EngineMarker = {
  // The page format of the files; a record without one holds an older format.
  format?: string;
  dataVersion: string;
  installedAt: number;
  files: QuranEngineFile[];
  // The zip's SHA-256; a record kept before hashes were stored has none.
  sha256?: string;
};

// A version may be published again with other files, so the zip's hash tells
// its releases apart.
export type EngineRelease = Pick<QuranEnginePages, "version" | "sha256">;

export const isInstalledRelease = (marker: EngineMarker, release: EngineRelease): boolean =>
  marker.dataVersion === release.version && marker.sha256 === release.sha256;

// Whether the installed files hold every file a release lists, so its zip has
// nothing new to bring.
export const holdsListedFiles = (
  installed: QuranEngineFile[],
  listed: QuranEngineFile[]
): boolean => {
  const byName = new Map(installed.map((f) => [f.name, f]));
  return listed.every((f) => {
    const own = byName.get(f.name);
    return own?.bytes === f.bytes && own.sha256 === f.sha256;
  });
};

export type EngineInstallInput = {
  marker: EngineMarker | null;
  wanted: EngineRelease;
  // The whole zip is on disk and its SHA-256 matched.
  zipOnDisk: boolean;
  // Every file the marker lists is on disk at its size.
  filesVerified: boolean;
};

export const planEngineInstall = ({
  marker,
  wanted,
  zipOnDisk,
  filesVerified,
}: EngineInstallInput): EngineInstallStep[] => {
  if (marker && isInstalledRelease(marker, wanted) && filesVerified) {
    return [EngineInstallStep.NONE];
  }
  const rest = [EngineInstallStep.UNZIP, EngineInstallStep.VERIFY, EngineInstallStep.MARK];
  return zipOnDisk ? rest : [EngineInstallStep.DOWNLOAD, ...rest];
};

export type AutoStartInput = {
  status: DownloadStatus;
  // Undefined until the network has been read.
  spendsMobileData: boolean | undefined;
  offline: boolean;
  foreground: boolean;
  // The reader paused or deleted the data; only their tap starts it again.
  held: boolean;
  // The reader's tap started this download, so it may spend mobile data.
  byReader: boolean;
  // A newer version for installed data; it starts as a first download would.
  update: EngineUpdate;
};

// The page data downloads by itself only on a connection that spends no
// mobile data; on mobile data it waits for the reader's tap. A failed install
// waits for Retry rather than looping.
export const startsByItself = ({
  status,
  spendsMobileData,
  offline,
  foreground,
  held,
  byReader,
  update,
}: AutoStartInput): boolean => {
  if (offline || !foreground || held || spendsMobileData === undefined) return false;
  if (status === DownloadStatus.IDLE) return !spendsMobileData;
  if (status === DownloadStatus.COMPLETE)
    return update === EngineUpdate.WAITING && !spendsMobileData;
  if (status === DownloadStatus.PAUSED) return !spendsMobileData || byReader;
  return false;
};

// The ornament file is small and the pages look unfinished without it, so it
// also downloads by itself on mobile data, once the pages are whole.
export const ornamentsStartByThemselves = ({
  status,
  offline,
  foreground,
  held,
}: Pick<AutoStartInput, "status" | "offline" | "foreground" | "held">): boolean =>
  status === DownloadStatus.COMPLETE && !offline && foreground && !held;

// A download under way that the reader has not held carries on once online;
// a hold waits for their tap, a failure for Retry.
export const resumesWhenOnline = ({ status, held }: Pick<AutoStartInput, "status" | "held">) =>
  !held && (status === DownloadStatus.DOWNLOADING || status === DownloadStatus.PAUSED);

// A download the app started by itself, an update among them, stops when the
// phone moves to mobile data, and resumes on Wi-Fi.
export const yieldsToMobileData = ({
  status,
  spendsMobileData,
  byReader,
  update,
}: Pick<AutoStartInput, "status" | "spendsMobileData" | "byReader" | "update">): boolean =>
  (status === DownloadStatus.DOWNLOADING || update === EngineUpdate.RUNNING) &&
  spendsMobileData === true &&
  !byReader;

// A running update pauses when the phone goes offline, so it keeps its place
// and resumes when the network returns.
export const pausesOffline = ({
  offline,
  update,
}: Pick<AutoStartInput, "offline" | "update">): boolean =>
  offline && update === EngineUpdate.RUNNING;

// A data version names a folder: letters, digits, dots and dashes, no "..".
const SAFE_VERSION = /^(?!.*\.\.)[A-Za-z0-9][\w.-]*$/;
export const isSafeDataVersion = (v: unknown): v is string =>
  typeof v === "string" && SAFE_VERSION.test(v);
