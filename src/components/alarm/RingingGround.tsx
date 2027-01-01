import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { SideRoom } from "@/components/ui/side-room";
import { useBrightness } from "@/components/ui/theme-color";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { RINGING_GROUND } from "@/constants/Palette";
import { AlarmLargeContext } from "@/contexts/AlarmLargeContext";
import { useAlarmLargeForWindow } from "@/hooks/useAlarmLarge";
import { ringingGroundImage } from "@/utils/ringingGround";

/** The ground under a ringing screen and a task trial, in the app's theme, sized for its window. */
const RingingGround = ({ children }: { children: ReactNode }) => {
  const brightness = useBrightness();
  const size = useWindowDimensions();
  const large = useAlarmLargeForWindow();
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
      {/* The app's background is under the bar, so it follows the theme. */}
      <ScreenStatusBar />
      <AlarmLargeContext value={large}>
        <SideRoom>{children}</SideRoom>
      </AlarmLargeContext>
    </View>
  );
};

const styles = StyleSheet.create({ ground: { flex: 1 } });

export default RingingGround;
