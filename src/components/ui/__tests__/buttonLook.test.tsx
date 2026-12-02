import { screen } from "@testing-library/react-native";
import { getTokenValue } from "tamagui";

import { BUTTON_INTENT, Button, LINK_TONE } from "@/components/ui/button";
import { DISABLED_OPACITY } from "@/components/ui/button/intents";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";

const BUTTON_SIZES = ["xs", "sm", "md", "lg", "xl"] as const;

const renderButton = (props: Parameters<typeof Button>[0] = {}) =>
  renderWithTheme(
    <Button onPress={jest.fn()} {...props}>
      <Button.Text>Retry</Button.Text>
    </Button>
  );

const frame = () => styleOf(screen.getByRole("button", { name: "Retry" }));
const label = () => styleOf(screen.getByText("Retry"));

describe("Button look", () => {
  // The button's inset is its own; a section gap may grow without moving it.
  it("pads the md button 20 at each side, apart from the section gap", async () => {
    await renderButton();

    expect(frame()).toMatchObject({ paddingLeft: 20, paddingRight: 20 });
    expect(frame().paddingLeft).not.toBe(getTokenValue("$section", "space"));
  });

  // A caller that draws a stroke names its colour; the button sets none.
  it.each(Object.values(BUTTON_INTENT))("sets no border colour of its own (%s)", async (intent) => {
    await renderButton({ intent });

    expect(frame().borderTopColor).toBeUndefined();
  });

  it("rounds every button as a control", async () => {
    await renderButton();

    expect(frame().borderTopLeftRadius).toBe(getTokenValue("$control", "radius"));
  });

  it("fills the primary button with the accent, lit by the accent glow", async () => {
    await renderButton();

    expect(frame().backgroundColor).toBe(NEDAA_LIGHT.accent.hex);
    expect(String(frame().boxShadow)).toContain(NEDAA_LIGHT.accentGlow.hex);
    expect(label().color).toBe(NEDAA_LIGHT.bg.hex);
  });

  // The secondary button carries no stroke: a glass fill and an inset hairline.
  it("draws the outline button as glass with an inset hairline ring", async () => {
    await renderButton({ intent: BUTTON_INTENT.OUTLINE });

    expect(frame().backgroundColor).toBe(NEDAA_LIGHT.surfaceGlass.hex);
    expect(frame().borderTopWidth ?? 0).toBe(0);
    expect(String(frame().boxShadow)).toContain(`inset 0 0 0 1px ${NEDAA_LIGHT.hairline.hex}`);
    expect(label().color).toBe(NEDAA_LIGHT.fg.hex);
  });

  // A destructive button is an outline in the danger tone, label and ring.
  it("inks the destructive label and ring in $danger, on glass", async () => {
    await renderButton({ intent: BUTTON_INTENT.DESTRUCTIVE });

    expect(frame().backgroundColor).toBe(NEDAA_LIGHT.surfaceGlass.hex);
    expect(label().color).toBe(NEDAA_LIGHT.danger.hex);
    expect(String(frame().boxShadow)).toContain(`inset 0 0 0 1px ${NEDAA_LIGHT.danger.hex}`);
  });

  it("sets the md button 50 high, its label at 16", async () => {
    await renderButton();

    expect(frame().minHeight).toBe(50);
    expect(label().fontSize).toBe(16);
  });

  // A larger size name never draws a smaller button.
  it("stands each size taller than the last, its label never smaller", async () => {
    await renderWithTheme(
      <>
        {BUTTON_SIZES.map((size) => (
          <Button key={size} size={size} onPress={jest.fn()}>
            <Button.Text>{size}</Button.Text>
          </Button>
        ))}
      </>
    );
    const drawn = BUTTON_SIZES.map((size) => ({
      height: styleOf(screen.getByRole("button", { name: size })).minHeight,
      font: styleOf(screen.getByText(size)).fontSize,
    }));

    drawn.slice(1).forEach((step, i) => {
      expect(step.height).toBeGreaterThan(drawn[i].height);
      expect(step.font).toBeGreaterThanOrEqual(drawn[i].font);
    });
  });

  // Sticky action bars and onboarding footers carry the large size.
  it.each([
    ["lg", "$14"],
    ["xl", "$16"],
  ] as const)("sets %s at the %s size step", async (size, step) => {
    await renderButton({ size });

    expect(frame().minHeight).toBe(getTokenValue(step, "size"));
  });

  // A way out speaks quietly; the accent is kept for a way on.
  it("sets the text button quiet in $fg, 44 high, inset 8", async () => {
    await renderButton({ intent: BUTTON_INTENT.LINK });

    expect(frame()).toMatchObject({ minHeight: 44, paddingLeft: 8, paddingRight: 8 });
    expect(frame().backgroundColor).toBe("transparent");
    expect(label().color).toBe(NEDAA_LIGHT.fg.hex);
  });

  // A link's box is already the 44pt target, so it takes no slop.
  it("adds no touch slop to a small link, but does to a small primary", async () => {
    await renderButton({ size: "sm", intent: BUTTON_INTENT.LINK });
    expect(screen.getByRole("button", { name: "Retry" }).props.hitSlop).toBeUndefined();
    await screen.unmount();

    await renderButton({ size: "sm" });
    expect(screen.getByRole("button", { name: "Retry" }).props.hitSlop).toMatchObject({
      top: expect.any(Number),
    });
  });

  it("inks an accent-toned text button in $accentText", async () => {
    await renderButton({ intent: BUTTON_INTENT.LINK, tone: LINK_TONE.ACCENT });

    expect(label().color).toBe(NEDAA_LIGHT.accentText.hex);
  });

  it("dims a disabled text button, keeping its weight and target", async () => {
    await renderButton({ intent: BUTTON_INTENT.LINK, disabled: true });

    expect(frame()).toMatchObject({ minHeight: 44, opacity: DISABLED_OPACITY });
    expect(String(label().fontFamily)).toMatch(/SemiBold/);
  });

  // Only the primary call to action glows.
  it.each([BUTTON_INTENT.OUTLINE, BUTTON_INTENT.LINK, BUTTON_INTENT.DESTRUCTIVE])(
    "keeps the %s button free of the accent glow",
    async (intent) => {
      await renderButton({ intent });

      expect(String(frame().boxShadow ?? "")).not.toContain(NEDAA_LIGHT.accentGlow.hex);
    }
  );
});
