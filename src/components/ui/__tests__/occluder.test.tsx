import React, { use } from "react";
import { Platform, Text, View } from "react-native";
import { act, fireEvent, screen, within } from "@testing-library/react-native";

import { SCREEN_GUTTER, ScreenGutterContext } from "@/components/ui/screen-content";
import {
  SkyOccluderContext,
  SkyOccluder,
  SkyScrollView,
  SkyStaticView,
} from "@/components/ui/sky-background/occluder";
import { SKY_PART } from "@/components/ui/sky-background/parts";
import { BelowFixedBar, UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection, PlatformType } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { statusBarFade, statusBarMaskImage } from "@/utils/sky";

const mockMeasure = jest.fn(() => Promise.resolve({ x: 0, y: 0, width: 10, height: 10 }));
jest.mock("@/utils/measureInWindow", () => ({ measureInWindow: () => mockMeasure() }));

let mockReduceTransparency = false;
jest.mock("@/hooks/useReduceTransparency", () => ({
  useReduceTransparency: () => mockReduceTransparency,
}));

const SCROLL = "scroll";

// Measures again whenever the registry's epoch moves, as SkyBackground's does.
const Registry = ({ children }: { children: React.ReactNode }) => {
  const [epoch, setEpoch] = React.useState(0);
  const registry = { report: jest.fn(), epoch, remeasure: () => setEpoch((n) => n + 1) };
  return <SkyOccluderContext value={registry}>{children}</SkyOccluderContext>;
};

beforeEach(() => setWindow(PHONE));

// A block that heads or holds the column dims only the sky behind the column.
describe("SkyOccluder around the column", () => {
  const ROOT = "root";
  const BLOCK = "block";

  const spanOf = async (window: (typeof WINDOW_ROWS)[number], isRTL: boolean, column: boolean) => {
    await setWindow(window);
    await renderWithTheme(
      <View testID={ROOT}>
        <SkyOccluder testID={BLOCK} column={column}>
          <Text>Isha</Text>
        </SkyOccluder>
      </View>,
      { isRTL }
    );
    const layout = await layOutHost(screen.getByTestId(ROOT), {
      width: window.width,
      direction: isRTL ? AppDirection.RTL : AppDirection.LTR,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    return layout.span(screen.getByTestId(BLOCK));
  };

  const ROWS = WINDOW_ROWS.flatMap((window) =>
    [false, true].map((isRTL) => ({ ...window, isRTL }))
  );

  it.each(ROWS)(
    "$name $orientation ($width x $height), RTL $isRTL",
    async ({ isRTL, ...window }) => {
      expect(await spanOf(window, isRTL, true)).toEqual(cappedSpan(window, EXPANDED_WIDTH.COLUMN));
    }
  );

  it.each(ROWS)(
    "$name $orientation, RTL $isRTL: a free block spans the window",
    async ({ isRTL, ...window }) => {
      expect(await spanOf(window, isRTL, false)).toEqual({ left: 0, width: window.width });
    }
  );
});

describe("SkyScrollView", () => {
  // Content above the scroll view can push it down without moving any block
  // within its parent, so no block's own layout event fires.
  it("has its text measured again when the scroll view itself moves", async () => {
    await renderWithTheme(
      <Registry>
        <SkyScrollView testID={SCROLL}>
          <SkyOccluder>
            <Text>Isha</Text>
          </SkyOccluder>
        </SkyScrollView>
      </Registry>
    );
    await act(async () => {});
    mockMeasure.mockClear();

    await act(async () => {
      fireEvent(screen.getByTestId(SCROLL), "layout", {
        nativeEvent: { layout: { x: 0, y: 48, width: 390, height: 700 } },
      });
    });

    expect(mockMeasure).toHaveBeenCalled();
  });

  describe("under the status bar", () => {
    const INSET_TOP = 62;
    const renderUnder = (insetTop: number | null) =>
      renderWithTheme(
        <UnderStatusBarContext value={insetTop}>
          <SkyScrollView testID={SCROLL} />
        </UnderStatusBarContext>
      );

    beforeEach(() => {
      mockReduceTransparency = false;
    });

    it("hides its content under the status bar, then fades it in", async () => {
      await renderUnder(INSET_TOP);
      const fade = statusBarFade({ insetTop: INSET_TOP, reduceTransparency: false });

      expect(within(screen.getByTestId(SKY_PART.STATUS_BAR_MASK)).getByTestId(SCROLL)).toBeTruthy();
      expect(screen.getByTestId(SKY_PART.STATUS_BAR_MASK_IMAGE)).toHaveStyle({
        experimental_backgroundImage: statusBarMaskImage(fade),
      });
    });

    it("cuts its content at the status bar under Reduce Transparency", async () => {
      mockReduceTransparency = true;
      await renderUnder(INSET_TOP);

      expect(screen.getByTestId(SKY_PART.STATUS_BAR_MASK_IMAGE)).toHaveStyle({
        experimental_backgroundImage: statusBarMaskImage({ hidden: INSET_TOP, ramp: 0 }),
      });
    });

    it("draws its content whole below a fixed bar", async () => {
      await renderWithTheme(
        <UnderStatusBarContext value={INSET_TOP}>
          <BelowFixedBar>
            <SkyScrollView testID={SCROLL} />
          </BelowFixedBar>
        </UnderStatusBarContext>
      );

      expect(screen.queryByTestId(SKY_PART.STATUS_BAR_MASK)).toBeNull();
    });

    // Onboarding pads its frame clear of the status bar.
    it("draws its content whole below a padded top", async () => {
      await renderUnder(null);

      expect(screen.queryByTestId(SKY_PART.STATUS_BAR_MASK)).toBeNull();
    });

    describe("on Android", () => {
      // A px height over a fractional density gives a fractional inset.
      const ANDROID_INSET = 24.6;
      let os: jest.ReplaceProperty<typeof Platform.OS>;

      beforeEach(() => {
        os = jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
      });

      afterEach(() => os.restore());

      it("fades its own top edge, ending above content at the inset", async () => {
        await renderUnder(ANDROID_INSET);

        expect(screen.queryByTestId(SKY_PART.STATUS_BAR_MASK)).toBeNull();
        expect(screen.getByTestId(SCROLL)).toHaveProp("fadingEdgeLength", { start: 24, end: 0 });
      });
    });
  });
});

describe("SkyStaticView", () => {
  const GUTTER = "gutter";
  const Gutter = () => <Text testID={GUTTER}>{use(ScreenGutterContext)}</Text>;

  // A state that does not scroll keeps the header where the scrolling one has it.
  it("sets its header in the screen gutter", async () => {
    await renderWithTheme(
      <SkyStaticView>
        <Gutter />
      </SkyStaticView>
    );

    expect(screen.getByTestId(GUTTER)).toHaveTextContent(SCREEN_GUTTER);
  });
});
