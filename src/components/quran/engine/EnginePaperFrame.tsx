import { use, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VStack } from "@/components/ui/vstack";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";

// Paper from the top edge down: over a padded screen edge it reaches back
// under the status bar, so no band of another colour shows there.
const EnginePaperFrame = ({ color, children }: { color: string; children: ReactNode }) => {
  const { top } = useSafeAreaInsets();
  const padded = use(UnderStatusBarContext) === null;
  return (
    <VStack
      testID="engine-paper-frame"
      flex={1}
      style={{ marginTop: padded ? -top : undefined, paddingTop: top, backgroundColor: color }}>
      {children}
    </VStack>
  );
};

export default EnginePaperFrame;
