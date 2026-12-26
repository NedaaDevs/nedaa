import type { ComponentProps, ReactNode } from "react";

import { ScreenContent } from "@/components/ui/screen-content";
import { SkyScrollView } from "@/components/ui/sky-background";

const GROW = { flexGrow: 1 };

type Props = Pick<ComponentProps<typeof SkyScrollView>, "keyboardShouldPersistTaps"> & {
  children: ReactNode;
};

/** A step's scrolling column; a step holding a list draws its own. */
export const StepBody = ({ children, keyboardShouldPersistTaps }: Props) => (
  <SkyScrollView
    contentContainerStyle={GROW}
    showsVerticalScrollIndicator={false}
    keyboardShouldPersistTaps={keyboardShouldPersistTaps}>
    <ScreenContent paddingVertical="$4" gap="$5">
      {children}
    </ScreenContent>
  </SkyScrollView>
);
