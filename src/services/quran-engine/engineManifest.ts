import { ENGINE_FORMAT } from "@/constants/QuranEngine";
import { EngineMushaf } from "@/enums/quranReader";
import { isSafeDataVersion } from "@/services/quran-engine/engineDataPlan";
import { QuranManifestService } from "@/services/quran-manifest";
import type {
  QuranAsset,
  QuranEngineData,
  QuranEngineFile,
  QuranEngineOrnaments,
  QuranEnginePages,
} from "@/types/quran";
import { AppLogger } from "@/utils/appLogger";
import { parseJson } from "@/utils/parseJson";

const log = AppLogger.create("quran-engine");

const SHA256 = /^[0-9a-f]{64}$/;
// A relative path inside the install folder: no leading slash, no "..".
const SAFE_NAME = /^(?!.*\.\.)[\w.-]+(?:\/[\w.-]+)*$/;

// A byte count: a whole number in the safe range, at least the minimum.
const isByteCount = (v: unknown, min: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isAsset = (v: unknown): v is QuranAsset =>
  isRecord(v) &&
  typeof v.url === "string" &&
  v.url.length > 0 &&
  isByteCount(v.bytes, 1) &&
  typeof v.sha256 === "string" &&
  SHA256.test(v.sha256);

const isFile = (v: unknown): v is QuranEngineFile =>
  isRecord(v) &&
  typeof v.name === "string" &&
  SAFE_NAME.test(v.name) &&
  isByteCount(v.bytes, 0) &&
  typeof v.sha256 === "string" &&
  SHA256.test(v.sha256);

const isRelease = (v: unknown): v is QuranEngineOrnaments =>
  isRecord(v) && isSafeDataVersion(v.version) && isAsset(v);

const isPages = (v: unknown): v is QuranEnginePages =>
  isRecord(v) && isAsset(v.fileList) && isRelease(v);

const inFormat = (byFormat: unknown, format: string): unknown =>
  isRecord(byFormat) ? byFormat[format] : undefined;

// The 1441 print's pages sit at the top; the 1405 print's under its own name.
const pagesOfMushaf = (mushafs: unknown): unknown => {
  const entry = isRecord(mushafs) ? mushafs[EngineMushaf.MADINAH_1405] : undefined;
  return isRecord(entry) ? entry.pages : undefined;
};

// The manifest's engine data; a part that is absent, malformed or only in a
// format this engine cannot read is null.
export const parseEngineData = (raw: unknown): QuranEngineData | null => {
  if (!isRecord(raw)) return null;
  const pages = inFormat(raw.pages, ENGINE_FORMAT.PAGES);
  const pages1405 = inFormat(pagesOfMushaf(raw.mushafs), ENGINE_FORMAT.PAGES);
  const ornaments = inFormat(raw.ornaments, ENGINE_FORMAT.ORNAMENTS);
  return {
    pages: isPages(pages) ? pages : null,
    pages1405: isPages(pages1405) ? pages1405 : null,
    ornaments: isRelease(ornaments) ? ornaments : null,
  };
};

// The published list of page files, or null when it is not one.
export const parseFileList = (text: string | null): QuranEngineFile[] | null => {
  const raw = parseJson(text);
  return Array.isArray(raw) && raw.length > 0 && raw.every(isFile) ? raw : null;
};

export type EngineSource = {
  data: QuranEngineData;
  assetUrl: (asset: QuranAsset) => string;
};

const joinUrl = (base: string, path: string): string =>
  `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

// Developer builds may read the engine data from a local server instead.
const devEngineUrl = (): string | undefined =>
  __DEV__ ? process.env.EXPO_PUBLIC_QURAN_ENGINE_URL || undefined : undefined;

const fetchDevSource = async (url: string): Promise<EngineSource | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = parseEngineData(await response.json());
    if (!data) return null;
    const base = url.slice(0, url.lastIndexOf("/"));
    return { data, assetUrl: (asset) => joinUrl(base, asset.url) };
  } catch (error) {
    log.e("Manifest", "Local engine data unreachable", error instanceof Error ? error : undefined);
    return null;
  }
};

export const getEngineSource = async (): Promise<EngineSource | null> => {
  const devUrl = devEngineUrl();
  if (devUrl) return fetchDevSource(devUrl);
  const manifest = await QuranManifestService.fetchManifest();
  if (!manifest) return null;
  const data = parseEngineData(manifest.engineData);
  if (!data) return null;
  return { data, assetUrl: (asset) => joinUrl(manifest.baseUrl, asset.url) };
};
