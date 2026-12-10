import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import PageHeader from "@/components/quran/PageHeader";
import PageNumber from "@/components/quran/PageNumber";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { renderWithTheme } from "@/test-helpers/theme";
import { ENGINE_PAGE_FOOTER, enginePageHeader } from "@/utils/enginePageBox";
import { ReaderLayoutMode } from "@/utils/readerSpread";

const mockWindow = { width: 430, height: 932 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 3, fontScale: 1 }),
}));

const mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
}));

type Node = { type: string; props: { style?: unknown }; children: (Node | string)[] | null };
type Style = Record<string, unknown>;

const num = (...values: unknown[]): number =>
  (values.find((v) => typeof v === "number") as number | undefined) ?? 0;

// Height a rendered tree takes, from its heights, line heights, padding and
// margin; absolute children take no room.
const heightOf = (node: Node): number => {
  const s = (StyleSheet.flatten(node.props.style as never) ?? {}) as Style;
  const margin =
    num(s.marginTop, s.marginVertical, s.margin) + num(s.marginBottom, s.marginVertical, s.margin);
  if (typeof s.height === "number") return s.height + margin;
  if (node.type === "Text") {
    if (typeof s.lineHeight !== "number") throw new Error("text without a line height");
    return s.lineHeight + margin;
  }
  const kids = (node.children ?? [])
    .filter((c): c is Node => typeof c === "object")
    .filter(
      (c) =>
        (StyleSheet.flatten(c.props.style as never) as Style | undefined)?.position !== "absolute"
    )
    .map(heightOf);
  const row = String(s.flexDirection ?? "column").startsWith("row");
  const inner = row ? Math.max(0, ...kids) : kids.reduce((a, b) => a + b, 0);
  const padding =
    num(s.paddingTop, s.paddingVertical, s.padding) +
    num(s.paddingBottom, s.paddingVertical, s.padding);
  return padding + inner + margin;
};

const renderedHeight = () => heightOf(screen.toJSON() as unknown as Node);

const headerIn = async (width: number, height: number) => {
  Object.assign(mockWindow, { width, height });
  await renderWithTheme(
    <PageHeader
      surahName="Al-Baqarah"
      surahNumber={2}
      juz={1}
      version={MushafVersion.V4}
      quranTheme={QuranTheme.LIGHT}
    />
  );
  return renderedHeight();
};

const footerWith = async (bottomInset: number) => {
  mockInsets.bottom = bottomInset;
  await renderWithTheme(
    <PageNumber page={3} version={MushafVersion.V4} quranTheme={QuranTheme.LIGHT} />
  );
  return renderedHeight();
};

afterEach(() => {
  mockInsets.bottom = 0;
});

describe("engine page bands match today's header and page number", () => {
  it("phone header, rule included", async () => {
    expect(await headerIn(430, 932)).toBe(enginePageHeader(ReaderLayoutMode.PHONE));
  });

  it.each([ReaderLayoutMode.SINGLE, ReaderLayoutMode.SPREAD])(
    "large-screen header, no rule: %s",
    async (mode) => {
      expect(await headerIn(1194, 834)).toBe(enginePageHeader(mode));
    }
  );

  it("page number band, without the bottom inset", async () => {
    expect(await footerWith(0)).toBe(ENGINE_PAGE_FOOTER);
  });

  it("page number band grows by the bottom inset the pager takes off", async () => {
    expect(await footerWith(34)).toBe(ENGINE_PAGE_FOOTER + 34);
  });
});
