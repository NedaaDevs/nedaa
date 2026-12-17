import type { ReactElement, ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { VStack } from "@/components/ui/vstack";
import { RINGING_MAX_WIDTH, RINGING_PART } from "@/constants/AlarmRinging";
import { PANES } from "@/constants/Panes";
import { usePaneLayout } from "@/hooks/usePaneLayout";

/** The ringing column, one width at most, centred in the window. */
export const RingingColumn = ({ children }: { children?: ReactNode }) => {
  const insets = useSafeAreaInsets();
  return (
    <VStack
      flex={1}
      width="100%"
      maxWidth={RINGING_MAX_WIDTH}
      alignSelf="center"
      paddingHorizontal="$screen"
      paddingTop={insets.top}
      paddingBottom={insets.bottom}>
      {children}
    </VStack>
  );
};

type PartsProps = {
  /** The face or the task; it scrolls in a short window. */
  body?: ReactNode;
  /** What is touched, at the foot; it scrolls when the window is too short. */
  foot?: ReactNode;
};

/** A ringing column whose body takes what the foot leaves. */
const RingingParts = ({ body, foot }: PartsProps) => (
  <RingingColumn>
    {/* Keyed, so a body or a foot keeps its state when the other comes or goes. */}
    <View key={RINGING_PART.BODY} testID={RINGING_PART.BODY} style={styles.body}>
      <ScrollView contentContainerStyle={styles.grow} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
    </View>
    {/* As tall as it holds; in a short window it scrolls, so each control is in reach. */}
    {foot ? (
      <ScrollView
        key={RINGING_PART.FOOT}
        testID={RINGING_PART.FOOT}
        style={styles.foot}
        alwaysBounceVertical={false}>
        {foot}
      </ScrollView>
    ) : null}
  </RingingColumn>
);

type PanesProps = {
  /** The time, or a snooze's count. */
  face: ReactElement;
  /** Stop and what sits with it. */
  foot?: ReactNode;
  /** The running task: in the face's place, or beside it in two panes. */
  task?: ReactElement;
};

/** One column, or the face beside what is touched where two panes fit. */
export const RingingPanes = ({ face, foot, task }: PanesProps) => {
  const beside = usePaneLayout().panes === PANES.TWO;
  // The end pane keeps the task and the foot through an unfold or a turn.
  const end = <RingingParts body={beside ? task : (task ?? face)} foot={foot} />;
  return <PanePair start={<RingingParts body={face} />} end={end} narrow={NARROW.END} />;
};

const styles = StyleSheet.create({
  // The body has no basis, so it gives way before the foot does.
  body: { flex: 1 },
  grow: { flexGrow: 1 },
  foot: { flexGrow: 0, flexShrink: 1 },
});
