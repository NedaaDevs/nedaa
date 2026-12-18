import { LOG_EVENT } from "@/constants/LogEvents";
import {
  QuranDrawError,
  type QuranDownloadAsset,
  type QuranDownloadKind,
  type QuranDownloadStep,
} from "@/enums/quranLogging";
import { AppLogger } from "@/utils/appLogger";

export { QuranDrawError };

export const logQuranDrawError = (
  kind: QuranDrawError,
  page: number,
  { line = 0, surah = 0, ayah = 0 } = {}
): void => {
  try {
    AppLogger.event(LOG_EVENT.QURAN_DRAW_FAILED, { kind, page, line, surah, ayah });
  } catch {
    // Diagnostics cannot interrupt the reader.
  }
};

type DownloadEvent =
  | typeof LOG_EVENT.QURAN_DOWNLOAD_FAILED
  | typeof LOG_EVENT.QURAN_DOWNLOAD_PROGRESS
  | typeof LOG_EVENT.QURAN_DOWNLOAD_PAUSED
  | typeof LOG_EVENT.QURAN_DOWNLOAD_RESUMED;

const count = (value: number): number => (Number.isSafeInteger(value) && value >= 0 ? value : 0);

const httpStatus = (error: unknown): number => {
  if (typeof error !== "object" || error === null) return 0;
  const { status, statusCode, message } = error as Record<string, unknown>;
  // DownloadTask exposes HTTP failures in the native exception message.
  const code =
    status ??
    statusCode ??
    (typeof message === "string" ? Number(message.match(/\bHTTP ([1-5]\d{2})[.!]?$/)?.[1]) : 0);
  return typeof code === "number" && Number.isInteger(code) && code >= 100 && code <= 599
    ? code
    : 0;
};

export const logQuranDownload = (
  event: DownloadEvent,
  kind: QuranDownloadKind,
  asset: QuranDownloadAsset,
  step: QuranDownloadStep,
  {
    version = "",
    bytes = 0,
    expectedBytes = 0,
    error,
  }: {
    version?: string;
    bytes?: number;
    expectedBytes?: number;
    error?: unknown;
  } = {}
): void => {
  try {
    const parts = /^[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(version);
    const fields = {
      kind,
      asset,
      step,
      major: parts ? count(Number(parts[1])) : 0,
      minor: count(Number(parts?.[2])),
      patch: count(Number(parts?.[3])),
      bytes: count(bytes),
      expected_bytes: count(expectedBytes),
      status: httpStatus(error),
    };
    // The logger masks an error's message and frames before writing them.
    if (error === undefined) AppLogger.event(event, fields);
    else AppLogger.event(event, fields, error);
  } catch {
    // Diagnostics cannot interrupt a download.
  }
};
