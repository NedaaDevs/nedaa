import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import { textLayouts, type MeasuredPage } from "@/utils/textLayouts";

/** The list's page layouts, kept to the heights its pages report. */
export const useTextLayouts = ({
  pages,
  size,
  start,
  gap,
  estimate,
}: {
  pages: number;
  size: number;
  start: number;
  gap: number;
  estimate: number;
}) => {
  const [measured, setMeasured] = useState<ReadonlyMap<number, MeasuredPage>>(new Map());
  const layouts = useMemo(
    () => textLayouts({ pages, measured, size, start, gap, estimate }),
    [pages, measured, size, start, gap, estimate]
  );
  const latest = useRef(layouts);
  useLayoutEffect(() => {
    latest.current = layouts;
  }, [layouts]);
  const layoutOf = useCallback((page: number) => latest.current[page - 1], []);
  const getItemLayout = useCallback((_data: unknown, index: number) => layouts[index], [layouts]);
  const onHeight = useCallback(
    (page: number, height: number) =>
      setMeasured((before) => {
        const known = before.get(page);
        if (known?.height === height && known.size === size) return before;
        return new Map(before).set(page, { height, size });
      }),
    [size]
  );
  return { getItemLayout, layoutOf, onHeight };
};
