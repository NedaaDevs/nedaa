import type { Dress, Marker, PageApi, QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { Fragment, useEffect, useState, type RefObject } from "react";
import { Animated, PixelRatio, Platform, StyleSheet, View } from "react-native";

import BookmarkRibbonTab from "@/components/quran/BookmarkRibbonTab";
import MutashabihatDot from "@/components/quran/MutashabihatDot";
import { useEngineMutashabihat } from "@/components/quran/engine/useEngineMutashabihat";
import { QURAN_UI_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useEngineDevAids } from "@/stores/engineDevAids";
import type { Bookmark } from "@/stores/quranBookmarks";
import { BOOKMARK_WASH_RADIUS, bookmarkTabPlace, bookmarkWash } from "@/utils/bookmarkMarker";
import { markInView } from "@/utils/engineMarkView";
import { isZoomedIn } from "@/utils/engineZoom";

export const ENGINE_AYAH_MARKS = "engine-ayah-marks";
export const ENGINE_BOOKMARK_WASH = "engine-bookmark-wash";
export const ENGINE_MARK_LINE = "engine-mark-line";

// How long the marks take to fade out on a zoom and back in on its reset.
const FADE_MS = 150;

type MarkFacts = { marks: Marker[]; columnEdge: number | null };

type MarkApi = Pick<PageApi, "ayahMarksView" | "currentLayout" | "lines" | "wordBoundsView">;

// Engine px per view unit: Android px are dp times the density.
const density = () => (Platform.OS === "android" ? PixelRatio.get() : 1);

// The page's ayah marks and its text column's right edge, in view units.
// A line starts at the right, so its first word holds the edge.
const readMarkFacts = async (api: MarkApi): Promise<MarkFacts> => {
  const [raw, fit] = await Promise.all([api.ayahMarksView(), api.currentLayout()]);
  if (!fit) return { marks: [], columnEdge: null };
  const marks = raw.map((m) => markInView(m, fit, density()));
  const lines = await api.lines();
  const firsts = lines.filter((l) => !l.isHeader && l.nWords > 0).map((l) => l.firstWord);
  const boxes = await Promise.all(firsts.map((w) => api.wordBoundsView(w)));
  const edges = boxes.flatMap((b) => (b ? [b.x1] : []));
  return { marks, columnEdge: edges.length ? Math.max(...edges) : null };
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
  quranTheme: QuranThemeType;
  bookmarks: readonly Bookmark[];
};

// Bookmark washes and tabs and similar-verse dots on the medallions. Zoom 1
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
  quranTheme,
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
      .catch(() => live && setFacts(null));
    return () => {
      live = false;
    };
  }, [wanted, unzoomed, viewRef, page, loadedPage, loads, viewWidth, viewHeight, spacing, dress]);

  if (!wanted || !facts) return null;
  const markOf = new Map(facts.marks.map((m) => [`${m.surah}:${m.ayah}`, m]));
  const edge = facts.columnEdge;

  return (
    // Stays mounted while zoomed, faded out, so the marks return in place.
    <Animated.View
      testID={ENGINE_AYAH_MARKS}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.layer, { opacity }]}>
      {bookmarks.map((b) => {
        const mark = markOf.get(`${b.surah}:${b.ayah}`);
        if (!mark) return null;
        const r = mark.r * BOOKMARK_WASH_RADIUS;
        const place =
          edge === null ? null : bookmarkTabPlace({ cy: mark.cy, columnEdge: edge, viewWidth });
        return (
          <Fragment key={`${b.surah}:${b.ayah}`}>
            <View
              testID={ENGINE_BOOKMARK_WASH}
              style={[
                styles.wash,
                {
                  left: mark.cx - r,
                  top: mark.cy - r,
                  width: r * 2,
                  height: r * 2,
                  borderRadius: r,
                  backgroundColor: bookmarkWash(b.color, quranTheme),
                },
              ]}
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
            markTop={m.cy - m.r}
            quranTheme={quranTheme}
          />
        ))}
      {markLines
        ? facts.marks.map((m) => (
            <View
              key={`line-${m.surah}:${m.ayah}`}
              testID={ENGINE_MARK_LINE}
              style={[styles.line, { top: m.cy - 0.5 }]}
            />
          ))
        : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  // Engine units are physical: left is the view's left in either direction.
  layer: { ...StyleSheet.absoluteFill, direction: "ltr" },
  wash: { position: "absolute" },
  line: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: QURAN_UI_COLORS.accent,
  },
});

export default EngineAyahMarks;
