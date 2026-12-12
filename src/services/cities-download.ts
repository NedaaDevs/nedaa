import { DownloadTask, File, Paths } from "expo-file-system";
import type { DownloadTaskOptions } from "expo-file-system";
import { Platform } from "react-native";

// Constants
import { CITIES_DB_NAME } from "@/constants/DB";
import { CITIES_PACK_VERSION, CITIES_PACK_BYTES } from "@/constants/Cities";
import { appGroupId } from "@/constants/App";

// Enums
import { PlatformType } from "@/enums/app";

// Services
import { holdForInstall, invalidateCitiesDb } from "@/services/cities-db";
import { citiesPackUrl } from "@/services/citiesDbStrategy";

// Utils
import { readDownloadProgress, type NativeDownloadProgress } from "@/utils/downloadProgress";
import { getUserAgent } from "@/utils/userAgent";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("location");

// The new pack beside the old one, and the old one until the new one lands.
const INSTALL_SUFFIX = { INCOMING: ".incoming", PREVIOUS: ".previous" } as const;
const WAL_SIDECARS = ["-wal", "-shm"] as const;

const getDbDirectory = () => {
  if (Platform.OS === PlatformType.IOS) {
    return Paths.appleSharedContainers?.[appGroupId] ?? Paths.document;
  }
  return Paths.document;
};

export type CitiesDownloadProgress = {
  receivedBytes: number;
  totalBytes: number;
};

export type CitiesDownloadOptions = {
  onProgress: (progress: CitiesDownloadProgress) => void;
  signal?: AbortSignal;
};

const throwIfCancelled = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new Error("Cities pack download cancelled");
};

/**
 * Downloads the full cities pack into the cache, then moves it into the database
 * directory only after a verified non-empty file exists. An interrupted download
 * therefore never leaves a partial file where `isFullPackInstalled` would see it.
 *
 * The CDN serves the artifact gzipped with `Content-Encoding: gzip`, so the transport
 * decompresses it and what lands on disk is a plain SQLite file.
 */
export const downloadCitiesPack = async ({
  onProgress,
  signal,
}: CitiesDownloadOptions): Promise<void> => {
  const staging = new File(Paths.cache, `${CITIES_DB_NAME}.download`);
  if (staging.exists) staging.delete();

  const url = citiesPackUrl(CITIES_PACK_VERSION);
  const options: DownloadTaskOptions = {
    signal,
    headers: { "User-Agent": getUserAgent() },
    onProgress: (event: NativeDownloadProgress) => {
      // An unknown total (no Content-Length) falls back to the declared size,
      // so the progress bar still advances.
      const { written, total } = readDownloadProgress(event);
      onProgress({ receivedBytes: written, totalBytes: total ?? CITIES_PACK_BYTES });
    },
  };

  log.i("CitiesDB", `downloading full pack ${CITIES_PACK_VERSION}`);
  const downloaded = await new DownloadTask(url, staging, options).downloadAsync();
  // Checked first: once cancelled, the staging file is a newer download's.
  throwIfCancelled(signal);

  if (!downloaded || !staging.exists || staging.size === 0) {
    if (staging.exists) staging.delete();
    throw new Error("Cities pack download produced no file");
  }

  const directory = getDbDirectory();
  // A moved File takes its destination's path, so each step names its own.
  const packFile = (suffix = "") => new File(directory, `${CITIES_DB_NAME}${suffix}`);
  // A read during the swap takes the seed, not the file being replaced.
  holdForInstall(true);
  try {
    // A database whose WAL index is still mapped raises SIGBUS when deleted, so
    // a close that fails abandons the install; a retry downloads it again.
    if (!(await invalidateCitiesDb())) {
      throw new Error("Cities pack install deferred: cities.db still open");
    }
    // The close awaits, so a cancel can land during it.
    throwIfCancelled(signal);
    for (const suffix of Object.values(INSTALL_SUFFIX)) {
      if (packFile(suffix).exists) packFile(suffix).delete();
    }
    // The move across directories can fail; the old pack is still whole then.
    // Native moves run on a background dispatcher; awaited, the next read sees them.
    await staging.move(packFile(INSTALL_SUFFIX.INCOMING));
    // The close merged the WAL, and stale sidecars would shadow the new file.
    for (const suffix of WAL_SIDECARS) if (packFile(suffix).exists) packFile(suffix).delete();
    if (packFile().exists) await packFile().move(packFile(INSTALL_SUFFIX.PREVIOUS));
    try {
      await packFile(INSTALL_SUFFIX.INCOMING).move(packFile());
    } catch (error) {
      const previous = packFile(INSTALL_SUFFIX.PREVIOUS);
      if (previous.exists) await previous.move(packFile());
      throw error;
    }
    if (packFile(INSTALL_SUFFIX.PREVIOUS).exists) packFile(INSTALL_SUFFIX.PREVIOUS).delete();
  } finally {
    holdForInstall(false);
  }
  log.i("CitiesDB", `installed full pack ${CITIES_PACK_VERSION} (${packFile().size} bytes)`);
};
