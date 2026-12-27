import { LOG_EVENT } from "@/constants/LogEvents";
import { ENGINE_FORMAT } from "@/constants/QuranEngine";
import { QuranDownloadAsset, QuranDownloadKind, QuranDownloadStep } from "@/enums/quranLogging";
import type { EngineDownload, EngineIo } from "@/services/quran-engine/engineData";
import type { EngineSource } from "@/services/quran-engine/engineManifest";
import { parseJson } from "@/utils/parseJson";
import { logQuranDownload } from "@/utils/quranLogging";

// Written only after the file's SHA-256 matched.
type OrnamentMarker = { format: string; version: string; bytes: number; sha256: string };

// Failed downloads allowed in a launch; then it waits for the next one.
const DOWNLOAD_TRIES = 3;

const isMarker = (raw: Partial<OrnamentMarker> | null): raw is OrnamentMarker =>
  raw?.format === ENGINE_FORMAT.ORNAMENTS &&
  typeof raw.sha256 === "string" &&
  typeof raw.bytes === "number";

// The ornament set: one file with its own record, apart from the pages'
// folder, so either one changes without the other.
export const createEngineOrnaments = (
  io: EngineIo,
  getSource: () => Promise<EngineSource | null>
) => {
  const dir = `${io.documentDir}/quran/engine-ornaments`;
  const markerUri = `${io.documentDir}/quran-engine-ornaments.json`;
  const partUri = `${dir}/download.part`;
  // Named by its hash, so a newer file never lands on one that is in use.
  const nameOf = ({ sha256 }: Pick<OrnamentMarker, "sha256">) => `${sha256}.qvo`;
  const uriOf = (marker: Pick<OrnamentMarker, "sha256">) => `${dir}/${nameOf(marker)}`;

  // Undefined until this launch has looked on the phone.
  let current: OrnamentMarker | null | undefined;
  let running: Promise<boolean> | null = null;
  let active: EngineDownload | null = null;
  let removing = false;
  let failures = 0;

  const installed = (): OrnamentMarker | null => {
    if (current === undefined) {
      const raw = parseJson(io.readText(markerUri)) as Partial<OrnamentMarker> | null;
      current = isMarker(raw) && io.size(uriOf(raw)) === raw.bytes ? raw : null;
    }
    return current;
  };

  const logFailure = (
    step: QuranDownloadStep,
    details: { version?: string; expectedBytes?: number; error: unknown }
  ) =>
    logQuranDownload(
      LOG_EVENT.QURAN_DOWNLOAD_FAILED,
      QuranDownloadKind.ENGINE,
      QuranDownloadAsset.ORNAMENTS,
      step,
      details
    );

  // Removes every file but the recorded one, such as those a killed run left.
  // A file that stays is tried again at the next fetch.
  const clearOthers = (keep: OrnamentMarker | null): void => {
    try {
      for (const name of io.listFiles(dir)) {
        if (!keep || name !== nameOf(keep)) io.remove(`${dir}/${name}`);
      }
    } catch (error) {
      logFailure(QuranDownloadStep.CLEANUP, { version: keep?.version, error });
    }
  };

  const install = async (): Promise<boolean> => {
    let step: QuranDownloadStep = QuranDownloadStep.SOURCE;
    let version: string | undefined;
    let expectedBytes = 0;
    try {
      const source = await getSource();
      const wanted = source?.data.ornaments;
      if (!source || !wanted || removing) return false;
      const old = installed();
      clearOthers(old);
      if (old?.sha256 === wanted.sha256) return false;
      version = wanted.version;
      expectedBytes = wanted.bytes;

      step = QuranDownloadStep.DOWNLOAD;
      active = io.download({
        url: source.assetUrl(wanted),
        dest: partUri,
        resumeState: null,
        onProgress: () => undefined,
      });
      // Only a removal pauses it, and that deletes the part.
      if ((await active.done) !== null) return false;

      step = QuranDownloadStep.VERIFY;
      if (io.size(partUri) !== wanted.bytes || (await io.digest(partUri)) !== wanted.sha256) {
        throw new Error("Ornament file failed its checksum");
      }

      step = QuranDownloadStep.MARK;
      const { bytes, sha256 } = wanted;
      const next: OrnamentMarker = { format: ENGINE_FORMAT.ORNAMENTS, version, bytes, sha256 };
      io.move(partUri, uriOf(next));
      io.writeText(markerUri, JSON.stringify(next));
      current = next;
      clearOthers(next);
      return true;
    } catch (error) {
      logFailure(step, { version, expectedBytes, error });
      failures += 1;
      try {
        io.remove(partUri);
      } catch {
        // The next download writes over it.
      }
      return false;
    } finally {
      active = null;
    }
  };

  return {
    // Empty until a whole file in this engine's format is on the phone.
    uri: (): string => {
      const marker = installed();
      return marker ? uriOf(marker) : "";
    },
    bytes: (): number => installed()?.bytes ?? 0,
    // Downloads the published file unless it is here; true when one landed.
    fetch: (): Promise<boolean> => {
      if (running) return running;
      if (removing || failures >= DOWNLOAD_TRIES) return Promise.resolve(false);
      running = install().finally(() => {
        running = null;
      });
      return running;
    },
    remove: async (): Promise<void> => {
      removing = true;
      try {
        active?.pause();
        await running;
        io.remove(markerUri);
        io.remove(dir);
        current = null;
        failures = 0;
      } finally {
        removing = false;
      }
    },
  };
};
