import { act, renderHook } from "@testing-library/react-native";

import { BACK_PILL_MS, PLACE_DWELL_MS } from "@/constants/QuranEngine";
import { MushafVersion } from "@/enums/quran";
import { use1405Note } from "@/hooks/use1405Note";
import { useReadingPlace } from "@/hooks/useReadingPlace";
import { useQuranReaderStore as store } from "@/stores/quranReader";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import { pageIndexFromAtlas, type PageIndex } from "@/utils/mushafAddress";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const index = pageIndexFromAtlas(fixtureAtlas);
const KAHF = { surah: 18, ayah: 1 };
const KAHF_PAGE = index.pageOf(KAHF.surah, KAHF.ayah)!;

type Props = {
  page: number;
  storedPage: number;
  turnedTo: number | null;
  index: PageIndex | null;
  lastReadPage: number;
  screenReader?: boolean;
};

const mount = (props: Partial<Props> = {}) =>
  renderHook((p: Props) => useReadingPlace({ ...p, spread: false, version: MushafVersion.V1 }), {
    initialProps: {
      page: KAHF_PAGE,
      storedPage: KAHF_PAGE,
      turnedTo: null,
      index,
      lastReadPage: KAHF_PAGE,
      ...props,
    },
  });

beforeEach(() => {
  jest.useFakeTimers();
  store.setState({ lastRead: null, note1405Seen: false });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the place a 2.x reader left", () => {
  it("is mapped once the page index is read, and only once", async () => {
    const hook = await mount({ index: null, lastReadPage: 121 });
    expect(store.getState().lastRead).toBeNull();

    await hook.rerender({ page: 121, storedPage: 121, turnedTo: null, index, lastReadPage: 121 });
    expect(store.getState().lastRead).toEqual({ surah: 5, ayah: 77 });

    store.setState({ lastRead: KAHF });
    await hook.rerender({ page: 121, storedPage: 121, turnedTo: null, index, lastReadPage: 2 });
    expect(store.getState().lastRead).toEqual(KAHF);
  });
});

describe("saving the place", () => {
  it("waits for the reader to stay on a page", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount();
    await hook.rerender({
      page: 300,
      storedPage: 300,
      turnedTo: 300,
      index,
      lastReadPage: KAHF_PAGE,
    });
    await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS - 1));
    expect(store.getState().lastRead).toEqual(KAHF);

    await act(() => jest.advanceTimersByTime(1));
    expect(store.getState().lastRead).toEqual(index.firstAyahOn(300));
  });

  it("does not save a page turned past before the wait ends", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount();
    await hook.rerender({
      page: 300,
      storedPage: 300,
      turnedTo: 300,
      index,
      lastReadPage: KAHF_PAGE,
    });
    await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS - 1));
    await hook.rerender({
      page: 301,
      storedPage: 301,
      turnedTo: 301,
      index,
      lastReadPage: KAHF_PAGE,
    });
    await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS - 1));
    expect(store.getState().lastRead).toEqual(KAHF);
  });

  it("keeps the saved ayah while the reader stays on its page", async () => {
    const later = { surah: 18, ayah: 5 };
    store.setState({ lastRead: later });
    await mount({ page: index.pageOf(18, 5)! });
    await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS));
    expect(store.getState().lastRead).toEqual(later);
  });
});

describe("the way back to the saved place", () => {
  it("is offered for a while when the reader opens elsewhere", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount({ page: 50, storedPage: 50, turnedTo: null });
    expect(hook.result.current.offer).toEqual({ ...KAHF, page: KAHF_PAGE });

    await act(() => jest.advanceTimersByTime(BACK_PILL_MS - 1));
    expect(hook.result.current.offer).toEqual({ ...KAHF, page: KAHF_PAGE });
    await act(() => jest.advanceTimersByTime(1));
    expect(hook.result.current.offer).toBeNull();
  });

  it("is the saved place for as long as it is offered, on one clock", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount({ page: 50, storedPage: 50, turnedTo: null });
    const first = index.firstAyahOn(50);

    // The stay on the new page waits for the offer, so the two never differ.
    for (let at = 0; at < BACK_PILL_MS; at += PLACE_DWELL_MS / 2) {
      expect(store.getState().lastRead).toEqual(KAHF);
      expect(hook.result.current.offer).toEqual({ ...KAHF, page: KAHF_PAGE });
      await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS / 2));
    }
    expect(hook.result.current.offer).toBeNull();
    await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS));
    expect(store.getState().lastRead).toEqual(first);
  });

  it("stays offered to a screen reader, and the stay saves after the pill's time", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount({ page: 50, storedPage: 50, turnedTo: null, screenReader: true });

    await act(() => jest.advanceTimersByTime(BACK_PILL_MS + PLACE_DWELL_MS - 1));
    expect(store.getState().lastRead).toEqual(KAHF);
    await act(() => jest.advanceTimersByTime(1));
    expect(store.getState().lastRead).toEqual(index.firstAyahOn(50));

    // The offer still names the place it was made for, with no timer of its own.
    await act(() => jest.advanceTimersByTime(BACK_PILL_MS * 2));
    expect(hook.result.current.offer).toEqual({ ...KAHF, page: KAHF_PAGE });
  });

  it("lets the stay save after the usual wait once a screen reader dismisses it", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount({ page: 50, storedPage: 50, turnedTo: null, screenReader: true });

    await act(() => hook.result.current.dismiss());
    await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS));
    expect(store.getState().lastRead).toEqual(index.firstAyahOn(50));
  });

  it("is not offered when the reader opens at the saved place", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount();
    expect(hook.result.current.offer).toBeNull();
  });

  it("is offered again after a jump, not after a turn", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount();
    // A turn is held before the stored page catches up with it.
    const next = KAHF_PAGE + 1;
    await hook.rerender({
      page: next,
      storedPage: KAHF_PAGE,
      turnedTo: next,
      index,
      lastReadPage: 1,
    });
    await hook.rerender({ page: next, storedPage: next, turnedTo: next, index, lastReadPage: 1 });
    expect(hook.result.current.offer).toBeNull();

    await hook.rerender({
      page: 400,
      storedPage: 400,
      turnedTo: null,
      index,
      lastReadPage: KAHF_PAGE,
    });
    expect(hook.result.current.offer).toEqual({ ...KAHF, page: KAHF_PAGE });
  });

  it("goes when the reader dismisses it", async () => {
    store.setState({ lastRead: KAHF });
    const hook = await mount({ page: 50, storedPage: 50, turnedTo: null });
    await act(() => hook.result.current.dismiss());
    expect(hook.result.current.offer).toBeNull();
  });
});

describe("the 1405 note", () => {
  it("opens once for a V1 reader and stays closed on the next open", async () => {
    const first = await renderHook(() => use1405Note(true, true));
    expect(first.result.current.open).toBe(true);
    expect(store.getState().note1405Seen).toBe(true);

    await act(() => first.result.current.close());
    expect(first.result.current.open).toBe(false);

    const next = await renderHook(() => use1405Note(true, true));
    expect(next.result.current.open).toBe(false);
  });

  it("waits for the engine pages before it opens", async () => {
    const hook = await renderHook((active: boolean) => use1405Note(active, true), {
      initialProps: false,
    });
    expect(hook.result.current.open).toBe(false);
    expect(store.getState().note1405Seen).toBe(false);

    await hook.rerender(true);
    expect(hook.result.current.open).toBe(true);
  });

  // V4, and a V1 with no pages on the phone: quran.db's pages, never 1405's.
  it("never opens for a reader who has not read V1's pages", async () => {
    const hook = await renderHook(() => use1405Note(true, false));
    expect(hook.result.current.open).toBe(false);
    expect(store.getState().note1405Seen).toBe(false);
  });
});
