import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import PageHeader from "@/components/quran/PageHeader";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { renderWithTheme } from "@/test-helpers/theme";

const mockWindow = { width: 430, height: 932 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 3, fontScale: 1 }),
}));

type Rendered = {
  type: string;
  props: Record<string, unknown>;
  children: (Rendered | string)[] | null;
};
type Drawn = {
  type: string;
  style: Record<string, unknown>;
  role?: unknown;
  label?: unknown;
  text?: string;
  children?: Drawn[];
};

// What a rendered node hands the screen: its type, its whole style, what it
// says to a screen reader, its text and its children.
const drawn = (node: Rendered): Drawn => {
  const kids = node.children ?? [];
  const text = kids.filter((c): c is string => typeof c === "string").join("");
  const children = kids.filter((c): c is Rendered => typeof c === "object").map(drawn);
  return {
    type: node.type,
    style: (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>,
    ...(node.props.accessibilityRole ? { role: node.props.accessibilityRole } : {}),
    ...(node.props.accessibilityLabel !== undefined
      ? { label: node.props.accessibilityLabel }
      : {}),
    ...(text ? { text } : {}),
    ...(children.length ? { children } : {}),
  };
};

// The head is the one child of the theme wrapper.
const head = () => drawn(screen.toJSON() as unknown as Rendered).children?.[0];

// Every value below is written out, never imported from the code under test:
// this suite holds the old reader's head still, so a changed constant fails it.

// Only a phone draws the hairline rule, held either way.
const WINDOWS = [
  { device: "phone", width: 430, height: 932, ruled: true },
  { device: "phone sideways", width: 932, height: 430, ruled: true },
  { device: "iPad upright", width: 834, height: 1210, ruled: false },
  { device: "iPad sideways", width: 1210, height: 834, ruled: false },
] as const;
// The glyphs are the mushaf's in every language; only the spoken labels change.
const LANGUAGES = [
  {
    language: AppLocale.EN,
    direction: "ltr",
    spoken: "Page , Surah Al Imran, Juz 4",
    surah: "Surah Ali 'Imran",
    juz: "Part 4",
  },
  {
    language: AppLocale.AR,
    direction: "rtl",
    spoken: "صفحة ، سورة Al Imran، الجزء ٤",
    surah: "سُورَةُ آلِ عِمْرَانَ",
    juz: "الجُزْءُ الرَّابِعُ",
  },
] as const;
const THEMES = [
  { name: "light", theme: QuranTheme.LIGHT, ink: "#1A1A1A", rule: "#9A8030" },
  { name: "sepia", theme: QuranTheme.SEPIA, ink: "#2C1810", rule: "#B1933F" },
  { name: "dark", theme: QuranTheme.DARK, ink: "#E4E6EA", rule: "#8A7438" },
  { name: "Nedaa light", theme: QuranTheme.NEDAA_LIGHT, ink: "#1C1C1C", rule: "#1C5D7D" },
  { name: "Nedaa Night", theme: QuranTheme.NEDAA_DARK, ink: "#DEDFE1", rule: "#C9A84B" },
] as const;

const STATES = WINDOWS.flatMap((w) =>
  LANGUAGES.flatMap((l) => THEMES.map((t) => ({ ...w, ...l, ...t })))
);
type State = (typeof STATES)[number];

const glyph = (
  s: State,
  fontFamily: string,
  label: string,
  text: string,
  lift?: number
): Drawn => ({
  type: "Text",
  style: {
    color: s.ink,
    fontFamily,
    fontWeight: "400",
    fontSize: 20,
    lineHeight: 30,
    writingDirection: s.direction,
    includeFontPadding: false,
    ...(lift === undefined ? {} : { transform: [{ translateY: lift }] }),
  },
  label,
  text,
});

// The ruled head, written out in full: the surah on the physical left, the juz
// on the physical right lifted 2 pt, and the rule 6 pt under them.
const ruledHead = (s: State): Drawn => ({
  type: "View",
  style: {
    flexDirection: "column",
    paddingRight: 12,
    paddingLeft: 12,
    paddingTop: 4,
    marginTop: 0,
  },
  role: "header",
  label: s.spoken,
  children: [
    {
      type: "View",
      style: { position: "relative", justifyContent: "center" },
      children: [
        {
          type: "View",
          style: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            direction: "ltr",
          },
          children: [
            glyph(s, "SurahNames-v4", s.surah, "surah003 surah-icon"),
            glyph(s, "QuranCommon", s.juz, "juz004", -2),
          ],
        },
      ],
    },
    ...(s.ruled
      ? [
          {
            type: "View",
            style: { height: 1, marginTop: 6, backgroundColor: s.rule, opacity: 0.28 },
          },
        ]
      : []),
  ],
});

// The app's language: the spoken labels and each glyph's writing direction.
const speak = async (language: AppLocale) => {
  useAppStore.setState({ locale: language });
  await i18n.changeLanguage(language);
};

afterAll(() => speak(AppLocale.EN));

describe("PageHeader, the ruled head a page gets unasked", () => {
  it.each(STATES)("$device, $language, $name", async (s) => {
    Object.assign(mockWindow, { width: s.width, height: s.height });
    await speak(s.language);
    await renderWithTheme(
      <PageHeader
        surahName="Al Imran"
        surahNumber={3}
        juz={4}
        version={MushafVersion.V4}
        quranTheme={s.theme}
      />
    );
    expect(head()).toEqual(ruledHead(s));
  });

  it("moves down by the top inset a flush page gives it", async () => {
    Object.assign(mockWindow, { width: 430, height: 932 });
    await speak(AppLocale.EN);
    await renderWithTheme(
      <PageHeader
        surahName="Al Imran"
        surahNumber={3}
        juz={4}
        version={MushafVersion.V4}
        quranTheme={QuranTheme.LIGHT}
        topInset={47}
      />
    );
    const flush = ruledHead(STATES[0]);
    expect(head()).toEqual({ ...flush, style: { ...flush.style, marginTop: 47 } });
  });

  // A page still downloading: no surah number and no juz, so no glyphs.
  it("draws no glyphs and keeps the surah's spoken name while the page has no numbers", async () => {
    Object.assign(mockWindow, { width: 430, height: 932 });
    await speak(AppLocale.EN);
    await renderWithTheme(
      <PageHeader
        surahName="Al Imran"
        juz={null}
        version={MushafVersion.V4}
        quranTheme={QuranTheme.LIGHT}
      />
    );
    const plain = (label: string) => ({
      type: "Text",
      style: {
        color: "#1A1A1A",
        fontWeight: "400",
        fontSize: 14,
        writingDirection: "ltr",
        includeFontPadding: false,
      },
      label,
    });
    const full = ruledHead(STATES[0]);
    const row = full.children![0].children![0];
    expect(head()).toEqual({
      ...full,
      label: "Page , Surah Al Imran, Juz ",
      children: [
        {
          ...full.children![0],
          children: [{ ...row, children: [plain("Surah Al Imran"), plain("")] }],
        },
        full.children![1],
      ],
    });
  });
});
