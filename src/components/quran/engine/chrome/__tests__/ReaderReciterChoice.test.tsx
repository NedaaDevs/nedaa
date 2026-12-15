import { useRef, useState } from "react";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";

import type { AudioPlayerHandle } from "@/components/audio/AudioPlayer";
import {
  ReaderReciterChoice,
  type ReaderReciterChoiceHandle,
} from "@/components/quran/engine/chrome/ReaderReciterChoice";
import { ReaderListeningSection } from "@/components/quran/engine/chrome/ReaderListeningSection";
import { ACTIONSHEET_PART, Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import { Text } from "@/components/ui/text";
import i18n from "@/localization/i18n";
import { REPEAT_CARRY, type RepeatCarry } from "@/constants/QuranRepeat";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useToastStore } from "@/stores/toast";
import { finishLeaving, holdSheetsLeaving } from "@/test-helpers/bottomSheetMock";
import { renderWithTheme } from "@/test-helpers/theme";
import {
  QURAN_GRANULARITY,
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranReciter,
} from "@/types/quran-audio";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () =>
    jest.requireActual("@/test-helpers/safeAreaInsets").DYNAMIC_ISLAND_INSETS,
}));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: {
    continueOnReciter: jest.fn(async () => "none"),
    canRepeat: async () => false,
  },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { downloadedAyahSurahs: () => [], deleteAyahSurah: jest.fn() },
}));

const MURATTAL = "Murattal";
const MINSHAWI_RECITATION = "minshawi-murattal";
const HUSARY_RECITATION = "husary-murattal";

const reciter = (
  id: string,
  recitationId: string,
  nameEnglish: string,
  nameArabic: string
): QuranReciter => ({
  id,
  nameEnglish,
  nameArabic,
  recitations: [
    {
      id: recitationId,
      style: MURATTAL,
      riwayah: "hafs",
      granularity: QURAN_GRANULARITY.AYAH,
      basePath: `audio/${recitationId}/`,
      fileFormat: "mp3",
      ayahCount: 6236,
      bytesApprox: 0,
      published: true,
    },
  ],
});

const MINSHAWI = reciter("minshawi", MINSHAWI_RECITATION, "Al-Minshawi", "المنشاوي");
const HUSARY = reciter("husary", HUSARY_RECITATION, "Al-Husary", "الحصري");

jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const actual = jest.requireActual("@/services/quran-audio/quranReciterRegistry");
  return {
    quranReciterRegistry: {
      ...actual.quranReciterRegistry,
      readerReciters: () => Promise.resolve([mockReciters.minshawi, mockReciters.husary]),
      getRecitationById: () => Promise.resolve(null),
      reciterOf: (id: string) =>
        Promise.resolve(
          Object.values(mockReciters).find((r) => r.recitations.some((x) => x.id === id)) ?? null
        ),
    },
  };
});
const mockReciters = { minshawi: MINSHAWI, husary: HUSARY };

const PLAYER_TEXT = "Player";
const hidden = { includeHiddenElements: true };
const mockOpens = jest.fn();
const onActive = jest.fn();
// The player opens only while a recitation is queued.
let queued = true;

/** The player's sheet with the reader's rows, and the choice beside it. */
const Reader = ({ ayahSheet = false }: { ayahSheet?: boolean }) => {
  const [open, setOpen] = useState(true);
  const player = useRef<AudioPlayerHandle>({
    open: () => {
      mockOpens();
      if (!queued) return false;
      setOpen(true);
      return true;
    },
    close: () => setOpen(false),
  });
  const choice = useRef<ReaderReciterChoiceHandle>(null);
  return (
    <>
      <Actionsheet isOpen={open} onClose={() => setOpen(false)}>
        <ActionsheetContent>
          <Text>{PLAYER_TEXT}</Text>
          <ReaderListeningSection onReciter={() => choice.current?.choose()} />
        </ActionsheetContent>
      </Actionsheet>
      <ReaderReciterChoice
        ref={choice}
        player={player}
        ayahSheet={ayahSheet}
        onActiveChange={onActive}
      />
    </>
  );
};

const reciterRow = (name: string) =>
  screen.findByRole("button", {
    name: `${i18n.t("quran.reader.reciter")}, ${name}`,
  });
// Hidden elements count: a sheet mounted under another is still a second sheet.
const chooserTitle = () => screen.queryByText(i18n.t("quran.reader.chooseReciter"), hidden);

const dismissChooser = async () => {
  await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM, hidden)));
  await act(() => finishLeaving());
};

beforeEach(() => {
  mockOpens.mockClear();
  onActive.mockClear();
  queued = true;
  useQuranAudioStore.setState({ readerRecitationId: MINSHAWI_RECITATION });
  holdSheetsLeaving(true);
});
afterEach(() => holdSheetsLeaving(false));

describe("ReaderReciterChoice", () => {
  it("closes the player, then opens the chooser once the player is gone", async () => {
    await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));

    // The player is still leaving: no second sheet over it.
    expect(chooserTitle()).toBeNull();
    await act(() => finishLeaving());

    expect(screen.queryByText(PLAYER_TEXT)).toBeNull();
    expect(chooserTitle()).toBeOnTheScreen();
  });

  it("keeps a pick and opens the player again on the new reciter", async () => {
    await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    await act(() => finishLeaving());

    await userEvent.press(
      await screen.findByRole("radio", {
        name: i18n.t("a11y.quran.reciterAyahByAyah", { name: "Al-Husary" }),
      })
    );
    expect(useQuranAudioStore.getState().readerRecitationId).toBe(HUSARY_RECITATION);
    // The chooser is still leaving: the player waits for it.
    expect(mockOpens).not.toHaveBeenCalled();
    await act(() => finishLeaving());

    expect(mockOpens).toHaveBeenCalledTimes(1);
    expect(chooserTitle()).toBeNull();
    expect(await reciterRow("Al-Husary")).toBeOnTheScreen();
  });

  it("opens the player again when the chooser is dismissed, with nothing changed", async () => {
    await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    await act(() => finishLeaving());

    await dismissChooser();

    expect(mockOpens).toHaveBeenCalledTimes(1);
    expect(useQuranAudioStore.getState().readerRecitationId).toBe(MINSHAWI_RECITATION);
    expect(await reciterRow("Al-Minshawi")).toBeOnTheScreen();
  });

  it("holds the hand-off as active from the press until the player is back", async () => {
    await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    expect(onActive).toHaveBeenLastCalledWith(true);
    await act(() => finishLeaving());
    expect(onActive).toHaveBeenLastCalledWith(true);

    await dismissChooser();
    expect(onActive).toHaveBeenLastCalledWith(false);
  });

  it("reports the hand-off over once it unmounts mid-way", async () => {
    const view = await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    expect(onActive).toHaveBeenLastCalledWith(true);

    await view.unmount();
    expect(onActive).toHaveBeenLastCalledWith(false);
  });

  it("opens one chooser and one player for a double tap on the row", async () => {
    await renderWithTheme(<Reader />);
    const row = await reciterRow("Al-Minshawi");
    await act(() => fireEvent.press(row));
    await act(() => fireEvent.press(row));
    await act(() => finishLeaving());
    expect(screen.queryAllByText(i18n.t("quran.reader.chooseReciter"), hidden)).toHaveLength(1);

    await dismissChooser();
    expect(mockOpens).toHaveBeenCalledTimes(1);
  });

  it("opens nothing once the chooser closes on a recitation that ended", async () => {
    await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    await act(() => finishLeaving());

    queued = false;
    await dismissChooser();
    expect(mockOpens).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(PLAYER_TEXT, hidden)).toBeNull();
    expect(chooserTitle()).toBeNull();
    expect(onActive).toHaveBeenLastCalledWith(false);
  });

  it("still offers the chooser when the recitation ends as the player closes", async () => {
    await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    queued = false;
    await act(() => finishLeaving());
    expect(chooserTitle()).toBeOnTheScreen();

    await dismissChooser();
    expect(screen.queryByText(PLAYER_TEXT, hidden)).toBeNull();
    expect(onActive).toHaveBeenLastCalledWith(false);
  });

  // An ayah's sheet means the reader moved on: no chooser stacks on it.
  it("ends the hand-off when an ayah's sheet opens as the player closes", async () => {
    const view = await renderWithTheme(<Reader />);
    await userEvent.press(await reciterRow("Al-Minshawi"));
    await view.rerender(<Reader ayahSheet />);
    await act(() => finishLeaving());

    expect(chooserTitle()).toBeNull();
    expect(onActive).toHaveBeenLastCalledWith(false);
    await view.rerender(<Reader />);
    expect(chooserTitle()).toBeNull();
    expect(mockOpens).not.toHaveBeenCalled();
  });

  // Only a dropped repeat is news; a failed one shows as the player's error.
  const CARRIES: readonly { carry: RepeatCarry; shown: boolean }[] = [
    { carry: REPEAT_CARRY.DROPPED, shown: true },
    { carry: REPEAT_CARRY.KEPT, shown: false },
    { carry: REPEAT_CARRY.FAILED, shown: false },
    { carry: REPEAT_CARRY.NONE, shown: false },
  ];
  it.each(CARRIES)(
    "says so when a new reciter drops the repeat ($carry)",
    async ({ carry, shown }) => {
      jest.mocked(quranAudioPlayer.continueOnReciter).mockResolvedValueOnce(carry);
      useToastStore.setState({ toast: null });
      useQuranAudioStore.setState({
        playerState: QURAN_PLAYER_STATE.PLAYING,
        currentSurah: 2,
        currentAyah: 256,
        queue: {
          kind: QURAN_QUEUE_KIND.REPEAT,
          surah: 2,
          fromAyah: 255,
          toAyah: 257,
          recitationId: MINSHAWI_RECITATION,
        },
      });
      await renderWithTheme(<Reader />);
      await userEvent.press(await reciterRow("Al-Minshawi"));
      await act(() => finishLeaving());
      await userEvent.press(
        await screen.findByRole("radio", {
          name: i18n.t("a11y.quran.reciterAyahByAyah", { name: "Al-Husary" }),
        })
      );

      expect(quranAudioPlayer.continueOnReciter).toHaveBeenCalledWith(2, 256);
      expect(useToastStore.getState().toast?.message ?? null).toBe(
        shown ? i18n.t("quran.repeat.dropped") : null
      );
    }
  );
});
