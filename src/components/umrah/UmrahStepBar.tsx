import type { ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VStack } from "@/components/ui/vstack";

/** The bar at the foot of the step screen, under its buttons. */
export const UmrahStepBar = ({ children }: { children: ReactNode }) => {
  const insets = useSafeAreaInsets();
  return (
    <VStack paddingBottom={insets.bottom} backgroundColor="$bar">
      <VStack gap="$2.5" paddingHorizontal="$group" paddingVertical="$2.5">
        {children}
      </VStack>
    </VStack>
  );
};
