import type { ReactNode } from "react";
import { getTokenValue } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";

type Props = {
  children: ReactNode;
  /** Clear space at the scroll's foot. */
  bottom: number;
};

/** The pane beside a page's header, its first part level with the title. */
export const BesidePane = ({ children, bottom }: Props) => {
  const insets = useSafeAreaInsets();
  return (
    <SkyScrollView
      contentContainerStyle={{
        flexGrow: 1,
        // The header's top row stands over its title.
        paddingTop: insets.top + getTokenValue("$target", "size"),
        paddingBottom: bottom,
      }}>
      <SkyOccluder column>
        <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
          {children}
        </ScreenContent>
      </SkyOccluder>
    </SkyScrollView>
  );
};
