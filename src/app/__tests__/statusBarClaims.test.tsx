// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import AlarmCompleteScreen from "@/app/alarm-complete";
import type { ReactElement } from "react";
import { Platform, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Stack } from "expo-router";
import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { Theme } from "tamagui";

import RingingGround from "@/components/alarm/RingingGround";
import { rootScreenLayout, screenTopEdgeId } from "@/components/navigation/screen-edge";
import MushafPreviewModal from "@/components/quran/MushafPreviewModal";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { PRESENTATION } from "@/constants/Navigation";
import { BRIGHTNESS, type Brightness } from "@/constants/Palette";
import { AppDirection, AppMode, PlatformType } from "@/enums/app";
import { MushafImageType, MushafVersion } from "@/enums/quran";
import type { QuranAsset, QuranManifestVersion, QuranPreview } from "@/types/quran";
import { styleOf } from "@/test-helpers/text";
import { ThemeProvider, type TestTheme } from "@/test-helpers/theme";
import { layOutHostRows, YOGA_ERRATA } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  StatusBar: jest.fn(() => null),
}));
const mockInsets = { top: 62, right: 0, bottom: 34, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { getPreviews: jest.fn(async () => []) },
}));

const THEMES = [AppMode.LIGHT, AppMode.DARK] as const;
// Dark content on the light theme, light content on the dark one.
const THEME_BAR: Record<TestTheme, Brightness> = {
  [AppMode.LIGHT]: BRIGHTNESS.DARK,
  [AppMode.DARK]: BRIGHTNESS.LIGHT,
};

const ROUTE = "claimant";

// What iOS shows for the screen's root route: its options' bar.
let routeOptions: Record<string, unknown> = {};
const routeBar = () => routeOptions.statusBarStyle;

const WINDOW = { width: 402, height: 874 };
const WINDOW_ID = "window";
// The presentation the edge around the screen reads; by default, the screen's own.
let edgePresentation: { presentation?: typeof PRESENTATION.FULL_SCREEN_MODAL } | null = null;

const renderOnRoute = (theme: TestTheme, screenNode: ReactElement) =>
  renderRouter(
    {
      _layout: () => (
        <Theme name={theme}>
          <Stack
            screenOptions={{ headerShown: false }}
            screenLayout={(args) => {
              routeOptions = args.options;
              const options = { ...args.options, ...edgePresentation };
              return (
                <View testID={WINDOW_ID} style={{ height: WINDOW.height }}>
                  {rootScreenLayout({ ...args, options })}
                </View>
              );
            }}
          />
        </Theme>
      ),
      [ROUTE]: () => screenNode,
    },
    { initialUrl: `/${ROUTE}`, wrapper: ThemeProvider }
  );

const ASSET: QuranAsset = { url: "page.webp", bytes: 1, sha256: "0" };
const PREVIEW: QuranPreview = { page: 1, url: "preview.webp", width: 1, height: 1 };
const V4: QuranManifestVersion = {
  id: MushafVersion.V4,
  published: true,
  name: "V4",
  imageType: MushafImageType.PAGE,
  resolution: 1,
  yearHijri: 1,
  yearGregorian: 1,
  linesPerPage: 15,
  images: { version: "1", pages: 604, light: ASSET },
  meta: { ...ASSET, version: "1", schema: 1, requiresImages: "1" },
  previews: [PREVIEW],
  darkPreviews: [PREVIEW],
};

// An iOS RN Modal shows the RN bar once it changes; route options miss it.
const modalBar = () => jest.mocked(StatusBar).mock.lastCall?.[0].style;

const originalOS = Platform.OS;

describe("the bar each screen claims, by what is under it", () => {
  beforeAll(() => {
    Platform.OS = PlatformType.IOS;
  });
  afterAll(() => {
    Platform.OS = originalOS;
  });
  beforeEach(() => {
    routeOptions = {};
    edgePresentation = null;
    jest.mocked(StatusBar).mockClear();
  });

  // The ringing ground is light in the light theme and dark in the dark one.
  it.each(THEMES)("alarm complete takes the theme's bar in the %s theme", async (theme) => {
    await renderOnRoute(theme, <AlarmCompleteScreen />);

    expect(routeBar()).toBe(THEME_BAR[theme]);
  });

  it.each([
    ["open", PRESENTATION.FULL_SCREEN_MODAL, 0],
    ["padded", undefined, mockInsets.top],
  ] as const)(
    "alarm complete stands under the bar and clears it in an edge that is %s",
    async (_, presentation, edgeTop) => {
      edgePresentation = { presentation };
      await renderOnRoute(AppMode.LIGHT, <AlarmCompleteScreen />);

      const edge = styleOf(screen.getByTestId(screenTopEdgeId(ROUTE)));
      expect(edge?.paddingTop ?? 0).toBe(edgeTop);
      const rows = await layOutHostRows(screen.getByTestId(WINDOW_ID), {
        width: WINDOW.width,
        direction: AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      expect(rows(screen.getByTestId(RINGING_PART.GROUND))).toEqual({
        top: 0,
        height: WINDOW.height,
      });
      expect(rows(screen.getByTestId(RINGING_PART.SOLVED)).top).toBeGreaterThan(mockInsets.top);
    }
  );

  it.each(THEMES)("the ringing ground takes the theme's bar in the %s theme", async (theme) => {
    await renderOnRoute(
      theme,
      <RingingGround>
        <Text>ringing</Text>
      </RingingGround>
    );

    expect(routeBar()).toBe(THEME_BAR[theme]);
  });

  describe("the Mushaf preview, an RN Modal", () => {
    const openPreview = (theme: TestTheme) =>
      renderOnRoute(theme, <MushafPreviewModal version={V4} visible onClose={jest.fn()} />);

    it.each(THEMES)("shows dark content on the light paper in the %s theme", async (theme) => {
      await openPreview(theme);

      expect(modalBar()).toBe(BRIGHTNESS.DARK);
    });

    it.each(THEMES)("shows light content on the dark paper in the %s theme", async (theme) => {
      await openPreview(theme);

      await userEvent.press(screen.getByRole("switch"));

      expect(modalBar()).toBe(BRIGHTNESS.LIGHT);
    });

    // The screen under the Modal keeps its bar, so closing shows no paper bar.
    it.each(THEMES)("leaves the route the theme's bar in the %s theme", async (theme) => {
      await openPreview(theme);

      await userEvent.press(screen.getByRole("switch"));

      expect(routeBar()).toBe(THEME_BAR[theme]);
    });
  });
});
