// jest mock of @quran.ws/qvp-react-native: the view renders a plain View that
// records its props and reports a page load; the page API is jest.fn()s a
// suite sets with qvpApi.
import {
  forwardRef,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  type ForwardedRef,
} from "react";
import { View } from "react-native";

const IDENTITY_FIT = { fitScale: 1, fitX: 0, fitY: 0 };

export const qvpApi = {
  divisions: jest.fn(async (): Promise<unknown[]> => []),
  lines: jest.fn(async (): Promise<unknown[]> => []),
  wordBoundsView: jest.fn(async (_word?: number): Promise<unknown> => null),
  ayahMarksView: jest.fn(async (): Promise<unknown[]> => []),
  // Called with the page the view shows, so a suite can vary it per page.
  layoutLineSpacingToFill: jest.fn(async (_page?: number) => 1),
  decorations: jest.fn(async (): Promise<unknown[]> => []),
  hitTestView: jest.fn(async (_x: number, _y: number, _opts?: unknown): Promise<unknown> => null),
  findWord: jest.fn(async (_surah: number, _ayah: number, _word: number) => -1),
  word: jest.fn(async (_word: number): Promise<unknown> => null),
  wordForm: jest.fn(async (_word: number, _form?: string) => ""),
  // Called with the page the view shows, as layoutLineSpacingToFill is.
  words: jest.fn(async (_page?: number): Promise<unknown[]> => []),
  // The letter layer the engine took; false is a refused or absent layer.
  hasLetters: jest.fn(async () => true),
  attachLetters: jest.fn(async (_uri: string) => true),
  // The fit that takes engine px to view units; none until a page lays out.
  currentLayout: jest.fn(async (): Promise<unknown> => IDENTITY_FIT),
  ayahs: jest.fn(async (): Promise<unknown[]> => []),
  surahHeadersView: jest.fn(async (): Promise<unknown[]> => []),
  text: jest.fn(async (_target?: unknown, _opts?: unknown) => ""),
};

export const resetQvpApi = (): void => {
  qvpApi.divisions.mockReset().mockResolvedValue([]);
  qvpApi.lines.mockReset().mockResolvedValue([]);
  qvpApi.wordBoundsView.mockReset().mockResolvedValue(null);
  qvpApi.ayahMarksView.mockReset().mockResolvedValue([]);
  qvpApi.layoutLineSpacingToFill.mockReset().mockResolvedValue(1);
  qvpApi.decorations.mockReset().mockResolvedValue([]);
  qvpApi.hitTestView.mockReset().mockResolvedValue(null);
  qvpApi.findWord.mockReset().mockResolvedValue(-1);
  qvpApi.word.mockReset().mockResolvedValue(null);
  qvpApi.wordForm.mockReset().mockResolvedValue("");
  qvpApi.words.mockReset().mockResolvedValue([]);
  qvpApi.hasLetters.mockReset().mockResolvedValue(true);
  qvpApi.attachLetters.mockReset().mockResolvedValue(true);
  qvpApi.currentLayout.mockReset().mockResolvedValue(IDENTITY_FIT);
  qvpApi.ayahs.mockReset().mockResolvedValue([]);
  qvpApi.surahHeadersView.mockReset().mockResolvedValue([]);
  qvpApi.text.mockReset().mockResolvedValue("");
};

/** A printed line in page units, as a passage's layout states it. */
const PRINTED_LINE = 30;

type MockPassage = {
  height: number;
  rows: { y0: number; y1: number }[];
  words?: { ayah: number; x0: number; x1: number }[];
};

// The passage view's answer: what it lays out for a line height and a run of
// ayahs, or null for a passage that fails to draw.
export const qvpPassage = {
  layout: jest.fn(
    (_lineHeight: number, _run: { from: number; to: number }): MockPassage | null => null
  ),
};

type MockPassageProps = {
  lineHeight?: number;
  from?: number;
  to?: number;
  onPassageLayout?: (e: unknown) => void;
  onError?: (e: { message: string }) => void;
  [prop: string]: unknown;
};

export const QvpPassageView = (props: MockPassageProps) => {
  const { lineHeight = 0, from = 0, to = from, onPassageLayout, onError } = props;
  const report = useEffectEvent(() => {
    const laid = qvpPassage.layout(lineHeight, { from, to });
    if (laid)
      onPassageLayout?.({
        words: [],
        ...laid,
        scale: lineHeight / PRINTED_LINE,
        printedLineSpacing: PRINTED_LINE,
      });
    else onError?.({ message: "no passage" });
  });
  useEffect(() => report(), [lineHeight, from, to]);
  return <View testID="qvp-passage-view" {...props} />;
};

type MockViewProps = {
  pageUri?: string;
  dress?: unknown;
  onDressChanged?: (e: { info: unknown }) => void;
  onPageLoad?: (e: { page: number; width: number; height: number; loadMs: number }) => void;
  [prop: string]: unknown;
};

const pageOf = (uri?: string) => Number(/(\d{3})\.qvp$/.exec(uri ?? "")?.[1] ?? 0);

// Typed apart from forwardRef, whose prop mapping loses the named props.
const MockPageView = (props: MockViewProps, ref: ForwardedRef<unknown>) => {
  const { onPageLoad, pageUri } = props;
  useImperativeHandle(
    ref,
    () => ({
      tag: () => 1,
      ...qvpApi,
      layoutLineSpacingToFill: () => qvpApi.layoutLineSpacingToFill(pageOf(pageUri)),
      words: () => qvpApi.words(pageOf(pageUri)),
    }),
    [pageUri]
  );
  useEffect(() => {
    onPageLoad?.({ page: pageOf(pageUri), width: 345, height: 550, loadMs: 1 });
  }, [onPageLoad, pageUri]);
  const { dress, onDressChanged } = props;
  const reportDress = useEffectEvent(() => onDressChanged?.({ info: null }));
  useEffect(() => {
    if (dress) reportDress();
  }, [dress]);
  return <View testID="qvp-page-view" {...props} />;
};
export const QvpPageView = forwardRef(MockPageView);
QvpPageView.displayName = "QvpPageView";

export const useQvp = () => ({ ref: { current: null }, tag: () => 1, ...qvpApi });

export const QvpOrnaments = {
  load: jest.fn(async () => ({ id: 1, list: [], count: 0, free: jest.fn() })),
};

export const T = { ayah: (s: number, a: number) => ({ target: 2, a: s, b: a }) };
export const DIVISION = { JUZ: 0, HIZB: 1, NISF: 2, RUBU_AL_HIZB: 3 } as const;
export const DECORATION = { AYAH_MARK: 0, SURAH_NAME: 1, BASMALAH: 2, OTHER: 255 } as const;
// The engine's swipe defaults, as its header states them.
export const DEFAULTS = { SWIPE_AXIS_RATIO: 1.5, SWIPE_DISTANCE: 40, SWIPE_VELOCITY: 500 };
export const LAYER = { BASE: 0, THEME: 10, HIGHLIGHT: 50, SELECTION: 60, TOP: 100 } as const;
export const LETTER_PART = { ALL: 0, BODY_AND_DOTS: 1, MARKS: 2 } as const;
export const Sel = {
  letter: (a: number, b: number, c: number) => ({ selector: 16, a, b, c }),
  letterMark: (a: number, b: number, c: number) => ({ selector: 17, a, b, c }),
};

// A hit's word or decoration index for none, as both native sides send it.
export const NONE = -1;

// A hit on word 4 of 2:255, inside the word's ink unless told otherwise.
export const engineHit = (over: Partial<Record<string, unknown>> = {}) => ({
  word: 7,
  path: 0,
  decoration: NONE,
  line: 3,
  distance: 0,
  isExact: true,
  wordKey: "2:255:4",
  ayahKey: "2:255",
  ...over,
});

export default QvpPageView;
