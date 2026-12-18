import { StyleSheet, View } from "react-native";

import { SubhaKnots } from "@/components/athkar/looks/subha/SubhaKnots";
import { SubhaString } from "@/components/athkar/looks/subha/SubhaString";
import { SubhaTens } from "@/components/athkar/looks/subha/SubhaTens";
import type { AthkarFocusProps } from "@/components/athkar/looks/types";
import { FocusCount } from "@/components/athkar/session/FocusCount";
import { FocusGestureMarks, FocusSideMarks } from "@/components/athkar/session/FocusHint";
import {
  FOCUS_COLUMN,
  FOCUS_STAGE_PART,
  FocusPager,
  FocusPlace,
  FocusSurface,
} from "@/components/athkar/session/FocusStage";
import { SessionFigures } from "@/components/athkar/session/SessionFigures";
import { Box } from "@/components/ui/box";
import { TopChrome } from "@/components/ui/top-chrome";
import { Text } from "@/components/ui/text";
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
  const { session, count, target, gesture, reduceMotion } = stage;

  return (
    <View style={styles.fill}>
      <TopChrome alignItems="center" gutter="$3.5" keepCentred {...FOCUS_COLUMN}>
        {audio}
        <Text flex={1} size="label" fontWeight="600" color="$mutedSky" textAlign="center">
          {period}
        </Text>
        {close}
      </TopChrome>
      <FocusSurface stage={stage}>
        <FocusPlace stage={stage} testID={SUBHA_FOCUS_PART.PLACE} style={styles.place}>
          <VStack gap="$1" alignItems="center" paddingHorizontal="$5" {...FOCUS_COLUMN}>
            <SubhaKnots marks={session.marks} />
            <SessionFigures figures={stage.figures} />
          </VStack>
        </FocusPlace>
        <Box minHeight="$6" marginTop="$10" paddingHorizontal="$5" {...FOCUS_COLUMN}>
          {stage.hinting && <FocusSideMarks visible={stage.hintVisible} {...stage.hintSides} />}
        </Box>

        <FocusPager stage={stage} />

        <VStack
          testID={FOCUS_STAGE_PART.FOOT}
          alignItems="center"
          paddingHorizontal="$5"
          paddingBottom="$8"
          {...FOCUS_COLUMN}>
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
            />
          </VStack>
          <SubhaTens
            count={count}
            target={target}
            hold={gesture.hold}
            reduceMotion={reduceMotion}
          />
          <Box minHeight="$6" marginTop="$3" justifyContent="center">
            {stage.statusLine !== null ? (
              <Text size="md" fontWeight="500" color="$mutedSky" textAlign="center">
                {stage.statusLine}
              </Text>
            ) : (
              stage.hinting && <FocusGestureMarks visible={stage.hintVisible} />
            )}
          </Box>
        </VStack>
      </FocusSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  place: { position: "absolute", top: 0, start: 0, end: 0 },
});
