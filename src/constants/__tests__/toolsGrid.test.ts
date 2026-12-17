import { renderHook } from "@testing-library/react-native";

import { TOOLS_COLUMNS, toolsColumns } from "@/constants/ToolsGrid";
import { DEVICE_CLASS, resolveDeviceClass, useDeviceClass } from "@/hooks/useDeviceClass";
import { PHONE, setWindow, WINDOWS } from "@/test-helpers/window";

const { COMPACT, EXPANDED } = DEVICE_CLASS;

const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});

// [name, window, class, columns]: the windows the Tools grid is drawn in.
const ROWS = [
  ["phone", PHONE, COMPACT, TOOLS_COLUMNS.COMPACT],
  ["iPhone Duo outer", WINDOWS.duoOuter, COMPACT, TOOLS_COLUMNS.COMPACT],
  ["iPhone Duo inner", { width: 626, height: 890 }, EXPANDED, TOOLS_COLUMNS.EXPANDED],
  ["iPad 11 portrait", WINDOWS.ipad11, EXPANDED, TOOLS_COLUMNS.EXPANDED],
  ["iPad 11 landscape", turned(WINDOWS.ipad11), EXPANDED, TOOLS_COLUMNS.EXPANDED],
  ["iPad half split", WINDOWS.ipad11Half, EXPANDED, TOOLS_COLUMNS.EXPANDED],
  ["inner screen, keyboard open", WINDOWS.duoInnerKeyboard, EXPANDED, TOOLS_COLUMNS.EXPANDED],
  [
    "inner screen turned, keyboard open",
    WINDOWS.duoInnerTurnedKeyboard,
    COMPACT,
    TOOLS_COLUMNS.COMPACT,
  ],
] as const;

describe("Tools grid columns", () => {
  afterEach(() => setWindow(PHONE));

  it("keeps a phone at two columns and a wide window at one row of the four tools", () => {
    expect(TOOLS_COLUMNS).toEqual({ COMPACT: 2, EXPANDED: 4 });
  });

  it.each(ROWS)(
    "%s: the grid and the device class agree",
    async (_name, window, klass, columns) => {
      await setWindow(window);
      const { result } = await renderHook(() => useDeviceClass());

      expect(resolveDeviceClass(window)).toBe(klass);
      expect(result.current).toBe(klass);
      expect(toolsColumns(result.current)).toBe(columns);
    }
  );
});
