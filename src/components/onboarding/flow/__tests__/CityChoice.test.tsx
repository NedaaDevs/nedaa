import { createRef } from "react";
import { View } from "react-native";
import { screen } from "@testing-library/react-native";

import { dropCityTriedSince, StepCityPicker } from "@/components/onboarding/flow/CityChoice";
import { CITY_PICKER_VIEW } from "@/constants/Location";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { ONBOARDING_PART } from "@/constants/Onboarding";
import { AppDirection } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import { useLocationStore } from "@/stores/location";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

// The module draws the city search; its field reads the sheet context.
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
// Reached through the notification store; its database never opens here.
jest.mock("@/stores/athkar", () => ({ useAthkarStore: { getState: jest.fn() } }));

const RUN_START = 10_000;
const clear = jest.fn();

beforeEach(async () => {
  await setWindow(PHONE);
  clear.mockClear();
  useLocationStore.setState({ clearManualLocation: clear });
});

describe("dropCityTriedSince", () => {
  it.each([
    ["a city picked in this run", 1, LocationMode.MANUAL, RUN_START + 1],
    ["a city picked as the run starts", 1, LocationMode.MANUAL, RUN_START],
    ["a city stored before the run", 0, LocationMode.MANUAL, RUN_START - 1],
    ["a manual mode with no pick time", 0, LocationMode.MANUAL, null],
    ["the device's own place", 0, LocationMode.DEVICE, RUN_START + 1],
  ])("clears %s %i time(s)", (_, clears, locationMode, manualLocationChosenAt) => {
    useLocationStore.setState({ locationMode, manualLocationChosenAt });

    dropCityTriedSince(RUN_START);

    expect(clear).toHaveBeenCalledTimes(clears);
  });
});

// The list scrolls under a finger anywhere on the window; its rows keep the column.
describe("StepCityPicker on every window", () => {
  const ROOT = "root";
  const noop = () => {};

  it.each(WINDOW_ROWS.flatMap((window) => [false, true].map((isRTL) => ({ ...window, isRTL }))))(
    "$name $orientation ($width x $height), RTL $isRTL",
    async ({ isRTL, ...window }) => {
      await setWindow(window);
      await renderWithTheme(
        <View testID={ROOT}>
          <StepCityPicker
            headingRef={createRef()}
            onHeadingLayout={noop}
            focusHeading={noop}
            progress="2 of 6"
            setBack={noop}
            setBusy={noop}
            setPrimaryHidden={noop}
            onDone={noop}
            onClose={noop}
            initialView={CITY_PICKER_VIEW.COORDINATES}
          />
        </View>,
        { isRTL }
      );
      const layout = await layOutHost(screen.getByTestId(ROOT), {
        width: window.width,
        direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });

      expect(layout.span(screen.getByTestId(ONBOARDING_PART.CITY_SCROLL))).toEqual({
        left: 0,
        width: window.width,
      });
      expect(layout.span(screen.getByTestId(ONBOARDING_PART.CITY_BODY))).toEqual(
        cappedSpan(window, EXPANDED_WIDTH.COLUMN)
      );
    }
  );
});
