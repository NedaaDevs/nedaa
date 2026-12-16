import { StyleSheet, Text, type ViewStyle } from "react-native";
import type { EdgeInsets } from "react-native-safe-area-context";

import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import { dialogInset, sheetMargins } from "@/components/ui/actionsheet/presentation";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection } from "@/enums/app";
import { QuranTheme } from "@/enums/quran";
import { ReaderSheetSize } from "@/enums/quranReader";
import { modalProps } from "@/test-helpers/bottomSheetMock";
import { PHONE_APP_PAIRS, drawnSides, onPhone } from "@/test-helpers/nativeSurface";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, WINDOW_ROWS, setWindow } from "@/test-helpers/window";
import { layOutSpans } from "@/test-helpers/yogaPlacement";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockInsets: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const { use } = jest.requireActual("react");
  return {
    ...actual,
    useSafeAreaInsets: () => use(actual.SafeAreaInsetsContext) ?? mockInsets,
  };
});

// A system column at one side, such as a closed foldable's camera column.
const COLUMN = 84;
const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const AT_RIGHT: EdgeInsets = { top: 24, right: COLUMN, bottom: 20, left: 0 };
const AT_LEFT: EdgeInsets = { top: 24, right: 0, bottom: 20, left: COLUMN };
// The open screen, shown wide, with the column at its right.
const DUO_INNER_TURNED = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };

const bodyStyle = (): ViewStyle => StyleSheet.flatten(modalProps.mock.lastCall?.[0].style) ?? {};

/** The body's margins as a phone in `phone` draws them in an app in `app`. */
const drawnMargins = (phone: AppDirection, app: AppDirection) => {
  const { marginLeft = 0, marginRight = 0 } = drawnSides(onPhone(bodyStyle(), phone), app);
  return { marginLeft, marginRight };
};

const renderActionsheet = (isRTL: boolean) =>
  renderWithTheme(
    <Actionsheet isOpen fitContent>
      <ActionsheetContent>
        <Text>body</Text>
      </ActionsheetContent>
    </Actionsheet>,
    { isRTL }
  );

const renderReaderSheet = (size: ReaderSheetSize, isRTL: boolean) =>
  renderWithTheme(
    <ReaderBottomSheet onClose={jest.fn()} quranTheme={QuranTheme.NEDAA_LIGHT} size={size}>
      <Text>body</Text>
    </ReaderBottomSheet>,
    { isRTL }
  );

const SIDES = [
  { side: "right", insets: AT_RIGHT },
  { side: "left", insets: AT_LEFT },
];
const BASES = [
  { base: "action sheet", draw: renderActionsheet },
  ...Object.values(ReaderSheetSize).map((size) => ({
    base: `reader sheet (${size})`,
    draw: (isRTL: boolean) => renderReaderSheet(size, isRTL),
  })),
];

afterEach(async () => {
  mockInsets = NONE;
  await setWindow(PHONE);
});

describe.each(PHONE_APP_PAIRS)("on a $phone phone in a $app app", ({ phone, app }) => {
  const isRTL = app === AppDirection.RTL;

  describe.each(SIDES)("beside a $side inset", ({ insets }) => {
    it.each(BASES)("stops the $base at the inset", async ({ draw }) => {
      mockInsets = insets;
      await setWindow(WINDOWS.duoOuter);
      await draw(isRTL);
      expect(drawnMargins(phone, app)).toEqual({
        marginLeft: insets.left,
        marginRight: insets.right,
      });
    });

    it("centres a dialog in the room the inset leaves", async () => {
      mockInsets = insets;
      await setWindow(DUO_INNER_TURNED);
      await renderActionsheet(isRTL);
      const each = dialogInset(DUO_INNER_TURNED.width - COLUMN);
      expect(drawnMargins(phone, app)).toEqual({
        marginLeft: insets.left + each,
        marginRight: insets.right + each,
      });
    });
  });

  describe("with no side inset", () => {
    it.each([
      ["a phone", WINDOWS.phone, 0],
      ["a tablet", WINDOWS.tabletLarge, dialogInset(WINDOWS.tabletLarge.width)],
    ])("keeps the action sheet's margins on %s", async (_, window, each) => {
      await setWindow(window);
      await renderActionsheet(isRTL);
      expect(drawnMargins(phone, app)).toEqual({ marginLeft: each, marginRight: each });
    });

    it("keeps the reader sheet edge to edge", async () => {
      await renderReaderSheet(ReaderSheetSize.FIT, isRTL);
      expect(drawnMargins(phone, app)).toEqual({ marginLeft: 0, marginRight: 0 });
    });
  });
});

const SHEET_INSETS = [
  { side: "no", insets: NONE },
  { side: "a right", insets: { ...NONE, right: 80 } },
  { side: "a left", insets: { ...NONE, left: 80 } },
];

/** Where a sheet with `style` lands on a window `width` wide, in an app in `app`. */
const placed = async (style: ViewStyle, width: number, app: AppDirection) => {
  const [, sheet] = await layOutSpans({ style: { width }, children: [{ style }] }, app);
  return sheet;
};

/** At most the dialog cap, centred in the room the side insets leave. */
const capped = (width: number, { left, right }: EdgeInsets) => {
  const room = width - left - right;
  const span = Math.min(room, EXPANDED_WIDTH.DIALOG);
  return { left: Math.round(left + (room - span) / 2), width: span };
};

describe.each(PHONE_APP_PAIRS)("a bottom sheet, $phone phone, $app app", ({ phone, app }) => {
  const isRTL = app === AppDirection.RTL;

  it.each(SHEET_INSETS)("is capped and centred beside $side inset", async ({ insets }) => {
    for (const { name, orientation, width } of WINDOW_ROWS) {
      const style = onPhone(sheetMargins(width, insets, isRTL), phone);
      expect({ name, orientation, ...(await placed(style, width, app)) }).toEqual({
        name,
        orientation,
        ...capped(width, insets),
      });
    }
  });

  it.each(SHEET_INSETS)(
    "is what a short wide window draws beside $side inset",
    async ({ insets }) => {
      mockInsets = insets;
      await setWindow(WINDOWS.freeForm);
      await renderActionsheet(isRTL);
      const style = onPhone(bodyStyle(), phone);
      expect(await placed(style, WINDOWS.freeForm.width, app)).toEqual(
        capped(WINDOWS.freeForm.width, insets)
      );
    }
  );
});
