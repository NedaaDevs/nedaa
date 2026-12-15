import { screen, waitFor } from "@testing-library/react-native";

import EnginePage from "@/components/quran/engine/EnginePage";
import { HideAyahsContext, type HideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import { pageTapId } from "@/components/quran/engine/usePageTap";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import { tapPagePart, touchTap } from "@/test-helpers/pageTap";
import { longPressPage } from "@/test-helpers/ayahPress";
import { engineHit, qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { readerDress } from "@/utils/engineDress";
import { engineThemeFor } from "@/utils/engineTheme";
import { hiddenWordColor, type HideState } from "@/utils/hideAyahs";
import { PAGE_TAP_PART } from "@/utils/readerGestures";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock("@/hooks/useRecitation", () => ({ useRecitation: () => null }));

const PAGE = 50;
const SET = { id: 3, list: [], count: 0 } as never;
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });
const bar = hiddenWordColor(colors);

// The engine's words: 2:300 has 2 words on this page, then 2:301 has 1.
const ENGINE_WORDS = [
  { index: 0, surah: 2, ayah: 300, word: 1, text: "a" },
  { index: 1, surah: 2, ayah: 300, word: 2, text: "b" },
  { index: 2, surah: 2, ayah: 301, word: 1, text: "c" },
];
const PAGE_WORDS = ENGINE_WORDS.map(({ index, surah, ayah, word }) => ({
  index,
  surah,
  ayah,
  word,
}));

const hideWith = (state: HideState): HideAyahs => ({
  state,
  hiding: state !== null,
  shownHere: false,
  said: null,
  start: jest.fn(),
  nextWord: jest.fn(),
  nextAyah: jest.fn(),
  showAll: jest.fn(),
  setWords: jest.fn(),
});

const renderPage = (hide: HideAyahs | null, onTap = jest.fn(), renderPress?: jest.Mock) =>
  renderWithTheme(
    <HideAyahsContext value={hide}>
      <EnginePage
        page={PAGE}
        pageUri={`file:///doc/quran/engine/v0.7.0/0${PAGE}.qvp`}
        wordsUri={`file:///doc/quran/engine/v0.7.0/0${PAGE}.words.json`}
        colors={colors}
        dress={readerDress(SET, colors.ornamentInk)}
        version={MushafVersion.V4}
        scheme={EngineScheme.LIGHT}
        tone={PageTone.NEDAA}
        box={{ w: 430, h: 766 }}
        fill={{ fillHeight: true }}
        side={PageSide.SINGLE}
        onTap={onTap}
        renderPress={renderPress}
      />
    </HideAyahsContext>
  );

const mask = () => screen.getByTestId("qvp-page-view").props.mask;
const body = pageTapId(PAGE, PAGE_TAP_PART.BODY);

beforeEach(() => {
  resetQvpApi();
  qvpApi.words.mockResolvedValue(ENGINE_WORDS);
});

describe("EnginePage with Hide ayahs", () => {
  it("masks nothing and reads no words while not hiding", async () => {
    await renderPage(hideWith(null));
    expect(mask()).toBeNull();
    expect(qvpApi.words).not.toHaveBeenCalled();
  });

  it("draws a bar over each word from the first hidden one, in a grey of the ink", async () => {
    const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 2 } });
    await renderPage(hide);
    await waitFor(() => expect(mask()).toEqual({ from: 1, mode: "block", blockColor: bar }));
    expect(hide.setWords).toHaveBeenCalledWith(PAGE, PAGE_WORDS);
  });

  it("shows the next word on a body tap while this page hides words", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 301, word: 1 } });
    await renderPage(hide, onTap);
    await waitFor(() => expect(mask()).not.toBeNull());

    await touchTap(body);

    expect(hide.nextWord).toHaveBeenCalledTimes(1);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("leaves the margins' taps to the bars while hiding", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 1 } });
    await renderPage(hide, onTap);
    await waitFor(() => expect(mask()).not.toBeNull());

    await tapPagePart(PAGE, PAGE_TAP_PART.FOOT);

    expect(onTap).toHaveBeenCalledTimes(1);
    expect(hide.nextWord).not.toHaveBeenCalled();
  });

  it("hands a body tap to the bars once every word on the page shows", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 302, word: 1 } });
    await renderPage(hide, onTap);
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());

    await touchTap(body);

    expect(mask()).toBeNull();
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(hide.nextWord).not.toHaveBeenCalled();
  });

  describe("a long-press while hiding", () => {
    const pressWith = async (word: number, wordKey: string, ayahKey: string) => {
      const renderPress = jest.fn((_press: unknown) => null);
      const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 2 } });
      await renderPage(hide, jest.fn(), renderPress);
      await waitFor(() => expect(mask()).not.toBeNull());
      qvpApi.hitTestView.mockResolvedValue(engineHit({ word, wordKey, ayahKey }));
      await longPressPage(PAGE);
      return renderPress.mock.calls.at(-1)?.[0] ?? null;
    };

    it("opens nothing on a hidden word, so the sheet never shows it", async () => {
      expect(await pressWith(1, "2:300:2", "2:300")).toBeNull();
    });

    it("opens the ayah of a word already shown", async () => {
      expect(await pressWith(0, "2:300:1", "2:300")).toMatchObject({ surah: 2, ayah: 300 });
    });
  });
});
