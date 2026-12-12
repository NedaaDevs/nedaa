import { DownloadStatus } from "@/enums/quran";
import type { QuranEngineFile } from "@/types/quran";

export const EngineInstallStep = {
  DOWNLOAD: "download",
  UNZIP: "unzip",
  VERIFY: "verify",
  MARK: "mark",
  NONE: "none",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EngineInstallStep = (typeof EngineInstallStep)[keyof typeof EngineInstallStep];

// Written only after every file's SHA-256 matched; its file list lets the
// installed data be checked offline.
export type EngineMarker = {
  dataVersion: string;
  installedAt: number;
  files: QuranEngineFile[];
};

export type EngineInstallInput = {
  marker: EngineMarker | null;
  wanted: string;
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
  if (marker?.dataVersion === wanted && filesVerified) return [EngineInstallStep.NONE];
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
}: AutoStartInput): boolean => {
  if (offline || !foreground || held || spendsMobileData === undefined) return false;
  if (status === DownloadStatus.IDLE) return !spendsMobileData;
  if (status === DownloadStatus.PAUSED) return !spendsMobileData || byReader;
  return false;
};

// A download under way that the reader has not held carries on once online;
// a hold waits for their tap, a failure for Retry.
export const resumesWhenOnline = ({ status, held }: Pick<AutoStartInput, "status" | "held">) =>
  !held && (status === DownloadStatus.DOWNLOADING || status === DownloadStatus.PAUSED);

// A download the app started by itself stops when the phone moves to mobile
// data, and resumes on Wi-Fi.
export const yieldsToMobileData = ({
  status,
  spendsMobileData,
  byReader,
}: Pick<AutoStartInput, "status" | "spendsMobileData" | "byReader">): boolean =>
  status === DownloadStatus.DOWNLOADING && spendsMobileData === true && !byReader;

// A data version names a folder: letters, digits, dots and dashes, no "..".
const SAFE_VERSION = /^(?!.*\.\.)[A-Za-z0-9][\w.-]*$/;
export const isSafeDataVersion = (v: unknown): v is string =>
  typeof v === "string" && SAFE_VERSION.test(v);

// iOS reports byte counts as BigInt, although the type says number.
export const downloadFraction = (
  written: number | bigint,
  total: number | bigint
): number | null => {
  const all = Number(total);
  return all > 0 ? Number(written) / all : null;
};
