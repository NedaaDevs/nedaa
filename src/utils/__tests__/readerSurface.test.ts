import { ReaderSurface } from "@/enums/quranReader";
import { selectReaderSurface } from "@/utils/readerSurface";

const BOOLS = [false, true];

describe("selectReaderSurface", () => {
  it("chooses the reader for every combination", () => {
    for (const engineEnabled of BOOLS) {
      for (const engineInstalled of BOOLS) {
        for (const legacyInstalled of BOOLS) {
          const surface = selectReaderSurface({ engineEnabled, engineInstalled, legacyInstalled });
          const expected = !engineEnabled
            ? ReaderSurface.LEGACY
            : engineInstalled
              ? ReaderSurface.ENGINE
              : legacyInstalled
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

  // A V1 reader too: their own pages open offline until the data is in.
  it("opens a reader's own pages while the engine data is not on the phone", () => {
    expect(
      selectReaderSurface({ engineEnabled: true, engineInstalled: false, legacyInstalled: true })
    ).toBe(ReaderSurface.LEGACY);
  });

  it("keeps the Classic reader for everyone while the engine is off", () => {
    expect(
      selectReaderSurface({ engineEnabled: false, engineInstalled: true, legacyInstalled: false })
    ).toBe(ReaderSurface.LEGACY);
  });
});
