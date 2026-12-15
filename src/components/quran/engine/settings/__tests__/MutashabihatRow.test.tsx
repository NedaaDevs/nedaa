import { screen, userEvent } from "@testing-library/react-native";

import MutashabihatRow from "@/components/quran/engine/settings/MutashabihatRow";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const t = i18n.t.bind(i18n);

describe("MutashabihatRow", () => {
  beforeEach(() => useQuranStore.setState({ showMutashabihatMarkers: false }));

  it("turns the similar-verse dots on and off", async () => {
    await renderWithTheme(<MutashabihatRow />);
    const row = screen.getByRole("switch", { name: t("quran.settings.showMutashabihatMarkers") });
    expect(row).not.toBeChecked();

    await userEvent.press(row);
    expect(useQuranStore.getState().showMutashabihatMarkers).toBe(true);
    await userEvent.press(row);
    expect(useQuranStore.getState().showMutashabihatMarkers).toBe(false);
  });
});
