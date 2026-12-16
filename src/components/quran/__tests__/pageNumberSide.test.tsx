import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import PageNumber from "@/components/quran/PageNumber";
import { PAGE_NUMBER_PART } from "@/constants/Quran";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { PageSide } from "@/enums/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

type Props = Partial<Parameters<typeof PageNumber>[0]>;
const open = (props: Props) =>
  renderWithTheme(
    <PageNumber page={5} quranTheme={QuranTheme.SEPIA} version={MushafVersion.V4} {...props} />
  );
const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, { includeHiddenElements: true }).props.style);
const number = () => styleOf(PAGE_NUMBER_PART.HOLDER);
const plaque = () => styleOf(PAGE_NUMBER_PART.PLAQUE);

describe("PageNumber's side", () => {
  it("puts the number on a right page's outer side when no hizb sign is there", async () => {
    await open({ outer: PageSide.RIGHT });
    expect(number()).toMatchObject({ alignSelf: "flex-end" });
    expect(number().marginRight).toBeGreaterThan(0);
  });

  it("puts the number on a left page's outer side when no hizb sign is there", async () => {
    await open({ page: 6, outer: PageSide.LEFT });
    expect(number()).toMatchObject({ alignSelf: "flex-start" });
    expect(number().marginLeft).toBeGreaterThan(0);
  });

  it("gives the outer side to the hizb sign and the middle to the number", async () => {
    await open({ page: 6, rub: 4, outer: PageSide.LEFT });
    expect(plaque().left).toBeGreaterThan(0);
    expect(plaque().right).toBeUndefined();
    expect(number().alignSelf).toBeUndefined();
  });

  it("keeps Classic's places: the sign on the right, the number in the middle", async () => {
    await open({ page: 6, rub: 4, side: PageSide.SINGLE });
    expect(plaque().right).toBeGreaterThan(0);
    expect(number().alignSelf).toBeUndefined();
  });

  it("hides the number while its place is not yet known", async () => {
    await open({ outer: PageSide.RIGHT, holds: true });
    expect(number().opacity).toBe(0);
  });

  // Android's sign may not hang under the bar, so it steps in less; the
  // number at the outer side keeps the sign's inset and its own height.
  it("keeps the outer number in line with a sign that may not hang", async () => {
    const foot = { outer: PageSide.RIGHT, bottomInset: 48, hangRoom: 0 };
    await open({ ...foot, rub: 4 });
    const signInset = plaque().right;
    await open(foot);
    expect(number().marginRight).toBe(signInset);
    expect(number().transform).toEqual([{ translateY: 0 }]);
  });
});
