import { AccessibilityInfo, Platform, StyleSheet } from "react-native";
import { screen, userEvent, within } from "@testing-library/react-native";

import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { STICKY_ACTION_STATE, type StickyActionState } from "@/constants/StickyActionBar";
import { PanePairedContext } from "@/contexts/PaneWidthContext";
import { PlatformType } from "@/enums/app";
import { layOut } from "@/test-helpers/layout";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const PLATFORM = Platform.OS;
const LABEL = "Apply changes";
const BUSY = "Applying changes…";
const NEXT = "Scheduling notifications…";

describe("StickyActionBar", () => {
  it("draws nothing while there is nothing to apply", async () => {
    await renderWithTheme(
      <StickyActionBar
        state={STICKY_ACTION_STATE.HIDDEN}
        label={LABEL}
        busyStatus={BUSY}
        onPress={jest.fn()}
      />
    );

    expect(screen.queryByTestId(STICKY_ACTION_PART.ROOT)).toBeNull();
  });

  it("draws no ground of its own straight on the sky", async () => {
    const bar = (onSky: boolean) => (
      <StickyActionBar
        state={STICKY_ACTION_STATE.READY}
        label={LABEL}
        busyStatus={BUSY}
        onPress={jest.fn()}
        onSky={onSky}
      />
    );
    const ground = () =>
      StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.ROOT).props.style).backgroundColor;
    const { rerender } = await renderWithTheme(bar(false));
    expect(ground()).toBeTruthy();

    await rerender(bar(true));
    expect(ground()).toBeUndefined();
  });

  // A ground under one pane of two would end in the middle of the screen.
  it("draws no ground under one pane of two", async () => {
    const bar = (paired: boolean) => (
      <PanePairedContext value={paired}>
        <StickyActionBar
          state={STICKY_ACTION_STATE.READY}
          label={LABEL}
          busyStatus={BUSY}
          onPress={jest.fn()}
        />
      </PanePairedContext>
    );
    const ground = () =>
      StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.ROOT).props.style).backgroundColor;
    const { rerender } = await renderWithTheme(bar(false));
    expect(ground()).toBeTruthy();

    await rerender(bar(true));
    expect(ground()).toBeUndefined();
  });

  it("runs its action once when pressed", async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <StickyActionBar
        state={STICKY_ACTION_STATE.READY}
        label={LABEL}
        busyStatus={BUSY}
        onPress={onPress}
      />
    );

    await userEvent.press(screen.getByRole("button", { name: LABEL }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(BUSY)).toBeNull();
  });

  // A second press during the work would start it twice.
  it("disables its action and announces the work while busy", async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <StickyActionBar
        state={STICKY_ACTION_STATE.BUSY}
        label={LABEL}
        busyStatus={BUSY}
        onPress={onPress}
      />
    );

    const button = screen.getByRole("button", { name: LABEL });
    expect(button).toBeDisabled();
    await userEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();

    const status = screen.getByTestId(STICKY_ACTION_PART.STATUS);
    expect(status.props.accessibilityLiveRegion).toBe("polite");
    expect(screen.getByText(BUSY)).toBeTruthy();
  });

  // Android says a live view's change only once that view is attached.
  it("keeps one live region while it shows, saying the status only while busy", async () => {
    const renderBar = (state: StickyActionState, busyStatus = BUSY) => (
      <StickyActionBar state={state} label={LABEL} busyStatus={busyStatus} onPress={jest.fn()} />
    );
    const status = () => screen.getByTestId(STICKY_ACTION_PART.STATUS);
    await renderWithTheme(renderBar(STICKY_ACTION_STATE.READY));
    const region = status();
    await layOut(region);
    expect(region).toHaveProp("accessibilityLiveRegion", "polite");
    expect(region).toHaveProp("importantForAccessibility", "yes");
    expect(region).toHaveProp("accessibilityLabel", "");
    expect(region).toHaveProp("accessible", false);
    expect(region.children).toHaveLength(0);

    await screen.rerender(renderBar(STICKY_ACTION_STATE.BUSY));
    expect(status()).toBe(region);
    expect(region).toHaveProp("accessibilityLabel", BUSY);
    expect(region).toHaveProp("accessible", true);
    expect(within(region).getByText(BUSY)).toBeTruthy();

    await screen.rerender(renderBar(STICKY_ACTION_STATE.BUSY, NEXT));
    expect(status()).toBe(region);
    expect(region).toHaveProp("accessibilityLabel", NEXT);

    await screen.rerender(renderBar(STICKY_ACTION_STATE.READY));
    expect(status()).toBe(region);
    expect(region).toHaveProp("accessibilityLabel", "");
    expect(region.children).toHaveLength(0);
  });

  // A screen opened mid-apply mounts the bar busy; its first layout says so.
  it("says the status it mounts busy with once the region is laid out", async () => {
    await renderWithTheme(
      <StickyActionBar
        state={STICKY_ACTION_STATE.BUSY}
        label={LABEL}
        busyStatus={BUSY}
        onPress={jest.fn()}
      />
    );
    const region = screen.getByTestId(STICKY_ACTION_PART.STATUS);
    expect(region).toHaveProp("accessibilityLabel", "");
    expect(within(region).getByText(BUSY)).toBeTruthy();

    await layOut(region);

    expect(region).toHaveProp("accessibilityLabel", BUSY);
    expect(region).toHaveProp("accessible", true);
  });

  // An empty region is still a child, so a gap would open above the button.
  it("leaves no room for the status while it is idle", async () => {
    await renderWithTheme(
      <StickyActionBar
        state={STICKY_ACTION_STATE.READY}
        label={LABEL}
        busyStatus={BUSY}
        onPress={jest.fn()}
      />
    );

    const root = StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.ROOT).props.style);
    expect(root).not.toHaveProperty("gap");
    expect(root).not.toHaveProperty("rowGap");
    const region = StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.STATUS).props.style);
    expect(region ?? {}).toEqual({});
  });

  // iOS has no live regions, so each step is announced as it starts.
  describe("on iOS", () => {
    const renderBar = (busyStatus: string) => (
      <StickyActionBar
        state={STICKY_ACTION_STATE.BUSY}
        label={LABEL}
        busyStatus={busyStatus}
        onPress={jest.fn()}
      />
    );

    beforeEach(() => {
      Platform.OS = PlatformType.IOS;
      jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
    });
    afterEach(() => {
      Platform.OS = PLATFORM;
    });

    it("announces each step as the work moves on", async () => {
      await renderWithTheme(renderBar("Fetching prayer times…"));
      await screen.rerender(renderBar("Scheduling notifications…"));

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenNthCalledWith(
        1,
        "Fetching prayer times…"
      );
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenNthCalledWith(
        2,
        "Scheduling notifications…"
      );
    });
  });
});
