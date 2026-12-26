import type { ReactNode } from "react";
import { StyleSheet, type ViewStyle } from "react-native";
import { screen } from "@testing-library/react-native";

import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { SideRoom } from "@/components/ui/side-room";
import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { Text } from "@/components/ui/text";
import { UmrahStepBar } from "@/components/umrah/UmrahStepBar";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { renderWithTheme } from "@/test-helpers/theme";
import { WINDOWS, setWindow } from "@/test-helpers/window";

const SIDE = 44;
const ROOM = { paddingStart: SIDE, paddingEnd: SIDE };
const UMRAH_ACTION = "Done";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 44, bottom: 0, left: 44 }),
}));

/** A sky screen's content, inside the side room its ground runs under. */
const UnderSky = ({ children }: { children: ReactNode }) => (
  <SideTabsRoomContext value={ROOM}>
    <SideRoom>{children}</SideRoom>
  </SideTabsRoomContext>
);

const bar = (
  <StickyActionBar
    state={STICKY_ACTION_STATE.READY}
    label="Share"
    busyStatus=""
    onPress={jest.fn()}
  />
);

const rootStyle = () => StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.ROOT).props.style);

/** The side margins and paddings of every host that has any. */
const sideStyles = (node: unknown): object[] => {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(sideStyles);
  const { props, children } = node as { props: { style?: ViewStyle }; children: unknown };
  const style: ViewStyle = StyleSheet.flatten(props.style) ?? {};
  const own = style.marginStart === undefined ? [] : [style];
  return [...own, ...sideStyles(children)];
};

const BLEED = { marginStart: -SIDE, marginEnd: -SIDE, paddingStart: SIDE, paddingEnd: SIDE };

describe("a foot bar beside side insets", () => {
  it("runs its ground to the window's sides and keeps its content clear", async () => {
    await renderWithTheme(<UnderSky>{bar}</UnderSky>);

    expect(rootStyle()).toMatchObject(BLEED);
  });

  it("does the same for the Umrah bar", async () => {
    const view = await renderWithTheme(
      <UnderSky>
        <UmrahStepBar>
          <Text>{UMRAH_ACTION}</Text>
        </UmrahStepBar>
      </UnderSky>
    );

    expect(sideStyles(view.toJSON())).toEqual([expect.objectContaining(BLEED)]);
  });

  it("stays in place where the edge around it already pads the sides", async () => {
    await renderWithTheme(bar);

    expect(rootStyle().marginStart).toBeUndefined();
    expect(rootStyle().paddingStart).toBeUndefined();
  });

  it.each([
    { pane: "start", start: bar, end: <Text>end</Text>, out: "marginStart", held: "marginEnd" },
    { pane: "end", start: <Text>start</Text>, end: bar, out: "marginEnd", held: "marginStart" },
  ] as const)(
    "in the $pane pane, runs out only on the window's side",
    async ({ start, end, out, held }) => {
      await setWindow({ width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width });
      await renderWithTheme(
        <UnderSky>
          <PanePair narrow={NARROW.END} start={start} end={end} />
        </UnderSky>
      );

      expect(rootStyle()[out]).toBe(-SIDE);
      expect(rootStyle()[held]).toBe(-0);
    }
  );
});
