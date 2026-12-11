import { useEffect, useState } from "react";
import { useIsFocused } from "expo-router";

import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { useAlarmGuideStore } from "@/stores/alarmGuide";

// Opens by itself once, then on request; only while its screen is focused.
// Any close counts as seen, a close from leaving the screen included.
export const useAlarmGuide = () => {
  const focused = useIsFocused();
  const hydrated = usePersistHydrated(useAlarmGuideStore.persist);
  const seen = useAlarmGuideStore((state) => state.hasSeenGuide);
  const markGuideSeen = useAlarmGuideStore((state) => state.markGuideSeen);
  const [asked, setAsked] = useState(false);
  const wanted = asked || (hydrated && !seen);

  // Leaving the screen closes the guide, and counts as its close.
  const [wasFocused, setWasFocused] = useState(focused);
  const [leftOpen, setLeftOpen] = useState(false);
  if (focused !== wasFocused) {
    setWasFocused(focused);
    setLeftOpen(!focused && wanted);
    if (!focused) setAsked(false);
  }
  useEffect(() => {
    if (leftOpen) markGuideSeen();
  }, [leftOpen, markGuideSeen]);

  return {
    open: focused && wanted,
    show: () => setAsked(true),
    close: () => {
      setAsked(false);
      markGuideSeen();
    },
  };
};
