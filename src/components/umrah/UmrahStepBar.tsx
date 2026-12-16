import type { ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ActionBarColumn } from "@/components/ui/screen-content";
import { VStack } from "@/components/ui/vstack";

/** The bar at the foot of the step screen, under its buttons. */
export const UmrahStepBar = ({ children }: { children: ReactNode }) => {
  const insets = useSafeAreaInsets();
  return (
    <VStack paddingBottom={insets.bottom} backgroundColor="$bar">
      <ActionBarColumn
        gap="$1.5"
        paddingTop="$1.5"
        // The home indicator's inset is the bar's foot; with none, a small one.
        paddingBottom={insets.bottom > 0 ? 0 : "$2"}>
        {children}
      </ActionBarColumn>
    </VStack>
  );
};
