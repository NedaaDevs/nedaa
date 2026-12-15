import { useEffect } from "react";
import { router } from "expo-router";

import { addPendingScreenListener, takePendingScreen } from "expo-widget";
import { controlScreenHref } from "@/utils/controlScreen";

// Opens the screen an iOS Control asked for. Native holds it until taken, so a
// cold start reads it here at mount and a warm tap hears the event.
export const useControlScreens = (canNavigate: boolean) => {
  useEffect(() => {
    if (!canNavigate) return;

    const open = () => {
      const href = controlScreenHref(takePendingScreen());
      if (href != null) router.navigate(href);
    };
    const subscription = addPendingScreenListener(open);
    open();
    return () => subscription.remove();
  }, [canNavigate]);
};
