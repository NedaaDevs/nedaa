import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import EnginePage from "@/components/quran/engine/EnginePage";
import { ENGINE_PAGER_PART } from "@/components/quran/engine/EnginePager";
import { useHideStrip } from "@/components/quran/engine/hide/useHideStrip";
import EnginePageScroller, { type PageOpening } from "@/components/quran/engine/EnginePageScroller";
import PageTrack from "@/components/quran/engine/PageTrack";
import type { LargeReaderProps, PageAyah } from "@/components/quran/engine/largeReader";
import { showPressSheet } from "@/components/quran/engine/sheet/showPressSheet";
import { useTextAnchor } from "@/components/quran/engine/PageTextSizeContext";
import { useRecitedWordOn } from "@/components/quran/engine/useEngineRecitationWord";
import type { PageLine } from "@/components/quran/engine/useLargeTextReport";
import { QURAN_THEME_COLORS, TOTAL_PAGES } from "@/constants/Quran";
import { PageSide } from "@/enums/quranReader";
import { useRecitation } from "@/hooks/useRecitation";
import { continuousSlots } from "@/utils/continuousPage";
import { ENGINE_PAGE_HEADER, ordinaryFillSpacing } from "@/utils/enginePageBox";
import { firstLargeHeight } from "@/utils/largeSlots";
import { legacyThemeFor } from "@/utils/engineTheme";
import type { AyahRef } from "@/utils/mushafAddress";
import { isStillRecited, type RecitedWord } from "@/utils/recitationFollow";
import { anchorOffset } from "@/utils/textAnchor";

const underHeader = ({ top, bottom }: PageLine): PageLine => ({
  top: top + ENGINE_PAGE_HEADER,
  bottom: bottom + ENGINE_PAGE_HEADER,
});

type LargeSheetProps = Omit<LargeReaderProps, "onPageChange" | "landing"> & {
  current: boolean;
  recitedWord: RecitedWord | null;
  onLanded: () => void;
  // Changes each time the page is asked for at its top.
  toTop: number;
};

const LargeSheet = ({
  page,
  current,
  step,
  frame,
  pageUri,
  wordsUri,
  view,
  follows,
  landOn,
  onLanded,
  toTop,
  recitedWord,
  onAyahJump,
  onFooterTurn,
  onTap,
  ...look
}: LargeSheetProps) => {
  const foot = useSafeAreaInsets().bottom;
  // While Hide ayahs is on, the page ends above the pill's strip.
  const strip = useHideStrip();
  const { box } = continuousSlots(frame, foot);
  const [height, setHeight] = useState<number | null>(null);
  const [told, setTold] = useState<{ line: PageLine; ayah: AyahRef } | null>(null);
  const reciting = useRecitation();
  const line = told && isStillRecited(told.ayah, recitedWord, reciting) ? told.line : null;
  // The word a pinch was on goes back to where it was on the screen.
  const { anchor, release, hidden } = useTextAnchor(page);
  const [openAt, setOpenAt] = useState<PageOpening | null>(null);
  const [topped, setTopped] = useState(toTop);
  if (toTop !== topped) {
    setTopped(toTop);
    if (current) setOpenAt({ y: 0, lands: true });
  }
  const onLandingShift = useCallback(
    (shift: number | null) => {
      setOpenAt({ y: Math.max(0, shift ?? 0), lands: true });
      onLanded();
    },
    [onLanded, setOpenAt]
  );
  const footerTurn = (by: number) => {
    const next = Math.min(TOTAL_PAGES, Math.max(1, page + by));
    if (next !== page) onFooterTurn?.(next);
  };
  return (
    <View
      // Kept a native view of its own, so a turn does not rebuild it.
      collapsable={false}
      style={[styles.screen, { backgroundColor: look.colors.paperColor }]}>
      <View style={[styles.screen, hidden]}>
        <EnginePageScroller
          footRoom={strip > 0 ? 0 : foot}
          followLine={follows ? line : null}
          openAt={openAt}>
          <View style={styles.page}>
            <EnginePage
              {...look}
              page={page}
              pageUri={pageUri(page)}
              wordsUri={wordsUri(page)}
              box={{ w: box.w, h: height ?? firstLargeHeight(box.h, step) }}
              fill={{ fillHeight: false, lineSpacing: ordinaryFillSpacing(box) }}
              side={PageSide.SINGLE}
              footerInset={0}
              active={current}
              recitedWord={recitedWord}
              onTap={current ? onTap : undefined}
              onTurn={current ? footerTurn : undefined}
              onContentHeight={(_, next) => setHeight(next)}
              onRecitedLine={(_, at, { ayah }) => setTold({ line: underHeader(at), ayah })}
              // Its lines settle once the page has its own height.
              anchorWord={height === null ? null : anchor}
              onAnchorLine={(_, at) => {
                if (anchor) setOpenAt({ y: anchorOffset(underHeader(at), anchor.y) });
                release();
              }}
              landingAyah={height !== null && landOn?.page === page ? landOn.ayah : null}
              onLandingShift={onLandingShift}
              renderPress={(press, theme, close) =>
                showPressSheet(press, theme, close, { onGoTo: onAyahJump, view })
              }
            />
          </View>
        </EnginePageScroller>
        {strip > 0 ? <View testID={ENGINE_PAGER_PART.STRIP} style={{ height: strip }} /> : null}
      </View>
    </View>
  );
};

/** Pages at a larger text size: each scrolls up and down, and turns sideways. */
const EngineLargePage = ({
  page,
  jumped = false,
  landing = 0,
  landOn = null,
  onPageChange,
  ...props
}: LargeReaderProps & { jumped?: boolean }) => {
  const wordOn = useRecitedWordOn();
  // The jump still to land; one made before a pinch has landed already.
  const [placing, setPlacing] = useState<PageAyah | null>(null);
  const [seen, setSeen] = useState(landing);
  const [toTop, setToTop] = useState(landing);
  if (landing !== seen) {
    setSeen(landing);
    setPlacing(landOn);
    if (!landOn) setToTop(landing);
  }
  const onLanded = useCallback(() => setPlacing(null), []);
  return (
    <PageTrack
      unit={page}
      total={TOTAL_PAGES}
      jumped={jumped}
      width={props.frame.width}
      extra={page}
      gapColor={QURAN_THEME_COLORS[legacyThemeFor(props)].canvasOuter}
      // A pinch sets the text size here, so no page is ever zoomed in.
      zoomed={false}
      onTurn={onPageChange}>
      {(unit, current) => (
        <LargeSheet
          {...props}
          page={unit}
          current={current}
          recitedWord={wordOn(unit)}
          landOn={placing}
          onLanded={onLanded}
          toTop={toTop}
        />
      )}
    </PageTrack>
  );
};

const styles = StyleSheet.create({ screen: { flex: 1 }, page: { alignItems: "center" } });

export default EngineLargePage;
