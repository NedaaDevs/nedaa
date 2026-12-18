import type { LogEventSpec } from "@/constants/LogEvents";
import {
  QuranDownloadAsset,
  QuranDownloadKind,
  QuranDownloadStep,
  QuranDrawError,
} from "@/enums/quranLogging";

const downloadFields = {
  kind: QuranDownloadKind,
  asset: QuranDownloadAsset,
  step: QuranDownloadStep,
  major: "number",
  minor: "number",
  patch: "number",
  bytes: "number",
  expected_bytes: "number",
  status: "number",
} as const;

export const QURAN_LOG_EVENT = {
  QURAN_DRAW_FAILED: {
    name: "quran.draw_failed",
    area: "crash",
    level: "ERROR",
    fields: {
      page: "number",
      line: "number",
      surah: "number",
      ayah: "number",
      kind: QuranDrawError,
    },
  },
  QURAN_CONTENT_FILE_CHECK: {
    name: "quran.content_file_check",
    area: "app",
    level: "DEBUG",
    fields: { step: QuranDownloadStep, present: "boolean", entries: "number" },
  },
  QURAN_DOWNLOAD_FAILED: {
    name: "quran.download_failed",
    area: "crash",
    level: "ERROR",
    fields: downloadFields,
  },
  QURAN_DOWNLOAD_PROGRESS: {
    name: "quran.download_step",
    area: "app",
    level: "INFO",
    fields: downloadFields,
  },
  QURAN_DOWNLOAD_PAUSED: {
    name: "quran.download_paused",
    area: "app",
    level: "INFO",
    fields: downloadFields,
  },
  QURAN_DOWNLOAD_RESUMED: {
    name: "quran.download_resumed",
    area: "app",
    level: "INFO",
    fields: downloadFields,
  },
} as const satisfies Record<string, LogEventSpec>;
