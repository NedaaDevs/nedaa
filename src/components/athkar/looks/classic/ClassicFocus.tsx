import { StyleSheet, View } from "react-native";

import { ClassicPositionMarks } from "@/components/athkar/looks/classic/ClassicPosition";
import { FocusOrbit } from "@/components/athkar/looks/classic/FocusOrbit";
import type { AthkarFocusProps } from "@/components/athkar/looks/types";
import { FocusSideMarks } from "@/components/athkar/session/FocusHint";
import {
  FocusBody,
  focusColumn,
  FocusPlace,
  FocusSurface,
  FocusTop,
} from "@/components/athkar/session/FocusStage";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { useFocusStage } from "@/hooks/useFocusStage";

/** The Classic look of Focus: one dhikr, its count, a whole screen to touch. */
export const ClassicFocus = ({ period, close, audio, ...rules }: AthkarFocusProps) => {
  const stage = useFocusStage(rules);
  if (!stage) return null;
  const column = focusColumn(stage.large);
  const { session, count, target, gesture } = stage;

  return (
    <View style={styles.fill}>
      <FocusTop stage={stage} period={period} close={close} audio={audio} />
      <FocusSurface stage={stage}>
        <FocusPlace stage={stage}>
          <HStack minHeight="$7" alignItems="center" paddingHorizontal="$5" {...column}>
            <ClassicPositionMarks
              marks={session.marks}
              figures={stage.figures}
              fraction={target > 0 ? count / target : 0}
            />
          </HStack>
        </FocusPlace>
        <Box minHeight="$6" marginTop="$3" paddingHorizontal="$5" {...column}>
          {stage.hinting && <FocusSideMarks visible={stage.hintVisible} {...stage.hintSides} />}
        </Box>

        <FocusBody stage={stage} ink="$muted">
          <FocusOrbit
            count={count}
            target={target}
            countText={stage.countText}
            targetText={stage.targetText}
            targetLine={stage.targetLine}
            change={stage.change}
            armed={gesture.undoArmed}
            canUndo={stage.canUndo}
            reduceMotion={stage.reduceMotion}
            scale={stage.large?.scale}
            labelSize={stage.sizes.label}
            hold={gesture.hold}
            side={gesture.side}
            down={gesture.down}
          />
        </FocusBody>
      </FocusSurface>
    </View>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });
