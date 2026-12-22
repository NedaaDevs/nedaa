import {
  QvpPageView,
  QvpPassageView,
  type PassageLayout,
  type QvpOrnaments,
  type QvpPageViewHandle,
} from "@quran.ws/qvp-react-native";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { View } from "react-native";

import { ShareCardFrame, type ShareCardFrameProps } from "@/components/quran/ShareCardFrame";
import { SHARE_CANVAS } from "@/constants/ShareCard";
import { EngineData } from "@/services/quran-engine/engineData";
import { bandDress } from "@/utils/engineDress";
import { ENGINE_PAGE_ASPECT } from "@/utils/enginePageBox";
import {
  advanceRun,
  bandClip,
  placeBand,
  runCards,
  startRun,
  type AyahSpan,
  type BandClip,
  type RunPart,
} from "@/utils/ornateShareCard";
import { inkOverBand } from "@/utils/shareCard";

export const ORNATE_PART = {
  BLOCK: "ornate-share-block",
  BAND: "ornate-share-band",
  PASSAGE: "ornate-share-passage",
} as const;

/** The space between the band and the ayah, in image pixels. */
const BAND_GAP = 36;
/** The longest wait for the engine before the card counts as failed. */
const DRAW_WAIT_MS = 8000;
const CLEAR = "transparent";

type Props = ShareCardFrameProps & {
  /** Complete ayahs of one surah. */
  run: { surah: number; from: number; to: number };
  /** The surah's opening page, which prints its band, and the pages that print the run. */
  pages: { band: number; run: readonly number[] };
  /** Null while they load. */
  ornaments: QvpOrnaments | null;
  /** The band's ornament style. */
  design: string;
  /** Which of the run's cards to show. */
  cardIndex: number;
  /** The run is laid out: the ayahs each card shows, in order. */
  onDrawn: (cards: AyahSpan[]) => void;
  onFailed: () => void;
};

// A run of ayahs as the Quran engine prints it, medallions included, under its
// surah's band. The band is a window onto the surah's opening page. A run too
// long for one card parts between ayahs, each part a passage of its own.
// Mount one per run and size: a card settles on one layout.
export const OrnateShareCard = ({
  run,
  pages,
  ornaments,
  design,
  cardIndex,
  onDrawn,
  onFailed,
  ...frame
}: Props) => {
  const { look, size, width } = frame;
  const canvas = SHARE_CANVAS[size];
  const { box } = canvas;
  const u = width / canvas.w;

  const pageRef = useRef<QvpPageViewHandle>(null);
  const [clip, setClip] = useState<BandClip | null>(null);
  const [layout, setLayout] = useState(() => startRun(run.from, run.to));
  // The engine can report several errors before the next render.
  const failed = useRef(false);

  // Until the band is measured the page takes the box's width.
  const band = clip
    ? placeBand(clip, box.w)
    : { pageWidth: box.w, left: 0, top: 0, width: box.w, height: 0 };
  const room = box.h - band.height - BAND_GAP;
  const cards = runCards(layout);
  const card = cards.at(Math.min(cardIndex, cards.length - 1));
  const shown = card ? card.slice.bottom - card.slice.top : room;
  // The tallest card sets the block's place, so the band stays put across a run.
  const tallest = card ? Math.max(...cards.map(({ slice }) => slice.bottom - slice.top)) : room;
  const blockTop = box.y + (box.h - band.height - BAND_GAP - tallest) / 2;
  const ink = inkOverBand(look, canvas, {
    top: blockTop,
    bottom: blockTop + band.height + BAND_GAP + tallest,
  });
  const dress = useMemo(
    () => (ornaments ? bandDress(ornaments, design, ink.verse) : null),
    [ornaments, design, ink.verse]
  );

  const fail = () => {
    if (failed.current) return;
    failed.current = true;
    onFailed();
  };

  const measureBand = async () => {
    const headers = (await pageRef.current?.surahHeadersView().catch(() => null)) ?? [];
    // The card left while its band was being measured.
    if (!pageRef.current) return;
    const next = bandClip(headers, run.surah, band.pageWidth * u);
    if (next) setClip((known) => known ?? next);
    else if (!clip) fail();
  };

  const settle = (
    part: RunPart,
    { height, rows, words, scale, printedLineSpacing }: PassageLayout
  ) => {
    if (rows.length === 0) {
      fail();
      return;
    }
    const laid = {
      line: (scale * printedLineSpacing) / u,
      height: height / u,
      rows: rows.map(({ y0, y1 }) => ({ y0: y0 / u, y1: y1 / u })),
      words,
    };
    setLayout((known) => advanceRun(known, part, laid, room));
  };

  const drawn = useEffectEvent(() =>
    onDrawn(cards.map(({ part: { from, to } }) => ({ from, to })))
  );
  const cardCount = cards.length;
  useEffect(() => {
    if (cardCount > 0) drawn();
  }, [cardCount]);

  const giveUp = useEffectEvent(fail);
  const waiting = cardCount === 0;
  useEffect(() => {
    if (!waiting) return;
    const wait = setTimeout(giveUp, DRAW_WAIT_MS);
    return () => clearTimeout(wait);
  }, [waiting]);

  return (
    <ShareCardFrame {...frame} ink={ink} bandTop={blockTop}>
      {/* Offsets here are from the left in either app direction. */}
      <View
        testID={ORNATE_PART.BLOCK}
        style={{
          position: "absolute",
          direction: "ltr",
          left: box.x * u,
          top: blockTop * u,
          width: box.w * u,
          opacity: card ? 1 : 0,
        }}>
        <View
          testID={ORNATE_PART.BAND}
          style={{ width: box.w * u, height: band.height * u, overflow: "hidden" }}>
          {dress ? (
            <QvpPageView
              ref={pageRef}
              style={{
                position: "absolute",
                left: band.left * u,
                top: band.top * u,
                width: band.pageWidth * u,
                height: band.pageWidth * ENGINE_PAGE_ASPECT * u,
              }}
              pageUri={EngineData.pageUri(pages.band)}
              wordsUri={EngineData.wordsUri(pages.band)}
              paperColor={CLEAR}
              defaultInk={ink.verse}
              dress={dress}
              zoomEnabled={false}
              selectionEnabled={false}
              onDressChanged={() => void measureBand()}
              onError={fail}
            />
          ) : null}
        </View>
        <View style={{ marginTop: BAND_GAP * u, width: box.w * u, height: shown * u }}>
          {clip
            ? layout.parts.map((part) => {
                const on = part === card?.part;
                return (
                  <View
                    key={part.from}
                    testID={ORNATE_PART.PASSAGE}
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      width: box.w * u,
                      height: shown * u,
                      overflow: "hidden",
                      opacity: on ? 1 : 0,
                    }}>
                    <QvpPassageView
                      style={{
                        position: "absolute",
                        left: 0,
                        top: on ? -card.slice.top * u : 0,
                        width: box.w * u,
                      }}
                      pageUris={pages.run.map(EngineData.pageUri)}
                      surah={run.surah}
                      from={part.from}
                      to={part.to}
                      lineHeight={layout.line * u}
                      align="center"
                      ink={ink.verse}
                      paperColor={CLEAR}
                      onPassageLayout={(laid) => settle(part, laid)}
                      onError={fail}
                    />
                  </View>
                );
              })
            : null}
        </View>
      </View>
    </ShareCardFrame>
  );
};
