import { Dimensions, Text } from "react-native";
import { screen } from "@testing-library/react-native";
import { StatusBar } from "expo-status-bar";
import { Theme } from "tamagui";

import RingingGround from "@/components/alarm/RingingGround";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { BRIGHTNESS, RINGING_GROUND } from "@/constants/Palette";
import { AppMode } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import { ringingGroundImage } from "@/utils/ringingGround";

const CONTENT = "ringing-content";

const ground = () => screen.getByTestId(RINGING_PART.GROUND);
const windowSize = () => Dimensions.get("window");
const barStyle = () => jest.mocked(StatusBar).mock.lastCall?.[0].style;

jest.mock("expo-status-bar", () => ({ StatusBar: jest.fn(() => null) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

describe("RingingGround", () => {
  it("draws the day's ground in the light theme", async () => {
    await renderWithTheme(
      <RingingGround>
        <Text testID={CONTENT} />
      </RingingGround>
    );

    expect(ground()).toHaveStyle({
      backgroundColor: RINGING_GROUND[BRIGHTNESS.LIGHT].base.hex,
      experimental_backgroundImage: ringingGroundImage(BRIGHTNESS.LIGHT, windowSize()),
    });
    expect(screen.getByTestId(CONTENT)).toBeOnTheScreen();
    // Dark text on the light ground.
    expect(barStyle()).toBe(BRIGHTNESS.DARK);
  });

  it("draws the night's ground in the dark theme", async () => {
    await renderWithTheme(
      <Theme name={AppMode.DARK}>
        <RingingGround>
          <Text testID={CONTENT} />
        </RingingGround>
      </Theme>
    );

    expect(ground()).toHaveStyle({
      backgroundColor: RINGING_GROUND[BRIGHTNESS.DARK].base.hex,
      experimental_backgroundImage: ringingGroundImage(BRIGHTNESS.DARK, windowSize()),
    });
    // Light text on the dark ground.
    expect(barStyle()).toBe(BRIGHTNESS.LIGHT);
  });
});
