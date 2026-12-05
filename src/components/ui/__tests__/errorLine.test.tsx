import { AccessibilityInfo } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { ERROR_LINE_PART, ErrorLine } from "@/components/ui/error-line";
import { ThemeProvider } from "@/test-helpers/theme";

const MESSAGE = "This date is outside the calendar.";

describe("ErrorLine", () => {
  it("shows the message beside a warning sign", async () => {
    await render(<ErrorLine message={MESSAGE} />, { wrapper: ThemeProvider });

    expect(screen.getByText(MESSAGE)).toBeTruthy();
    expect(screen.getByTestId(ERROR_LINE_PART.ICON, { includeHiddenElements: true })).toBeTruthy();
  });

  it("says the message only when asked to", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await render(<ErrorLine message={MESSAGE} />, { wrapper: ThemeProvider });
    expect(announce).not.toHaveBeenCalled();

    await screen.rerender(<ErrorLine message={MESSAGE} announce />);
    expect(announce).toHaveBeenCalledWith(MESSAGE);
  });
});
