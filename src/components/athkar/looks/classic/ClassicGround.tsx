import { use, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useBrightness, useThemeColor } from "@/components/ui/theme-color";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { focusWashImage } from "@/utils/athkarGround";

/** Test ids for the ground's parts. */
export const CLASSIC_GROUND_PART = { WASH: "classic-ground-wash" } as const;

/** Classic's Focus ground: the plain ground, with the sky as a wash at its top. */
export const ClassicGround = ({ children }: { children?: ReactNode }) => {
  const ground = useThemeColor("$bg");
  const brightness = useBrightness();
  const room = use(SideTabsRoomContext);
  return (
    <View style={styles.fill}>
      <View
        testID={CLASSIC_GROUND_PART.WASH}
        pointerEvents="none"
        {...HIDDEN_FROM_READER}
        style={[
          styles.wash,
          // Out to the window's sides, past the room its content keeps clear.
          room && { start: -room.paddingStart, end: -room.paddingEnd },
          { experimental_backgroundImage: focusWashImage(ground, brightness) },
        ]}
      />
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  wash: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0 },
});
