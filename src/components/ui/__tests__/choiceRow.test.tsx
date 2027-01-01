import { StyleSheet, Text } from "react-native";
import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { FontLanguage, getTokenValue } from "tamagui";

import { CHOICE_ROW_PART, ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { LIST_GROUP_PART } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";

let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));

const GROUP = "Appearance";
const OPTIONS = [
  { id: "light", title: "Light", subtitle: "Always bright" },
  { id: "dark", title: "Dark", subtitle: "Always dark" },
] as const;

type Setup = { selected?: string; onPress?: (id: string) => void };

const renderGroup = ({ selected = "light", onPress = jest.fn() }: Setup = {}) =>
  renderWithTheme(
    <ChoiceGroup label={GROUP}>
      {OPTIONS.map(({ id, title, subtitle }) => (
        <ChoiceRow
          key={id}
          title={title}
          subtitle={subtitle}
          selected={selected === id}
          onPress={() => onPress(id)}
          leading={<Text testID={`leading-${id}`}>*</Text>}
        />
      ))}
    </ChoiceGroup>
  );

const rows = () => screen.getAllByRole("radio");
const checks = () => screen.getAllByTestId(CHOICE_ROW_PART.CHECK, { includeHiddenElements: true });
const ticks = () => screen.queryAllByTestId(CHOICE_ROW_PART.TICK, { includeHiddenElements: true });

// Each flattened style opacity from the element up to the root, multiplied.
const opacityOf = (node: ReturnType<typeof screen.getByText>): number => {
  let product = 1;
  for (let at: typeof node | null = node; at; at = at.parent) {
    product *= Number(StyleSheet.flatten(at.props.style)?.opacity ?? 1);
  }
  return product;
};

const styleOf = (row: ReturnType<typeof rows>[number]) => StyleSheet.flatten(row.props.style);

describe("ChoiceRow", () => {
  beforeEach(() => {
    mockReduced = false;
  });

  // A control inside the radio is out of a screen reader's reach.
  it("sets a footer on its card, beside the radio and not in it", async () => {
    await renderWithTheme(
      <ChoiceRow
        title="Light"
        selected
        onPress={jest.fn()}
        footer={<Text accessibilityRole="button">Pause</Text>}
        testID="light"
      />
    );
    expect(within(screen.getByRole("radio")).queryByText("Pause")).toBeNull();
    const card = screen.getByTestId(CHOICE_ROW_PART.CARD);
    expect(within(card).getByRole("radio")).toBeOnTheScreen();
    expect(within(card).getByText("Pause")).toBeOnTheScreen();
    expect(StyleSheet.flatten(card.props.style)).toMatchObject({
      backgroundColor: NEDAA_LIGHT.accentSoft.hex,
    });
  });

  // The card holds other controls, so the row under the finger answers alone.
  it.each([
    ["a footer", <Text key="footer">Pause</Text>],
    ["a footer's place", null],
  ])("washes a pressed row on a card with %s", async (_case, footer) => {
    await renderWithTheme(
      <ChoiceRow title="Light" selected={false} onPress={jest.fn()} footer={footer} />
    );
    expect(screen.getByTestId(CHOICE_ROW_PART.CARD)).toBeOnTheScreen();
    await act(() => fireEvent(rows()[0], "responderGrant", { nativeEvent: {} }));
    expect(styleOf(rows()[0])).toMatchObject({
      opacity: 1,
      backgroundColor: NEDAA_LIGHT.pressed.hex,
      borderTopLeftRadius: getTokenValue("$card", "radius"),
    });
  });

  it("reads each row as a radio in a named group", async () => {
    await renderGroup();

    expect(screen.getByLabelText(GROUP)).toHaveProp("accessibilityRole", "radiogroup");
    expect(rows().map((row) => row.props.accessibilityLabel)).toEqual(
      OPTIONS.map(({ title, subtitle }) => i18n.t("a11y.join", { first: title, second: subtitle }))
    );
  });

  it("marks only the chosen row selected, by state and by its check", async () => {
    await renderGroup({ selected: "dark" });

    expect(rows().map((row) => row.props.accessibilityState?.selected)).toEqual([false, true]);
    expect(checks()).toHaveLength(2);
    expect(ticks()).toHaveLength(1);
  });

  it("reports a press", async () => {
    const onPress = jest.fn();
    await renderGroup({ onPress });

    await userEvent.setup().press(rows()[1]);

    expect(onPress).toHaveBeenCalledWith("dark");
  });

  it("draws what it is given at the start", async () => {
    await renderGroup();

    expect(screen.getByTestId("leading-light")).toBeOnTheScreen();
  });

  it("reads the title alone when there is no subtitle", async () => {
    await renderWithTheme(<ChoiceRow title="العربية" selected={false} onPress={jest.fn()} />);

    expect(rows()[0]).toHaveProp("accessibilityLabel", "العربية");
  });

  it("gives every row a role, a name and a 44pt target", async () => {
    await renderGroup();

    expect(controlProblems()).toEqual([]);
  });

  it("holds a disabled row still and says it is dimmed", async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <ChoiceRow title="Update by itself" selected={false} onPress={onPress} disabled />
    );

    const row = rows()[0];
    expect(row).toBeDisabled();
    expect(row.props.accessibilityState).toEqual({ selected: false, disabled: true });
    await userEvent.setup().press(row);

    expect(onPress).not.toHaveBeenCalled();
  });

  it("shows a pill at full strength beside a dimmed name, read with the title", async () => {
    await renderWithTheme(
      <ChoiceRow
        title="Update by itself"
        pill="Coming later"
        selected={false}
        onPress={jest.fn()}
        disabled
      />
    );

    expect(rows()[0]).toHaveProp(
      "accessibilityLabel",
      i18n.t("a11y.join", { first: "Update by itself", second: "Coming later" })
    );
    expect(opacityOf(screen.getByText("Coming later"))).toBe(1);
    expect(opacityOf(screen.getByText("Update by itself"))).toBeLessThan(1);
    expect(opacityOf(checks()[0])).toBeLessThan(1);
  });

  it("reads the pill between the title and the subtitle", async () => {
    await renderWithTheme(
      <ChoiceRow title="A" pill="B" subtitle="C" selected={false} onPress={jest.fn()} />
    );

    expect(rows()[0]).toHaveProp(
      "accessibilityLabel",
      i18n.t("a11y.join", { first: i18n.t("a11y.join", { first: "A", second: "B" }), second: "C" })
    );
  });

  it("draws its own edge", async () => {
    await renderGroup();

    expect(styleOf(rows()[0]).borderTopWidth).toBe(1);
  });

  // A card under the finger shrinks a touch and keeps its full colour.
  it.each([
    [false, [{ scale: 0.98 }]],
    [true, undefined],
  ] as const)("presses in (Reduce Motion: %s)", async (reduced, transform) => {
    mockReduced = reduced;
    await renderGroup();

    await act(() => fireEvent(rows()[0], "responderGrant", { nativeEvent: {} }));

    expect(styleOf(rows()[0])).toMatchObject({ opacity: 1 });
    expect(styleOf(rows()[0]).transform).toEqual(transform);
  });

  describe("grouped", () => {
    const renderGrouped = (selected = "light") =>
      renderWithTheme(
        <ChoiceGroup label={GROUP} variant={LIST_ROW_VARIANT.GROUPED}>
          {OPTIONS.map(({ id, title, subtitle }) => (
            <ChoiceRow
              key={id}
              title={title}
              subtitle={subtitle}
              subtitleLocale={id === "dark" ? AppLocale.AR : undefined}
              selected={selected === id}
              onPress={jest.fn()}
            />
          ))}
        </ChoiceGroup>
      );

    it("reads the rows as radios in a named group", async () => {
      await renderGrouped();

      expect(screen.getByLabelText(GROUP)).toHaveProp("accessibilityRole", "radiogroup");
      expect(rows()).toHaveLength(OPTIONS.length);
    });

    // The group draws the edge and a rule between rows; a row draws neither.
    it("sets the rows in one card, a rule between each", async () => {
      await renderGrouped();

      expect(
        screen.getAllByTestId(LIST_GROUP_PART.DIVIDER, { includeHiddenElements: true })
      ).toHaveLength(OPTIONS.length - 1);
      expect(styleOf(rows()[0]).borderTopWidth).toBeUndefined();
    });

    it("tints the chosen row, which keeps its check", async () => {
      await renderGrouped("dark");

      expect(styleOf(rows()[1])).toMatchObject({ backgroundColor: NEDAA_LIGHT.accentSoft.hex });
      expect(styleOf(rows()[0]).backgroundColor).not.toBe(NEDAA_LIGHT.accentSoft.hex);
      expect(ticks()).toHaveLength(1);
    });

    it("washes a pressed row and keeps its full colour", async () => {
      await renderGrouped();

      await act(() => fireEvent(rows()[1], "responderGrant", { nativeEvent: {} }));

      expect(styleOf(rows()[1])).toMatchObject({
        opacity: 1,
        backgroundColor: NEDAA_LIGHT.pressed.hex,
      });
    });

    it("gives every row a role, a name and a 44pt target", async () => {
      await renderGrouped();

      expect(controlProblems()).toEqual([]);
    });

    // One choice in parts: each part brings its own card, the group none.
    it("leaves the cards to its parts when unframed", async () => {
      await renderWithTheme(
        <ChoiceGroup label={GROUP} variant={LIST_ROW_VARIANT.GROUPED} framed={false}>
          {OPTIONS.map(({ id, title }) => (
            <ChoiceRow key={id} title={title} selected={false} onPress={jest.fn()} />
          ))}
        </ChoiceGroup>
      );

      expect(screen.getByLabelText(GROUP)).toHaveProp("accessibilityRole", "radiogroup");
      expect(rows()).toHaveLength(OPTIONS.length);
      expect(
        screen.queryAllByTestId(LIST_GROUP_PART.DIVIDER, { includeHiddenElements: true })
      ).toHaveLength(0);
    });
  });

  // A native name keeps its own script's face, whatever the interface's.
  describe("subtitle font", () => {
    const familyOf = (text: string) =>
      StyleSheet.flatten(screen.getByText(text, { includeHiddenElements: true }).props.style)
        .fontFamily;

    it("sets an Arabic name in the Arabic face under a Latin interface", async () => {
      await renderWithTheme(
        <ChoiceRow
          title="Arabic"
          subtitle="العربية"
          subtitleLocale={AppLocale.AR}
          selected={false}
          onPress={jest.fn()}
        />
      );

      expect(familyOf("العربية")).toMatch(/^IBMPlexSansArabic/);
      expect(familyOf("Arabic")).toMatch(/^IBMPlexSans-/);
    });

    it("sets a Latin name in the Latin face under an Arabic interface", async () => {
      await renderWithTheme(
        <FontLanguage body="ar" heading="ar">
          <ChoiceRow
            title="الإنجليزية"
            subtitle="English"
            subtitleLocale={AppLocale.EN}
            selected={false}
            onPress={jest.fn()}
          />
        </FontLanguage>
      );

      expect(familyOf("English")).toMatch(/^IBMPlexSans-/);
      expect(familyOf("الإنجليزية")).toMatch(/^IBMPlexSansArabic/);
    });
  });

  it("reads each row as a checkbox where several may be chosen", async () => {
    await renderWithTheme(
      <ChoiceGroup label={GROUP} multiple>
        {OPTIONS.map(({ id, title }) => (
          <ChoiceRow key={id} title={title} selected onPress={jest.fn()} />
        ))}
      </ChoiceGroup>
    );

    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(OPTIONS.length);
    for (const box of boxes) expect(box).toBeChecked();
    expect(ticks()).toHaveLength(OPTIONS.length);
    expect(controlProblems()).toEqual([]);
  });
});
