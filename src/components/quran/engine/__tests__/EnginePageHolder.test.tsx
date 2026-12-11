import { render, screen, waitFor } from "@testing-library/react-native";

import EnginePageHolder from "@/components/quran/engine/EnginePageHolder";
import { MushafVersion, QuranTheme } from "@/enums/quran";

const mockClearance = jest.fn();
jest.mock("@/components/quran/PageNumber", () => ({
  __esModule: true,
  default: ({ clearance }: { clearance: number | null }) => {
    mockClearance(clearance);
    return null;
  },
}));

// One text line whose lowest ink sits where the current view geometry puts it.
const pageApi = () => {
  let inkY = 700;
  const api = {
    divisions: jest.fn(async () => []),
    lines: jest.fn(async () => [{ isHeader: false, nWords: 1, firstWord: 0 }]),
    wordBoundsView: jest.fn(async () => ({ x0: 0, y0: 0, x1: 1, y1: inkY })),
  };
  return { api: { current: api as never }, moveInk: (y: number) => (inkY = y) };
};

const holder = (api: { current: never }, viewHeight: number, zoom: number) => (
  <EnginePageHolder
    viewRef={api}
    page={5}
    loadedPage={5}
    loads={1}
    viewHeight={viewHeight}
    zoom={zoom}
    version={MushafVersion.V4}
    quranTheme={QuranTheme.NEDAA_LIGHT}
    side="single"
  />
);

describe("EnginePageHolder", () => {
  beforeEach(() => mockClearance.mockClear());

  it("measures the space under the last line again after a resize", async () => {
    const { api, moveInk } = pageApi();
    await render(holder(api, 800, 1));
    await waitFor(() => expect(mockClearance).toHaveBeenLastCalledWith(100));

    moveInk(550);
    await screen.rerender(holder(api, 600, 1));
    await waitFor(() => expect(mockClearance).toHaveBeenLastCalledWith(50));
  });

  it("measures it again after a zoom", async () => {
    const { api, moveInk } = pageApi();
    await render(holder(api, 800, 1));
    await waitFor(() => expect(mockClearance).toHaveBeenLastCalledWith(100));

    moveInk(760);
    await screen.rerender(holder(api, 800, 2));
    await waitFor(() => expect(mockClearance).toHaveBeenLastCalledWith(40));
  });
});
