import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { FOLD_STATE } from "@/constants/Fold";
import { RTLContext } from "@/contexts/RTLContext";
import { FoldProvider, useFold } from "@/hooks/useFold";
import { REGION_KIND } from "@/test-helpers/reservedRegionsMock";
import { FOLD } from "@/test-helpers/window";

// The real package with no native view: the JS loads and finds no fold.
// A real binary without the view cannot draw it; only a rebuild fixes that.

const Root = ({ children }: { children: ReactNode }) => (
  <SafeAreaInsetsContext value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
    <RTLContext value={{ isRTL: false, direction: "ltr" }}>
      <FoldProvider>{children}</FoldProvider>
    </RTLContext>
  </SafeAreaInsetsContext>
);

const State = () => <Text>{useFold().state}</Text>;

it("loads and finds no fold without the native view", async () => {
  await render(<State />, { wrapper: Root });
  expect(screen.getByText(FOLD_STATE.NONE)).toBeOnTheScreen();
});

it("reads the fold from the events the real native view sends", async () => {
  await render(<State />, { wrapper: Root });
  await fireEvent(screen.getByText(FOLD_STATE.NONE), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, ...FOLD } },
  });
  await fireEvent(screen.getByText(FOLD_STATE.NONE), "regionsChange", {
    nativeEvent: {
      regions: [
        {
          kind: REGION_KIND.DIVISION,
          frame: { x: 0, y: 455.5, width: FOLD.width, height: 40 },
          occludesContent: false,
        },
      ],
    },
  });
  expect(screen.getByText(FOLD_STATE.FLAT)).toBeOnTheScreen();
});
