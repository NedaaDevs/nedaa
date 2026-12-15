import { act, screen } from "@testing-library/react-native";

import PageNumber from "@/components/quran/PageNumber";
import { BUNDLED_ORNAMENT_META, HIZB_MEDALLION_PART, PAGE_NUMBER_PART } from "@/constants/Quran";
import {
  DownloadStatus,
  MushafVersion,
  OrnamentAsset,
  OrnamentCategory,
  QuranTheme,
} from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import { renderWithTheme } from "@/test-helpers/theme";
import { bundledOrnamentModule, ornamentThemeSlot } from "@/utils/quranOrnaments";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

// The page holder draws an edition's pack only while the pack is on the phone;
// otherwise the bundled art, at the bundled art's own measures.
const PACK_META = {
  version: "1",
  assets: { [OrnamentAsset.CARTOUCHE]: { aspect: 5 }, [OrnamentAsset.HIZB]: { aspect: 2 } },
};
const PACK_STYLE = "gold";
// A missing measure reads as NaN, which no closeness check passes.
const bundledAspect = (asset: OrnamentAsset) =>
  BUNDLED_ORNAMENT_META[OrnamentCategory.PAGE_HOLDER].assets[asset]?.aspect ?? Number.NaN;

const bundled = (asset: OrnamentAsset) =>
  bundledOrnamentModule(OrnamentCategory.PAGE_HOLDER, asset, ornamentThemeSlot(QuranTheme.SEPIA));
const art = (testID: string) => screen.getByTestId(testID, { includeHiddenElements: true }).props;
const aspectOf = (testID: string) => {
  const { width, height } = art(testID).style;
  return width / height;
};

const openPage = async (resolved: string | undefined) => {
  useQuranStore.setState({
    versionDownloads: {
      [MushafVersion.V4]: { status: DownloadStatus.COMPLETE, progress: null },
    },
    ornamentStyle: {},
    ornamentResolved: { [OrnamentCategory.PAGE_HOLDER]: { [MushafVersion.V4]: resolved } },
    ornamentMeta: { [OrnamentCategory.PAGE_HOLDER]: PACK_META },
  });
  await renderWithTheme(
    <PageNumber page={10} rub={4} quranTheme={QuranTheme.SEPIA} version={MushafVersion.V4} />
  );
};

describe("the page holder's art", () => {
  it("draws the edition's pack while it is on the phone", async () => {
    await openPage(PACK_STYLE);
    expect(art(PAGE_NUMBER_PART.CARTOUCHE).source).toEqual({
      uri: expect.stringContaining(`quran/${MushafVersion.V4}/ornaments/`),
    });
    expect(aspectOf(PAGE_NUMBER_PART.CARTOUCHE)).toBeCloseTo(5);
    expect(aspectOf(HIZB_MEDALLION_PART.ART)).toBeCloseTo(2);
  });

  it("draws the bundled art once the edition is deleted", async () => {
    await openPage(PACK_STYLE);
    await act(() => useQuranStore.getState().removeVersion(MushafVersion.V4));
    expect(art(PAGE_NUMBER_PART.CARTOUCHE).source).toBe(bundled(OrnamentAsset.CARTOUCHE));
    expect(art(HIZB_MEDALLION_PART.ART).source).toBe(bundled(OrnamentAsset.HIZB));
    expect(aspectOf(PAGE_NUMBER_PART.CARTOUCHE)).toBeCloseTo(
      bundledAspect(OrnamentAsset.CARTOUCHE)
    );
    expect(aspectOf(HIZB_MEDALLION_PART.ART)).toBeCloseTo(bundledAspect(OrnamentAsset.HIZB));
  });

  it("draws the bundled art at its own measures when the pack never came", async () => {
    await openPage(undefined);
    expect(art(PAGE_NUMBER_PART.CARTOUCHE).source).toBe(bundled(OrnamentAsset.CARTOUCHE));
    expect(art(HIZB_MEDALLION_PART.ART).source).toBe(bundled(OrnamentAsset.HIZB));
    expect(aspectOf(PAGE_NUMBER_PART.CARTOUCHE)).toBeCloseTo(
      bundledAspect(OrnamentAsset.CARTOUCHE)
    );
    expect(aspectOf(HIZB_MEDALLION_PART.ART)).toBeCloseTo(bundledAspect(OrnamentAsset.HIZB));
  });
});
