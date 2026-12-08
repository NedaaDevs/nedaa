import { act, fireEvent, screen } from "@testing-library/react-native";

import QuranVerse, {
  QURAN_VERSE_TEST_ID,
  VERSE_LINE,
  VERSE_SCALE,
} from "@/components/quran/QuranVerse";
import { sizeValuesOf } from "@/components/ui/text/sizing";
import { ayahEndMarker, QURAN_TEXT_FONT } from "@/constants/Quran";
import { BASMALA } from "@/constants/HisnVerses";
import { QURAN_VERSES } from "@/constants/QuranVerses.generated";
import { DownloadStatus } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import { hostNodesIn, lineRatioOf, styleOf, type HostElement } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import type { QuranRef } from "@/types/quran";
import { verseText } from "@/utils/quranVerse";

jest.mock("@/utils/appLogger");
jest.mock("@/components/quran/AyahImage", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  const AyahImage = ({
    surah,
    ayah,
    page,
    maxWidth,
  }: {
    surah: number;
    ayah: number;
    page: number;
    maxWidth: number;
  }) => <MockText testID="ayah-image">{`${surah}:${ayah}@${page}/${maxWidth}`}</MockText>;
  return { __esModule: true, default: AyahImage };
});

const KURSI: QuranRef = { surah: 2, from: 255, to: 255 };
const IKHLAS: QuranRef = { surah: 112, from: 1, to: 4 };
const SAFA: QuranRef = { surah: 2, from: 158, to: 158, lastWord: 6 };
const VERSE_ROOT = QURAN_VERSE_TEST_ID;
// The words a source types for a verse, drawn when the reference misfits.
const TYPED = "words as typed";

const downloaded = (on: boolean) => {
  const { currentVersion } = useQuranStore.getState();
  useQuranStore.setState({
    versionDownloads: on
      ? { [currentVersion]: { status: DownloadStatus.COMPLETE, progress: null } }
      : {},
  });
};

const layOut = async (width = 320) =>
  await act(() => {
    fireEvent(screen.getByTestId(VERSE_ROOT), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 100 } },
    });
  });

/** The verse's drawn text node, when it draws as text. */
const drawnText = (): HostElement =>
  hostNodesIn(screen.getByTestId(VERSE_ROOT)).find(
    (node) => typeof node.props.children === "string"
  )!;

beforeEach(() => downloaded(false));

describe("QuranVerse as text", () => {
  it("draws the verse in the Quran text font, with no tracking", async () => {
    await renderWithTheme(<QuranVerse verse={SAFA} typed={TYPED} size="xl" />);
    const style = styleOf(drawnText());
    expect(style.fontFamily).toBe(QURAN_TEXT_FONT);
    expect(style.letterSpacing).toBe(0);
  });

  it("draws the verse 15% larger than the words around it, on a taller line", async () => {
    await renderWithTheme(<QuranVerse verse={SAFA} typed={TYPED} size="xl" />);
    expect(styleOf(drawnText()).fontSize).toBe(
      Math.round(sizeValuesOf("xl").fontSize * VERSE_SCALE)
    );
    expect(VERSE_SCALE).toBe(1.15);
    expect(VERSE_LINE).toBe(1.9);
    expect(lineRatioOf(drawnText())).toBeCloseTo(VERSE_LINE, 1);
  });

  it("ends each whole ayah with its number", async () => {
    await renderWithTheme(<QuranVerse verse={IKHLAS} typed={TYPED} />);
    const drawn = drawnText().props.children as string;
    for (const n of [1, 2, 3, 4]) expect(drawn).toContain(ayahEndMarker(n));
  });

  it("gives a part of an ayah no number", async () => {
    await renderWithTheme(<QuranVerse verse={SAFA} typed={TYPED} />);
    expect(drawnText().props.children).toBe(verseText(SAFA, QURAN_VERSES));
  });

  it("reads the words alone to a screen reader", async () => {
    await renderWithTheme(<QuranVerse verse={SAFA} typed={TYPED} />);
    expect(screen.getByLabelText(verseText(SAFA, QURAN_VERSES)).props.testID).toBe(VERSE_ROOT);
  });
});

describe("QuranVerse as the basmala before a surah", () => {
  it("draws 1:1 as text with no number, even with the edition downloaded", async () => {
    downloaded(true);
    await renderWithTheme(<QuranVerse verse={BASMALA} typed={TYPED} />);
    await layOut();
    expect(screen.queryByTestId("ayah-image")).toBeNull();
    expect(drawnText().props.children).toBe(QURAN_VERSES["1:1"].text);
  });
});

describe("QuranVerse with a reference the table cannot quote", () => {
  it.each<[string, QuranRef]>([
    ["an ayah the table lacks", { surah: 2, from: 1, to: 1 }],
    ["a range that ends before it starts", { surah: 112, from: 4, to: 1 }],
    ["a last word past the ayah's end", { surah: 2, from: 158, to: 158, lastWord: 99 }],
    ["a first word after the last", { surah: 2, from: 158, to: 158, firstWord: 6, lastWord: 2 }],
  ])("draws the words as typed for %s, never a verse", async (_, ref) => {
    await renderWithTheme(<QuranVerse verse={ref} typed={TYPED} />);
    expect(screen.getByText(TYPED)).toBeTruthy();
    expect(screen.queryByTestId(VERSE_ROOT)).toBeNull();
  });
});

describe("QuranVerse as the edition's image", () => {
  it("draws each whole ayah from the downloaded edition, on its page", async () => {
    downloaded(true);
    await renderWithTheme(<QuranVerse verse={IKHLAS} typed={TYPED} />);
    await layOut();
    expect(screen.getAllByTestId("ayah-image").map((node) => node.props.children)).toEqual(
      [1, 2, 3, 4].map((n) => `112:${n}@${QURAN_VERSES[`112:${n}`].page}/320`)
    );
  });

  it("draws copyable text when selectable, even with the edition downloaded", async () => {
    downloaded(true);
    await renderWithTheme(<QuranVerse verse={IKHLAS} typed={TYPED} selectable />);
    await layOut();
    expect(screen.queryByTestId("ayah-image")).toBeNull();
    expect(drawnText().props.selectable).toBe(true);
  });

  it("waits for its width before drawing images", async () => {
    downloaded(true);
    await renderWithTheme(<QuranVerse verse={KURSI} typed={TYPED} />);
    expect(screen.queryByTestId("ayah-image")).toBeNull();
    expect(drawnText().props.children).toContain(QURAN_VERSES["2:255"].text);
  });

  it("keeps a part of an ayah as text, since an image would cut words", async () => {
    downloaded(true);
    await renderWithTheme(<QuranVerse verse={SAFA} typed={TYPED} />);
    await layOut();
    expect(screen.queryByTestId("ayah-image")).toBeNull();
    expect(drawnText().props.children).toBe(verseText(SAFA, QURAN_VERSES));
  });

  it("draws text when no edition is downloaded", async () => {
    await renderWithTheme(<QuranVerse verse={KURSI} typed={TYPED} />);
    await layOut();
    expect(screen.queryByTestId("ayah-image")).toBeNull();
    expect(drawnText().props.children).toContain(QURAN_VERSES["2:255"].text);
  });
});
