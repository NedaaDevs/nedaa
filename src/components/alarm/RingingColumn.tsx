import type { ReactElement, ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { VStack } from "@/components/ui/vstack";
import { RINGING_MAX_WIDTH, RINGING_PART } from "@/constants/AlarmRinging";
import { PANES } from "@/constants/Panes";
import { useAlarmLarge } from "@/hooks/useAlarmLarge";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { TextScaleContext } from "@/hooks/useTextScale";

/** The ringing column, one width at most, centred in the window. */
export const RingingColumn = ({ children }: { children?: ReactNode }) => {
  const insets = useSafeAreaInsets();
  const large = useAlarmLarge();
  return (
    <VStack
      flex={1}
      width="100%"
      maxWidth={large?.column ?? RINGING_MAX_WIDTH}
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
  /** The foot stands in the middle, level with a ring beside it. */
  centred?: boolean;
};

/** A ringing column whose body takes what the foot leaves. */
export const RingingParts = ({ body, foot, centred = false }: PartsProps) => (
  <RingingColumn>
    {/* A nonempty body keeps a scroll viewport when the foot fills the column. */}
    <VStack
      key={RINGING_PART.BODY}
      testID={RINGING_PART.BODY}
      flex={1}
      minHeight={body ? "$6" : undefined}>
      <ScrollView contentContainerStyle={styles.grow} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
    </VStack>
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
    {centred ? <View style={styles.under} /> : null}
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

/** One column, or the face beside what is touched in a wide window that fits two panes. */
export const RingingPanes = ({ face, foot, task }: PanesProps) => {
  const large = useAlarmLarge();
  const twoFit = usePaneLayout().panes === PANES.TWO;
  const beside = large ? large.beside : twoFit;
  // Above the panes, this scale would change how many fit.
  const scaled = <TextScaleContext value={large?.text ?? null}>{face}</TextScaleContext>;
  // The end pane keeps the task and the foot through an unfold or a turn.
  const end = (
    <RingingParts
      body={beside ? task : (task ?? scaled)}
      foot={foot}
      centred={large !== null && beside && !task}
    />
  );
  return (
    <PanePair
      start={<RingingParts body={scaled} />}
      end={end}
      narrow={NARROW.END}
      single={!beside}
    />
  );
};

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  foot: { flexGrow: 0, flexShrink: 1 },
  under: { flex: 1 },
});
