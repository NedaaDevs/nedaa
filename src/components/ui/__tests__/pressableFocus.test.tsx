import type { ReactElement } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { AudioPlayerBar } from "@/components/audio/AudioPlayerBar";
import { PlayerPanel, usePlayerPage } from "@/components/audio/PlayerPanel";
import { ActionsheetItem } from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { BUTTON_INTENT, type ButtonIntent } from "@/components/ui/button/intents";
import { Card } from "@/components/ui/card";
import { Modal, ModalCloseButton, ModalContent } from "@/components/ui/modal";
import { Pressable } from "@/components/ui/pressable";
import { Tile } from "@/components/ui/tile";
import { AUDIO_PLAYER_STATE } from "@/constants/AudioPlayer";
import { DESIGN_DARK, DESIGN_LIGHT, designColour } from "@/constants/DesignSystem";
import { BRIGHTNESS, NEDAA_DARK, NEDAA_LIGHT } from "@/constants/Palette";
import { PHASE } from "@/constants/Phase";
import { AppMode } from "@/enums/app";
import i18n from "@/localization/i18n";
import { liveView } from "@/test-helpers/audioPlayerView";
import { contrast, over } from "@/test-helpers/contrast";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";
import { skyScene } from "@/utils/sky";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

/** WCAG 1.4.11: a focus mark against what it is drawn on. */
const NON_TEXT = 3;

const THEMES = [AppMode.LIGHT, AppMode.DARK] as const;
const DESIGN = { [AppMode.LIGHT]: DESIGN_LIGHT, [AppMode.DARK]: DESIGN_DARK } as const;
const PALETTE = { [AppMode.LIGHT]: NEDAA_LIGHT, [AppMode.DARK]: NEDAA_DARK } as const;
const SKY = { [AppMode.LIGHT]: BRIGHTNESS.LIGHT, [AppMode.DARK]: BRIGHTNESS.DARK } as const;

const focusColour = (theme: TestTheme) => designColour(DESIGN[theme], "color.focus");
const focusWidth = (theme: TestTheme) => parseFloat(DESIGN[theme].semantic["size.focus-width"]);

const NoGlyph = () => null;
const LABEL = "Open";

type Control = {
  draw: () => ReactElement;
  name: () => string;
  ring: (theme: TestTheme) => string;
};

const named = (draw: () => ReactElement): Control => ({
  draw,
  name: () => LABEL,
  ring: focusColour,
});

/** An accent fill shares the focus hue, so its ring takes the page's ground. */
const onAccent = (theme: TestTheme) => PALETTE[theme].bg.hex;

const paused = () => liveView(AUDIO_PLAYER_STATE.PAUSED);

const Panel = () => <PlayerPanel view={paused()} at={usePlayerPage()} active />;

/** The play button on an accent fill, by its spoken name. */
const playOnAccent = (draw: () => ReactElement): Control => ({
  draw,
  name: () => i18n.t("audioPlayer.play"),
  ring: onAccent,
});

/** The accent fill matches the focus hue: its ring takes the label ink. */
const button = (intent: ButtonIntent): [string, Control] => [
  `Button ${intent}`,
  {
    ...named(() => (
      <Button intent={intent} onPress={() => {}}>
        <Button.Text>{LABEL}</Button.Text>
      </Button>
    )),
    ...(intent === BUTTON_INTENT.PRIMARY && {
      ring: (theme: TestTheme) => PALETTE[theme].bg.hex,
    }),
  },
];

/** Every shared control a keyboard can stop on. */
const CONTROLS: readonly [string, Control][] = [
  ["Pressable", named(() => <Pressable accessibilityLabel={LABEL} onPress={() => {}} />)],
  ...Object.values(BUTTON_INTENT).map(button),
  ["Card.Pressable", named(() => <Card.Pressable accessibilityLabel={LABEL} onPress={() => {}} />)],
  ["Tile", named(() => <Tile icon={NoGlyph} label={LABEL} onPress={() => {}} />)],
  [
    "ModalCloseButton",
    {
      ...named(() => (
        <Modal isOpen>
          <ModalContent>
            <ModalCloseButton />
          </ModalContent>
        </Modal>
      )),
      name: () => i18n.t("common.close"),
    },
  ],
  ["ActionsheetItem", named(() => <ActionsheetItem accessibilityLabel={LABEL} />)],
  ["PlayerPanel play", playOnAccent(() => <Panel />)],
  ["AudioPlayerBar play", playOnAccent(() => <AudioPlayerBar view={paused()} onOpen={() => {}} />)],
];

/** The control's resting fill over the page, else the page. */
const restingFill = (style: StyleProp<ViewStyle>, theme: TestTheme): string => {
  const ground = PALETTE[theme].bg.hex;
  const fill: unknown = StyleSheet.flatten(style)?.backgroundColor;
  if (fill === undefined || fill === "transparent" || fill === "rgba(0,0,0,0)") return ground;
  if (typeof fill !== "string" || !fill.startsWith("#")) throw new Error(`unread fill ${fill}`);
  return over(fill, ground);
};

/** The plain sky's base stops: what a fill-less control can lie on. */
const skyStops = (theme: TestTheme) => {
  const scene = skyScene(SKY[theme], PHASE.DAY);
  return scene.base.stops.map(({ color }) => over(color, scene.underlay));
};

describe.each(CONTROLS)("keyboard focus on %s", (_label, { draw, name, ring }) => {
  const control = () => screen.getByRole("button", { name: name() });

  it.each(THEMES)("draws the ring inside its own box in the %s theme", async (theme) => {
    await renderWithTheme(draw(), { theme });
    expect(control()).not.toHaveStyle({ outlineWidth: focusWidth(theme) });

    await act(() => fireEvent(control(), "focus"));

    expect(control()).toHaveStyle({
      outlineColor: ring(theme),
      outlineWidth: focusWidth(theme),
      // Pulled in by its own width, so a clipping parent never cuts it.
      outlineOffset: -focusWidth(theme),
      outlineStyle: "solid",
    });
  });

  it("takes the ring away on blur", async () => {
    await renderWithTheme(draw());
    await act(() => fireEvent(control(), "focus"));
    expect(control()).toHaveStyle({ outlineWidth: focusWidth(AppMode.LIGHT) });

    await act(() => fireEvent(control(), "blur"));

    expect(control()).not.toHaveStyle({ outlineWidth: focusWidth(AppMode.LIGHT) });
  });

  it.each(THEMES)("keeps the ring at 3:1 on what it is drawn on in the %s theme", async (theme) => {
    await renderWithTheme(draw(), { theme });
    const fill = restingFill(control().props.style, theme);
    const grounds = fill === PALETTE[theme].bg.hex ? [fill, ...skyStops(theme)] : [fill];

    for (const ground of grounds) {
      expect(contrast(ring(theme), ground)).toBeGreaterThanOrEqual(NON_TEXT);
    }
  });
});
