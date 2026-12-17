import { screen, waitFor } from "@testing-library/react-native";

import MushafPreviewModal, { PREVIEW_PAGE_ID } from "@/components/quran/MushafPreviewModal";
import { MushafImageType, MushafVersion } from "@/enums/quran";
import { QuranManifestService } from "@/services/quran-manifest";
import type { QuranAsset, QuranManifestVersion } from "@/types/quran";
import { styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";

let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { getPreviews: jest.fn() },
}));

const ASSET: QuranAsset = { url: "page.webp", bytes: 1, sha256: "0" };
const VERSION: QuranManifestVersion = {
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
  previews: [],
};

// A square page, so its width is the room or the height, whichever is less.
const PAGE = { page: 1, url: "preview.webp", width: 100, height: 100 };

const pageWidth = () => styleOf(screen.getByTestId(PREVIEW_PAGE_ID))?.width;

describe("the Mushaf preview", () => {
  beforeEach(() => {
    jest.mocked(QuranManifestService.getPreviews).mockResolvedValue([PAGE]);
    mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  });
  afterEach(() => setWindow(PHONE));

  it.each([
    { name: "no inset", insets: 0, width: 343 },
    { name: "a camera column on each side", insets: 100, width: 143 },
  ])("fits its pages to the room between side insets: $name", async ({ insets, width }) => {
    mockInsets = { top: 0, right: insets, bottom: 0, left: insets };
    await setWindow({ width: WINDOWS.phone.width, height: 2000 });
    await renderWithTheme(<MushafPreviewModal version={VERSION} visible onClose={jest.fn()} />);

    await waitFor(() => expect(pageWidth()).toBe(width));
  });
});
