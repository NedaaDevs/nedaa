import type { ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VStack } from "@/components/ui/vstack";
import { RINGING_MAX_WIDTH } from "@/constants/AlarmRinging";

/** The ringing column: one width at most, inside the safe area. */
export const RingingColumn = ({ children }: { children: ReactNode }) => {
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
