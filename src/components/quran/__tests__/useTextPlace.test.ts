import { act, renderHook } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";

import { useTextPlace } from "@/components/quran/useTextPlace";

const PAGE = 6;
const VIEW_TOP = 50;
const OFFSET = 200;
const scrollTo = jest.fn();
const AWAY = 341;
const layoutOf = (page: number) => (page === AWAY ? { offset: 7000, length: 900 } : undefined);
const boxed = (box: { top: number; bottom: number; height: number }) =>
  ({ getBoundingClientRect: () => box }) as unknown as ViewInstance;

const setup = async (pageTop: number) => {
  const view = { current: boxed({ top: VIEW_TOP, bottom: 850, height: 800 }) };
  const content = { current: boxed({ top: VIEW_TOP - OFFSET, bottom: 9000, height: 9000 }) };
  const { result } = await renderHook(() => useTextPlace({ view, content, scrollTo, layoutOf }));
  await act(async () =>
    result.current.pageRef(PAGE)(boxed({ top: pageTop, bottom: pageTop + 900, height: 900 }))
  );
  return result;
};

beforeEach(() => {
  jest.useFakeTimers();
  scrollTo.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("useTextPlace", () => {
  it("brings a held page to the view's top as pages lay out", async () => {
    const place = await setup(VIEW_TOP + 300);
    await act(async () => {
      place.current.holdPage(PAGE);
      place.current.onPageLayout();
    });
    expect(scrollTo).toHaveBeenLastCalledWith(OFFSET + 300);
  });

  it("goes by the list's layout for a held page that is not drawn", async () => {
    const place = await setup(VIEW_TOP);
    await act(async () => {
      place.current.holdPage(AWAY);
      place.current.onPageLayout();
    });
    expect(scrollTo).toHaveBeenLastCalledWith(7000);
  });

  it("leaves the page alone once the reader lets go of it", async () => {
    const place = await setup(VIEW_TOP + 300);
    await act(async () => {
      place.current.holdPage(PAGE);
      place.current.release();
      place.current.onPageLayout();
    });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("does not scroll to a page already at the view's top", async () => {
    const place = await setup(VIEW_TOP);
    await act(async () => {
      place.current.holdPage(PAGE);
      place.current.onPageLayout();
    });
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
