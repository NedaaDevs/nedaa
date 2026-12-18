import { useState } from "react";

import { HStack, type HStackProps } from "@/components/ui/hstack";
import { spaceWidth } from "@/components/ui/screen-content";
import {
  WindowControlProbe,
  type WindowControlClearance,
} from "@/components/ui/top-chrome/window-control-probe";
import { useRTL } from "@/contexts/RTLContext";

const ZERO_CLEARANCE: WindowControlClearance = { left: 0, right: 0 };

type TopChromeProps = Omit<HStackProps, "paddingHorizontal"> & {
  gutter?: Parameters<typeof spaceWidth>[0];
  startOverhang?: number;
  keepCentred?: boolean;
};

export const TopChrome = ({
  gutter,
  startOverhang = 0,
  keepCentred = false,
  children,
  ...props
}: TopChromeProps) => {
  const { isRTL } = useRTL();
  const [{ left, right }, setClearance] = useState(ZERO_CLEARANCE);
  const start = isRTL ? right : left;
  const end = isRTL ? left : right;
  const base = gutter === undefined ? 0 : spaceWidth(gutter);
  const symmetric = Math.max(base, start, end);

  return (
    <HStack
      {...props}
      paddingStart={keepCentred ? symmetric : Math.max(base, start)}
      paddingEnd={keepCentred ? symmetric : Math.max(base, end)}>
      {children}
      <WindowControlProbe
        // The probe spans the row and its hanging back target.
        style={{ position: "absolute", top: 0, bottom: 0, start: -startOverhang, end: 0 }}
        pointerEvents="none"
        onClearanceChange={({ nativeEvent }) => setClearance(nativeEvent)}
      />
    </HStack>
  );
};
