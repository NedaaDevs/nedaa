import type { ReactElement } from "react";
import { Bell } from "lucide-react-native";
import { screen } from "@testing-library/react-native";

import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { SurahMedallion } from "@/components/quran/listen/SurahMedallion";
import { ScreenHeader } from "@/components/ui/screen-header";
import { endRoomOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";

// Text reads the platform once, at load; this file runs as Android.
jest.mock("react-native", () => {
  const native = jest.requireActual("react-native");
  const { PlatformType } = jest.requireActual("@/enums/app");
  native.Platform.OS = PlatformType.ANDROID;
  return native;
});
// The header reads the route for its back link; none is drawn here.
jest.mock("@/components/ui/screen-header/useBackDestination", () => ({
  ...jest.requireActual("@/components/ui/screen-header/useBackDestination"),
  useBackBehind: () => ({ pops: 1 }),
}));

const COUNT = 3;

describe("text centred in a round mark on Android", () => {
  // Room at one end alone would push the text off the mark's centre.
  it.each<[string, ReactElement, string]>([
    ["a surah's number", <SurahMedallion key="surah" surah={7} />, "7"],
    ["a reciter's letter", <ReciterMark key="reciter" name="Khalid" size={40} />, "K"],
    [
      "a header's count",
      <ScreenHeader
        key="header"
        variant="stacked"
        title="Title"
        actions={[
          { icon: Bell, label: "Action", hint: "Opens it", onPress: jest.fn(), count: COUNT },
        ]}
      />,
      String(COUNT),
    ],
  ])("keeps no end room on %s", async (_, mark, text) => {
    await renderWithTheme(mark);

    expect(endRoomOf(screen.getByText(text, { includeHiddenElements: true }))).toBe(0);
  });
});
