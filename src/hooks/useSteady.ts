import { useLayoutEffect, useRef, useState } from "react";

// A function that keeps its identity across renders and always runs the
// latest `fn`, so a handler passed down redraws nothing when it changes.
// It is for events: calling it during render runs the previous `fn`.
export const useSteady = <A extends unknown[], R>(fn: (...args: A) => R) => {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  const [steady] = useState(
    () =>
      (...args: A) =>
        latest.current(...args)
  );
  return steady;
};
