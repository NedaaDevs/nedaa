import { LOG_EVENT } from "@/constants/LogEvents";
import { QuranDownloadAsset, QuranDownloadKind, QuranDownloadStep } from "@/enums/quranLogging";
import type { EngineDownload, EngineIo } from "@/services/quran-engine/engineData";
import { ENGINE_ORNAMENT_FORMAT, type EngineSource } from "@/services/quran-engine/engineManifest";
import { parseJson } from "@/utils/parseJson";
import { logQuranDownload } from "@/utils/quranLogging";

// Written only after the file's SHA-256 matched.
type OrnamentMarker = { format: string; version: string; bytes: number; sha256: string };

// Failed downloads allowed in a launch; then it waits for the next one.
const DOWNLOAD_TRIES = 3;

const isMarker = (raw: Partial<OrnamentMarker> | null): raw is OrnamentMarker =>
  raw?.format === ENGINE_ORNAMENT_FORMAT &&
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
  const uriOf = ({ sha256 }: Pick<OrnamentMarker, "sha256">) => `${dir}/${sha256}.qvo`;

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

  const install = async (): Promise<boolean> => {
    let step: QuranDownloadStep = QuranDownloadStep.SOURCE;
    let version: string | undefined;
    let expectedBytes = 0;
    try {
      const source = await getSource();
      const wanted = source?.data.ornaments;
      const old = installed();
      if (!source || !wanted || removing || old?.sha256 === wanted.sha256) return false;
      version = wanted.version;
      expectedBytes = wanted.bytes;

      step = QuranDownloadStep.DOWNLOAD;
      // Files no record names, left by a run that was killed.
      if (!old) io.remove(dir);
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
      const next: OrnamentMarker = { format: ENGINE_ORNAMENT_FORMAT, version, bytes, sha256 };
      io.move(partUri, uriOf(next));
      io.writeText(markerUri, JSON.stringify(next));
      current = next;

      step = QuranDownloadStep.CLEANUP;
      if (old) io.remove(uriOf(old));
      return true;
    } catch (error) {
      logQuranDownload(
        LOG_EVENT.QURAN_DOWNLOAD_FAILED,
        QuranDownloadKind.ENGINE,
        QuranDownloadAsset.ORNAMENTS,
        step,
        { version, expectedBytes, error }
      );
      // The new file is in place whatever its clean-up did.
      if (step === QuranDownloadStep.CLEANUP) return true;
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
