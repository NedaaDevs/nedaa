import { useState } from "react";
import { Text as RNText, View, type TextLayoutEvent } from "react-native";

import {
  ShareCardFrame,
  VERSE_SHARE_PART,
  type ShareCardFrameProps,
} from "@/components/quran/ShareCardFrame";
import { QURAN_TEXT_FONT } from "@/constants/Quran";
import { FLOW_TYPE, SHARE_CANVAS } from "@/constants/ShareCard";
import { blockHeight, cardInk, verseBand } from "@/utils/shareCard";

/** The smallest size the overflow guard steps down to. */
const GUARD_FLOOR = 20;

type Props = ShareCardFrameProps & {
  /** This card's part of the verse. */
  text: string;
  /** The fitted size, in image pixels, and the lines it was fitted to. */
  fontSize: number;
  lines: number;
};

// The shared verse: a look, the verse in Hafs, then the brand line and reference.
// Drawn in image pixels scaled to `width`, so preview and export match.
export const VerseShareCard = ({ text, fontSize, lines, ...frame }: Props) => {
  const { look, size, width } = frame;
  const canvas = SHARE_CANVAS[size];
  const u = width / canvas.w;
  const { box } = canvas;
  const ink = cardInk(look, canvas, fontSize, lines);
  const band = verseBand(canvas, fontSize, lines);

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

  return (
    <ShareCardFrame {...frame} ink={ink} bandTop={band.top}>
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
    </ShareCardFrame>
  );
};
