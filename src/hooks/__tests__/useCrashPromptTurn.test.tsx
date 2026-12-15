import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react-native";

import { ALARM_SCREEN_PATH } from "@/constants/Alarm";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { AlertLaunchContext } from "@/contexts/AlertLaunchContext";
import { useCrashPromptTurn } from "@/hooks/useCrashPromptTurn";
import { useAppStore } from "@/stores/app";
import { useAthkarStore } from "@/stores/athkar";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { onForeground } from "@/utils/appForeground";

let mockPathname = "/";
jest.mock("expo-router", () => ({ usePathname: () => mockPathname }));
jest.mock("@/utils/appForeground", () => ({ onForeground: jest.fn() }));
// The hook reads only the players' states; the real stores open the database.
jest.mock("@/stores/athkar", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { useAthkarStore: create(() => ({ playerState: "idle" })) };
});
jest.mock("@/stores/quranAudio", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { useQuranAudioStore: create(() => ({ playerState: "idle" })) };
});
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));

let foreground: (() => void) | null = null;

/** The hook under an alert launch or not. */
const renderTurn = async (alertLaunch = false) =>
  renderHook(() => useCrashPromptTurn(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AlertLaunchContext value={alertLaunch}>{children}</AlertLaunchContext>
    ),
  });

describe("useCrashPromptTurn", () => {
  beforeEach(() => {
    mockPathname = "/";
    foreground = null;
    jest.mocked(onForeground).mockImplementation((listener) => {
      foreground = listener;
      return { remove: jest.fn() };
    });
    useAppStore.setState({
      hasHydrated: true,
      isFirstRun: false,
      upgradePath: UPGRADE_PATH_STATE.DONE,
      upgradeShownThisLaunch: false,
    });
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE });
    useAthkarStore.setState({ playerState: PLAYER_STATE.IDLE });
  });

  it("opens on a calm launch", async () => {
    expect((await renderTurn()).result.current).toBe(true);
  });

  it("waits for the stored state to load", async () => {
    useAppStore.setState({ hasHydrated: false });
    const { result } = await renderTurn();
    expect(result.current).toBe(false);

    await act(async () => useAppStore.setState({ hasHydrated: true }));

    expect(result.current).toBe(true);
  });

  describe("passes over the launch", () => {
    it("on the first run", async () => {
      useAppStore.setState({ isFirstRun: true });
      expect((await renderTurn()).result.current).toBe(false);
    });

    it("while the upgrade path is open", async () => {
      useAppStore.setState({ upgradePath: UPGRADE_PATH_STATE.PENDING });
      expect((await renderTurn()).result.current).toBe(false);
    });

    it("while the upgrade path is resumed", async () => {
      useAppStore.setState({ upgradePath: UPGRADE_PATH_STATE.RESUMED });
      expect((await renderTurn()).result.current).toBe(false);
    });

    it("the upgrade path showed in", async () => {
      useAppStore.setState({ upgradeShownThisLaunch: true });
      expect((await renderTurn()).result.current).toBe(false);
    });

    it("an alert started", async () => {
      expect((await renderTurn(true)).result.current).toBe(false);
    });

    it("that opened on an alarm screen", async () => {
      mockPathname = ALARM_SCREEN_PATH.RING;
      expect((await renderTurn()).result.current).toBe(false);
    });
  });

  // Later lasts until the Today card ends it; the path is closed meanwhile.
  it("opens while the upgrade path waits for later", async () => {
    useAppStore.setState({ upgradePath: UPGRADE_PATH_STATE.LATER });
    expect((await renderTurn()).result.current).toBe(true);
  });

  describe("passes over a moment with", () => {
    it("Quran audio playing", async () => {
      useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING });
      expect((await renderTurn()).result.current).toBe(false);
    });

    it("Athkar audio playing", async () => {
      useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING });
      expect((await renderTurn()).result.current).toBe(false);
    });

    it("Athkar Focus open", async () => {
      mockPathname = `/${BACK_DESTINATION.ATHKAR_FOCUS.route}`;
      expect((await renderTurn()).result.current).toBe(false);
    });
  });

  // A prompt that rose as the audio stopped would cover the screen in use.
  it("stays closed when the audio stops, until the app comes back to the front", async () => {
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING });
    const { result } = await renderTurn();

    await act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PAUSED }));
    expect(result.current).toBe(false);

    await act(async () => foreground?.());
    expect(result.current).toBe(true);
  });

  it("stays closed on a return to the front while the audio still plays", async () => {
    useAthkarStore.setState({ playerState: PLAYER_STATE.PLAYING });
    const { result } = await renderTurn();

    await act(async () => foreground?.());

    expect(result.current).toBe(false);
  });

  it("keeps an alert launch closed after a return to the front", async () => {
    const { result } = await renderTurn(true);

    await act(async () => foreground?.());

    expect(result.current).toBe(false);
  });
});
