import { useId, useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { AlarmClock } from "lucide-react-native";
import { create } from "zustand";

import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

/** Test id of the prompt that fills the page pane before an alarm opens. */
export const ALARMS_FIRST = "alarms-first";

// Each mounted hub reports whether it shows its alarms; mount order is kept.
const useHubs = create<{ shown: ReadonlyMap<string, boolean> }>(() => ({ shown: new Map() }));

const withHub = (id: string, shown: boolean | null) =>
  useHubs.setState(({ shown: before }) => {
    const next = new Map(before);
    if (shown === null) next.delete(id);
    else next.set(id, shown);
    return { shown: next };
  });

/** The hub's report; null for the copy drawn beside a page. */
export const useReportAlarmList = (shown: boolean | null) => {
  const id = useId();
  // Before paint, so the prompt and the list appear together.
  useLayoutEffect(() => withHub(id, shown), [id, shown]);
  useLayoutEffect(() => () => withHub(id, null), [id]);
};

/** Whether the newest hub, the one on screen, shows its alarms. */
export const useHasAlarmList = () =>
  useHubs(({ shown }) => Array.from(shown.values()).at(-1) ?? false);

/** The page pane while no alarm is open. */
export const AlarmsFirst = () => {
  const { t } = useTranslation();
  return (
    <VStack
      testID={ALARMS_FIRST}
      flex={1}
      alignItems="center"
      justifyContent="center"
      gap="$2"
      paddingHorizontal="$4">
      <Icon as={AlarmClock} size="lg" color="$mutedSky" />
      <Text size="sm" typography="helper" color="$mutedSky" textAlign="center">
        {t("alarm.hub.choose")}
      </Text>
    </VStack>
  );
};
