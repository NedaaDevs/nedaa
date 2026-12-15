import { act, fireEvent, screen } from "@testing-library/react-native";
import { PointerType, State, type GestureTouchEvent } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { pageTapId } from "@/components/quran/engine/usePageTap";
import { PAGE_TAP_PART, type PageTapPart } from "@/utils/readerGestures";

/** The gesture a hook built under this id. */
const hookGesture = (id: string) => {
  const gesture = getByGestureTestId(id);
  if (!("detectorCallbacks" in gesture)) throw new Error(`No gesture hook made ${id}`);
  return gesture;
};

/** A tap as the gesture handler reports it: down, then up in place. */
export const tapGesture = (id: string) =>
  act(() =>
    fireGestureHandler(getByGestureTestId(id), [
      { state: State.BEGAN },
      { state: State.ACTIVE },
      { state: State.END },
    ])
  );

// TouchEventType.TOUCHES_DOWN in the gesture handler, which does not export it.
const TOUCHES_DOWN: GestureTouchEvent["eventType"] = 1;

// A touch the handler fails or cancels. fireGestureHandler would fill it out
// to an ended touch, so the state changes go to the gesture as sent.
export const droppedTapGesture = (id: string, end: typeof State.FAILED | typeof State.CANCELLED) =>
  act(() => {
    const gesture = hookGesture(id);
    const handlerData = { x: 0, y: 0, absoluteX: 0, absoluteY: 0, numberOfPointers: 1 };
    const send = (state: State, oldState: State) =>
      gesture.detectorCallbacks.jsEventHandler?.({
        handlerTag: gesture.handlerTag,
        state,
        oldState,
        handlerData,
      });
    send(State.BEGAN, State.UNDETERMINED);
    send(end, State.BEGAN);
  });

type DragEnd = typeof State.END | typeof State.FAILED | typeof State.CANCELLED;

/** How a drag ends up: down and sideways speed, beside its sideways move. */
type DragTail = { translationY?: number; velocityX?: number };

/** A sideways drag that starts, then ends as given. */
export const dragGesture = (
  id: string,
  translationX: number,
  end: DragEnd,
  { translationY = 0, velocityX = 0 }: DragTail = {}
) =>
  act(() => {
    const gesture = hookGesture(id);
    const handlerData = { x: 0, y: 0, absoluteX: 0, absoluteY: 0, numberOfPointers: 1 };
    const states = [State.BEGAN, State.ACTIVE, end];
    const still = { translationX: 0, translationY: 0, velocityX: 0 };
    const moved = { translationX, translationY, velocityX };
    states.forEach((state, i) =>
      gesture.detectorCallbacks.jsEventHandler?.({
        handlerTag: gesture.handlerTag,
        state,
        oldState: states[i - 1] ?? State.UNDETERMINED,
        handlerData: { ...handlerData, ...(i === 0 ? still : moved) },
      })
    );
  });

// A tap the drag on the same detector cancels: down, the drag, then the
// cancel the Race sends the tap once the drag starts.
export const tapLostToDrag = async (tapId: string, dragId: string, translationX: number) => {
  const tap = hookGesture(tapId);
  const handlerData = { x: 0, y: 0, absoluteX: 0, absoluteY: 0, numberOfPointers: 1 };
  const send = (state: State, oldState: State) =>
    tap.detectorCallbacks.jsEventHandler?.({
      handlerTag: tap.handlerTag,
      state,
      oldState,
      handlerData,
    });
  await act(() => send(State.BEGAN, State.UNDETERMINED));
  await dragGesture(dragId, translationX, State.END);
  await act(() => send(State.CANCELLED, State.BEGAN));
};

/** The handler tags one detector holds, found from a view inside it. */
export const detectorTags = (inside: string): number[] => {
  let node = screen.getByTestId(inside).parent;
  while (node && !Array.isArray(node.props.handlerTags)) node = node.parent;
  return node?.props.handlerTags ?? [];
};

type Relations = { waitFor: number[]; simultaneousHandlers: number[] };

// RNGH's native module as its jest setup mocks it: a frame after a detector
// mounts, it takes each gesture's relations by handler tag.
const gestureModule = (): { configureRelations: (tag: number, rel: Relations) => void } =>
  jest.requireMock("react-native-gesture-handler/lib/module/RNGestureHandlerModule").default;

/** The relations RNGH sends its native side for what `mount` renders. */
export const relationsAfter = async (mount: () => Promise<unknown>) => {
  const sent = jest.spyOn(gestureModule(), "configureRelations");
  try {
    await mount();
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0))));
    return new Map(sent.mock.calls);
  } finally {
    sent.mockRestore();
  }
};

/** The tag of the gesture a hook built under this id. */
export const gestureTag = (id: string): number => hookGesture(id).handlerTag;

/** A tap that a second finger joins before the lift. */
export const twoFingerTapGesture = (id: string) =>
  act(() => {
    const gesture = hookGesture(id);
    const down = (numberOfTouches: number): GestureTouchEvent => ({
      handlerTag: gesture.handlerTag,
      numberOfTouches,
      state: State.BEGAN,
      eventType: TOUCHES_DOWN,
      allTouches: [],
      changedTouches: [],
      pointerType: PointerType.TOUCH,
    });
    gesture.detectorCallbacks.jsEventHandler?.(down(1));
    gesture.detectorCallbacks.jsEventHandler?.(down(2));
    fireGestureHandler(gesture, [
      { state: State.BEGAN },
      { state: State.ACTIVE },
      { state: State.END },
    ]);
  });

// A touch event as RN sends it: the point, the fingers down, the event's time.
const touch = (x: number, fingers: number, timestamp: number) => ({
  nativeEvent: {
    pageX: x,
    pageY: 0,
    timestamp,
    touches: Array.from({ length: fingers }, () => ({})),
  },
});

// The platform's stamp for a finger's touch: any positive time.
export const TOUCH_AT = 1_000;

// A touch given no stamp comes a second after the last, as on a device.
let lastAt = 1_000_000;
const nextTouchAt = () => (lastAt += 1_000);

/** One finger's touch down on a view, stamped `at`, outside any act. */
export const fireTouchDown = (id: string, at: number) =>
  fireEvent(screen.getByTestId(id), "touchStart", touch(0, 1, at));

/** That finger's lift, stamped `at`, outside any act. */
export const fireTouchLift = (id: string, at: number) =>
  fireEvent(screen.getByTestId(id), "touchEnd", touch(0, 0, at));

/** That finger's touch cancelled, stamped `at`, outside any act. */
export const fireTouchCancel = (id: string, at: number) =>
  fireEvent(screen.getByTestId(id), "touchCancel", touch(0, 0, at));

/** A finger on the page body as RN reports it: down, an optional slide, up. */
export const touchTap = (
  id: string,
  { movedPt = 0, fingers = 1, heldMs = 0, at = nextTouchAt() } = {}
) =>
  act(() => {
    const body = screen.getByTestId(id);
    for (let down = 1; down <= fingers; down++) fireEvent(body, "touchStart", touch(0, down, at));
    if (movedPt > 0) fireEvent(body, "touchMove", touch(movedPt, fingers, at));
    for (let left = fingers - 1; left >= 0; left--)
      fireEvent(body, "touchEnd", touch(movedPt, left, at + heldMs));
  });

/** A tap on a page's body, head or foot, each the way it is told. */
export const tapPagePart = (page: number, part: PageTapPart) =>
  part === PAGE_TAP_PART.BODY ? touchTap(pageTapId(page, part)) : tapGesture(pageTapId(page, part));

/** The config a gesture was built with. */
export const gestureConfig = (id: string) => hookGesture(id).config;

// A finger's lift on the page body this long after its touch down.
const LIFT_AFTER_MS = 100;

/** Which of a margin lift's two reports JS handles first; Android cancels
 *  RN's touch as the tap activates. */
export const LIFT_ORDER = {
  TOUCH_FIRST: "touch first",
  GESTURE_FIRST: "gesture first",
  TOUCH_CANCEL: "touch cancel",
} as const;
export type LiftOrder = (typeof LIFT_ORDER)[keyof typeof LIFT_ORDER];

/** A margin tap told in two halves, outside any act: RN's stamped touch and
 *  the gesture handler's tap, which carries no stamp, report each half. */
export const marginTouch = (
  page: number,
  part: PageTapPart,
  at: number,
  upAt = at + LIFT_AFTER_MS
) => {
  const id = pageTapId(page, part);
  const handlerData = { x: 0, y: 0, absoluteX: 0, absoluteY: 0, numberOfPointers: 1 };
  const send = (state: State, oldState: State) => {
    const gesture = hookGesture(id);
    gesture.detectorCallbacks.jsEventHandler?.({
      handlerTag: gesture.handlerTag,
      state,
      oldState,
      handlerData,
    });
  };
  const tapped = () => {
    send(State.ACTIVE, State.BEGAN);
    send(State.END, State.ACTIVE);
  };
  return {
    down: () => {
      fireTouchDown(id, at);
      const gesture = hookGesture(id);
      gesture.detectorCallbacks.jsEventHandler?.({
        handlerTag: gesture.handlerTag,
        numberOfTouches: 1,
        state: State.BEGAN,
        eventType: TOUCHES_DOWN,
        allTouches: [],
        changedTouches: [],
        pointerType: PointerType.TOUCH,
      });
      send(State.BEGAN, State.UNDETERMINED);
    },
    lift: (order: LiftOrder = LIFT_ORDER.TOUCH_FIRST) => {
      if (order !== LIFT_ORDER.TOUCH_FIRST) tapped();
      if (order === LIFT_ORDER.TOUCH_CANCEL) fireTouchCancel(id, upAt);
      else fireTouchLift(id, upAt);
      if (order === LIFT_ORDER.TOUCH_FIRST) tapped();
    },
  };
};

/** A tap on a part told in two halves, so a test can act between them; the
 *  touch goes down stamped `at`. */
export const splitTapPagePart = (page: number, part: PageTapPart, at = nextTouchAt()) => {
  const id = pageTapId(page, part);
  if (part === PAGE_TAP_PART.BODY) {
    return {
      down: () => act(() => fireTouchDown(id, at)),
      lift: () => act(() => fireTouchLift(id, at + LIFT_AFTER_MS)),
    };
  }
  const touch = marginTouch(page, part, at);
  return { down: () => act(touch.down), lift: () => act(() => touch.lift()) };
};
