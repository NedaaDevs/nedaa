import {
  ANIMATION_SOURCE,
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetView,
  useBottomSheetInternal,
} from "@gorhom/bottom-sheet";
import { createRef, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import { Dimensions, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

// Runs gorhom's own modal on reanimated's JS implementation: the races a
// screen can make against it, and the patch that closes each one.

// Gesture handler asks worklets for a UI runtime that jest does not have.
jest.mock("react-native-worklets", () => ({
  ...jest.requireActual("react-native-worklets"),
  getUIRuntimeHolder: () => ({}),
}));

const CONTENT = "sheet content";
const FRAME = 16;
const SETTLE_MS = 1500;
// Layout events report jest's window, the one Dimensions gives gorhom.
const { width, height } = Dimensions.get("window");
const WINDOW = { x: 0, y: 0, width, height };

type Calls = { animate: number[]; change: number[]; dismiss: jest.Mock };

type Drive = { stop: () => void; snapTo: (index: number) => void; close: () => void };

// Drives the sheet's own pan internals, as its gesture handler does.
const PanDriver = ({ drive }: { drive: RefObject<Drive | null> }) => {
  const { stopAnimation, animateToPosition, animatedDetentsState } = useBottomSheetInternal();
  useImperativeHandle(
    drive,
    () => ({
      stop: () => stopAnimation(),
      snapTo: (index) => {
        const position = animatedDetentsState.get().detents?.[index];
        if (position !== undefined) animateToPosition(position, ANIMATION_SOURCE.GESTURE);
      },
      close: () => {
        const closed = animatedDetentsState.get().closedDetentPosition;
        if (closed !== undefined) animateToPosition(closed, ANIMATION_SOURCE.GESTURE);
      },
    }),
    [stopAnimation, animateToPosition, animatedDetentsState]
  );
  return null;
};

type Props = {
  sheet: RefObject<BottomSheetModal | null>;
  calls: Calls;
  fit?: boolean;
  drive?: RefObject<Drive | null>;
  onDismiss?: () => void;
};

const Modal = ({ sheet, calls, fit = false, drive, onDismiss }: Props) => (
  <BottomSheetModal
    ref={sheet}
    snapPoints={fit ? undefined : [300]}
    enableDynamicSizing={fit}
    onAnimate={(_from, to) => calls.animate.push(to)}
    onChange={(index) => calls.change.push(index)}
    onDismiss={() => {
      calls.dismiss();
      onDismiss?.();
    }}>
    <BottomSheetView>
      <Text>{CONTENT}</Text>
      {drive ? <PanDriver drive={drive} /> : null}
    </BottomSheetView>
  </BottomSheetModal>
);

const Root = ({ children }: { children: React.ReactNode }) => (
  <GestureHandlerRootView>
    <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
  </GestureHandlerRootView>
);

const tick = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

// jest draws nothing, so every view that measures itself gets the window.
const layOut = async () => {
  for (let round = 0; round < 3; round += 1) {
    const views = screen.container.queryAll((node) => typeof node.props.onLayout === "function");
    for (const view of views) {
      await fireEvent(view, "layout", { nativeEvent: { layout: WINDOW } });
    }
    await tick(FRAME);
  }
};

const settle = async () => {
  await layOut();
  await tick(SETTLE_MS);
};

const freshCalls = (): Calls => ({ animate: [], change: [], dismiss: jest.fn() });

const setup = async (props: Omit<Props, "sheet" | "calls"> = {}) => {
  const sheet = createRef<BottomSheetModal>();
  const calls = freshCalls();
  await render(
    <Root>
      <Modal sheet={sheet} calls={calls} {...props} />
    </Root>
  );
  const present = async () => act(async () => sheet.current?.present());
  const dismiss = async () => act(async () => sheet.current?.dismiss());
  return { sheet, calls, present, dismiss };
};

const shown = () => screen.queryByText(CONTENT) !== null;

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe.each([
  { kind: "fixed detent", fit: false },
  { kind: "fitted content", fit: true },
])("gorhom's modal with a $kind", ({ fit }) => {
  it("opens and closes on request", async () => {
    const { calls, present, dismiss } = await setup({ fit });
    await present();
    await settle();
    expect(shown()).toBe(true);
    expect(calls.change).toEqual([0]);

    await dismiss();
    await settle();
    expect(shown()).toBe(false);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves no sheet when dismissed in the frame present waits for", async () => {
    const { calls, present, dismiss } = await setup({ fit });
    await present();
    await dismiss();
    await settle();
    expect(shown()).toBe(false);
    expect(calls.animate).not.toContain(0);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);

    await present();
    await settle();
    expect(shown()).toBe(true);
  });

  it("leaves no sheet when dismissed after mounting, before it moves", async () => {
    const { calls, present, dismiss } = await setup({ fit });
    await present();
    await tick(FRAME);
    expect(shown()).toBe(true);

    await dismiss();
    await settle();
    expect(shown()).toBe(false);
    expect(calls.animate).not.toContain(0);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });

  it("opens again after a dismiss that beat the first move", async () => {
    const { calls, present, dismiss } = await setup({ fit });
    await present();
    await tick(FRAME);
    await dismiss();
    await settle();
    expect(shown()).toBe(false);

    await present();
    await settle();
    expect(shown()).toBe(true);
    expect(calls.change.at(-1)).toBe(0);
  });
});

describe("a pan that catches a dismissing modal", () => {
  it("closes when the finger releases at an open detent", async () => {
    const drive = createRef<Drive>();
    const { calls, present, dismiss } = await setup({ drive });
    await present();
    await settle();

    await dismiss();
    await tick(FRAME * 3);
    await act(async () => drive.current?.stop());
    // The finger catches the sheet before the close ends.
    expect(shown()).toBe(true);
    await act(async () => drive.current?.snapTo(0));
    await settle();

    expect(shown()).toBe(false);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });

  it("closes on a second dismiss when the finger lifts without a move", async () => {
    const drive = createRef<Drive>();
    const { calls, present, dismiss } = await setup({ drive });
    await present();
    await settle();

    await dismiss();
    await tick(FRAME * 3);
    await act(async () => drive.current?.stop());
    await settle();
    // The lift alone leaves the sheet up.
    expect(shown()).toBe(true);
    await dismiss();
    await settle();

    expect(shown()).toBe(false);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });
});

describe("a sheet whose screen removes it in onDismiss", () => {
  const SwipeScreen = ({
    sheet,
    drive,
    calls,
  }: {
    sheet: RefObject<BottomSheetModal | null>;
    drive: RefObject<Drive | null>;
    calls: Calls;
  }) => {
    const [mounted, setMounted] = useState(true);
    return (
      <Root>
        {mounted ? (
          <Modal sheet={sheet} calls={calls} drive={drive} onDismiss={() => setMounted(false)} />
        ) : null}
      </Root>
    );
  };

  it("reports one dismiss for a swipe close", async () => {
    const sheet = createRef<BottomSheetModal>();
    const drive = createRef<Drive>();
    const calls = freshCalls();
    await render(<SwipeScreen sheet={sheet} drive={drive} calls={calls} />);
    await act(async () => sheet.current?.present());
    await settle();
    expect(shown()).toBe(true);

    await act(async () => drive.current?.close());
    await settle();
    expect(shown()).toBe(false);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });
});

describe("an owner that unmounts before its sheet first moves", () => {
  const Owner = ({ calls }: { calls: Calls }) => {
    const sheet = useRef<BottomSheetModal>(null);
    useEffect(() => {
      sheet.current?.present();
    }, [sheet]);
    return <Modal sheet={sheet} calls={calls} />;
  };

  const Screen = ({ calls, mounted }: { calls: Calls; mounted: boolean }) => (
    <Root>{mounted ? <Owner calls={calls} /> : null}</Root>
  );

  it("takes its sheet with it", async () => {
    const calls = freshCalls();
    await render(<Screen calls={calls} mounted />);
    await tick(FRAME);
    expect(shown()).toBe(true);

    await screen.rerender(<Screen calls={calls} mounted={false} />);
    await settle();
    expect(shown()).toBe(false);
    expect(calls.dismiss).toHaveBeenCalledTimes(1);
  });
});

it("leaves no sheet when two presents in one frame meet a dismiss", async () => {
  const { sheet, calls, dismiss } = await setup();
  await act(async () => {
    sheet.current?.present();
    sheet.current?.present();
  });
  await dismiss();
  await settle();
  expect(shown()).toBe(false);
  expect(calls.animate).not.toContain(0);
  expect(calls.dismiss).toHaveBeenCalledTimes(1);
});

// A dismiss before any present leaves the next present working.
it("keeps a fresh present after a dismiss of a never-shown modal", async () => {
  const { calls, present, dismiss } = await setup();
  await dismiss();
  await present();
  await settle();
  expect(shown()).toBe(true);
  expect(calls.dismiss).toHaveBeenCalledTimes(1);
});
