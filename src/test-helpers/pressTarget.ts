import { act, screen } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

type HostView = ReturnType<typeof screen.getByTestId>;

// Host views above a scroll, up to the root, that answer to touches.
// iOS keeps the scroll still while one of them holds the touch.
export const pressClaimsAbove = (scroll: HostView): HostView[] => {
  const claims: HostView[] = [];
  let node = scroll.parent;
  while (node) {
    if (typeof node.props.onResponderGrant === "function") {
      claims.push(node);
    }
    node = node.parent;
  }
  return claims;
};

/** A whole tap on the gesture with this test id. */
export const tapGesture = (gestureTestId: string) =>
  act(async () => {
    fireGestureHandler(getByGestureTestId(gestureTestId), [
      { state: State.BEGAN },
      { state: State.ACTIVE },
      { state: State.END },
    ]);
  });
