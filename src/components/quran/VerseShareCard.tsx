import { useState } from "react";
import { Text as RNText, View, type TextLayoutEvent } from "react-native";

import { BrandMark } from "@/components/ui/brand-mark";
import { ARABIC_FACES, LATIN_FACES } from "@/constants/Fonts";
import { QURAN_TEXT_FONT } from "@/constants/Quran";
import {
  FLOW_TYPE,
  SCRIM_LEAD,
  SHARE_CANVAS,
  SHARE_LOOKS,
  type SharePaint,
} from "@/constants/ShareCard";
import { type ShareLookType, type ShareSizeType } from "@/enums/quran";
import { blockHeight, cardInk, verseBand, type Scrim } from "@/utils/shareCard";

/**
 * The brand line sits smaller and lighter in weight than the reference, in its
 * full ink, which is measured to read; only the mark, a shape, is softened.
 */
const BRAND_LINE = { scale: 0.86, markOpacity: 0.85 } as const;
/** The mark's share of its square, so it stands about as tall as the type. */
const MARK_INSET = 0.8;
/** The space between the mark and the brand line, in ems of the foot. */
const MARK_GAP = 0.25;
/** Rule width in image pixels; height and gap in ems of the foot. */
const DIVIDER = { px: 2, em: 0.9, opacity: 0.5, gap: 0.6 } as const;
/** The smallest size the overflow guard steps down to. */
const GUARD_FLOOR = 20;

export const VERSE_SHARE_PART = {
  VERSE: "verse-share-verse",
  SCRIM: "verse-share-scrim",
  BRAND: "verse-share-brand",
  MARK: "verse-share-mark",
  TAGLINE: "verse-share-tagline",
  REFERENCE: "verse-share-reference",
  COUNTER: "verse-share-counter",
} as const;

type Props = {
  look: ShareLookType;
  size: ShareSizeType;
  /** Whether the foot carries Nedaa's mark and brand line. */
  brand: boolean;
  /** This card's part of the verse. */
  text: string;
  /** The fitted size, in image pixels, and the lines it was fitted to. */
  fontSize: number;
  lines: number;
  reference: string;
  /** The brand line, printed after the mark. */
  tagline: string;
  /** "1/2" when the verse fills several cards. */
  counter: string | null;
  /** The reference line's script. */
  arabicScript: boolean;
  /** The card's width in points; every image pixel scales by it. */
  width: number;
};

/** A look's ground as view styles; the sheet's swatches draw it too. */
export const sharePaintStyle = (paint: SharePaint) =>
  paint.kind === "solid"
    ? { backgroundColor: paint.color }
    : {
        backgroundColor: paint.stops[paint.stops.length - 1].color,
        experimental_backgroundImage: `linear-gradient(${paint.angle}deg, ${paint.stops
          .map((s) => `${s.color} ${s.offset * 100}%`)
          .join(", ")})`,
      };

const alphaHex = (alpha: number) =>
  Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0");

const scrimImage = ({ color, alpha }: Scrim) =>
  `linear-gradient(180deg, ${color}00 0%, ${color}${alphaHex(alpha)} 14%, ${color}${alphaHex(alpha)} 100%)`;

// The shared verse: a look, the verse in Hafs, then the brand line and reference.
// Drawn in image pixels scaled to `width`, so preview and export match.
export const VerseShareCard = ({
  look,
  size,
  brand,
  text,
  fontSize,
  lines,
  reference,
  tagline,
  counter,
  arabicScript,
  width,
}: Props) => {
  const canvas = SHARE_CANVAS[size];
  const u = width / canvas.w;
  const { box, foot } = canvas;
  const ink = cardInk(look, canvas, fontSize, lines);
  const band = verseBand(canvas, fontSize, lines);
  const faces = arabicScript ? ARABIC_FACES : LATIN_FACES;

  // The fit is measured from a model of the face; if the drawn text still runs
  // past the box, step it down. Steps hold only for the fit they were measured on.
  const fitKey = `${size}|${fontSize}|${text}`;
  const [guard, setGuard] = useState({ fitKey, steps: 0 });
  const guardSteps = guard.fitKey === fitKey ? guard.steps : 0;
  const drawnSize = fontSize - guardSteps * FLOW_TYPE.step;
  const lineHeight = drawnSize * FLOW_TYPE.lineHeight;
  const onTextLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const overflows = blockHeight(nativeEvent.lines.length, drawnSize) > box.h;
    if (overflows && drawnSize - FLOW_TYPE.step >= GUARD_FLOOR)
      setGuard({ fitKey, steps: guardSteps + 1 });
  };

  const footSize = foot.fontSize * u;
  const divider = (
    <View
      style={{
        width: DIVIDER.px * u,
        height: footSize * DIVIDER.em,
        marginHorizontal: footSize * DIVIDER.gap,
        backgroundColor: ink.reference,
        opacity: DIVIDER.opacity,
      }}
    />
  );

  return (
    <View
      style={{
        width,
        height: canvas.h * u,
        overflow: "hidden",
        direction: arabicScript ? "rtl" : "ltr",
        ...sharePaintStyle(SHARE_LOOKS[look].paint),
      }}>
      {ink.scrim ? (
        <View
          testID={VERSE_SHARE_PART.SCRIM}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            top: Math.max(0, band.top - SCRIM_LEAD) * u,
            experimental_backgroundImage: scrimImage(ink.scrim),
          }}
        />
      ) : null}

      <View
        style={{
          position: "absolute",
          left: box.x * u,
          top: box.y * u,
          width: box.w * u,
          height: box.h * u,
          justifyContent: "center",
        }}>
        <RNText
          testID={VERSE_SHARE_PART.VERSE}
          allowFontScaling={false}
          onTextLayout={onTextLayout}
          style={{
            fontFamily: QURAN_TEXT_FONT,
            fontSize: drawnSize * u,
            lineHeight: lineHeight * u,
            textAlign: "center",
            writingDirection: "rtl",
            color: ink.verse,
          }}>
          {text}
        </RNText>
      </View>

      {counter ? (
        <RNText
          testID={VERSE_SHARE_PART.COUNTER}
          allowFontScaling={false}
          style={{
            position: "absolute",
            top: canvas.counter.top * u,
            end: canvas.counter.inset * u,
            fontFamily: faces.semibold,
            fontSize: footSize,
            color: ink.reference,
          }}>
          {counter}
        </RNText>
      ) : null}

      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: foot.bottom * u,
          paddingHorizontal: box.x * u,
          minHeight: foot.logo * u,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
        }}>
        {brand ? (
          // Decoration: the card's own label already names the verse.
          <View
            testID={VERSE_SHARE_PART.BRAND}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexShrink: 1,
              gap: footSize * MARK_GAP,
            }}>
            <BrandMark
              size={foot.logo * u}
              color={ink.reference}
              inset={MARK_INSET}
              opacity={BRAND_LINE.markOpacity}
              testID={VERSE_SHARE_PART.MARK}
            />
            <RNText
              testID={VERSE_SHARE_PART.TAGLINE}
              allowFontScaling={false}
              numberOfLines={1}
              style={{
                flexShrink: 1,
                fontFamily: faces.regular,
                fontSize: footSize * BRAND_LINE.scale,
                color: ink.reference,
              }}>
              {tagline}
            </RNText>
            {divider}
          </View>
        ) : null}
        <RNText
          testID={VERSE_SHARE_PART.REFERENCE}
          allowFontScaling={false}
          style={{
            flexShrink: 0,
            fontFamily: faces.semibold,
            fontSize: footSize,
            color: ink.reference,
          }}>
          {reference}
        </RNText>
      </View>
    </View>
  );
};
