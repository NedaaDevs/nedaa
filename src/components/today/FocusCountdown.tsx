import { useEffect, useState } from "react";
import { AppState, StyleSheet, type AccessibilityActionEvent } from "react-native";
import { useTranslation } from "react-i18next";

import { PRAYER_COUNT_ALIGN, PRAYER_COUNT_SIZE, PrayerCount } from "@/components/today/PrayerCount";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { APP_STATE } from "@/constants/AppState";
import { COUNT_AXIS, FOCUS_LAYOUT, type FocusLayout } from "@/constants/Countdown";
import { useFocusPrayer } from "@/hooks/useFocusPrayer";
import { useAppStore } from "@/stores/app";
import { spokenCountKey } from "@/utils/focusCount";
import { spokenDuration } from "@/utils/spokenDuration";

export const FOCUS_COUNTDOWN_PART = {
  ROOT: "focus-countdown",
  ROW: "focus-countdown-row",
  NAME: "focus-countdown-name",
  FIGURE: "focus-countdown-figure",
} as const;

type Props = {
  /** Holds the second clock while its screen is out of focus. */
  paused?: boolean;
  /** A row beside the name by default; centred inside Today's bowl. */
  layout?: FocusLayout;
};

/** The next prayer by name, and how long until it or since the last one. */
export const FocusCountdown = ({ paused = false, layout = FOCUS_LAYOUT.ROW }: Props) => {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState(false);
  const focus = useFocusPrayer({ flipped, paused });
  const hijriOffset = useAppStore((state) => state.hijriDaysOffset);

  // Each return to the app whirls the figure up from zero again.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === APP_STATE.ACTIVE) setOpened((times) => times + 1);
    });
    return () => subscription.remove();
  }, []);

  if (!focus) return null;

  const { count, label, name, counted } = focus;
  const until = count.axis === COUNT_AXIS.UNTIL;
  const duration = spokenDuration(count, t);

  const flip = () => setFlipped((value) => !value);
  const centred = layout === FOCUS_LAYOUT.CENTRED;
  const align = centred ? PRAYER_COUNT_ALIGN.CENTER : PRAYER_COUNT_ALIGN.START;
  const textAlign = centred ? "center" : undefined;

  // In a row, name and figure share a baseline and the figure wraps under
  // when short of room; centred, the four lines stack.
  return (
    <VStack testID={FOCUS_COUNTDOWN_PART.ROOT} alignItems={centred ? "center" : undefined}>
      <Text
        size="md"
        typography="helper"
        fontWeight="600"
        color="$accentText"
        textAlign={textAlign}>
        {label}
      </Text>
      <HStack
        testID={FOCUS_COUNTDOWN_PART.ROW}
        flexDirection={centred ? "column" : "row"}
        flexWrap={centred ? "nowrap" : "wrap"}
        alignItems={centred ? "center" : "baseline"}
        justifyContent={centred ? "flex-start" : "space-between"}
        columnGap="$4"
        rowGap={centred ? "$0" : "$1"}>
        <VStack
          testID={FOCUS_COUNTDOWN_PART.NAME}
          flexGrow={centred ? 0 : 1}
          flexShrink={0}
          alignItems={align}>
          <SkyOccluder>
            {/* The name is the toggle; the caption under the figure says which way. */}
            <Pressable
              accessibilityRole="togglebutton"
              accessibilityLabel={name}
              accessibilityHint={t(until ? "a11y.today.showElapsed" : "a11y.today.showRemaining")}
              accessibilityState={{ checked: !until }}
              accessibilityActions={[{ name: A11Y_ACTION.ACTIVATE }]}
              onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) => {
                if (nativeEvent.actionName === A11Y_ACTION.ACTIVATE) flip();
              }}
              onPress={flip}
              justifyContent="center"
              paddingStart={centred ? "$2.5" : 0}
              paddingEnd="$2.5"
              borderRadius="$control">
              <Text
                size="display"
                bold
                typography="display"
                color="$fg"
                flexShrink={1}
                textAlign={textAlign}>
                {name}
              </Text>
            </Pressable>
          </SkyOccluder>
        </VStack>
        <SkyOccluder testID={FOCUS_COUNTDOWN_PART.FIGURE} style={styles.whole}>
          {/* The caption lines up with the figure: its start edge, or centred. */}
          <VStack
            accessible
            accessibilityLabel={t(spokenCountKey(count, hijriOffset), {
              prayer: counted,
              duration,
            })}
            alignItems={align}>
            <PrayerCount
              count={count}
              countedName={counted}
              size={PRAYER_COUNT_SIZE.HERO}
              openKey={opened}
              align={align}
            />
          </VStack>
        </SkyOccluder>
      </HStack>
    </VStack>
  );
};

const styles = StyleSheet.create({
  whole: { flexShrink: 0 },
});
