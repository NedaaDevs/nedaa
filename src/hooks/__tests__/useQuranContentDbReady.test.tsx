import { useLayoutEffect } from "react";
import { act, renderHook } from "@testing-library/react-native";

import { QuranDbReadyState } from "@/enums/quran";
import { useQuranContentDbReady } from "@/hooks/useQuranContentDbReady";
import { QuranContentDB } from "@/services/quran-content-db";

jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    isContentDbReady: jest.fn(),
    openQuranDb: jest.fn(),
    subscribeToBlockingDownload: jest.fn(),
  },
}));

const mockReady = jest.mocked(QuranContentDB.isContentDbReady);
const mockOpen = jest.mocked(QuranContentDB.openQuranDb);
const mockSubscribe = jest.mocked(QuranContentDB.subscribeToBlockingDownload);

describe("Quran content DB gate", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetAllMocks();
    mockReady.mockReturnValue(false);
    mockSubscribe.mockReturnValue(jest.fn());
  });

  afterEach(() => jest.useRealTimers());

  it("never shows the loading gate when startup has already opened the DB", async () => {
    mockReady.mockReturnValue(true);
    mockOpen.mockImplementation(() => new Promise(() => {}));
    const frames: boolean[] = [];

    await renderHook(() => {
      const { showGate } = useQuranContentDbReady();
      useLayoutEffect(() => {
        frames.push(showGate);
      }, [showGate]);
    });
    await act(() => jest.advanceTimersByTime(300));

    expect(frames).toEqual([false]);
  });

  it("shows a slow open only after 300 ms", async () => {
    mockOpen.mockImplementation(() => new Promise(() => {}));
    const { result } = await renderHook(useQuranContentDbReady);

    await act(() => jest.advanceTimersByTime(299));
    expect(result.current.showGate).toBe(false);

    await act(() => jest.advanceTimersByTime(1));
    expect(result.current.showGate).toBe(true);
  });

  it("shows an open error without waiting for the loading delay", async () => {
    mockOpen.mockRejectedValue(new Error("SQLite open failed"));

    const { result } = await renderHook(useQuranContentDbReady);

    expect(result.current.showGate).toBe(true);
  });
  it("rechecks the blocking install on retry", async () => {
    mockSubscribe.mockImplementationOnce((listener) => {
      listener();
      return jest.fn();
    });
    mockOpen
      .mockRejectedValueOnce(new Error("SQLite open failed"))
      .mockImplementation(() => new Promise(() => {}));
    const { result } = await renderHook(useQuranContentDbReady);

    expect(result.current.requiresDownload).toBe(true);
    await act(() => result.current.retry());

    expect(result.current.requiresDownload).toBe(false);
  });

  it("shows loading immediately when retrying an open error", async () => {
    mockOpen
      .mockRejectedValueOnce(new Error("SQLite open failed"))
      .mockImplementation(() => new Promise(() => {}));
    const { result } = await renderHook(useQuranContentDbReady);

    expect(result.current.state).toBe(QuranDbReadyState.ERROR);
    await act(() => result.current.retry());

    expect(result.current.state).toBe(QuranDbReadyState.LOADING);
    expect(result.current.showGate).toBe(true);
  });
});
