import { getTokenValue } from "tamagui";
import { useState } from "react";
import { screen, userEvent } from "@testing-library/react-native";

import { FIELD_PAINT } from "@/components/ui/input/paint";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { styleOf } from "@/test-helpers/text";
import { SearchField } from "@/components/ui/search-field";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));

const PLACEHOLDER = "Search methods";

const Harness = ({ initial = "" }: { initial?: string }) => {
  const [value, setValue] = useState(initial);
  return <SearchField value={value} onChangeText={setValue} placeholder={PLACEHOLDER} />;
};

describe("SearchField", () => {
  it("uses the input surface and lets its line grow above the touch floor", async () => {
    await renderWithTheme(<Harness />);
    const field = screen.getByPlaceholderText(PLACEHOLDER);
    expect(styleOf(field.parent!)).toMatchObject({
      backgroundColor: NEDAA_LIGHT[FIELD_PAINT.FILL].hex,
      borderTopWidth: 1,
      borderTopColor: NEDAA_LIGHT[FIELD_PAINT.EDGE].hex,
    });
    expect(styleOf(field.parent!)?.height).toBeUndefined();
    expect(styleOf(field)?.height).not.toBe("100%");
    expect(styleOf(field.parent!)?.maxHeight).toBeUndefined();
    expect(styleOf(field)?.minHeight).toBe(getTokenValue("$target", "size"));
  });

  it("offers no clear button while the field is empty", async () => {
    await renderWithTheme(<Harness />);

    expect(screen.queryByRole("button", { name: i18n.t("a11y.common.clearSearch") })).toBeNull();
  });

  it("centres the clear mark in its touch box", async () => {
    await renderWithTheme(<Harness initial="Umm" />);

    const clear = screen.getByRole("button", { name: i18n.t("a11y.common.clearSearch") });
    expect(styleOf(clear)).toMatchObject({ alignItems: "center", justifyContent: "center" });
  });

  it("clears the text from its clear button", async () => {
    await renderWithTheme(<Harness initial="Umm" />);

    await userEvent.press(screen.getByRole("button", { name: i18n.t("a11y.common.clearSearch") }));

    expect(screen.getByPlaceholderText(PLACEHOLDER).props.value).toBe("");
    expect(screen.queryByRole("button", { name: i18n.t("a11y.common.clearSearch") })).toBeNull();
  });

  // The placeholder hides once there is text; the field keeps its name.
  it("keeps its name once text hides the placeholder", async () => {
    await renderWithTheme(<Harness initial="Umm" />);

    expect(screen.getByLabelText(PLACEHOLDER).props.value).toBe("Umm");
  });

  it("takes a spoken name of its own over the placeholder", async () => {
    await renderWithTheme(
      <SearchField
        value=""
        onChangeText={() => {}}
        placeholder={PLACEHOLDER}
        accessibilityLabel="Search reciters"
      />
    );

    expect(screen.getByLabelText("Search reciters").props.placeholder).toBe(PLACEHOLDER);
    expect(screen.queryByLabelText(PLACEHOLDER)).toBeNull();
  });

  it("offers the keyboard's search key", async () => {
    await renderWithTheme(<Harness />);

    expect(screen.getByLabelText(PLACEHOLDER).props.returnKeyType).toBe("search");
  });

  it("carries a test id to its field", async () => {
    await renderWithTheme(
      <SearchField value="" onChangeText={() => {}} placeholder={PLACEHOLDER} testID="field" />
    );

    expect(screen.getByTestId("field")).toBe(screen.getByLabelText(PLACEHOLDER));
  });

  it("shows a status beside the text while one is given", async () => {
    const { rerender } = await renderWithTheme(
      <SearchField value="Ri" onChangeText={() => {}} placeholder={PLACEHOLDER} status="Busy" />
    );
    expect(screen.getByText("Busy")).toHaveStyle({ color: NEDAA_LIGHT.muted.hex });

    await rerender(<SearchField value="Ri" onChangeText={() => {}} placeholder={PLACEHOLDER} />);
    expect(screen.queryByText("Busy")).toBeNull();
  });
});
