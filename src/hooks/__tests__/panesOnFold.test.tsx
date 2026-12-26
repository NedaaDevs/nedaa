import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { SafeAreaInsetsContext, type EdgeInsets } from "react-native-safe-area-context";

import { PANES } from "@/constants/Panes";
import { RTLContext } from "@/contexts/RTLContext";
import { FoldProvider } from "@/hooks/useFold";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { division, reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { PHONE, setWindow, WINDOWS } from "@/test-helpers/window";

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);

// The reader's real output, fed to the pane rule for the same window.

const TURNED_DUO = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };
const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
/** A fold off the middle, as the device reports it from the window's left. */
const FOLD = { x: 440, y: 0, width: 30, height: TURNED_DUO.height };

const inApp = (isRTL: boolean, insets: EdgeInsets) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SafeAreaInsetsContext value={insets}>
        <RTLContext value={{ isRTL, direction: isRTL ? "rtl" : "ltr" }}>
          <FoldProvider>{children}</FoldProvider>
        </RTLContext>
      </SafeAreaInsetsContext>
    );
  };

beforeEach(() => {
  resetRegions();
  return setWindow(TURNED_DUO);
});
afterEach(() => setWindow(PHONE));

const ROWS = [false, true].flatMap((isRTL) =>
  [NONE, { ...NONE, left: 80 }, { ...NONE, right: 80 }].map((insets) => ({ isRTL, insets }))
);

it.each(ROWS)(
  "lays the gap on the reported fold, RTL $isRTL, insets $insets.left|$insets.right",
  async ({ isRTL, insets }) => {
    await reportRegions([division(FOLD)]);
    const { result } = await renderHook(usePaneLayout, { wrapper: inApp(isRTL, insets) });
    const layout = result.current;
    if (layout.panes !== PANES.TWO) throw new Error("two panes expected");

    const { width } = TURNED_DUO;
    const frame = width - insets.left - insets.right;
    expect(layout.start).toBe(layout.end);
    expect(layout.lead + layout.start + layout.gap + layout.end).toBeLessThanOrEqual(frame);
    const gapLeft = isRTL
      ? width - insets.right - layout.lead - layout.start - layout.gap
      : insets.left + layout.lead + layout.start;
    expect([gapLeft, gapLeft + layout.gap]).toEqual([FOLD.x, FOLD.x + FOLD.width]);
  }
);
