import type { ReactNode } from "react";
import { Text as RNText, View } from "react-native";

import { BrandMark } from "@/components/ui/brand-mark";
import { ARABIC_FACES, LATIN_FACES } from "@/constants/Fonts";
import { SCRIM_LEAD, SHARE_CANVAS, SHARE_LOOKS, type SharePaint } from "@/constants/ShareCard";
import { type ShareLookType, type ShareSizeType } from "@/enums/quran";
import type { CardInk, Scrim } from "@/utils/shareCard";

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
export const VERSE_SHARE_PART = {
  VERSE: "verse-share-verse",
  SCRIM: "verse-share-scrim",
  BRAND: "verse-share-brand",
  MARK: "verse-share-mark",
  TAGLINE: "verse-share-tagline",
  REFERENCE: "verse-share-reference",
  COUNTER: "verse-share-counter",
} as const;

/** What every verse card carries, whatever draws its verse. */
export type ShareCardFrameProps = {
  look: ShareLookType;
  size: ShareSizeType;
  /** Whether the foot carries Nedaa's mark and brand line. */
  brand: boolean;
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

type Props = ShareCardFrameProps & {
  ink: CardInk;
  /** Where the verse block starts, in image pixels; the scrim leads into it. */
  bandTop: number;
  children: ReactNode;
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

// A verse card without its verse: the look's ground, the scrim, the counter and
// the foot. Drawn in image pixels scaled to `width`, so preview and export match.
export const ShareCardFrame = ({
  look,
  size,
  brand,
  reference,
  tagline,
  counter,
  arabicScript,
  width,
  ink,
  bandTop,
  children,
}: Props) => {
  const canvas = SHARE_CANVAS[size];
  const u = width / canvas.w;
  const { box, foot } = canvas;
  const faces = arabicScript ? ARABIC_FACES : LATIN_FACES;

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
            top: Math.max(0, bandTop - SCRIM_LEAD) * u,
            experimental_backgroundImage: scrimImage(ink.scrim),
          }}
        />
      ) : null}

      {children}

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
