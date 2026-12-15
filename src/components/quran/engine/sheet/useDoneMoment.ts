import { useEffect, useState } from "react";

// How long an action shows that it is done.
export const DONE_MS = 1600;

// An action's moment of done, such as Copied or Shared: a repeat restarts it.
export const useDoneMoment = () => {
  // Counts times done, so a repeat restarts the moment; 0 shows the action.
  const [times, setTimes] = useState(0);

  // The timer goes with the sheet, so a closed sheet sets no state.
  useEffect(() => {
    if (times === 0) return;
    const timer = setTimeout(() => setTimes(0), DONE_MS);
    return () => clearTimeout(timer);
  }, [times]);

  // A refused, dismissed or failed action shows and says nothing.
  const doneWith = async (act: () => Promise<boolean>) => {
    const didIt = await act().catch(() => false);
    if (didIt) setTimes((n) => n + 1);
  };

  return { done: times > 0, doneWith };
};
