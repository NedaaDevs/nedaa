import { useState } from "react";
import { BackHandler, Text } from "react-native";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { ACTIONSHEET_PART, Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import {
  animateSheet,
  dismissConfigs,
  finishLeaving,
  holdSheetsLeaving,
  modalProps,
} from "@/test-helpers/bottomSheetMock";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () =>
    jest.requireActual("@/test-helpers/safeAreaInsets").DYNAMIC_ISLAND_INSETS,
}));

let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));

const BODY = "body";
// The open sheet hides its siblings from a reader, so tests look past that.
const hidden = { includeHiddenElements: true };

const Sheet = ({ open, onClose }: { open: boolean; onClose: () => void }) => (
  <Actionsheet isOpen={open} onClose={onClose}>
    <ActionsheetContent>
      <Text>{BODY}</Text>
    </ActionsheetContent>
  </Actionsheet>
);

/** The onDismiss gorhom holds from the moment the sheet is up. */
const heldReport = () => modalProps.mock.lastCall?.[0].onDismiss;
const tapScrim = () =>
  act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM, hidden)));
const pressBack = () => {
  const listen = jest.spyOn(BackHandler, "addEventListener");
  return {
    press: () => act(() => listen.mock.lastCall?.[1]({ type: "hardwareBackPress", timeStamp: 0 })),
  };
};

describe("Actionsheet tells its screen of each close once", () => {
  beforeEach(() => {
    mockReduced = false;
    holdSheetsLeaving(true);
  });
  afterEach(() => {
    holdSheetsLeaving(false);
    jest.useRealTimers();
  });

  it("tells the screen nothing when the screen closes it", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);

    await screen.rerender(<Sheet open={false} onClose={onClose} />);
    await act(() => finishLeaving());

    expect(onClose).not.toHaveBeenCalled();
  });

  it("tells the screen once when the scrim is tapped", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);

    await tapScrim();
    await act(() => finishLeaving());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tells the screen once when it is dragged closed", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);
    const report = heldReport();

    await act(() => animateSheet(0, -1));
    await act(() => report?.());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tells the screen once on the hardware back", async () => {
    const back = pressBack();
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);

    await back.press();
    await act(() => finishLeaving());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tells the screen's current handler once when gorhom's report comes late", async () => {
    const first = jest.fn();
    const current = jest.fn();
    await renderWithTheme(<Sheet open onClose={first} />);

    await tapScrim();
    await screen.rerender(<Sheet open onClose={current} />);
    await act(() => finishLeaving());

    expect(first).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledTimes(1);
  });

  it("tells the screen once when the screen closes it on that word", async () => {
    const onClose = jest.fn();
    const Closing = () => {
      const [open, setOpen] = useState(true);
      return (
        <Sheet
          open={open}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        />
      );
    };
    await renderWithTheme(<Closing />);

    await tapScrim();
    await act(() => finishLeaving());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps a reopen made while the last close slides out", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);

    await screen.rerender(<Sheet open={false} onClose={onClose} />);
    await screen.rerender(<Sheet open onClose={onClose} />);
    await act(() => finishLeaving());

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(BODY, hidden)).toBeTruthy();
  });

  it("tells the screen when the reopened sheet is closed", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);
    await screen.rerender(<Sheet open={false} onClose={onClose} />);
    await screen.rerender(<Sheet open onClose={onClose} />);
    await act(() => finishLeaving());

    await tapScrim();
    await act(() => finishLeaving());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps a reopen made while a Reduce Motion close fades", async () => {
    jest.useFakeTimers();
    mockReduced = true;
    const onClose = jest.fn();
    await renderWithTheme(<Sheet open onClose={onClose} />);

    await screen.rerender(<Sheet open={false} onClose={onClose} />);
    await screen.rerender(<Sheet open onClose={onClose} />);
    await act(() => jest.runOnlyPendingTimers());
    await act(() => finishLeaving());

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(BODY, hidden)).toBeTruthy();
  });

  it("asks nothing more once a drag ends a Reduce Motion close as it fades", async () => {
    jest.useFakeTimers();
    mockReduced = true;
    await renderWithTheme(<Sheet open onClose={jest.fn()} />);
    const report = heldReport();
    await screen.rerender(<Sheet open={false} onClose={jest.fn()} />);
    dismissConfigs.mockClear();

    await act(() => {
      animateSheet(0, -1);
      report?.();
    });
    await act(() => jest.runOnlyPendingTimers());

    expect(dismissConfigs).not.toHaveBeenCalled();
  });
});
