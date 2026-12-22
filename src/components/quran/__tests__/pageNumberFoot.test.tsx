import { screen } from "@testing-library/react-native";

import PageNumber from "@/components/quran/PageNumber";
import { HIZB_MAX_DROP, HIZB_MEDALLION_PART, PAGE_NUMBER_PART } from "@/constants/Quran";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

const FOOT = 48;
const hidden = { includeHiddenElements: true };
const styleOf = (testID: string) => screen.getByTestId(testID, hidden).props.style;
const numberDrop = () =>
  screen.getByLabelText(i18n.t("a11y.quran.page", { page: 5 })).props.style.transform[0].translateY;

const foot = (rub: number | null, plaqueBand?: number) =>
  renderWithTheme(
    <PageNumber
      page={5}
      quranTheme={QuranTheme.NEDAA_LIGHT}
      version={MushafVersion.V4}
      rub={rub}
      bottomInset={FOOT}
      plaqueBand={plaqueBand}
    />
  );

describe("PageNumber's foot", () => {
  it("keeps the plaque and the number above a bar when a band is kept for it", async () => {
    await foot(1, HIZB_MAX_DROP);
    expect(styleOf(PAGE_NUMBER_PART.PLAQUE)).toMatchObject({ bottom: FOOT });
    expect(numberDrop()).toBeLessThanOrEqual(HIZB_MAX_DROP);
  });

  it("leaves the number where a page without a plaque has it", async () => {
    await foot(null, HIZB_MAX_DROP);
    expect(numberDrop()).toBe(0);
  });

  it("draws the plaque as tall in the band as hanging into the foot's room", async () => {
    await foot(1);
    const hung = styleOf(HIZB_MEDALLION_PART.ART).height;
    await screen.unmount();
    await foot(1, HIZB_MAX_DROP);
    expect(styleOf(HIZB_MEDALLION_PART.ART).height).toBe(hung);
  });

  it("hangs into the foot's own room by default, as the Classic reader draws it", async () => {
    await foot(1);
    expect(styleOf(PAGE_NUMBER_PART.PLAQUE).bottom).toBe(FOOT - HIZB_MAX_DROP);
    expect(numberDrop()).toBeGreaterThanOrEqual(0);
  });
});
