import { AccessibilityInfo, Platform } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import config from "../../../../tamagui.config";
import CitiesPackRow, { CITIES_PACK_PART } from "@/components/location/CitiesPackRow";
import { CALLOUT_PART } from "@/components/ui/callout";
import {
  CITIES_FULL_CITY_COUNT,
  CITIES_PACK_BYTES,
  CITIES_SEED_CITY_COUNT,
} from "@/constants/Cities";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { AppLocale, PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useCitiesPackStore } from "@/stores/citiesPack";
import { usePreferencesStore } from "@/stores/preferences";
import { clearHaptics, HAPTIC } from "@/test-helpers/hapticMock";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/cities-download", () => ({ downloadCitiesPack: jest.fn() }));
jest.mock("@/services/cities-db", () => ({
  isFullPackInstalled: () => false,
  invalidateCitiesDb: jest.fn(),
}));

const t = i18n.t.bind(i18n);
const PLATFORM = Platform.OS;
const NUMERALS = usePreferencesStore.getState().useWesternNumerals;
const download = jest.fn(async () => {});
const cancel = jest.fn();

const LIGHT = config.themes.light;
const seedNote = () =>
  t("location.picker.seedCoverage", { count: CITIES_SEED_CITY_COUNT, amount: "2,500" });

beforeEach(async () => {
  jest.clearAllMocks();
  clearHaptics();
  await act(() => i18n.changeLanguage(AppLocale.EN));
  useCitiesPackStore.setState({
    isInstalled: false,
    isDownloading: false,
    receivedBytes: 0,
    totalBytes: 0,
    isOutdated: false,
    error: null,
    download,
    cancel,
  });
});

afterEach(() => {
  Platform.OS = PLATFORM;
  usePreferencesStore.setState({ useWesternNumerals: NUMERALS });
  jest.restoreAllMocks();
});

describe("CitiesPackRow", () => {
  it("says what search covers, and offers the full list with its size", async () => {
    await renderWithTheme(<CitiesPackRow />);

    expect(screen.getByText("Search covers 2,500 major cities for now.")).toBeTruthy();
    expect(screen.getByTestId(CITIES_PACK_PART.OFFER)).toHaveAccessibleName(
      t("a11y.join", {
        first: t("location.picker.packDownload"),
        second: t("location.picker.packDetail", {
          count: CITIES_FULL_CITY_COUNT,
          amount: "69,537",
          size: "6.1",
        }),
      })
    );
  });

  // The note sits on the bare sky, where the plain muted ink falls to 3:1.
  it("writes the coverage note in the ink kept for the sky", async () => {
    await renderWithTheme(<CitiesPackRow />);

    expect(screen.getByText(seedNote())).toHaveStyle({ color: LIGHT.mutedSky.val });
  });

  it("starts the download from the offer, with a firm tap", async () => {
    await renderWithTheme(<CitiesPackRow />);

    await userEvent.press(screen.getByTestId(CITIES_PACK_PART.OFFER));

    expect(download).toHaveBeenCalledTimes(1);
    expect(HAPTIC[HAPTIC_FEEDBACK.MEDIUM]).toHaveBeenCalledTimes(1);
  });

  it("says the download has started", async () => {
    Platform.OS = PlatformType.IOS;
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    useCitiesPackStore.setState({ isDownloading: true });
    await renderWithTheme(<CitiesPackRow />);

    const title = t("location.picker.packDownloading");
    expect(say).toHaveBeenCalledWith(title);
    expect(screen.getByText(title).props.accessibilityLiveRegion).toBe("polite");
  });

  // The row leaves once the list lands, so the start of it says the end.
  it("says the full list is ready once it is installed", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    download.mockImplementationOnce(async () => {
      useCitiesPackStore.setState({ isInstalled: true });
    });
    await renderWithTheme(<CitiesPackRow />);

    await userEvent.press(screen.getByTestId(CITIES_PACK_PART.OFFER));

    expect(say).toHaveBeenCalledWith(t("location.picker.packInstalled"));
  });

  it("says nothing is ready when the download does not install", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderWithTheme(<CitiesPackRow />);

    await userEvent.press(screen.getByTestId(CITIES_PACK_PART.OFFER));

    expect(say).not.toHaveBeenCalledWith(t("location.picker.packInstalled"));
  });

  it("shows the download's progress, and cancels it", async () => {
    useCitiesPackStore.setState({
      isDownloading: true,
      receivedBytes: 2_400_000,
      totalBytes: CITIES_PACK_BYTES,
    });
    await renderWithTheme(<CitiesPackRow />);

    expect(screen.getByText(t("location.picker.packDownloading"))).toBeTruthy();
    expect(
      screen.getByText(t("location.picker.packProgress", { received: "2.4", total: "6.1" }))
    ).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: t("location.picker.packDownloading") }).props
        .accessibilityValue
    ).toEqual({ min: 0, max: 100, now: 39 });
    expect(screen.queryByTestId(CITIES_PACK_PART.OFFER)).toBeNull();

    await userEvent.press(
      screen.getByRole("button", { name: t("a11y.location.picker.cancelDownload") })
    );
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("fills the bar against the length the server sent", async () => {
    useCitiesPackStore.setState({
      isDownloading: true,
      receivedBytes: 3_000_000,
      totalBytes: 12_000_000,
    });
    await renderWithTheme(<CitiesPackRow />);

    expect(
      screen.getByRole("progressbar", { name: t("location.picker.packDownloading") }).props
        .accessibilityValue
    ).toEqual({ min: 0, max: 100, now: 25 });
  });

  it("boxes the failure as a danger note, the triangle beside it", async () => {
    useCitiesPackStore.setState({ error: "Network request failed" });
    await renderWithTheme(<CitiesPackRow />);

    expect(screen.getByTestId(CALLOUT_PART.FRAME)).toHaveStyle({
      backgroundColor: LIGHT.dangerTint.val,
      borderTopColor: LIGHT.dangerEdge.val,
    });
    expect(
      screen.getByTestId(CALLOUT_PART.ICON_DANGER, { includeHiddenElements: true })
    ).toBeTruthy();
    expect(screen.getByText(t("location.picker.packFailedBody"))).toHaveStyle({
      color: LIGHT.danger.val,
    });
  });

  it("says a failed download in words, retries it, and keeps the major cities", async () => {
    Platform.OS = PlatformType.IOS;
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    useCitiesPackStore.setState({ error: "Network request failed" });
    await renderWithTheme(<CitiesPackRow />);

    const failure = t("location.picker.packFailedBody");
    expect(screen.getByLabelText(failure)).toBeTruthy();
    expect(say).toHaveBeenCalledWith(failure);
    expect(screen.queryByText("Network request failed")).toBeNull();
    expect(screen.getByText(seedNote())).toBeTruthy();

    await userEvent.press(screen.getByRole("button", { name: t("common.retry") }));
    expect(download).toHaveBeenCalledTimes(1);
    expect(HAPTIC[HAPTIC_FEEDBACK.MEDIUM]).toHaveBeenCalledTimes(1);
  });

  it.each([
    [true, "تضم 69,537 مدينة، وحجمها 6.1 ميغابايت", "يقتصر البحث حاليًا على 2,500 مدينة رئيسية."],
    [false, "تضم ٦٩٥٣٧ مدينة، وحجمها ٦.١ ميغابايت", "يقتصر البحث حاليًا على ٢٥٠٠ مدينة رئيسية."],
  ])(
    "writes the counts and the size in Arabic in the reader's digits (Western numerals: %p)",
    async (western, detail, coverage) => {
      usePreferencesStore.setState({ useWesternNumerals: western });
      await act(() => i18n.changeLanguage(AppLocale.AR));
      await renderWithTheme(<CitiesPackRow />, { isRTL: true });

      expect(screen.getByText(detail)).toBeTruthy();
      expect(screen.getByText(coverage)).toBeTruthy();
    }
  );

  describe("an older list installed", () => {
    beforeEach(() => useCitiesPackStore.setState({ isInstalled: true, isOutdated: true }));

    it("offers the update with its size, and no seed note", async () => {
      await renderWithTheme(<CitiesPackRow />);

      expect(screen.getByText(t("location.picker.packUpdate"))).toBeTruthy();
      expect(screen.getByText(t("location.picker.packUpdateDetail", { size: "6.1" }))).toBeTruthy();
      expect(screen.queryByText(seedNote())).toBeNull();
      expect(download).not.toHaveBeenCalled();
    });

    it("updates only on the tap", async () => {
      await renderWithTheme(<CitiesPackRow />);

      await userEvent.press(screen.getByTestId(CITIES_PACK_PART.OFFER));

      expect(download).toHaveBeenCalledTimes(1);
    });

    it("shows the update's progress, and cancels it", async () => {
      useCitiesPackStore.setState({ isDownloading: true, receivedBytes: 2_400_000 });
      await renderWithTheme(<CitiesPackRow />);

      expect(screen.getByText(t("location.picker.packUpdating"))).toBeTruthy();
      await userEvent.press(
        screen.getByRole("button", { name: t("a11y.location.picker.cancelUpdate") })
      );
      expect(cancel).toHaveBeenCalledTimes(1);
    });

    it("says a failed update keeps the current list, and retries it", async () => {
      useCitiesPackStore.setState({ error: "Network request failed" });
      await renderWithTheme(<CitiesPackRow />);

      expect(screen.getByLabelText(t("location.picker.packUpdateFailedBody"))).toBeTruthy();
      expect(screen.queryByText(seedNote())).toBeNull();
      await userEvent.press(screen.getByRole("button", { name: t("common.retry") }));
      expect(download).toHaveBeenCalledTimes(1);
    });

    it("says the list is up to date once the update lands", async () => {
      const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      download.mockImplementationOnce(async () => {
        useCitiesPackStore.setState({ isOutdated: false });
      });
      await renderWithTheme(<CitiesPackRow />);

      await userEvent.press(screen.getByTestId(CITIES_PACK_PART.OFFER));

      expect(say).toHaveBeenCalledWith(t("location.picker.packUpdated"));
    });

    it("writes the update's size in Arabic", async () => {
      usePreferencesStore.setState({ useWesternNumerals: true });
      await act(() => i18n.changeLanguage(AppLocale.AR));
      await renderWithTheme(<CitiesPackRow />, { isRTL: true });

      expect(screen.getByText("تحديث قائمة المدن")).toBeTruthy();
      expect(
        screen.getByText("يضيف التحديث مشهدًا من طبيعة كل مدينة خلف اسمها، وحجمه 6.1 ميغابايت")
      ).toBeTruthy();
    });
  });
});
