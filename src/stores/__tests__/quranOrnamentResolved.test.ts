import { DownloadStatus, MushafVersion, OrnamentCategory } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";

const STYLE = { GOLD: "gold", BLUE: "blue" } as const;

const resolvedBefore = {
  [OrnamentCategory.PAGE_HOLDER]: {
    [MushafVersion.V4]: STYLE.GOLD,
    [MushafVersion.V2]: STYLE.BLUE,
  },
  [OrnamentCategory.AYAH_MARKER]: { [MushafVersion.V4]: STYLE.GOLD },
  [OrnamentCategory.SURAH_FRAME]: { [MushafVersion.V4]: STYLE.GOLD },
};

beforeEach(() => {
  useQuranStore.setState({
    versionDownloads: {
      [MushafVersion.V4]: { status: DownloadStatus.COMPLETE, progress: null },
    },
    ornamentResolved: resolvedBefore,
  });
});

// The page holder draws the bundled art once its pack's files are gone.
describe("an edition's page holder style", () => {
  it("goes with the deleted edition; the other records stay", () => {
    useQuranStore.getState().removeVersion(MushafVersion.V4);
    expect(useQuranStore.getState().ornamentResolved).toEqual({
      ...resolvedBefore,
      [OrnamentCategory.PAGE_HOLDER]: { [MushafVersion.V2]: STYLE.BLUE },
    });
  });

  it("is forgotten for one edition and category only", () => {
    useQuranStore.getState().forgetOrnamentResolved(OrnamentCategory.PAGE_HOLDER, MushafVersion.V4);
    expect(useQuranStore.getState().ornamentResolved).toEqual({
      ...resolvedBefore,
      [OrnamentCategory.PAGE_HOLDER]: { [MushafVersion.V2]: STYLE.BLUE },
    });
  });
});
