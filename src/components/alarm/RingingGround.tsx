import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { useBrightness } from "@/components/ui/theme-color";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { BRIGHTNESS, RINGING_GROUND } from "@/constants/Palette";
import { ringingGroundImage } from "@/utils/ringingGround";

/** The ground under a ringing screen and a task trial, in the app's theme. */
const RingingGround = ({ children }: { children: ReactNode }) => {
  const brightness = useBrightness();
  const size = useWindowDimensions();
  return (
    <View
      testID={RINGING_PART.GROUND}
      style={[
        styles.ground,
        {
          backgroundColor: RINGING_GROUND[brightness].base.hex,
          experimental_backgroundImage: ringingGroundImage(brightness, size),
        },
      ]}>
      {/* The screen underneath may have set its own bar; this one matches the ground. */}
      <ScreenStatusBar
        style={brightness === BRIGHTNESS.DARK ? BRIGHTNESS.LIGHT : BRIGHTNESS.DARK}
      />
      {children}
    </View>
  );
};

const styles = StyleSheet.create({ ground: { flex: 1 } });

export default RingingGround;
