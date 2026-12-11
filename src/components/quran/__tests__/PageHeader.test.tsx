import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import PageHeader, { PAGE_HEAD } from "@/components/quran/PageHeader";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { PageHeadForm } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { ENGINE_PAGE_HEADER, ENGINE_PAGE_HEADER_GLYPH } from "@/utils/enginePageBox";
import { headerJuzLabel } from "@/utils/juz";
import { headerSurahLabel, juzNameLigature, surahNameLigature } from "@/utils/surahName";

const mockWindow = { width: 430, height: 932 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 3, fontScale: 1 }),
}));

const PHONE = { width: 430, height: 932 };
const IPAD = { width: 834, height: 1210 };
const SURAH = 3;
const JUZ = 4;

const renderHead = async (
  window: { width: number; height: number },
  props: { form?: PageHeadForm; inset?: number } = {}
) => {
  Object.assign(mockWindow, window);
  await renderWithTheme(
    <PageHeader
      surahName="Al Imran"
      surahNumber={SURAH}
      juz={JUZ}
      version={MushafVersion.V4}
      quranTheme={QuranTheme.LIGHT}
      {...props}
    />
  );
};

const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const hidden = { includeHiddenElements: true };
const surahGlyph = () => screen.getByText(surahNameLigature(SURAH, MushafVersion.V4) ?? "", hidden);
const juzGlyph = () => screen.getByText(juzNameLigature(JUZ) ?? "", hidden);

type Node = { props: { style?: unknown }; children: (Node | string)[] | null };
// Every 1 pt high view in the rendered tree: the hairline rule.
const rulesIn = (node: Node): Node[] => [
  ...(styleOf(node)?.height === 1 ? [node] : []),
  ...(node.children ?? []).filter((c): c is Node => typeof c === "object").flatMap(rulesIn),
];
const rules = () => rulesIn(screen.toJSON() as unknown as Node);

describe("PageHeader, ruled", () => {
  it("is the form a page gets unasked", async () => {
    await renderHead(PHONE);
    expect(styleOf(surahGlyph())).toMatchObject({ fontSize: 20, lineHeight: 30 });
    expect(styleOf(juzGlyph())).toMatchObject({
      fontSize: 20,
      lineHeight: 30,
      transform: [{ translateY: -2 }],
    });
  });

  it("speaks as a header naming the surah and the juz", async () => {
    await renderHead(PHONE, { form: PageHeadForm.RULED });
    const label = i18n.t("a11y.quran.pageInfo", { page: "", surah: "Al Imran", juz: JUZ });
    expect(screen.getByLabelText(label)).toHaveProp("accessibilityRole", "header");
    expect(screen.getByLabelText(headerSurahLabel(SURAH))).toBeTruthy();
    expect(screen.getByLabelText(headerJuzLabel(JUZ))).toBeTruthy();
  });

  it("draws its rule on a phone and none on a large screen", async () => {
    await renderHead(PHONE);
    expect(rules()).toHaveLength(1);
    await screen.unmount();
    await renderHead(IPAD);
    expect(rules()).toHaveLength(0);
  });
});

describe("PageHeader, one line", () => {
  const line = { form: PageHeadForm.LINE, inset: 21 };

  it("is one line as high as the engine page's header band", async () => {
    await renderHead(PHONE, line);
    const head = screen.getByTestId(PAGE_HEAD, hidden);
    expect(styleOf(head)).toMatchObject({ height: ENGINE_PAGE_HEADER, direction: "ltr" });
    for (const glyph of [surahGlyph(), juzGlyph()]) {
      expect(styleOf(glyph)).toMatchObject({
        fontSize: ENGINE_PAGE_HEADER_GLYPH,
        lineHeight: ENGINE_PAGE_HEADER,
      });
    }
  });

  it("insets the names to the page's ink", async () => {
    await renderHead(PHONE, line);
    const head = styleOf(screen.getByTestId(PAGE_HEAD, hidden));
    expect(head.paddingLeft ?? head.paddingHorizontal).toBe(21);
    expect(head.paddingRight ?? head.paddingHorizontal).toBe(21);
  });

  it("has no rule on a phone or a large screen", async () => {
    await renderHead(PHONE, line);
    expect(rules()).toHaveLength(0);
    await screen.unmount();
    await renderHead(IPAD, line);
    expect(rules()).toHaveLength(0);
  });

  it("lifts the juz glyph, which sits low in its em box", async () => {
    await renderHead(PHONE, line);
    expect(styleOf(juzGlyph()).transform).toEqual([{ translateY: -1.5 }]);
    expect(styleOf(surahGlyph()).transform).toBeUndefined();
  });

  it("is for the eye only: its page speaks the surah and the juz", async () => {
    await renderHead(PHONE, line);
    expect(screen.queryByTestId(PAGE_HEAD)).toBeNull();
    const head = screen.getByTestId(PAGE_HEAD, hidden);
    expect(head.props.accessibilityElementsHidden).toBe(true);
    expect(head.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(screen.queryByLabelText(headerSurahLabel(SURAH), hidden)).toBeNull();
  });
});
