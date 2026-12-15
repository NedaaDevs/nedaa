import { Text } from "react-native";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { ACTIONSHEET_PART, Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import {
  animateSheet,
  dismissConfigs,
  finishLeaving,
  holdSheetsLeaving,
} from "@/test-helpers/bottomSheetMock";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () =>
    jest.requireActual("@/test-helpers/safeAreaInsets").DYNAMIC_ISLAND_INSETS,
}));

jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));

// The open sheet hides its siblings from a reader, so tests look past that.
const hidden = { includeHiddenElements: true };

// through={false} leaves the prop out, as every sheet but the reader's does.
const Sheet = ({ open, through = true }: { open: boolean; through?: boolean }) => (
  <Actionsheet
    isOpen={open}
    onClose={jest.fn()}
    letsTouchesThroughWhileClosing={through || undefined}>
    <ActionsheetContent>
      <Text>body</Text>
    </ActionsheetContent>
  </Actionsheet>
);

const scrim = () => screen.getByTestId(ACTIONSHEET_PART.SCRIM, hidden);
const tapScrim = () => act(() => fireEvent.press(scrim()));

describe("Actionsheet scrim while the sheet closes", () => {
  beforeEach(() => {
    holdSheetsLeaving(true);
    dismissConfigs.mockClear();
  });
  afterEach(() => holdSheetsLeaving(false));

  it("takes a tap while the sheet is open", async () => {
    await renderWithTheme(<Sheet open />);

    expect(scrim().props.pointerEvents).toBe("auto");
    await tapScrim();

    expect(dismissConfigs).toHaveBeenCalledTimes(1);
  });

  it("lets touches through to the screen once a tap starts the close", async () => {
    await renderWithTheme(<Sheet open />);

    await tapScrim();

    expect(scrim().props.pointerEvents).toBe("none");
  });

  it("keeps the touches of other sheets on the scrim while they close", async () => {
    await renderWithTheme(<Sheet open through={false} />);

    await tapScrim();

    expect(scrim().props.pointerEvents).toBe("auto");
  });

  it("asks for one close when the closing scrim is tapped again", async () => {
    await renderWithTheme(<Sheet open />);

    await tapScrim();
    await tapScrim();

    expect(dismissConfigs).toHaveBeenCalledTimes(1);
  });

  it("lets touches through once a drag starts the close", async () => {
    await renderWithTheme(<Sheet open />);

    await act(() => animateSheet(0, -1));

    expect(scrim().props.pointerEvents).toBe("none");
  });

  it("lets touches through once the screen starts the close", async () => {
    await renderWithTheme(<Sheet open />);

    await screen.rerender(<Sheet open={false} />);

    expect(scrim().props.pointerEvents).toBe("none");
  });

  it("takes touches again when a drag is caught back at its detent", async () => {
    await renderWithTheme(<Sheet open />);

    await act(() => animateSheet(0, -1));
    await act(() => animateSheet(-1, 0));

    expect(scrim().props.pointerEvents).toBe("auto");
  });

  it("leaves the closing scrim out of a screen reader's reach", async () => {
    await renderWithTheme(<Sheet open />);

    await tapScrim();

    expect(scrim().props).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    });
  });

  it("takes a tap on the next open after a close ends", async () => {
    await renderWithTheme(<Sheet open />);
    await tapScrim();
    await act(() => finishLeaving());
    await screen.rerender(<Sheet open={false} />);

    await screen.rerender(<Sheet open />);

    expect(scrim().props.pointerEvents).toBe("auto");
  });
});
