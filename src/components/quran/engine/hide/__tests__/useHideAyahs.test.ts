import { act, renderHook } from "@testing-library/react-native";

import { useHideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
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
    expect(hideMask(result.current.state, left)).toEqual({ from: 0, mode: "block" });
    await act(async () => result.current.nextWord());
    expect(hideMask(result.current.state, left)).toEqual({ from: 1, mode: "block" });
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
});
