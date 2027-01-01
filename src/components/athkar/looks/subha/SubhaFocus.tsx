import { StyleSheet, View } from "react-native";

import { SubhaKnots } from "@/components/athkar/looks/subha/SubhaKnots";
import { SubhaString } from "@/components/athkar/looks/subha/SubhaString";
import { SubhaTens } from "@/components/athkar/looks/subha/SubhaTens";
import type { AthkarFocusProps } from "@/components/athkar/looks/types";
import { FocusCount } from "@/components/athkar/session/FocusCount";
import { FocusSideMarks } from "@/components/athkar/session/FocusHint";
import {
  FocusBody,
  focusColumn,
  FocusPlace,
  FocusSurface,
  FocusTop,
} from "@/components/athkar/session/FocusStage";
import { SessionFigures } from "@/components/athkar/session/SessionFigures";
import { Box } from "@/components/ui/box";
import { VStack } from "@/components/ui/vstack";
import { SUBHA_STRING_KIND } from "@/constants/AthkarSubha";
import { useFocusStage } from "@/hooks/useFocusStage";

/** Test ids for the Focus stage's own parts. */
export const SUBHA_FOCUS_PART = {
  PLACE: "subha-focus-place",
  DIGIT_SIZER: "subha-focus-digit-sizer",
} as const;

/** The Subha look of Focus: the count slides beads along a hanging string. */
export const SubhaFocus = ({ period, close, audio, ...rules }: AthkarFocusProps) => {
  const stage = useFocusStage(rules);
  if (!stage) return null;
  const column = focusColumn(stage.large);
  const { session, count, target, gesture, reduceMotion } = stage;

  return (
    <View style={styles.fill}>
      <FocusTop stage={stage} period={period} close={close} audio={audio} />
      <FocusSurface stage={stage}>
        <FocusPlace stage={stage} testID={SUBHA_FOCUS_PART.PLACE} style={styles.place}>
          <VStack gap="$1" alignItems="center" paddingHorizontal="$5" {...column}>
            <SubhaKnots marks={session.marks} />
            <SessionFigures figures={stage.figures} />
          </VStack>
        </FocusPlace>
        <Box minHeight="$6" marginTop="$10" paddingHorizontal="$5" {...column}>
          {stage.hinting && <FocusSideMarks visible={stage.hintVisible} {...stage.hintSides} />}
        </Box>

        <FocusBody stage={stage} ink="$mutedSky">
          <FocusCount stage={stage} digitTestID={SUBHA_FOCUS_PART.DIGIT_SIZER} />
          <VStack marginTop="$7">
            {/* Keyed: a new dhikr starts on a fresh string. */}
            <SubhaString
              key={session.current?.item.id}
              kind={SUBHA_STRING_KIND.FOCUS}
              count={count}
              target={target}
              reduceMotion={reduceMotion}
              hold={gesture.hold}
              scale={stage.large?.scale}
            />
          </VStack>
          <SubhaTens
            count={count}
            target={target}
            hold={gesture.hold}
            reduceMotion={reduceMotion}
          />
        </FocusBody>
      </FocusSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  place: { position: "absolute", top: 0, start: 0, end: 0 },
});
