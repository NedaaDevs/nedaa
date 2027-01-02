import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PlaceDots } from "@/components/today/PlaceDots";
import { PlacePager } from "@/components/today/PlacePager";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { PLACE_SWIPE, PLACES_PART } from "@/constants/Places";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { JEDDAH_CITY } from "@/test-helpers/place";
import { DUBAI_PLACE, keepPlaces } from "@/test-helpers/savedPlaces";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, setWindow } from "@/test-helpers/window";
import { savedPlaceOf } from "@/utils/places";

// Its timings land at once without their callback, which here runs as the page is gone.
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
  withTiming: (value: number, _config: unknown, done?: (finished: boolean) => void) => {
    done?.(true);
    return value;
  },
}));
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args),
}));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

const JEDDAH_PLACE = savedPlaceOf(JEDDAH_CITY);
const FAR = PHONE.width * PLACE_SWIPE.turnShare + 1;
const NEAR = PHONE.width * PLACE_SWIPE.turnShare - 1;
const shownId = () => useSavedPlacesStore.getState().shownId;

const renderPages = ({ isRTL = false } = {}) =>
  render(
    <ThemeProvider isRTL={isRTL}>
      <PlacePager>
        <PlaceDots />
      </PlacePager>
    </ThemeProvider>
  );

const swipe = (translationX: number, velocityX = 0, last: State = State.END) =>
  act(() =>
    fireGestureHandler(getByGestureTestId(PLACES_PART.PAGER), [
      { state: State.BEGAN, translationX: 0 },
      { state: State.ACTIVE, translationX: 0 },
      { state: State.ACTIVE, translationX },
      { state: last, translationX, velocityX },
    ])
  );

beforeEach(async () => {
  await setWindow(PHONE);
  keepPlaces(DUBAI_PLACE, JEDDAH_PLACE);
});
it("turns to the next place and back", async () => {
  await renderPages();
  await swipe(-FAR);
  expect(shownId()).toBe(DUBAI_PLACE.id);
  await swipe(-FAR);
  expect(shownId()).toBe(JEDDAH_PLACE.id);
  await swipe(FAR);
  expect(shownId()).toBe(DUBAI_PLACE.id);
});

it.each([
  ["a short drag", -NEAR, 0, State.END, null],
  ["a short flick", -NEAR, -(PLACE_SWIPE.turnVelocity + 1), State.END, DUBAI_PLACE.id],
  ["a flick back the other way", -NEAR, PLACE_SWIPE.turnVelocity + 1, State.END, null],
  ["a drag the system cancels", -FAR, 0, State.CANCELLED, null],
  ["a drag before the first place", FAR, 0, State.END, null],
])("ends %s on the right page", async (_, translationX, velocityX, last, expected) => {
  await renderPages();
  await swipe(translationX, velocityX, last);
  expect(shownId()).toBe(expected);
});

it("mirrors the swipe for right-to-left", async () => {
  await renderPages({ isRTL: true });
  await swipe(FAR);
  expect(shownId()).toBe(DUBAI_PLACE.id);
});

it("lets a screen reader turn the pages from the dots", async () => {
  await renderPages();
  const dots = () => screen.getByTestId(PLACES_PART.DOTS);
  const adjust = (actionName: string) =>
    act(() => fireEvent(dots(), "accessibilityAction", { nativeEvent: { actionName } }));

  expect(dots().props.accessibilityRole).toBe("adjustable");
  await adjust(A11Y_ACTION.INCREMENT);
  expect(shownId()).toBe(DUBAI_PLACE.id);
  await adjust(A11Y_ACTION.DECREMENT);
  expect(shownId()).toBeNull();
});

it("draws no dots and takes no swipe with only the user's own place", async () => {
  keepPlaces();
  await renderPages();
  expect(screen.queryByTestId(PLACES_PART.DOTS)).toBeNull();
  await swipe(-FAR);
  expect(shownId()).toBeNull();
});
