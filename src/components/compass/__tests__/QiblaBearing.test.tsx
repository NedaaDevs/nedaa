import React from "react";
import { render, screen } from "@testing-library/react-native";

import { QiblaBearing } from "@/components/compass/QiblaBearing";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.values(values).join("|")})` : key,
  }),
}));
jest.mock("@/components/ui/card", () => ({ Card: jest.requireActual("react-native").View }));
jest.mock("@/components/ui/hstack", () => ({ HStack: jest.requireActual("react-native").View }));
jest.mock("@/components/ui/vstack", () => ({ VStack: jest.requireActual("react-native").View }));
jest.mock("@/components/ui/text", () => ({ Text: jest.requireActual("react-native").Text }));
jest.mock("@/components/ui/list-group", () => ({
  ListGroup: ({ children }: { children?: React.ReactNode }) => children,
}));
jest.mock("@/components/ui/list-row", () => ({ ListRow: () => null }));

const props = { bearingText: "176° S", bearingDegrees: 176, distanceText: "339 km" };

describe("QiblaBearing", () => {
  it("shows the two facts side by side on a large window, each read as one", async () => {
    await render(<QiblaBearing {...props} large />);
    expect(screen.getByText("176° S")).toBeOnTheScreen();
    expect(screen.getByText("339 km")).toBeOnTheScreen();
    expect(
      screen.getByLabelText("a11y.join(compass.details.qibla|a11y.compass.degrees(176))")
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("a11y.join(compass.details.distance|339 km)")).toBeOnTheScreen();
  });

  it("leaves out a distance it does not have", async () => {
    await render(<QiblaBearing {...props} distanceText={null} large />);
    expect(screen.getByText("176° S")).toBeOnTheScreen();
    expect(screen.queryByText("compass.details.distance")).toBeNull();
  });
});
