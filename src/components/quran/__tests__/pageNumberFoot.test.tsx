import { screen } from "@testing-library/react-native";

import PageNumber from "@/components/quran/PageNumber";
import { HIZB_MEDALLION_PART, PAGE_NUMBER_PART } from "@/constants/Quran";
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

const foot = (rub: number | null, hangRoom?: number) =>
  renderWithTheme(
    <PageNumber
      page={5}
      quranTheme={QuranTheme.NEDAA_LIGHT}
      version={MushafVersion.V4}
      rub={rub}
      bottomInset={FOOT}
      hangRoom={hangRoom}
    />
  );

describe("PageNumber's foot", () => {
  it("keeps the plaque and the number above a bar it may not hang into", async () => {
    await foot(1, 0);
    expect(styleOf(PAGE_NUMBER_PART.PLAQUE)).toMatchObject({ bottom: FOOT });
    expect(numberDrop()).toBe(0);
  });

  it("leaves the number where a page without a plaque has it", async () => {
    await foot(null, 0);
    expect(numberDrop()).toBe(0);
  });

  it("lets the plaque grow only upward when it may not hang", async () => {
    await foot(1, 0);
    const kept = styleOf(HIZB_MEDALLION_PART.ART).height;
    await foot(1);
    expect(styleOf(HIZB_MEDALLION_PART.ART).height).toBeGreaterThan(kept);
  });

  it("hangs into the foot's own room by default, as the Classic reader draws it", async () => {
    await foot(1);
    expect(styleOf(PAGE_NUMBER_PART.PLAQUE).bottom).toBeLessThan(FOOT);
    expect(numberDrop()).toBeGreaterThanOrEqual(0);
  });
});
