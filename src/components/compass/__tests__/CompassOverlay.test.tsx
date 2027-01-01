import React from "react";
import { render, screen } from "@testing-library/react-native";

import { CompassOverlay } from "@/components/compass/CompassOverlay";
import { CompassOverlayVariant, type CompassOverlayVariantValue } from "@/enums/compass";

jest.mock("moti", () => {
  const { View } = jest.requireActual("react-native");
  return { MotiView: View };
});
jest.mock("lucide-react-native", () => ({ Smartphone: "Smartphone" }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/components/ui/icon", () => ({ Icon: () => null }));
jest.mock("@/components/ui/text", () => {
  const { Text } = jest.requireActual("react-native");
  return { Text };
});
jest.mock("@/components/ui/card", () => {
  const { View } = jest.requireActual("react-native");
  return { Card: (props: object) => <View testID="overlay-backing" {...props} /> };
});
jest.mock("@/components/ui/vstack", () => {
  const { View } = jest.requireActual("react-native");
  return { VStack: View };
});

const renderOverlay = (variant: CompassOverlayVariantValue) =>
  render(<CompassOverlay variant={variant} reduceMotion />);

describe("CompassOverlay", () => {
  it("shows the hold-flat hint", async () => {
    await renderOverlay(CompassOverlayVariant.HOLD_FLAT);
    expect(screen.getByText("compass.holdFlat")).toBeOnTheScreen();
    expect(screen.queryByText("compass.calibrationNote")).not.toBeOnTheScreen();
  });

  it("leads with what to do, then the figure-8 instruction", async () => {
    await renderOverlay(CompassOverlayVariant.CALIBRATE);
    expect(screen.getByText("compass.calibrateTitle")).toBeOnTheScreen();
    expect(screen.getByText("compass.calibrationNote")).toBeOnTheScreen();
  });

  it("sits on a round glass backing so the text reads over the dial", async () => {
    await renderOverlay(CompassOverlayVariant.CALIBRATE);
    expect(screen.getByTestId("overlay-backing")).toHaveProp("borderRadius", "$pill");
  });

  it("writes larger on the large layout's dial", async () => {
    await render(<CompassOverlay variant={CompassOverlayVariant.CALIBRATE} reduceMotion large />);
    expect(screen.getByText("compass.calibrateTitle")).toHaveProp("size", "heading");
    expect(screen.getByText("compass.calibrationNote")).toHaveProp("size", "md");
  });
});
