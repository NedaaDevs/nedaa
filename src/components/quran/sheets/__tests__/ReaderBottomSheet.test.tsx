import { act, screen } from "@testing-library/react-native";
import { createRef } from "react";
import { AccessibilityInfo, type HostInstance, Text } from "react-native";
import { getTokenValue } from "tamagui";

import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import { QuranTheme } from "@/enums/quran";
import { ReaderSheetSize } from "@/enums/quranReader";
import {
  holdSheetsRising,
  modalProps,
  settleSheet,
  sheetScrollerOf,
} from "@/test-helpers/bottomSheetMock";
import { modalAround } from "@/test-helpers/screenReaderModal";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));

const renderSheet = (size?: ReaderSheetSize) =>
  renderWithTheme(
    <ReaderBottomSheet onClose={jest.fn()} quranTheme={QuranTheme.NEDAA_LIGHT} size={size}>
      <Text>body</Text>
    </ReaderBottomSheet>
  );

const sheet = () => modalProps.mock.lastCall?.[0];
const inScroller = () => sheetScrollerOf(screen.getByText("body")) !== null;

describe("ReaderBottomSheet", () => {
  it("fits its content when no size is named", async () => {
    await renderSheet();
    expect(sheet()).toMatchObject({ enableDynamicSizing: true });
    expect(sheet()?.snapPoints).toBeUndefined();
    expect(sheet()?.topInset).toBeUndefined();
    expect(inScroller()).toBe(false);
  });

  it("stands tall at a fixed stop and leaves the scroll to its content", async () => {
    await renderSheet(ReaderSheetSize.TALL);
    expect(sheet()).toMatchObject({ snapPoints: ["85%"], enableDynamicSizing: false });
    expect(inScroller()).toBe(false);
  });

  it("fits its content up to the top inset, in its own scroller", async () => {
    await renderSheet(ReaderSheetSize.FIT_THEN_SCROLL);
    expect(sheet()).toMatchObject({
      enableDynamicSizing: true,
      topInset: getTokenValue("$5", "space"),
    });
    expect(sheet()?.snapPoints).toBeUndefined();
    expect(inScroller()).toBe(true);
  });

  describe("as a modal for a screen reader", () => {
    const title = createRef<HostInstance>();
    const opener = createRef<HostInstance>();
    const modalSheet = (onClose: () => void, open = true, size?: ReaderSheetSize) => (
      <>
        <Text ref={opener}>opener</Text>
        <ReaderBottomSheet
          open={open}
          onClose={onClose}
          quranTheme={QuranTheme.NEDAA_LIGHT}
          size={size}
          modal
          initialFocus={title}
          finalFocus={opener}>
          <Text ref={title} accessibilityRole="header">
            title
          </Text>
          <Text>body</Text>
        </ReaderBottomSheet>
      </>
    );
    const renderModal = (size?: ReaderSheetSize) => {
      const onClose = jest.fn();
      const view = renderWithTheme(modalSheet(onClose, true, size));
      return { view, onClose, title };
    };
    const hidden = { includeHiddenElements: true };

    it.each([ReaderSheetSize.FIT, ReaderSheetSize.TALL, ReaderSheetSize.FIT_THEN_SCROLL])(
      "keeps the screen reader inside a %s sheet, and its escape closes it",
      async (size) => {
        const { view, onClose } = renderModal(size);
        await view;
        // The flag sits on the layer that holds backdrop and sheet beside the
        // app, not on the sheet's body, where it would hide nothing.
        const modal = modalAround(screen.getByText("body"));
        expect(modal).toBe(screen.getByTestId(ACTIONSHEET_PART.LAYER, hidden));
        expect(modalAround(modal?.parent ?? null)).toBeNull();
        await act(async () => modal?.props.onAccessibilityEscape());
        expect(onClose).toHaveBeenCalledTimes(1);
      }
    );

    it("moves the screen reader to its title once it is up, and only once", async () => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      focus.mockClear();
      holdSheetsRising(true);
      const { view, title } = renderModal();
      await view;
      const toTitle = () => focus.mock.calls.filter(([node]) => node === title.current);
      expect(toTitle()).toHaveLength(0);
      await act(async () => settleSheet());
      await act(async () => settleSheet());
      expect(toTitle()).toEqual([[title.current, "focus"]]);
      holdSheetsRising(false);
      focus.mockRestore();
    });

    it("moves the screen reader to its title again on its next open", async () => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      focus.mockClear();
      const onClose = jest.fn();
      const view = await renderWithTheme(modalSheet(onClose));
      const first = title.current;
      await view.rerender(modalSheet(onClose, false));
      focus.mockClear();
      await view.rerender(modalSheet(onClose, true));
      // Each open mounts a fresh title; the second one gets its own focus move.
      expect(title.current).not.toBe(first);
      expect(focus).toHaveBeenCalledWith(title.current, "focus");
      focus.mockRestore();
    });

    it("hands the screen reader back to its opener once it closes", async () => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      const { view } = renderModal();
      await view;
      focus.mockClear();
      const modal = modalAround(screen.getByText("body"));
      await act(async () => modal?.props.onAccessibilityEscape());
      expect(focus).toHaveBeenCalledWith(opener.current, "focus");
      focus.mockRestore();
    });

    it("leaves a sheet that does not ask for it as it was", async () => {
      await renderSheet();
      expect(modalAround(screen.getByText("body"))).toBeNull();
      expect(sheet()?.containerComponent).toBeUndefined();
    });
  });
});
