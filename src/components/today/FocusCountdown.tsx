import { useEffect, useState } from "react";
import { AppState, StyleSheet } from "react-native";

import { PRAYER_COUNT_ALIGN, PrayerCount } from "@/components/today/PrayerCount";
import { HStack } from "@/components/ui/hstack";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { APP_STATE } from "@/constants/AppState";
import {
  FOCUS_LAYOUT,
  FOCUS_LOOK,
  FOCUS_SIZE,
  type FocusLayout,
  type FocusSize,
} from "@/constants/Countdown";
import { useFocusPrayer } from "@/hooks/useFocusPrayer";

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
  size?: FocusSize;
};

/** The next prayer by name, and how long until it or since the last one. */
export const FocusCountdown = ({
  paused = false,
  layout = FOCUS_LAYOUT.ROW,
  size = FOCUS_SIZE.BASE,
}: Props) => {
  const [flipped, setFlipped] = useState(false);
  const focus = useFocusPrayer({ flipped, paused });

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
  const flip = () => setFlipped((value) => !value);
  const look = FOCUS_LOOK[size];
  const centred = layout === FOCUS_LAYOUT.CENTRED;
  const align = centred ? PRAYER_COUNT_ALIGN.CENTER : PRAYER_COUNT_ALIGN.START;
  const textAlign = centred ? "center" : undefined;

  // In a row, name and figure share a baseline and the figure wraps under
  // when short of room; centred, the four lines stack.
  return (
    <VStack
      testID={FOCUS_COUNTDOWN_PART.ROOT}
      maxWidth="100%"
      alignItems={centred ? "center" : undefined}>
      <Text
        size={look.label}
        typography="helper"
        fontWeight="600"
        color="$accentText"
        textAlign={textAlign}>
        {label}
      </Text>
      <HStack
        testID={FOCUS_COUNTDOWN_PART.ROW}
        maxWidth="100%"
        flexDirection={centred ? "column" : "row"}
        flexWrap={centred ? "nowrap" : "wrap"}
        alignItems={centred ? "center" : "baseline"}
        justifyContent={centred ? "flex-start" : "space-between"}
        columnGap="$4"
        rowGap={centred ? look.gap : "$1"}>
        <VStack
          testID={FOCUS_COUNTDOWN_PART.NAME}
          maxWidth="100%"
          flexGrow={centred ? 0 : 1}
          flexShrink={0}
          alignItems={align}>
          <SkyOccluder>
            <Text
              size={look.name}
              bold
              typography="display"
              color="$fg"
              flexShrink={1}
              numberOfLines={1}
              adjustsFontSizeToFit
              textAlign={textAlign}>
              {name}
            </Text>
          </SkyOccluder>
        </VStack>
        <SkyOccluder testID={FOCUS_COUNTDOWN_PART.FIGURE} style={styles.whole}>
          {/* The caption lines up with the figure: its start edge, or centred. */}
          <PrayerCount
            count={count}
            countedName={counted}
            size={size}
            openKey={opened}
            align={align}
            onFlip={flip}
          />
        </SkyOccluder>
      </HStack>
    </VStack>
  );
};

const styles = StyleSheet.create({
  whole: { flexShrink: 0 },
});
