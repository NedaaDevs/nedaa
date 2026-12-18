import React from "react";
import { StyleSheet } from "react-native";
import { render, screen, userEvent } from "@testing-library/react-native";

import ShareImageSheet from "@/components/quran/sheets/ShareImageSheet";
import { MushafVersion, QuranTheme, ShareCardStyle } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import i18n from "@/localization/i18n";
import { AppLocale } from "@/enums/app";
import { ThemeProvider } from "@/test-helpers/theme";
import { captureAndShare } from "@/utils/shareCard";
import { styleOf } from "@/test-helpers/text";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { SHARE_VERSES } from "@/utils/__tests__/fixtures/shareVerses";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const { ScrollView } = jest.requireActual<typeof import("react-native")>("react-native");
  return { BottomSheetScrollView: ScrollView };
});
let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@/components/quran/AyahImage", () => ({ __esModule: true, default: () => null }));
jest.mock("@/utils/shareCard", () => ({
  ...jest.requireActual("@/utils/shareCard"),
  captureAndShare: jest.fn(async () => true),
}));

const shared = captureAndShare as jest.MockedFunction<typeof captureAndShare>;

const show = (verse: (typeof SHARE_VERSES)[keyof typeof SHARE_VERSES], imageAvailable = false) =>
  render(
    <ThemeProvider>
      <ShareImageSheet
        surah={verse.surah}
        ayah={verse.ayah}
        version={MushafVersion.V1}
        page={1}
        text={verse.text}
        surahName="Al-Baqarah"
        ayahRef={String(verse.ayah)}
        quranTheme={QuranTheme.SEPIA}
        imageAvailable={imageAvailable}
        onClose={() => {}}
      />
    </ThemeProvider>
  );

const HIDDEN = { includeHiddenElements: true } as const;
const radio = (name: string) => screen.getByRole("radio", { name });

beforeEach(() => {
  shared.mockClear();
  useQuranStore.setState({ shareStyle: ShareCardStyle.TEXT, shareIncludeLogo: true });
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
});
afterEach(() => setWindow(PHONE));

describe("ShareImageSheet", () => {
  it("offers every ready look, starting on the reader's paper", async () => {
    await show(SHARE_VERSES.short);
    expect(screen.getAllByRole("radio", { name: /^Background: / })).toHaveLength(14);
    expect(radio("Background: Cream paper").props.accessibilityState).toMatchObject({
      checked: true,
    });

    await userEvent.setup().press(radio("Background: Night"));
    expect(radio("Background: Night").props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText("Night")).toBeTruthy();
  });

  it("shows the brand line by default and hides it with the switch", async () => {
    await show(SHARE_VERSES.short);
    const toggle = screen.getByRole("switch", { name: "Include logo" });
    expect(toggle).toBeChecked();
    expect(screen.getByText("Shared with Nedaa", HIDDEN)).toBeTruthy();

    await userEvent.setup().press(toggle);
    expect(screen.getByRole("switch", { name: "Include logo" })).not.toBeChecked();
    expect(screen.queryByText("Shared with Nedaa", HIDDEN)).toBeNull();
    expect(useQuranStore.getState().shareIncludeLogo).toBe(false);
  });

  it("opens with the last choice", async () => {
    useQuranStore.setState({ shareIncludeLogo: false });
    await show(SHARE_VERSES.short);
    expect(screen.getByRole("switch", { name: "Include logo" })).not.toBeChecked();
    expect(screen.queryByText("Shared with Nedaa", HIDDEN)).toBeNull();
  });

  it("keeps the choice past a restart", () => {
    useQuranStore.setState({ shareIncludeLogo: false });
    const { partialize } = useQuranStore.persist.getOptions();
    expect(partialize?.(useQuranStore.getState())).toMatchObject({ shareIncludeLogo: false });
  });

  it("gives the switch a whole row to press", async () => {
    await show(SHARE_VERSES.short);
    expect(StyleSheet.flatten(screen.getByRole("switch").props.style)).toMatchObject({
      minHeight: 44,
    });
  });

  it("names the switch through its own accessibility key", async () => {
    const shipped = i18n.t("a11y.share.includeLogo");
    i18n.addResource(AppLocale.EN, "translation", "a11y.share.includeLogo", "Brand line");
    try {
      await show(SHARE_VERSES.short);
      expect(screen.getByRole("switch", { name: "Brand line" })).toBeTruthy();
    } finally {
      i18n.addResource(AppLocale.EN, "translation", "a11y.share.includeLogo", shipped);
    }
  });

  it("writes the hint in the sheet's ink, like the switch label", async () => {
    await show(SHARE_VERSES.short);
    const hint = StyleSheet.flatten(screen.getByText(i18n.t("quran.share.markHint")).props.style);
    const label = StyleSheet.flatten(screen.getByText("Include logo").props.style);
    expect(hint.color).toBe(label.color);
  });

  it("shares a long verse one image at a time", async () => {
    await show(SHARE_VERSES.debt);
    expect(screen.getByText("This verse fills 2 images.")).toBeTruthy();

    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Share image 1 of 2" }));
    expect(shared).toHaveBeenCalledWith(expect.objectContaining({ fileName: "nedaa-2-282-1" }));

    await user.press(screen.getByRole("button", { name: "Share image 2 of 2" }));
    expect(shared).toHaveBeenLastCalledWith(expect.objectContaining({ fileName: "nedaa-2-282-2" }));
  });

  it("fits the long verse in one Story image", async () => {
    await show(SHARE_VERSES.debt);
    await userEvent.setup().press(radio("Story"));
    expect(screen.queryByText("This verse fills 2 images.")).toBeNull();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
  });

  it("offers the same switch on the Mushaf card", async () => {
    useQuranStore.setState({ shareStyle: ShareCardStyle.IMAGE });
    await show(SHARE_VERSES.short, true);
    expect(screen.queryAllByRole("radio", { name: /^Background: / })).toHaveLength(0);
    await userEvent.setup().press(screen.getByRole("switch", { name: "Include logo" }));
    expect(useQuranStore.getState().shareIncludeLogo).toBe(false);
    expect(screen.queryByText("Shared with Nedaa", HIDDEN)).toBeNull();
  });

  it.each([
    { name: "no inset", insets: 0, width: 300 },
    { name: "a camera column on each side", insets: 100, width: 234 },
  ])("fits the preview to the room between side insets: $name", async ({ insets, width }) => {
    mockInsets = { top: 0, right: insets, bottom: 0, left: insets };
    await setWindow(WINDOWS.duoOuter);
    await show(SHARE_VERSES.short);

    expect(styleOf(screen.getByRole("image"))?.width).toBe(width);
  });
});
