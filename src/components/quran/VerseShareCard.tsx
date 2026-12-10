import { useState } from "react";
import { Image, Text as RNText, View, type TextLayoutEvent } from "react-native";

import { ARABIC_FACES, LATIN_FACES } from "@/constants/Fonts";
import { QURAN_TEXT_FONT } from "@/constants/Quran";
import {
  FLOW_TYPE,
  SCRIM_LEAD,
  SHARE_CANVAS,
  SHARE_LOOKS,
  type SharePaint,
} from "@/constants/ShareCard";
import {
  ShareMark,
  type ShareLookType,
  type ShareMarkType,
  type ShareSizeType,
} from "@/enums/quran";
import { luminance } from "@/utils/colourContrast";
import { blockHeight, cardInk, verseBand, type Scrim } from "@/utils/shareCard";

// Gold logomark for dark grounds, teal for light; both transparent.
const LOGO = {
  onDark: require("../../../assets/images/ios-dark.png"),
  onLight: require("../../../assets/images/ios-light.png"),
};

/** The name line sits smaller and lighter than the reference. */
const NAME_LINE = { scale: 0.86, opacity: 0.85 } as const;
const LOGO_OPACITY = 0.9;
/** Rule width in image pixels; height and gap in ems of the foot. */
const DIVIDER = { px: 2, em: 0.9, opacity: 0.5, gap: 0.6 } as const;
/** The smallest size the overflow guard steps down to. */
const GUARD_FLOOR = 20;

export const VERSE_SHARE_PART = {
  VERSE: "verse-share-verse",
  SCRIM: "verse-share-scrim",
  LOGO: "verse-share-logo",
  NAME: "verse-share-name",
  REFERENCE: "verse-share-reference",
  COUNTER: "verse-share-counter",
} as const;

type Props = {
  look: ShareLookType;
  size: ShareSizeType;
  mark: ShareMarkType;
  /** This card's part of the verse. */
  text: string;
  /** The fitted size, in image pixels, and the lines it was fitted to. */
  fontSize: number;
  lines: number;
  reference: string;
  /** The name line, printed when the mark is the name. */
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

// The shared verse: a look, the verse in Hafs, then the mark and reference.
// Drawn in image pixels scaled to `width`, so preview and export match.
export const VerseShareCard = ({
  look,
  size,
  mark,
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
  const onDark = luminance(ink.verse) > 0.5;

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
          minHeight: foot.logo * u,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
        }}>
        {mark === ShareMark.LOGO ? (
          <>
            <Image
              testID={VERSE_SHARE_PART.LOGO}
              source={onDark ? LOGO.onDark : LOGO.onLight}
              style={{ width: foot.logo * u, height: foot.logo * u, opacity: LOGO_OPACITY }}
              resizeMode="contain"
            />
            {divider}
          </>
        ) : null}
        {mark === ShareMark.NAME ? (
          <>
            <RNText
              testID={VERSE_SHARE_PART.NAME}
              allowFontScaling={false}
              style={{
                fontFamily: faces.regular,
                fontSize: footSize * NAME_LINE.scale,
                opacity: NAME_LINE.opacity,
                color: ink.reference,
              }}>
              {tagline}
            </RNText>
            {divider}
          </>
        ) : null}
        <RNText
          testID={VERSE_SHARE_PART.REFERENCE}
          allowFontScaling={false}
          style={{ fontFamily: faces.semibold, fontSize: footSize, color: ink.reference }}>
          {reference}
        </RNText>
      </View>
    </View>
  );
};
