import { isSafeDataVersion } from "@/services/quran-engine/engineDataPlan";
import { QuranManifestService } from "@/services/quran-manifest";
import type { QuranAsset, QuranEngineData, QuranEngineFile, QuranEngineZip } from "@/types/quran";
import { AppLogger } from "@/utils/appLogger";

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

const isZip = (v: unknown): v is QuranEngineZip =>
  isAsset(v) &&
  Array.isArray((v as QuranEngineZip).files) &&
  (v as QuranEngineZip).files.length > 0 &&
  (v as QuranEngineZip).files.every(isFile);

// The manifest's engine block, or null when it is absent or malformed.
export const parseEngineData = (raw: unknown): QuranEngineData | null => {
  if (!isRecord(raw)) return null;
  if (!isSafeDataVersion(raw.dataVersion)) return null;
  if (!isZip(raw.pages)) return null;
  return { dataVersion: raw.dataVersion, pages: raw.pages };
};

export type EngineSource = {
  data: QuranEngineData;
  zipUrl: (zip: QuranAsset) => string;
};

const joinUrl = (base: string, path: string): string =>
  `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

// Developer builds may read the engine block from a local server instead.
const devEngineUrl = (): string | undefined =>
  __DEV__ ? process.env.EXPO_PUBLIC_QURAN_ENGINE_URL || undefined : undefined;

const fetchDevSource = async (url: string): Promise<EngineSource | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = parseEngineData(await response.json());
    if (!data) return null;
    const base = url.slice(0, url.lastIndexOf("/"));
    return { data, zipUrl: (zip) => joinUrl(base, zip.url) };
  } catch (error) {
    log.e("Manifest", "Local engine block unreachable", error instanceof Error ? error : undefined);
    return null;
  }
};

export const getEngineSource = async (): Promise<EngineSource | null> => {
  const devUrl = devEngineUrl();
  if (devUrl) return fetchDevSource(devUrl);
  const manifest = await QuranManifestService.fetchManifest();
  if (!manifest) return null;
  const data = parseEngineData(manifest.engine);
  if (!data) return null;
  return { data, zipUrl: (zip) => joinUrl(manifest.baseUrl, zip.url) };
};
