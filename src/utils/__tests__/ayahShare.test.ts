import { Share } from "react-native";

import { AppLocale } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { ayahShareText, shareAyahText } from "@/utils/ayahShare";
import { formatNumberToLocale } from "@/utils/number";

const mockWarn = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: (...args: unknown[]) => mockWarn(...args) }),
  },
}));

describe("ayahShareText", () => {
  it("puts the surah's name and the ayah's number under the ayah", () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    const ayahRef = formatNumberToLocale("1");
    expect(ayahShareText({ text: "قُلْ هُوَ ٱللَّهُ أَحَدٌ", surahName: "الإخلاص", ayahRef })).toBe(
      `قُلْ هُوَ ٱللَّهُ أَحَدٌ\nالإخلاص ${ayahRef}`
    );
  });
});

describe("shareAyahText", () => {
  beforeEach(() => mockWarn.mockReset());

  it("hands the text to the system share sheet and says when it is shared", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await expect(shareAyahText("body")).resolves.toBe(true);
    expect(share).toHaveBeenCalledWith({ message: "body" });
  });

  it("says nothing was shared when the sheet is dismissed", async () => {
    jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    await expect(shareAyahText("body")).resolves.toBe(false);
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it("logs a failed share and reports it as not shared", async () => {
    jest.spyOn(Share, "share").mockRejectedValue(new Error("no sheet"));
    await expect(shareAyahText("body")).resolves.toBe(false);
    expect(mockWarn).toHaveBeenCalledWith("Share", expect.stringContaining("no sheet"));
  });
});
