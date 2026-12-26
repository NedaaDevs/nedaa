import { useEffect, useState } from "react";

import { useBusyMoment } from "@/hooks/useBusyMoment";
import { onForeground } from "@/utils/appForeground";

// Whether the crash prompt may open. A busy moment waits for the next return
// to the front; an alert launch waits for the next cold start.
export const useCrashPromptTurn = (): boolean => {
  const { hydrated, busy } = useBusyMoment();
  const [passed, setPassed] = useState(false);

  useEffect(() => {
    const subscription = onForeground(() => setPassed(false));
    return () => subscription.remove();
  }, []);

  // Set during render: a busy moment counts once the stored state has loaded.
  if (hydrated && busy && !passed) setPassed(true);

  return hydrated && !busy && !passed;
};
