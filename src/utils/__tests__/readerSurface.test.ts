import { MushafVersion } from "@/enums/quran";
import { ReaderSurface } from "@/enums/quranReader";
import { selectReaderSurface } from "@/utils/readerSurface";

const VERSIONS = [MushafVersion.V1, MushafVersion.V2, MushafVersion.V4];
const BOOLS = [false, true];

describe("selectReaderSurface", () => {
  it.each(VERSIONS)("chooses the reader for every combination on %s", (currentVersion) => {
    for (const engineEnabled of BOOLS) {
      for (const engineInstalled of BOOLS) {
        for (const legacyInstalled of BOOLS) {
          const surface = selectReaderSurface({
            engineEnabled,
            engineInstalled,
            currentVersion,
            legacyInstalled,
          });
          const imagesReader = legacyInstalled && currentVersion !== MushafVersion.V1;
          const expected = !engineEnabled
            ? ReaderSurface.LEGACY
            : engineInstalled
              ? ReaderSurface.ENGINE
              : imagesReader
                ? ReaderSurface.LEGACY
                : ReaderSurface.ENGINE_TEXT;
          expect([engineEnabled, engineInstalled, legacyInstalled, surface]).toEqual([
            engineEnabled,
            engineInstalled,
            legacyInstalled,
            expected,
          ]);
        }
      }
    }
  });

  it("keeps today's reader for everyone while the engine is off", () => {
    expect(
      selectReaderSurface({
        engineEnabled: false,
        engineInstalled: true,
        currentVersion: MushafVersion.V4,
        legacyInstalled: false,
      })
    ).toBe(ReaderSurface.LEGACY);
  });
});
