import { MushafVersion } from "@/enums/quran";

export const QuranDrawError = {
  PAGE_IMAGE: "page_image",
  LINE_IMAGE: "line_image",
  AYAH_IMAGE: "ayah_image",
  ENGINE: "engine",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value and type share a name
export type QuranDrawError = (typeof QuranDrawError)[keyof typeof QuranDrawError];

export const QuranDownloadKind = {
  ...MushafVersion,
  ENGINE: "engine",
  CONTENT: "content",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value and type share a name
export type QuranDownloadKind = (typeof QuranDownloadKind)[keyof typeof QuranDownloadKind];

export const QuranDownloadStep = {
  SOURCE: "source",
  INSTALL: "install",
  DOWNLOAD: "download",
  UNZIP: "unzip",
  VERIFY: "verify",
  MARK: "mark",
  MOVE: "move",
  CLEANUP: "cleanup",
  READ_RESUME: "read_resume",
  WRITE_RESUME: "write_resume",
  READ_INSTALLED: "read_installed",
  WRITE_INSTALLED: "write_installed",
  COMPLETE: "complete",
  OPEN: "open",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value and type share a name
export type QuranDownloadStep = (typeof QuranDownloadStep)[keyof typeof QuranDownloadStep];

export const QuranDownloadAsset = {
  SOURCE: "source",
  IMAGES: "images",
  DARK: "dark",
  META: "meta",
  ORNAMENTS: "ornaments",
  ENGINE: "engine",
  CONTENT: "content",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value and type share a name
export type QuranDownloadAsset = (typeof QuranDownloadAsset)[keyof typeof QuranDownloadAsset];
