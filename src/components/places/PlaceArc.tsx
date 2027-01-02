import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { BowlRim } from "@/components/today/Bowl";
import { MoonGlyph } from "@/components/ui/sky-background/MoonGlyph";
import { SunGlyph } from "@/components/ui/sky-background/SunGlyph";
import { useLiveSky } from "@/components/ui/sky-background/useLiveSky";
import { useThemeColor } from "@/components/ui/theme-color";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { PLACE_ARC } from "@/constants/Places";
import { MOON_GLYPH, SUN_GLYPH } from "@/constants/Sky";
import { BOWL } from "@/constants/Timeline";
import { useShownDay } from "@/hooks/useShownDay";
import { bowlPoint } from "@/utils/bowl";
import { moonPhaseFor } from "@/utils/moonPhase";
import { rhythmLine } from "@/utils/rhythm";

const { shrink, aspect, foot, body, pad } = PLACE_ARC;
/** Today's bowl drawn at its own size, then shrunk to the card's. */
const FRAME = {
  width: BOWL.leastHeight * aspect,
  height: BOWL.leastHeight,
  footRoom: foot,
};
const width = FRAME.width * shrink;
const height = FRAME.height * shrink;

/** A small copy of Today's arc: the day there, and where the sun or moon stands on it. */
export const PlaceArc = () => {
  const { now, day, following } = useShownDay();
  const { scene, hijriDay, isRTL } = useLiveSky();
  const accent = useThemeColor("$accent");
  if (!day) return null;

  const line = rhythmLine(day, now, following);
  const at = bowlPoint(line.now, FRAME, isRTL);
  const focus = line.marks.find((mark) => mark.id === line.focus);
  const focusAt = focus && bowlPoint(focus.share, FRAME, isRTL);
  const centre = { cx: at.x * shrink + pad, cy: at.y * shrink + pad };

  return (
    <View {...HIDDEN_FROM_READER} style={styles.frame}>
      <Svg width={width} height={height} viewBox={`0 0 ${FRAME.width} ${FRAME.height}`}>
        <BowlRim line={line} frame={FRAME} weight={1 / shrink} />
        {focusAt ? (
          <Circle cx={focusAt.x} cy={focusAt.y} r={BOWL.focus.radius / shrink} fill={accent} />
        ) : null}
      </Svg>
      <View pointerEvents="none" style={styles.body}>
        {!line.night && scene.sun ? (
          <SunGlyph
            {...centre}
            width={width + 2 * pad}
            height={height + 2 * pad}
            scale={body / SUN_GLYPH.core}
            reduced
          />
        ) : hijriDay !== undefined ? (
          <MoonGlyph
            {...centre}
            phase={moonPhaseFor(hijriDay)}
            isRTL={isRTL}
            scale={body / MOON_GLYPH.radius}
          />
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { width, height },
  body: { position: "absolute", top: -pad, bottom: -pad, left: -pad, right: -pad },
});
