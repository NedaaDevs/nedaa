import { getTokenValue } from "tamagui";
import { screen } from "@testing-library/react-native";

import AthkarSearchSheet from "@/components/athkar/AthkarSearchSheet";
import { INPUT_SIZE } from "@/components/ui/input";
import { tokenLine } from "@/components/ui/text/sizing";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextScaleContext } from "@/hooks/useTextScale";
import i18n from "@/localization/i18n";
import { lineRoomOf, styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/hisn-muslim-db", () => ({
  HisnMuslimDB: {
    getCategories: async () => [],
    search: async () => [],
    getCategoryAthkar: async () => [],
  },
}));

// The real Card and field, so the row's own padding counts against the line.
it.each(Object.values(TEXT_SIZE_MULTIPLIERS))(
  "the search row leaves its field a full line at text scale %s",
  async (m) => {
    await renderWithTheme(
      <TextScaleContext value={m}>
        <AthkarSearchSheet isOpen onClose={() => {}} />
      </TextScaleContext>
    );
    const field = screen.getByPlaceholderText(i18n.t("athkar.myAthkar.search"));

    expect(styleOf(field.parent!)?.height).toBeUndefined();
    expect(styleOf(field.parent!)?.maxHeight).toBeUndefined();
    expect(styleOf(field.parent!)?.minHeight).toBe(getTokenValue("$target", "size"));
    expect(styleOf(field)?.minHeight ?? 0).toBe(0);
    expect(lineRoomOf(field)).toBeGreaterThanOrEqual(tokenLine(m, INPUT_SIZE.md.text).lineHeight);
  }
);
