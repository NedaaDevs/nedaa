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
const TOUCH_AT = 1_000;

/** A finger on the page body as RN reports it: down, an optional slide, up. */
export const touchTap = (id: string, { movedPt = 0, fingers = 1, heldMs = 0 } = {}) =>
  act(() => {
    const body = screen.getByTestId(id);
    for (let down = 1; down <= fingers; down++)
      fireEvent(body, "touchStart", touch(0, down, TOUCH_AT));
    if (movedPt > 0) fireEvent(body, "touchMove", touch(movedPt, fingers, TOUCH_AT));
    for (let left = fingers - 1; left >= 0; left--)
      fireEvent(body, "touchEnd", touch(movedPt, left, TOUCH_AT + heldMs));
  });

/** A tap on a page's body, head or foot, each the way it is told. */
export const tapPagePart = (page: number, part: PageTapPart) =>
  part === PAGE_TAP_PART.BODY ? touchTap(pageTapId(page, part)) : tapGesture(pageTapId(page, part));

/** The config a gesture was built with. */
export const gestureConfig = (id: string) => hookGesture(id).config;
