import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import PageHeader, { PAGE_HEAD } from "@/components/quran/PageHeader";
import { PAGE_HEAD_LINE, PAGE_HEAD_LINE_GLYPH } from "@/constants/Quran";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize } from "@/enums/app";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { PageHeadForm } from "@/enums/quranReader";
import { usePreferencesStore } from "@/stores/preferences";
import { renderWithTheme } from "@/test-helpers/theme";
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
  props:
    { form?: typeof PageHeadForm.RULED } | { form: typeof PageHeadForm.LINE; inset?: number } = {}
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

afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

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

// PageHeader.ruled.test.tsx holds the ruled head's whole output.
describe("PageHeader, ruled", () => {
  it("draws the same head asked by name as unasked", async () => {
    await renderHead(PHONE);
    const unasked = screen.toJSON();
    await screen.unmount();
    await renderHead(PHONE, { form: PageHeadForm.RULED });
    expect(screen.toJSON()).toEqual(unasked);
  });
});

describe("PageHeader, one line", () => {
  const line = { form: PageHeadForm.LINE, inset: 21 } as const;

  it("is one line as high as the engine page's header band", async () => {
    await renderHead(PHONE, line);
    const head = screen.getByTestId(PAGE_HEAD, hidden);
    expect(styleOf(head)).toMatchObject({ height: PAGE_HEAD_LINE, direction: "ltr" });
    for (const glyph of [surahGlyph(), juzGlyph()]) {
      expect(styleOf(glyph)).toMatchObject({
        fontSize: PAGE_HEAD_LINE_GLYPH,
        lineHeight: PAGE_HEAD_LINE,
      });
    }
  });

  it("keeps its glyphs inside the band at the largest text size", async () => {
    usePreferencesStore.setState({ textSize: TextSize.MAX });
    expect(TEXT_SIZE_MULTIPLIERS[TextSize.MAX]).toBeGreaterThan(1);
    await renderHead(PHONE, line);
    for (const glyph of [surahGlyph(), juzGlyph()]) {
      expect(styleOf(glyph)).toMatchObject({
        fontSize: PAGE_HEAD_LINE_GLYPH,
        lineHeight: PAGE_HEAD_LINE,
      });
    }
    expect(styleOf(screen.getByTestId(PAGE_HEAD, hidden)).height).toBe(PAGE_HEAD_LINE);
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

  it("takes no top inset: the type refuses it", () => {
    const names = {
      surahName: "Al Imran",
      juz: JUZ,
      version: MushafVersion.V4,
      quranTheme: QuranTheme.LIGHT,
    };
    // @ts-expect-error the one-line head has no top inset
    const refused = <PageHeader {...names} form={PageHeadForm.LINE} topInset={8} />;
    // @ts-expect-error the ruled head has no side inset
    const alsoRefused = <PageHeader {...names} inset={8} />;
    expect([refused, alsoRefused]).toHaveLength(2);
  });
});
