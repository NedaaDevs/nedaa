import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { createRef, useState } from "react";
import { AccessibilityInfo, type HostInstance, Platform, StyleSheet, Text } from "react-native";
import { getTokenValue } from "tamagui";

import ReaderBottomSheet, {
  READER_PANEL_PART,
  ReaderBesidePanel,
} from "@/components/quran/sheets/ReaderBottomSheet";
import { FOLD, PHONE, setWindow } from "@/test-helpers/window";
import { ACTIONSHEET_PART, ANDROID_READER_FOCUS_SETTLE_MS } from "@/components/ui/actionsheet";
import { useAppCovered } from "@/components/ui/actionsheet/cover";
import { QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { PlatformType } from "@/enums/app";
import { ReaderSheetSize } from "@/enums/quranReader";
import {
  BOTTOM_SHEET_PART,
  dismissConfigs,
  finishLeaving,
  holdSheetsLeaving,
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
  it("keeps an expanded ayah-path sheet in Gorhom by default", async () => {
    await setWindow(FOLD);
    try {
      await renderWithTheme(
        <ReaderBottomSheet
          name="ayah"
          onClose={jest.fn()}
          quranTheme={QuranTheme.NEDAA_LIGHT}
          size={ReaderSheetSize.FIT_THEN_SCROLL}>
          <Text>ayah tools</Text>
        </ReaderBottomSheet>
      );
      expect(screen.getByText("ayah tools")).toBeVisible();
      expect(screen.getByTestId(BOTTOM_SHEET_PART.HANDLE)).toBeVisible();
      expect(sheet()?.enablePanDownToClose).toBe(true);
      expect(screen.queryByTestId(READER_PANEL_PART.SURFACE)).toBeNull();
    } finally {
      await setWindow(PHONE);
    }
  });

  it.each([false, true])("anchors at reading end and restores focus (RTL=%s)", async (isRTL) => {
    jest.useFakeTimers();
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    const opener = createRef<HostInstance>();
    const page = createRef<HostInstance>();
    const Fixture = ({ keepOpener }: { keepOpener: boolean }) => {
      const [open, setOpen] = useState(true);
      return (
        <>
          {keepOpener && <Text ref={opener}>opener</Text>}
          <Text ref={page}>page</Text>
          {open && (
            <ReaderBesidePanel
              quranTheme={QuranTheme.NEDAA_LIGHT}
              ink="#000"
              onClose={() => setOpen(false)}
              finalFocus={opener}
              pageFocus={page}>
              <Text>reader tools</Text>
            </ReaderBesidePanel>
          )}
        </>
      );
    };
    try {
      await renderWithTheme(<Fixture keepOpener={!isRTL} />, { isRTL });
      const panel = screen.getByTestId(READER_PANEL_PART.SURFACE);
      expect(StyleSheet.flatten(panel.props.style)).toMatchObject({
        position: "absolute",
        direction: isRTL ? "rtl" : "ltr",
        end: 0,
      });
      await fireEvent.press(screen.getByRole("button", { name: i18n.t("common.close") }));
      expect(screen.queryByTestId(READER_PANEL_PART.SURFACE)).toBeNull();
      await act(() => jest.advanceTimersByTime(ANDROID_READER_FOCUS_SETTLE_MS));
      expect(focus).toHaveBeenCalledWith(isRTL ? page.current : opener.current, "focus");
    } finally {
      focus.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each([true, false])(
    "opens with focus on the asked target, else on close (asked=%s)",
    async (asked) => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      const title = createRef<HostInstance>();
      try {
        await renderWithTheme(
          <ReaderBesidePanel
            quranTheme={QuranTheme.NEDAA_LIGHT}
            ink="#000"
            onClose={jest.fn()}
            initialFocus={asked ? title : undefined}>
            <Text ref={title} accessibilityRole="header">
              title
            </Text>
          </ReaderBesidePanel>
        );
        await fireEvent(screen.getByTestId(READER_PANEL_PART.SURFACE), "show");
        expect(focus).toHaveBeenCalledTimes(1);
        expect(focus.mock.calls[0][0] === title.current).toBe(asked);
      } finally {
        focus.mockRestore();
      }
    }
  );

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

  describe("kept mounted, with open toggled", () => {
    const toggled = (open: boolean, onClose: () => void = jest.fn()) => (
      <ReaderBottomSheet open={open} onClose={onClose} quranTheme={QuranTheme.NEDAA_LIGHT}>
        <Text>body</Text>
      </ReaderBottomSheet>
    );

    it("closes on each close by prop, not only the first", async () => {
      const view = await renderWithTheme(toggled(true));
      dismissConfigs.mockClear();
      await view.rerender(toggled(false));
      await view.rerender(toggled(true));
      expect(screen.getByText("body")).toBeTruthy();
      await view.rerender(toggled(false));
      expect(dismissConfigs).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("body")).toBeNull();
    });

    it("leaves a sheet closed by a swipe alone, then closes it by prop", async () => {
      const view = await renderWithTheme(toggled(true));
      dismissConfigs.mockClear();
      await userEvent.press(screen.getByTestId(BOTTOM_SHEET_PART.BACKDROP));
      await view.rerender(toggled(false));
      // gorhom already removed it; a dismiss now would call onClose again.
      expect(dismissConfigs).not.toHaveBeenCalled();
      await view.rerender(toggled(true));
      await view.rerender(toggled(false));
      expect(dismissConfigs).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("body")).toBeNull();
    });
    it("closes once when opened again while a close by prop slides out", async () => {
      const onClose = jest.fn();
      let setOpen: (open: boolean) => void = () => {};
      const Host = () => {
        const [open, set] = useState(true);
        setOpen = set;
        return toggled(open, () => {
          onClose();
          set(false);
        });
      };
      await renderWithTheme(<Host />);
      holdSheetsLeaving(true);
      try {
        await act(() => setOpen(false));
        // gorhom ignores this present while its forced close runs.
        await act(() => setOpen(true));
        await act(() => finishLeaving());
        // A dismiss on a modal already gone ends at once in gorhom.
        await act(() => finishLeaving());
      } finally {
        holdSheetsLeaving(false);
      }
      expect(onClose).toHaveBeenCalledTimes(1);
    });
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

    // Each focus move, with whether the modal layer still hid the app then.
    const watchFocus = () => {
      const moves: { toOpener: boolean; layerUp: boolean }[] = [];
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      focus.mockImplementation((node) => {
        const layerUp = screen.queryByTestId(ACTIONSHEET_PART.LAYER, hidden) !== null;
        moves.push({ toOpener: node === opener.current, layerUp });
      });
      return { moves, done: () => focus.mockRestore() };
    };

    it("hands the screen reader back to its opener once the layer is gone", async () => {
      const { view } = renderModal();
      await view;
      const focus = watchFocus();
      const modal = modalAround(screen.getByText("body"));
      await act(async () => modal?.props.onAccessibilityEscape());
      expect(focus.moves).toEqual([{ toOpener: true, layerUp: false }]);
      focus.done();
    });

    it("hands it back too when the screen unmounts the sheet on close", async () => {
      const Screen = () => {
        const [open, setOpen] = useState(true);
        return open ? modalSheet(() => setOpen(false)) : <Text ref={opener}>opener</Text>;
      };
      await renderWithTheme(<Screen />);
      const focus = watchFocus();
      const modal = modalAround(screen.getByText("body"));
      await act(async () => modal?.props.onAccessibilityEscape());
      expect(focus.moves).toEqual([{ toOpener: true, layerUp: false }]);
      focus.done();
    });

    describe("on Android", () => {
      const platform = Platform.OS;
      beforeEach(() => {
        Platform.OS = PlatformType.ANDROID;
        jest.useFakeTimers();
      });
      afterEach(() => {
        Platform.OS = platform;
        jest.useRealTimers();
      });

      it("drops the hand-back when the sheet goes before TalkBack settles", async () => {
        const { view } = renderModal();
        const shown = await view;
        const focus = watchFocus();
        const modal = modalAround(screen.getByText("body"));
        await act(async () => modal?.props.onAccessibilityEscape());
        // The opener stays; only the closed sheet leaves the tree.
        await shown.rerender(
          <>
            <Text ref={opener}>opener</Text>
          </>
        );
        expect(opener.current).not.toBeNull();
        await act(() => jest.advanceTimersByTime(ANDROID_READER_FOCUS_SETTLE_MS));
        expect(focus.moves).toEqual([]);
        focus.done();
      });

      it("still hands back after TalkBack settles when the screen unmounts the sheet", async () => {
        const Screen = () => {
          const [open, setOpen] = useState(true);
          return open ? modalSheet(() => setOpen(false)) : <Text ref={opener}>opener</Text>;
        };
        await renderWithTheme(<Screen />);
        const focus = watchFocus();
        const modal = modalAround(screen.getByText("body"));
        await act(async () => modal?.props.onAccessibilityEscape());
        expect(focus.moves).toEqual([]);
        await act(() => jest.advanceTimersByTime(ANDROID_READER_FOCUS_SETTLE_MS));
        expect(focus.moves).toEqual([{ toOpener: true, layerUp: false }]);
        focus.done();
      });
    });

    it("hides the app from TalkBack while it is up, and only then", async () => {
      const Covered = () => <Text>{useAppCovered() ? "covered" : "open"}</Text>;
      const onClose = jest.fn();
      const view = await renderWithTheme(
        <>
          <Covered />
          {modalSheet(onClose)}
        </>
      );
      expect(screen.getByText("covered", hidden)).toBeTruthy();

      await view.rerender(
        <>
          <Covered />
          {modalSheet(onClose, false)}
        </>
      );
      expect(screen.getByText("open")).toBeOnTheScreen();
    });

    it("leaves a sheet that does not ask for it as it was", async () => {
      await renderSheet();
      expect(modalAround(screen.getByText("body"))).toBeNull();
      expect(sheet()?.containerComponent).toBeUndefined();
    });
  });
});
