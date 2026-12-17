import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { CompassDetailsSheet } from "@/components/compass/CompassDetailsSheet";

jest.mock("lucide-react-native", () => ({ RefreshCw: "RefreshCw" }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
// gorhom's modal needs reanimated, which cannot load under jest.
const mockSheet = jest.fn();
jest.mock("@/components/ui/actionsheet", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Actionsheet: (props: { children: React.ReactNode }) => {
      mockSheet(props);
      return <View>{props.children}</View>;
    },
    ActionsheetContent: View,
  };
});
jest.mock("@/components/ui/button", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const Button = ({
    children,
    onPress,
    disabled,
    accessibilityRole,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityRole?: "button";
    accessibilityLabel?: string;
  }) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}>
      {children}
    </Pressable>
  );
  Button.Spinner = View;
  Button.Icon = View;
  Button.Text = Text;
  return { Button };
});
jest.mock("@/components/ui/hstack", () => {
  const { View } = jest.requireActual("react-native");
  return { HStack: View };
});
jest.mock("@/components/ui/text", () => {
  const { Text } = jest.requireActual("react-native");
  return { Text };
});
jest.mock("@/components/ui/vstack", () => {
  const { View } = jest.requireActual("react-native");
  return { VStack: View };
});

const SENSOR = {
  headingText: "123°",
  accuracyText: "±5°",
  reliabilityText: "good",
  northReferenceText: "true north",
};

const baseProps = {
  open: true,
  onOpenChange: jest.fn(),
  sensor: SENSOR as typeof SENSOR | null,
  locationText: "±12 m" as string | null,
  isRefreshing: false,
  canRefreshLocation: true,
  onRefreshLocation: jest.fn(),
};

const SENSOR_LABELS = [
  "compass.details.heading",
  "compass.details.sensorAccuracy",
  "compass.details.northReference",
];

const renderSheet = (props: Partial<typeof baseProps> = {}) =>
  render(<CompassDetailsSheet {...baseProps} {...props} />);

describe("CompassDetailsSheet", () => {
  beforeEach(() => mockSheet.mockClear());

  it("opens as a sheet sized to its content", async () => {
    await renderSheet();

    expect(mockSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOpen: true, fitContent: true })
    );
  });

  // The sheet reports a swipe or backdrop dismissal; the screen owns the open state.
  it("tells the screen when the sheet is dismissed", async () => {
    const onOpenChange = jest.fn();
    await renderSheet({ onOpenChange });

    await act(() => mockSheet.mock.lastCall?.[0].onClose());

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("renders the sensor and location rows", async () => {
    await renderSheet();
    for (const label of [...SENSOR_LABELS, "compass.details.location"]) {
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
  });

  // The screen draws the bearing and distance; the details never repeat them.
  it("leaves the bearing and distance to the screen", async () => {
    await renderSheet();
    expect(screen.queryByText("compass.details.qibla")).toBeNull();
    expect(screen.queryByText("compass.details.distance")).toBeNull();
  });

  it("omits the sensor rows without a usable compass, and the location without a fix", async () => {
    await renderSheet({ sensor: null, locationText: null });
    for (const label of [...SENSOR_LABELS, "compass.details.location"]) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.getByText("compass.disclaimer")).toBeOnTheScreen();
  });

  // The body draws on the sky in a pane as well as on the sheet: muted text keeps AA on both.
  it("draws its secondary text in the sky-safe muted ink", async () => {
    await renderSheet();
    for (const text of [...SENSOR_LABELS, "compass.details.location", "compass.disclaimer"]) {
      expect(screen.getByText(text)).toHaveProp("color", "$mutedSky");
    }
  });

  it("triggers a location refresh", async () => {
    const onRefreshLocation = jest.fn();
    await renderSheet({ onRefreshLocation });
    await fireEvent.press(screen.getByRole("button", { name: "compass.details.refreshLocation" }));
    expect(onRefreshLocation).toHaveBeenCalled();
  });
});
