import { fireEvent, render, screen } from "@testing-library/react-native";
import { Image } from "react-native";

import AyahImage, { AYAH_IMAGE_ROW } from "@/components/quran/AyahImage";
import LineImage from "@/components/quran/LineImage";
import PageImage from "@/components/quran/PageImage";
import { LOG_EVENT } from "@/constants/LogEvents";
import { MushafImageType, MushafVersion, QuranTheme } from "@/enums/quran";
import { QuranDrawError } from "@/enums/quranLogging";
import { QuranContentDB } from "@/services/quran-content-db";
import { QuranDownload } from "@/services/quran-download";
import type { HostElement } from "@/test-helpers/text";
import { AppLogger } from "@/utils/appLogger";

jest.mock("@/components/ui/vstack", () => ({ VStack: jest.requireActual("react-native").View }));
jest.mock("@/stores/quran", () => ({
  useQuranStore: (select: (state: object) => unknown) => select({ versionDownloads: {} }),
}));
jest.mock("@/services/quran-content-db", () => ({ QuranContentDB: { getGlyphBounds: jest.fn() } }));
jest.mock("@/services/quran-download", () => ({
  QuranDownload: { getImageType: jest.fn() },
}));

const props = { page: 42, version: MushafVersion.V1, quranTheme: QuranTheme.NEDAA_LIGHT };
const line = 3;
const surah = 2;
const ayah = 255;

beforeEach(() => {
  jest.mocked(QuranDownload.getImageType).mockReturnValue(MushafImageType.LINE);
  jest.spyOn(AppLogger, "event").mockImplementation(() => {
    throw new Error("log unavailable");
  });
});

afterEach(() => jest.restoreAllMocks());

const findImage = (element: HostElement): HostElement | undefined => {
  if (element.type === "Image") return element;
  for (const child of element.children) {
    if (typeof child === "string") continue;
    const image = findImage(child);
    if (image) return image;
  }
};

const expectError = async (
  kind: QuranDrawError,
  numbers: { line?: number; surah?: number; ayah?: number }
) => {
  const root = screen.root;
  const image = root && findImage(root);
  if (!image) throw new Error("Image did not render");
  await expect(
    fireEvent(image, "error", { nativeEvent: { error: "file:///private/image.png" } })
  ).resolves.toBeUndefined();
  expect(AppLogger.event).toHaveBeenCalledWith(LOG_EVENT.QURAN_DRAW_FAILED, {
    page: props.page,
    line: 0,
    surah: 0,
    ayah: 0,
    ...numbers,
    kind,
  });
};

it("logs the page image error callback", async () => {
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => {
    success?.(100, 200);
    return Promise.resolve({ width: 100, height: 200 });
  });
  await render(<PageImage {...props} screenWidth={100} availableHeight={200} />);
  await expectError(QuranDrawError.PAGE_IMAGE, {});
});

it("logs the line image error callback", async () => {
  await render(<LineImage {...props} line={line} screenWidth={100} lineHeight={30} />);
  await expectError(QuranDrawError.LINE_IMAGE, { line });
});

it("logs the ayah image error callback", async () => {
  jest.mocked(QuranContentDB.getGlyphBounds).mockResolvedValue([
    {
      page: props.page,
      line,
      position: 1,
      surahNumber: surah,
      ayahNumber: ayah,
      wordIndex: 1,
      x: 100,
      y: 0,
      width: 200,
      height: 100,
      isMarker: false,
    },
  ]);
  await render(<AyahImage {...props} surah={surah} ayah={ayah} maxWidth={320} fallback={null} />);
  await screen.findByTestId(AYAH_IMAGE_ROW);
  await expectError(QuranDrawError.AYAH_IMAGE, { surah, ayah });
});

it.each([QuranDrawError.PAGE_IMAGE, QuranDrawError.AYAH_IMAGE])(
  "logs %s when page size lookup fails",
  async (kind) => {
    jest.spyOn(Image, "getSize").mockImplementation((_uri, _success, failure) => {
      failure?.(new Error("file:///private/image.png"));
      return Promise.resolve({ width: 0, height: 0 });
    });
    jest.mocked(QuranDownload.getImageType).mockReturnValue(MushafImageType.PAGE);
    jest.mocked(QuranContentDB.getGlyphBounds).mockResolvedValue([]);
    const isAyah = kind === QuranDrawError.AYAH_IMAGE;
    await render(
      isAyah ? (
        <AyahImage {...props} surah={surah} ayah={ayah} maxWidth={320} fallback={null} />
      ) : (
        <PageImage {...props} screenWidth={100} availableHeight={200} />
      )
    );
    expect(AppLogger.event).toHaveBeenCalledWith(LOG_EVENT.QURAN_DRAW_FAILED, {
      kind,
      page: props.page,
      line: 0,
      surah: isAyah ? surah : 0,
      ayah: isAyah ? ayah : 0,
    });
  }
);
