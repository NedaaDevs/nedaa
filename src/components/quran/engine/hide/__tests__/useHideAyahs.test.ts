import { act, renderHook } from "@testing-library/react-native";

import { useHideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import { HIDE_MASK_MODE } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { useHideAyahsHintStore } from "@/stores/hideAyahsHint";
import { useToastStore } from "@/stores/toast";
import { hideMask, type PageWord } from "@/utils/hideAyahs";

// A spread's right page, 2:1-2, then its left page, 2:3.
const right: PageWord[] = [
  { index: 0, surah: 2, ayah: 1, word: 1 },
  { index: 1, surah: 2, ayah: 2, word: 1 },
];
const left: PageWord[] = [
  { index: 0, surah: 2, ayah: 3, word: 1 },
  { index: 1, surah: 2, ayah: 3, word: 2 },
];

const hint = () => i18n.t("quran.hideAyahs.hint");

beforeEach(() => {
  useHideAyahsHintStore.setState({ hintSeen: false });
  jest.spyOn(useHideAyahsHintStore.persist, "hasHydrated").mockReturnValue(true);
  useToastStore.setState({ toast: null });
});

afterEach(() => jest.restoreAllMocks());

const render = () => renderHook(() => useHideAyahs([2, 3]));

describe("useHideAyahs", () => {
  it("is off until started", async () => {
    const { result } = await render();
    expect(result.current.hiding).toBe(false);
  });

  it("shows the next word across both pages in view", async () => {
    const { result } = await render();
    await act(async () => {
      result.current.setWords(3, left);
      result.current.setWords(2, right);
      result.current.start({ surah: 2, ayah: 2 });
    });
    await act(async () => result.current.nextWord());
    expect(hideMask(result.current.state, right)).toBeNull();
    expect(hideMask(result.current.state, left)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
    await act(async () => result.current.nextWord());
    expect(hideMask(result.current.state, left)).toEqual({ from: 1, mode: HIDE_MASK_MODE });
  });

  const startOn = async (result: { current: ReturnType<typeof useHideAyahs> }, ayah = 2) => {
    await act(async () => {
      result.current.setWords(3, left);
      result.current.setWords(2, right);
      result.current.start({ surah: 2, ayah });
    });
  };

  it("stops next ayah at the end of what is in view", async () => {
    const { result } = await render();
    await startOn(result);
    await act(async () => result.current.nextAyah());
    expect(hideMask(result.current.state, left)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
    expect(result.current.shownHere).toBe(false);

    await act(async () => result.current.nextAyah());
    expect(hideMask(result.current.state, left)).toBeNull();
    expect(result.current.shownHere).toBe(true);
    const done = result.current.state;
    await act(async () => result.current.nextAyah());
    expect(result.current.state).toBe(done);
  });

  it("counts nothing as shown before every page in view reports its words", async () => {
    const { result } = await render();
    await act(async () => {
      result.current.setWords(2, right);
      result.current.start({ surah: 2, ayah: 3 });
    });
    expect(result.current.shownHere).toBe(false);
  });

  it("takes no step until every page in view reports its words", async () => {
    const { result } = await render();
    await act(async () => {
      result.current.setWords(2, right);
      result.current.start({ surah: 2, ayah: 2 });
    });
    const started = result.current.state;
    await act(async () => result.current.nextAyah());
    await act(async () => result.current.nextWord());
    expect(result.current.state).toBe(started);
    expect(result.current.said).toBeNull();
  });

  it("takes both of two quick presses, and says the second", async () => {
    const { result } = await render();
    await startOn(result, 3);
    await act(async () => {
      result.current.nextWord();
      result.current.nextWord();
    });
    expect(hideMask(result.current.state, left)).toBeNull();
    expect(result.current.said?.text).toBe(i18n.t("a11y.quran.hideAllShownHere"));
  });

  it("forgets the pages' words on show all", async () => {
    const { result } = await render();
    await startOn(result, 1);
    await act(async () => result.current.showAll());
    await act(async () => result.current.start({ surah: 2, ayah: 1 }));
    const started = result.current.state;
    await act(async () => result.current.nextWord());
    expect(result.current.state).toBe(started);
  });

  it("says what each step showed by its number, never its words", async () => {
    const { result } = await render();
    await startOn(result, 3);
    expect(result.current.said).toBeNull();

    await act(async () => result.current.nextWord());
    expect(result.current.said?.text).toBe(
      i18n.t("a11y.quran.hideWordShown", { word: "1", ayah: "3" })
    );
    await act(async () => result.current.nextAyah());
    expect(result.current.said?.text).toBe(i18n.t("a11y.quran.hideAllShownHere"));
  });

  it("says a line again when the next page brings the same one", async () => {
    const allShown = i18n.t("a11y.quran.hideAllShownHere");
    const { result, rerender } = await renderHook(
      ({ shown }: { shown: number[] }) => useHideAyahs(shown),
      {
        initialProps: { shown: [2] },
      }
    );
    await act(async () => {
      result.current.setWords(2, right);
      result.current.start({ surah: 2, ayah: 1 });
    });
    await act(async () => result.current.nextAyah());
    await act(async () => result.current.nextAyah());
    const first = result.current.said;
    expect(first?.text).toBe(allShown);

    await rerender({ shown: [3] });
    await act(async () => result.current.setWords(3, left));
    await act(async () => result.current.nextAyah());

    expect(result.current.said?.text).toBe(allShown);
    expect(result.current.said).not.toEqual(first);
  });

  it("says which ayah next ayah showed while words stay hidden", async () => {
    const { result } = await render();
    await startOn(result, 1);
    await act(async () => result.current.nextAyah());
    expect(result.current.said?.text).toBe(i18n.t("a11y.quran.hideAyahShown", { ayah: "1" }));
  });

  it("ends when the reader leaves Full's pages, and stays ended on return", async () => {
    const { result, rerender } = await renderHook(
      ({ allowed }: { allowed: boolean }) => useHideAyahs([2, 3], allowed),
      { initialProps: { allowed: true } }
    );
    await startOn(result);
    expect(result.current.hiding).toBe(true);

    await rerender({ allowed: false });
    expect(result.current.hiding).toBe(false);
    expect(result.current.state).toBeNull();
    await act(async () => result.current.nextWord());
    expect(result.current.state).toBeNull();

    await rerender({ allowed: true });
    expect(result.current.hiding).toBe(false);
  });

  it("ends on show all", async () => {
    const { result } = await render();
    await act(async () => result.current.start({ surah: 2, ayah: 1 }));
    await act(async () => result.current.showAll());
    expect(result.current.hiding).toBe(false);
  });

  it("explains the tap the first time only", async () => {
    const { result } = await render();
    await act(async () => result.current.start({ surah: 2, ayah: 1 }));
    expect(useToastStore.getState().toast?.message).toBe(hint());
    expect(useHideAyahsHintStore.getState().hintSeen).toBe(true);

    await act(async () => useToastStore.setState({ toast: null }));
    await act(async () => result.current.showAll());
    await act(async () => result.current.start({ surah: 2, ayah: 1 }));
    expect(useToastStore.getState().toast).toBeNull();
  });

  it("holds the hint until the seen mark is read", async () => {
    jest.spyOn(useHideAyahsHintStore.persist, "hasHydrated").mockReturnValue(false);
    const { result } = await render();
    await act(async () => result.current.start({ surah: 2, ayah: 1 }));
    expect(useToastStore.getState().toast).toBeNull();
    expect(useHideAyahsHintStore.getState().hintSeen).toBe(false);
  });

  it("never counts a page whose read failed as shown, and keeps Show all", async () => {
    const { result } = await render();
    await act(async () => {
      result.current.setWords(2, right);
      result.current.setReadFailed(3);
      result.current.start({ surah: 2, ayah: 1 });
    });
    await act(async () => result.current.nextAyah());
    await act(async () => result.current.nextAyah());

    expect(hideMask(result.current.state, right)).toBeNull();
    expect(result.current.shownHere).toBe(false);
    expect(result.current.said?.text).not.toBe(i18n.t("a11y.quran.hideAllShownHere"));
    await act(async () => result.current.showAll());
    expect(result.current.hiding).toBe(false);
  });

  it("says a step can show nothing more once only a failed page is left", async () => {
    const { result } = await render();
    await act(async () => {
      result.current.setWords(2, right);
      result.current.setReadFailed(3);
      result.current.start({ surah: 2, ayah: 2 });
    });
    await act(async () => result.current.nextWord());
    const notLoaded = i18n.t("a11y.quran.hidePageNotLoaded");
    expect(result.current.said?.text).not.toBe(notLoaded);
    const before = result.current.state;

    await act(async () => result.current.nextWord());
    expect(result.current.state).toBe(before);
    expect(result.current.said?.text).toBe(notLoaded);
    const first = result.current.said;
    await act(async () => result.current.nextAyah());
    expect(result.current.said?.text).toBe(notLoaded);
    expect(result.current.said).not.toEqual(first);
  });

  it("takes no step while a remounted page waits for its new read", async () => {
    const { result } = await render();
    await startOn(result);
    await act(async () => result.current.clearWords(3));
    const before = result.current.state;

    await act(async () => result.current.nextWord());
    expect(result.current.state).toBe(before);
    expect(result.current.said).toBeNull();

    await act(async () => result.current.setWords(3, left));
    await act(async () => result.current.nextWord());
    expect(result.current.state).not.toBe(before);
  });
});
