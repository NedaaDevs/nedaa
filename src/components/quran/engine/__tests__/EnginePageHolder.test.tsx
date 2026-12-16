import { render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import EnginePageHolder from "@/components/quran/engine/EnginePageHolder";
import { PlatformType } from "@/enums/app";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { PageSide } from "@/enums/quranReader";

const mockClearance = jest.fn();
const mockHangRoom = jest.fn();
const mockPlace = jest.fn();
jest.mock("@/components/quran/PageNumber", () => ({
  __esModule: true,
  default: (props: {
    clearance: number | null;
    outer?: string;
    holds?: boolean;
    hangRoom?: number;
  }) => {
    mockClearance(props.clearance);
    mockHangRoom(props.hangRoom);
    mockPlace({ outer: props.outer, holds: props.holds });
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

const holder = (
  api: { current: never },
  viewHeight: number,
  zoom: number,
  onLowestInk?: (ink: number | null) => void
) => (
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
    onLowestInk={onLowestInk}
  />
);

describe("EnginePageHolder", () => {
  beforeEach(() => {
    mockClearance.mockClear();
    mockPlace.mockClear();
  });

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

  it("tells the page each lowest ink it reads", async () => {
    const { api, moveInk } = pageApi();
    const onLowestInk = jest.fn();
    await render(holder(api, 800, 1, onLowestInk));
    await waitFor(() => expect(onLowestInk).toHaveBeenLastCalledWith(700));

    moveInk(550);
    await screen.rerender(holder(api, 600, 1, onLowestInk));
    await waitFor(() => expect(onLowestInk).toHaveBeenLastCalledWith(550));
  });

  // Android's bottom inset is its navigation bar; iOS's is the home indicator.
  it.each([
    [PlatformType.ANDROID, 0],
    [PlatformType.IOS, undefined],
  ] as const)("on %s lets the plaque hang %s into the foot's room", async (os, hang) => {
    jest.replaceProperty(Platform, "OS", os);
    const { api } = pageApi();
    await render(holder(api, 800, 1));
    expect(mockHangRoom).toHaveBeenLastCalledWith(hang);
  });

  // The hizb fact comes after the page loads; the number waits for it.
  it("holds the number until the page's hizb fact is known, then gives its side", async () => {
    const { api } = pageApi();
    await render(holder(api, 800, 1));
    expect(mockPlace.mock.calls[0][0]).toEqual({ outer: PageSide.RIGHT, holds: true });
    await waitFor(() =>
      expect(mockPlace).toHaveBeenLastCalledWith({ outer: PageSide.RIGHT, holds: false })
    );
  });
});
