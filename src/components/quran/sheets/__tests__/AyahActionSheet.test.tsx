import { createRef, useImperativeHandle, useState, type RefObject } from "react";
import { act, screen, userEvent } from "@testing-library/react-native";

import AyahActionSheet from "@/components/quran/sheets/AyahActionSheet";
import { AppLocale } from "@/enums/app";
import { BookmarkColor, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { QuranContentDB } from "@/services/quran-content-db";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useToastStore } from "@/stores/toast";
import { renderWithTheme } from "@/test-helpers/theme";
import { isolateName } from "@/utils/digits";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);
// The sheet routes to the highlights list, so a stray push shows up here.
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyah: jest.fn(),
    getMutashabihatGroupForAyah: jest.fn(),
    getAyahTajweed: jest.fn(),
  },
}));
jest.mock("@/services/quran-download", () => ({
  QuranDownload: { isPageAvailable: () => false },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { canRepeat: async () => false },
}));
jest.mock("@/components/quran/AyahImage", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/sheets/AyahSubView", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/quran/sheets/ShareImageSheet", () => ({
  __esModule: true,
  default: () => null,
}));

const t = i18n.t.bind(i18n);
// The page quran.db stores for 2:255.
const DB_PAGE = 42;
const RED_AT_KAHF = { surah: 18, ayah: 10, page: 294, color: BookmarkColor.GARNET, createdAt: 1 };
const GREEN_HERE = { surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.PINE, createdAt: 2 };

type Target = { surah: number; ayah: number } | null;
type Opener = (target: Target) => void;

// As the reader mounts it: the sheet stays mounted, and a close clears its target.
const InReader = ({
  opener,
  onClose,
  onGoTo,
}: {
  opener: RefObject<Opener | null>;
  onClose: () => void;
  onGoTo: () => void;
}) => {
  const [target, setTarget] = useState<Target>({ surah: 2, ayah: 255 });
  useImperativeHandle(opener, () => setTarget, []);
  return (
    <AyahActionSheet
      target={target}
      quranTheme={QuranTheme.LIGHT}
      onClose={() => {
        onClose();
        setTarget(null);
      }}
      onGoTo={onGoTo}
    />
  );
};

// Lets the sheet's quran.db reads resolve.
const settle = () => act(async () => {});

const renderSheet = async () => {
  const onClose = jest.fn();
  const onGoTo = jest.fn();
  const opener = createRef<Opener>();
  await renderWithTheme(<InReader opener={opener} onClose={onClose} onGoTo={onGoTo} />);
  await settle();
  const open = (target: Target) => act(() => opener.current?.(target));
  return { onClose, onGoTo, open };
};

const redAtKahf = () => ({
  name: t("quran.bookmark.ribbonElsewhere", {
    name: isolateName(t("quran.bookmark.color.garnet")),
    surah: localizedSurahName(18),
    ayah: "10",
  }),
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(QuranContentDB.getAyah).mockResolvedValue({ text: "ٱللَّهُ", page: DB_PAGE });
  jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(null);
  jest.mocked(QuranContentDB.getAyahTajweed).mockResolvedValue([]);
  useBookmarkStore.setState({ bookmarks: [RED_AT_KAHF, GREEN_HERE], labels: {} });
  useToastStore.setState({ toast: null });
});
afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

describe("AyahActionSheet ribbons", () => {
  it("moves a ribbon from another ayah in one press, stays on the page, and offers Undo", async () => {
    const { onClose, onGoTo } = await renderSheet();
    await userEvent.press(screen.getByRole("button", redAtKahf()));
    expect(useBookmarkStore.getState().bookmarks).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.GARNET }),
    ]);
    expect(screen.queryByRole("button", { name: t("quran.bookmark.moveHere") })).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onGoTo).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    const toast = useToastStore.getState().toast;
    expect(toast?.message).toBe(
      t("quran.bookmark.movedOver", {
        surah: localizedSurahName(2),
        ayah: "255",
        previous: isolateName(t("quran.bookmark.color.pine")),
      })
    );
    expect(toast?.action?.label).toBe(t("athkar.session.undo"));
    await act(async () => toast?.action?.onPress());
    expect(useBookmarkStore.getState().bookmarks).toEqual(
      expect.arrayContaining([RED_AT_KAHF, GREEN_HERE])
    );
    expect(useBookmarkStore.getState().bookmarks).toHaveLength(2);
  });

  it("holds a Latin ribbon name apart in the Arabic toast", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    const ar = i18n.getFixedT(AppLocale.AR);
    useBookmarkStore.setState({ labels: { [BookmarkColor.PINE]: "Read 2" } });
    await renderSheet();
    await userEvent.press(
      screen.getByRole("button", {
        name: ar("quran.bookmark.ribbonElsewhere", {
          name: isolateName(ar("quran.bookmark.color.garnet")),
          surah: localizedSurahName(18),
          ayah: formatNumberToLocale("10"),
        }),
      })
    );
    expect(useToastStore.getState().toast?.message).toBe(
      ar("quran.bookmark.movedOver", {
        surah: localizedSurahName(2),
        ayah: formatNumberToLocale("255"),
        previous: isolateName("Read 2"),
      })
    );
  });

  it("takes this ayah's ribbon off in one press", async () => {
    const { onClose } = await renderSheet();
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.ribbonHere", { name: isolateName(t("quran.bookmark.color.pine")) }),
      })
    );
    expect(useBookmarkStore.getState().bookmarks).toEqual([RED_AT_KAHF]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toast?.message).toBe(
      t("quran.bookmark.removed", { surah: localizedSurahName(2), ayah: "255" })
    );
  });

  it("draws no ribbons for a reopened ayah until its own page is read", async () => {
    const { open } = await renderSheet();
    await open(null);
    let answer: (row: { text: string; page: number }) => void = () => {};
    jest.mocked(QuranContentDB.getAyah).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    await open({ surah: 3, ayah: 7 });
    expect(screen.queryByRole("button", redAtKahf())).toBeNull();

    await act(async () => answer({ text: "هُوَ", page: 50 }));
    await userEvent.press(screen.getByRole("button", redAtKahf()));
    expect(useBookmarkStore.getState().bookmarks).toContainEqual(
      expect.objectContaining({ surah: 3, ayah: 7, page: 50, color: BookmarkColor.GARNET })
    );
  });
});
