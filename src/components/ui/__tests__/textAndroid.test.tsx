import type { ReactElement } from "react";
import { screen } from "@testing-library/react-native";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Fab, FabLabel } from "@/components/ui/fab";
import { Text } from "@/components/ui/text";
import { styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";

// The primitives read the platform once, at load; this file runs as Android.
jest.mock("react-native", () => {
  const native = jest.requireActual("react-native");
  const { PlatformType } = jest.requireActual("@/enums/app");
  native.Platform.OS = PlatformType.ANDROID;
  return native;
});

const LABEL = "العصر";

describe("text on Android", () => {
  // Padding at one end alone pushes a centred label off its centre.
  it.each<[string, ReactElement]>([
    ["Text", <Text key="text">{LABEL}</Text>],
    ["Button.Text", <Button.Text key="button">{LABEL}</Button.Text>],
    ["Badge.Text", <Badge.Text key="badge">{LABEL}</Badge.Text>],
    [
      "FabLabel",
      <Fab key="fab">
        <FabLabel>{LABEL}</FabLabel>
      </Fab>,
    ],
  ])("adds no padding around %s", async (_, label) => {
    await renderWithTheme(label);
    const { paddingStart, paddingEnd, paddingLeft, paddingRight } = styleOf(
      screen.getByText(LABEL)
    );

    expect([paddingStart, paddingEnd, paddingLeft, paddingRight].every((room) => !room)).toBe(true);
  });
});
