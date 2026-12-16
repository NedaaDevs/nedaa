import { act, renderHook, screen, userEvent } from "@testing-library/react-native";

import {
  ReaderListeningSection,
  type ReaderListening,
} from "@/components/quran/engine/chrome/ReaderListeningSection";
import { AppLocale } from "@/enums/app";
import {
  ReaderSurahDownload,
  RecitationFollowLevel,
  RecitedPlace,
  RecitedWordLook,
} from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { useTajweedColours } from "@/hooks/useTajweedColours";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { holdBandUnderInk } from "@/stores/recitedWordBand";
import { playState } from "@/test-helpers/quranRecitation";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import type { AudioHostPage, AudioSheetHost } from "@/types/audioPlayer";
import { QURAN_QUEUE_KIND } from "@/types/quran-audio";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockDownload: { state: ReaderSurahDownload | null; download: jest.Mock } = {
  state: null,
  download: jest.fn(),
};
jest.mock("@/hooks/useReaderSurahDownload", () => ({
  useReaderSurahDownload: () => mockDownload,
}));
const mockRecitation = {
  TIMED: "timed",
  VERSES: "verses",
  SURAHS: "surahs",
  AYAH_TIMES: "ayah-times",
} as const;

jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const actual = jest.requireActual("@/services/quran-audio/quranReciterRegistry");
  const { QURAN_GRANULARITY } = jest.requireActual("@/types/quran-audio");
  const { TimingsLevel } = jest.requireActual("@/enums/quran");
  const minshawi = { id: "minshawi", nameEnglish: "Al-Minshawi", nameArabic: "المنشاوي" };
  return {
    quranReciterRegistry: {
      ...actual.quranReciterRegistry,
      getRecitationById: (id: string) =>
        Promise.resolve({
          id,
          granularity:
            id === mockRecitation.SURAHS ? QURAN_GRANULARITY.SURAH : QURAN_GRANULARITY.AYAH,
          timings:
            id === mockRecitation.VERSES
              ? undefined
              : {
                  url: "timings.json",
                  level: id === mockRecitation.AYAH_TIMES ? TimingsLevel.AYAH : undefined,
                },
        }),
      reciterOf: (id: string) => Promise.resolve(id === "minshawi-murattal" ? minshawi : null),
    },
  };
});

// Whether the reader's reciter has ayah files, and whether a repeat starts.
const mockRepeat = { can: true, starts: true };
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: {
    canRepeat: async () => mockRepeat.can,
    playRepeat: jest.fn(async () => mockRepeat.starts),
  },
}));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);

const off = { name: i18n.t("common.off") };
const verse = { name: i18n.t("quran.settings.highlightAyah") };
const word = { name: i18n.t("quran.settings.highlightWord") };

const reader = (place: RecitedPlace, locate = jest.fn()): ReaderListening => ({
  place,
  surah: 2,
  locate,
});
// The title names the surah's audio; the value says what a tap does.
const downloadRow = (value: string) => ({
  name: `${i18n.t("quran.listen.surahAudio")}, ${value}`,
});
const locateRow = { name: i18n.t("quran.listen.goToRecited") };

beforeEach(() => {
  mockRepeat.can = true;
  mockRepeat.starts = true;
  mockDownload = { state: null, download: jest.fn() };
  useQuranReaderStore.setState({
    followLevel: RecitationFollowLevel.VERSE,
    recitedWordLook: RecitedWordLook.BAND,
  });
  useQuranAudioStore.getState().resetPlayback();
  useQuranAudioStore.setState({ readerRecitationId: "minshawi-murattal" });
});

describe("ReaderListeningSection", () => {
  it("offers three named radio options for the playing recitation with timings", async () => {
    useQuranAudioStore.setState({
      readerRecitationId: mockRecitation.VERSES,
      queue: {
        kind: QURAN_QUEUE_KIND.AYAH,
        surah: 2,
        fromAyah: 1,
        toAyah: 1,
        recitationId: mockRecitation.TIMED,
      },
    });
    await renderWithTheme(<ReaderListeningSection />);
    const wordRadio = await screen.findByRole("radio", word);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", verse)).toBeSelected();
    await userEvent.press(wordRadio);
    expect(useQuranReaderStore.getState().followLevel).toBe(RecitationFollowLevel.WORD);
    expect(screen.getByRole("radio", word)).toBeSelected();
    await userEvent.press(screen.getByRole("radio", off));
    expect(useQuranReaderStore.getState().followLevel).toBe(RecitationFollowLevel.OFF);
    expect(screen.getByRole("radio", off)).toBeSelected();
  });

  it.each([mockRecitation.VERSES, mockRecitation.SURAHS, mockRecitation.AYAH_TIMES])(
    "hides word follow for %s and displays the whole-verse fallback",
    async (recitationId) => {
      useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
      useQuranAudioStore.setState({
        readerRecitationId: mockRecitation.TIMED,
        queue: {
          kind: QURAN_QUEUE_KIND.AYAH,
          surah: 2,
          fromAyah: 1,
          toAyah: 1,
          recitationId: mockRecitation.TIMED,
        },
      });
      await renderWithTheme(<ReaderListeningSection />);
      expect(await screen.findByRole("radio", word)).toBeSelected();
      await act(async () =>
        useQuranAudioStore.setState({
          queue: { kind: QURAN_QUEUE_KIND.AYAH, surah: 2, fromAyah: 1, toAyah: 1, recitationId },
        })
      );
      expect(screen.getAllByRole("radio")).toHaveLength(2);
      expect(screen.queryByRole("radio", word)).toBeNull();
      expect(screen.getByRole("radio", verse)).toBeSelected();
      expect(useQuranReaderStore.getState().followLevel).toBe(RecitationFollowLevel.WORD);
    }
  );

  it("names the reader's reciter on a row that opens the chooser", async () => {
    const onReciter = jest.fn();
    await renderWithTheme(<ReaderListeningSection onReciter={onReciter} />);
    const row = await screen.findByRole("button", {
      name: `${i18n.t("quran.reader.reciter")}, Al-Minshawi`,
    });
    expect(row).toHaveProp("accessibilityHint", i18n.t("a11y.quran.listen.changeReciterHint"));

    await userEvent.press(row);
    expect(onReciter).toHaveBeenCalledTimes(1);
  });

  it("names the reciter in Arabic for an Arabic reader", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await renderWithTheme(<ReaderListeningSection onReciter={jest.fn()} />);
      expect(await screen.findByText("المنشاوي")).toBeOnTheScreen();
      expect(screen.getByText(i18n.t("quran.reader.reciter"))).toBeOnTheScreen();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  it("has no reciter row without a way to choose one", async () => {
    await renderWithTheme(<ReaderListeningSection />);
    expect(screen.queryByText(i18n.t("quran.reader.reciter"))).toBeNull();
  });

  it("downloads the surah from its row", async () => {
    mockDownload.state = ReaderSurahDownload.NONE;
    await renderWithTheme(<ReaderListeningSection reader={reader(RecitedPlace.NONE)} />);
    await userEvent.press(screen.getByRole("button", downloadRow(i18n.t("quran.listen.download"))));
    expect(mockDownload.download).toHaveBeenCalledTimes(1);
  });

  it.each([
    [ReaderSurahDownload.DOWNLOADING, "quran.download.phaseDownloading", true],
    [ReaderSurahDownload.DONE, "quran.onboarding.downloaded", true],
    [ReaderSurahDownload.FAILED, "quran.download.retry", false],
    [ReaderSurahDownload.OFFLINE, "quran.listen.saved.needsConnection", true],
  ])("reads a %s download aloud with its state", async (state, key, disabled) => {
    mockDownload.state = state;
    await renderWithTheme(<ReaderListeningSection reader={reader(RecitedPlace.NONE)} />);
    const row = screen.getByRole("button", downloadRow(i18n.t(key)));
    if (disabled) expect(row).toBeDisabled();
    else expect(row).toBeEnabled();
    if (state === ReaderSurahDownload.DOWNLOADING) expect(row).toBeBusy();
    else expect(row).not.toBeBusy();
  });

  it("goes to the recited ayah from the last row", async () => {
    const locate = jest.fn();
    mockDownload.state = ReaderSurahDownload.NONE;
    await renderWithTheme(
      <ReaderListeningSection
        onReciter={jest.fn()}
        reader={reader(RecitedPlace.ELSEWHERE, locate)}
      />
    );
    const row = screen.getByRole("button", locateRow);
    const buttons = screen.getAllByRole("button");
    expect(buttons.at(-1)).toBe(row);

    await userEvent.press(row);
    expect(locate).toHaveBeenCalledTimes(1);
  });

  // The row stays in place, so a screen reader's focus and the scroll hold.
  it("holds the locate row still while the recited ayah is in view", async () => {
    const locate = jest.fn();
    const view = await renderWithTheme(
      <ReaderListeningSection reader={reader(RecitedPlace.ELSEWHERE, locate)} />
    );
    const before = screen.getByRole("button", locateRow);
    await view.rerender(<ReaderListeningSection reader={reader(RecitedPlace.SHOWN, locate)} />);
    const after = screen.getByRole("button", locateRow);
    expect(after).toBe(before);
    expect(after).toBeDisabled();
  });

  it("has no locate row while nothing is recited, and no rows without a reader", async () => {
    const view = await renderWithTheme(
      <ReaderListeningSection reader={reader(RecitedPlace.NONE)} />
    );
    expect(screen.queryByRole("button", locateRow)).toBeNull();
    await view.rerender(<ReaderListeningSection />);
    expect(screen.queryByText(i18n.t("quran.listen.surahAudio"))).toBeNull();
  });
});

describe("Repeat from the player", () => {
  const repeatRow = { name: i18n.t("quran.repeat.title") };
  // The player sheet, keeping the page it was asked to open.
  const host = () => {
    const opened: AudioHostPage[] = [];
    const sheet: AudioSheetHost = { open: (page) => opened.push(page), back: jest.fn() };
    return { sheet, opened };
  };
  const settle = () => act(async () => {});

  it("opens Repeat on the recited ayah and goes back once it plays", async () => {
    useQuranAudioStore.setState(playState({ surah: 2, fromAyah: 255 }));
    const { sheet, opened } = host();
    await renderWithTheme(<ReaderListeningSection sheet={sheet} />);
    await userEvent.press(await screen.findByRole("button", repeatRow));
    expect(opened.map((page) => page.title)).toEqual([i18n.t("quran.repeat.title")]);
    await renderWithTheme(<>{opened[0]?.body}</>);
    await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.repeat.start") }));
    const { quranAudioPlayer } = jest.requireMock("@/services/quran-audio/quranAudioPlayer");
    expect(quranAudioPlayer.playRepeat).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: { surah: 2, ayah: 255 }, to: { surah: 2, ayah: 255 } }),
      expect.any(Function)
    );
    expect(sheet.back).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a reciter with only surah files", () => (mockRepeat.can = false)],
    [
      "a surah playlist",
      () =>
        useQuranAudioStore.setState(
          playState({ surah: 2, fromAyah: 1, kind: QURAN_QUEUE_KIND.SURAH })
        ),
    ],
  ])("is not offered for %s", async (_, given) => {
    useQuranAudioStore.setState(playState({ surah: 2, fromAyah: 255 }));
    given();
    await renderWithTheme(<ReaderListeningSection sheet={host().sheet} />);
    await settle();
    expect(screen.queryByRole("button", repeatRow)).toBeNull();
  });

  it("is not offered outside the player sheet", async () => {
    useQuranAudioStore.setState(playState({ surah: 2, fromAyah: 255 }));
    await renderWithTheme(<ReaderListeningSection />);
    await settle();
    expect(screen.queryByRole("button", repeatRow)).toBeNull();
  });
});

describe("the recited word's look", () => {
  const shaded = () => ({ name: i18n.t("quran.listen.wordLook.band") });
  const coloured = () => ({ name: i18n.t("quran.listen.wordLook.coloured") });
  // The playing recitation has word timings.
  const timed = () =>
    useQuranAudioStore.setState({
      queue: {
        kind: QURAN_QUEUE_KIND.AYAH,
        surah: 2,
        fromAyah: 1,
        toAyah: 1,
        recitationId: mockRecitation.TIMED,
      },
    });

  it("offers a band or a coloured word under word-by-word follow, and keeps the pick", async () => {
    timed();
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
    await renderWithTheme(<ReaderListeningSection />);
    const colouredRadio = await screen.findByRole("radio", coloured());
    expect(screen.getByRole("radio", shaded())).toBeSelected();
    expect(colouredRadio).not.toBeSelected();
    expect(screen.getByText(i18n.t("quran.listen.wordLook.title"))).toBeOnTheScreen();

    await userEvent.press(colouredRadio);
    expect(useQuranReaderStore.getState().recitedWordLook).toBe(RecitedWordLook.COLOURED);
    expect(screen.getByRole("radio", coloured())).toBeSelected();
    expect(controlProblems()).toEqual([]);
  });

  it("has no word look while the whole verse is followed or the reciter has no word timings", async () => {
    timed();
    const view = await renderWithTheme(<ReaderListeningSection />);
    await screen.findByRole("radio", word);
    expect(screen.queryByRole("radio", coloured())).toBeNull();

    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
    useQuranAudioStore.setState({
      queue: {
        kind: QURAN_QUEUE_KIND.AYAH,
        surah: 2,
        fromAyah: 1,
        toAyah: 1,
        recitationId: mockRecitation.VERSES,
      },
    });
    await view.rerender(<ReaderListeningSection />);
    await act(async () => {});
    expect(screen.queryByRole("radio", coloured())).toBeNull();
  });

  it("says a coloured word keeps a band only while a page draws it so", async () => {
    timed();
    useQuranReaderStore.setState({
      followLevel: RecitationFollowLevel.WORD,
      recitedWordLook: RecitedWordLook.COLOURED,
      tajweedColours: true,
    });
    const available = jest.spyOn(EngineData, "hasTajweed").mockReturnValue(true);
    let release = () => {};
    try {
      const setting = await renderHook(() => useTajweedColours());
      expect(setting.result.current.on).toBe(true);
      const note = i18n.t("quran.listen.wordLook.tajweedNote");
      await renderWithTheme(<ReaderListeningSection />);
      await screen.findByRole("radio", coloured());
      // Tajweed is on, but no page has drawn its colours yet.
      expect(screen.queryByText(note)).toBeNull();

      release = await act(async () => holdBandUnderInk());
      expect(screen.getByText(note)).toBeOnTheScreen();
      await userEvent.press(screen.getByRole("radio", shaded()));
      expect(screen.queryByText(note)).toBeNull();
      await userEvent.press(screen.getByRole("radio", coloured()));
      expect(screen.getByText(note)).toBeOnTheScreen();

      await act(async () => release());
      expect(screen.queryByText(note)).toBeNull();
    } finally {
      release();
      available.mockRestore();
    }
  });

  it("names the look in Arabic for an Arabic reader", async () => {
    timed();
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await renderWithTheme(<ReaderListeningSection />);
      expect(await screen.findByRole("radio", { name: "ملوّنة" })).not.toBeSelected();
      expect(screen.getByRole("radio", { name: "مظلّلة" })).toBeSelected();
      expect(screen.getByText("الكلمة التي تُتلى")).toBeOnTheScreen();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });
});
