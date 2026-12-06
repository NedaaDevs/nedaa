import { Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

import { AUDIO_OUTPUT_KIND, AUDIO_OWNER, type AudioOutputKind } from "@/constants/AudioEngine";
import { PlatformType } from "@/enums/app";
import { useAudioOutput } from "@/hooks/useAudioOutput";
import i18n from "@/localization/i18n";
import { audioEngine } from "@/services/audio/audioEngine";
import { audioEngineFake } from "@/test-helpers/audioEngineFake";

jest.mock("@/services/audio/audioEngine", () =>
  jest.requireActual("@/test-helpers/audioEngineFake")
);

const t = i18n.t.bind(i18n);

const output = (kind: AudioOutputKind, name: string) => ({ id: name, name, kind });

beforeEach(() => {
  audioEngineFake.reset();
  Platform.OS = PlatformType.IOS;
});
afterEach(() => {
  Platform.OS = PlatformType.IOS;
});

describe("useAudioOutput", () => {
  it("calls the phone's own speaker This device", async () => {
    audioEngineFake.route([output(AUDIO_OUTPUT_KIND.DEVICE, "iPhone Speaker")]);
    const { result } = await renderHook(() => useAudioOutput());

    expect(result.current.name).toBe(t("audioPlayer.output.thisDevice"));
    expect(result.current.elsewhere).toBe(false);
  });

  it("calls the phone This device while the system names no output", async () => {
    const { result } = await renderHook(() => useAudioOutput());

    expect(result.current.name).toBe(t("audioPlayer.output.thisDevice"));
  });

  it("gives any other output the system's name", async () => {
    audioEngineFake.route([output(AUDIO_OUTPUT_KIND.BLUETOOTH, "Kitchen Speaker")]);
    const { result } = await renderHook(() => useAudioOutput());

    expect(result.current.name).toBe("Kitchen Speaker");
    expect(result.current.elsewhere).toBe(false);
  });

  it.each([AUDIO_OUTPUT_KIND.AIRPLAY, AUDIO_OUTPUT_KIND.SCREEN])(
    "says the sound plays elsewhere on %s",
    async (kind) => {
      audioEngineFake.route([output(kind, "Living Room")]);
      const { result } = await renderHook(() => useAudioOutput());

      expect(result.current.elsewhere).toBe(true);
    }
  );

  it("names the other screen when the phone mirrors to it", async () => {
    audioEngineFake.route([
      output(AUDIO_OUTPUT_KIND.DEVICE, "iPhone Speaker"),
      output(AUDIO_OUTPUT_KIND.AIRPLAY, "Living Room"),
    ]);
    const { result } = await renderHook(() => useAudioOutput());

    expect(result.current).toMatchObject({ name: "Living Room", elsewhere: true });
  });

  it("finds an output the system did not report once the app takes the player", async () => {
    const { result } = await renderHook(() => useAudioOutput());
    audioEngineFake.reroute([output(AUDIO_OUTPUT_KIND.BLUETOOTH, "Kitchen Speaker")]);

    await act(() => audioEngine.channel(AUDIO_OWNER.QURAN, {}).acquire());

    expect(result.current.name).toBe("Kitchen Speaker");
  });

  it("follows the sound to a new output", async () => {
    const { result } = await renderHook(() => useAudioOutput());

    await act(async () => {
      audioEngineFake.route([output(AUDIO_OUTPUT_KIND.HEADPHONES, "Headphones")]);
    });

    expect(result.current.name).toBe("Headphones");
  });

  it("opens the system's picker on iOS", async () => {
    const { result } = await renderHook(() => useAudioOutput());

    result.current.onPick?.();
    expect(audioEngineFake.picks()).toBe(1);
  });

  it("has no picker to open on Android", async () => {
    Platform.OS = PlatformType.ANDROID;
    const { result } = await renderHook(() => useAudioOutput());

    expect(result.current.onPick).toBeUndefined();
  });
});
