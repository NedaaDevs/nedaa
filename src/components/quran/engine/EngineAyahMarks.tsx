import type { Dress, Marker, PageApi, QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { Fragment, useEffect, useState, type RefObject } from "react";
import { Animated, PixelRatio, Platform, StyleSheet } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";

import BookmarkRibbonTab from "@/components/quran/BookmarkRibbonTab";
import MutashabihatDot from "@/components/quran/MutashabihatDot";
import { useEngineMutashabihat } from "@/components/quran/engine/useEngineMutashabihat";
import { QURAN_UI_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";
import type { PageSide } from "@/enums/quranReader";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useEngineDevAids } from "@/stores/engineDevAids";
import type { Bookmark } from "@/stores/quranBookmarks";
import {
  BOOKMARK_WASH_RADIUS,
  bookmarkInk,
  bookmarkTabPlace,
  bookmarkWashOpacity,
  type InkSpan,
} from "@/utils/bookmarkMarker";
import { markInView, similarDotY } from "@/utils/engineMarkView";
import { isZoomedIn } from "@/utils/engineZoom";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-engine");

// Ayahs, at a view width, whose tab was dropped: each is logged once a run.
const droppedTabs = new Set<string>();

export const ENGINE_AYAH_MARKS = "engine-ayah-marks";
export const ENGINE_BOOKMARK_WASH = "engine-bookmark-wash";
export const ENGINE_MARK_LINE = "engine-mark-line";

// How long the marks take to fade out on a zoom and back in on its reset.
const FADE_MS = 150;

type MarkFacts = { marks: Marker[]; ink: InkSpan | null };

type MarkApi = Pick<PageApi, "ayahMarksView" | "currentLayout" | "lines" | "wordBoundsView">;

// Engine px per view unit: Android px are dp times the density.
const density = () => (Platform.OS === "android" ? PixelRatio.get() : 1);

// The page's ayah marks and the span of its ink, in view units. A line runs
// from its first word at the right to its last word or medallion at the left.
const readMarkFacts = async (api: MarkApi): Promise<MarkFacts> => {
  const [raw, fit] = await Promise.all([api.ayahMarksView(), api.currentLayout()]);
  if (!fit) return { marks: [], ink: null };
  const marks = raw.map((m) => markInView(m, fit, density()));
  const lines = (await api.lines()).filter((l) => !l.isHeader && l.nWords > 0);
  const ends = await Promise.all(
    lines.map((l) =>
      Promise.all([api.wordBoundsView(l.firstWord), api.wordBoundsView(l.firstWord + l.nWords - 1)])
    )
  );
  const rights = ends.flatMap(([first]) => (first ? [first.x1] : []));
  const lefts = ends.flatMap(([, last]) => (last ? [last.x0] : []));
  if (!rights.length || !lefts.length) return { marks, ink: null };
  const ink = {
    left: Math.min(...lefts, ...marks.map((m) => m.cx - m.r)),
    right: Math.max(...rights, ...marks.map((m) => m.cx + m.r)),
  };
  return { marks, ink };
};

type EngineAyahMarksProps = {
  viewRef: RefObject<QvpPageViewHandle | null>;
  page: number;
  loadedPage: number | null;
  loads: number;
  zoom: number;
  // The page view's size and line spacing: the marks move when they change.
  viewWidth: number;
  viewHeight: number;
  spacing: number | "fill";
  dress: Dress | null;
  // Which leaf of a spread the page is: its tab hangs in the outer margin.
  side: PageSide;
  quranTheme: QuranThemeType;
  // The similar-verse dot's ink on this page.
  similarInk: string;
  bookmarks: readonly Bookmark[];
};

// Bookmark washes and tabs and similar-verse dots, drawn in one Svg. Zoom 1
// only: the engine reports zoom but not pan, and has no per-medallion fill.
const EngineAyahMarks = ({
  viewRef,
  page,
  loadedPage,
  loads,
  zoom,
  viewWidth,
  viewHeight,
  spacing,
  dress,
  side,
  quranTheme,
  similarInk,
  bookmarks,
}: EngineAyahMarksProps) => {
  const markLines = useEngineDevAids((s) => s.markLines) && __DEV__;
  const similar = useEngineMutashabihat(page);
  const wanted = bookmarks.length > 0 || similar.size > 0 || markLines;
  const unzoomed = !isZoomedIn(zoom);
  const still = useReducedMotion();
  const [facts, setFacts] = useState<MarkFacts | null>(null);
  const [opacity] = useState(() => new Animated.Value(unzoomed ? 1 : 0));

  useEffect(() => {
    const fade = Animated.timing(opacity, {
      toValue: unzoomed ? 1 : 0,
      duration: still ? 0 : FADE_MS,
      useNativeDriver: true,
    });
    fade.start();
    return () => fade.stop();
  }, [opacity, unzoomed, still]);

  useEffect(() => {
    const api = viewRef.current;
    if (!wanted || !unzoomed || loadedPage !== page || !api) return;
    let live = true;
    readMarkFacts(api)
      .then((next) => live && setFacts(next))
      .catch((error: unknown) => {
        log.w("Marks", `Ayah marks not read on page ${page}: ${String(error)}`);
        if (live) setFacts(null);
      });
    return () => {
      live = false;
    };
  }, [wanted, unzoomed, viewRef, page, loadedPage, loads, viewWidth, viewHeight, spacing, dress]);

  useEffect(() => {
    const ink = facts?.ink;
    if (!ink) return;
    const width = Math.round(viewWidth);
    for (const b of bookmarks) {
      const key = `${b.surah}:${b.ayah}@${width}`;
      const mark = facts.marks.find((m) => m.surah === b.surah && m.ayah === b.ayah);
      if (!mark || droppedTabs.has(key)) continue;
      if (bookmarkTabPlace({ cy: mark.cy, ink, viewWidth, side })) continue;
      droppedTabs.add(key);
      log.w("Marks", `Tab for ${b.surah}:${b.ayah} on page ${page}: no room at width ${width}`);
    }
  }, [facts, bookmarks, viewWidth, side, page]);

  if (!wanted || !facts) return null;
  const markOf = new Map(facts.marks.map((m) => [`${m.surah}:${m.ayah}`, m]));
  const ink = facts.ink;

  return (
    // Stays mounted while zoomed, faded out, so the marks return in place.
    <Animated.View
      testID={ENGINE_AYAH_MARKS}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.layer, { opacity }]}>
      <Svg width="100%" height="100%">
        {bookmarks.map((b) => {
          const mark = markOf.get(`${b.surah}:${b.ayah}`);
          if (!mark) return null;
          const r = mark.r * BOOKMARK_WASH_RADIUS;
          const place =
            ink === null ? null : bookmarkTabPlace({ cy: mark.cy, ink, viewWidth, side });
          return (
            <Fragment key={`${b.surah}:${b.ayah}`}>
              <Circle
                testID={ENGINE_BOOKMARK_WASH}
                cx={mark.cx}
                cy={mark.cy}
                r={r}
                fill={bookmarkInk(b.color, quranTheme)}
                fillOpacity={bookmarkWashOpacity(quranTheme)}
              />
              {place ? (
                <BookmarkRibbonTab color={b.color} quranTheme={quranTheme} place={place} />
              ) : null}
            </Fragment>
          );
        })}
        {facts.marks
          .filter((m) => similar.has(`${m.surah}:${m.ayah}`))
          .map((m) => (
            <MutashabihatDot
              key={`similar-${m.surah}:${m.ayah}`}
              centreX={m.cx}
              centreY={similarDotY(m)}
              colour={similarInk}
            />
          ))}
        {markLines
          ? facts.marks.map((m) => (
              <Line
                key={`line-${m.surah}:${m.ayah}`}
                testID={ENGINE_MARK_LINE}
                x1={0}
                x2="100%"
                y1={m.cy}
                y2={m.cy}
                stroke={QURAN_UI_COLORS.accent}
                strokeWidth={1}
              />
            ))
          : null}
      </Svg>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  // Engine units are physical: x runs from the view's left in either direction.
  layer: { ...StyleSheet.absoluteFill, direction: "ltr" },
});

export default EngineAyahMarks;
