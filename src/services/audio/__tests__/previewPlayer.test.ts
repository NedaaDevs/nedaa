const mockAssetFromModule = jest.fn();

jest.mock("@/services/audio/audioEngine", () =>
  jest.requireActual("@/test-helpers/audioEngineFake")
);

jest.mock("expo-asset", () => ({
  Asset: { fromModule: (source: number) => mockAssetFromModule(source) },
}));

jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { AUDIO_CAUSE, AUDIO_OWNER, AUDIO_STATE } from "@/constants/AudioEngine";
import { audioEngine } from "@/services/audio/audioEngine";
import * as previewPlayer from "@/services/audio/previewPlayer";
import { audioEngineFake } from "@/test-helpers/audioEngineFake";
/* eslint-enable import/first */

const PREVIEW_URL = "https://example.com/preview.mp3";
const OLDER_PLAY = 1;
const NEWER_PLAY = 2;
const PREVIEW_OWNER = "settings.athan";

// Another service that takes the player from the preview.
const quran = audioEngine.channel(AUDIO_OWNER.QURAN, {});

const flushPromises = async (): Promise<void> => {
  await new Promise<void>((resolve) => setImmediate(resolve));
};

describe("previewPlayer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    audioEngineFake.reset();
  });

  afterEach(async () => {
    await previewPlayer.stopPreview();
  });

  it("extracts a bundled Metro asset and plays its local URI", async () => {
    const downloadedAsset = {
      localUri: "file:///cache/makkah_athan1.mp3",
      uri: "asset:///makkah_athan1.mp3",
    };
    const asset = {
      localUri: null as string | null,
      uri: "asset:///makkah_athan1.mp3",
      downloadAsync: jest.fn().mockResolvedValue(downloadedAsset),
    };
    mockAssetFromModule.mockReturnValue(asset);

    await previewPlayer.playPreview(42);

    expect(mockAssetFromModule).toHaveBeenCalledWith(42);
    expect(asset.downloadAsync).toHaveBeenCalledTimes(1);
    expect(audioEngine.current()).toBe(AUDIO_OWNER.PREVIEW);
    expect(audioEngineFake.queue()?.tracks).toEqual([
      expect.objectContaining({ url: "file:///cache/makkah_athan1.mp3" }),
    ]);
    expect(audioEngineFake.commands).toEqual(["load", "repeat:off", "rate:1", "jump:0", "play"]);
  });

  it("plays a custom sound URI as given", async () => {
    await previewPlayer.playPreview("content://sounds/custom.mp3");

    expect(mockAssetFromModule).not.toHaveBeenCalled();
    expect(audioEngineFake.queue()?.tracks).toEqual([
      expect.objectContaining({ url: "content://sounds/custom.mp3" }),
    ]);
  });

  it("ignores stale end and progress events until the current preview reaches PLAYING", async () => {
    const listener = jest.fn();
    const unsubscribe = previewPlayer.addPreviewListener(listener);
    await previewPlayer.playPreview(PREVIEW_URL);

    audioEngineFake.progress(9, 10);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);

    expect(listener).not.toHaveBeenCalled();
    expect(audioEngineFake.commands).not.toContain("clear");
    expect(audioEngine.current()).toBe(AUDIO_OWNER.PREVIEW);

    audioEngineFake.state(AUDIO_STATE.PLAYING);
    listener.mockClear();
    audioEngineFake.progress(2, 8);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith({
      playing: true,
      didJustFinish: false,
      currentTime: 2,
      duration: 8,
    });
    unsubscribe();
  });

  it("emits natural completion once as an edge and lets the player go", async () => {
    const listener = jest.fn();
    const unsubscribe = previewPlayer.addPreviewListener(listener);
    await previewPlayer.playPreview(PREVIEW_URL);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.progress(7, 7);
    listener.mockClear();

    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await flushPromises();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({
      playing: false,
      didJustFinish: true,
      currentTime: 7,
      duration: 7,
    });
    expect(audioEngineFake.commands).toContain("clear");
    expect(audioEngine.current()).toBeNull();
    unsubscribe();
  });

  it("names the play that finished", async () => {
    const listener = jest.fn();
    const unsubscribe = previewPlayer.addPreviewListener(listener);
    await previewPlayer.playPreview(PREVIEW_URL, OLDER_PLAY);
    audioEngineFake.state(AUDIO_STATE.PLAYING);

    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);

    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ didJustFinish: true, playId: OLDER_PLAY })
    );
    unsubscribe();
  });

  it("keeps a newer preview loaded when an older one ends during its load", async () => {
    await previewPlayer.playPreview(PREVIEW_URL, OLDER_PLAY);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    const grant = audioEngineFake.hold("acquire");
    const newer = previewPlayer.playPreview(PREVIEW_URL, NEWER_PLAY);
    await flushPromises();

    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    grant();
    await newer;
    await flushPromises();

    // The newer load deletes the older queue; nothing clears after it.
    const { commands } = audioEngineFake;
    expect(commands).toContain("load");
    expect(commands.slice(commands.lastIndexOf("load"))).not.toContain("clear");
    expect(audioEngineFake.queue()).not.toBeNull();
    expect(audioEngine.current()).toBe(AUDIO_OWNER.PREVIEW);
  });

  it("stops and lets go only of a player the preview owns", async () => {
    await previewPlayer.playPreview(PREVIEW_URL);

    await previewPlayer.stopPreview();

    expect(audioEngineFake.commands.slice(-2)).toEqual(["pause", "clear"]);
    expect(audioEngine.current()).toBeNull();

    await quran.acquire();
    audioEngineFake.commands.length = 0;
    await previewPlayer.stopPreview();
    expect(audioEngineFake.commands).toEqual([]);
    expect(audioEngine.current()).toBe(AUDIO_OWNER.QURAN);
  });

  it("clears its queue when another owner takes the player", async () => {
    await previewPlayer.playPreview(PREVIEW_URL);

    await quran.acquire();

    expect(audioEngineFake.commands).toContain("clear");
    expect(audioEngine.current()).toBe(AUDIO_OWNER.QURAN);
  });

  it("reports the play finished when another owner takes the player", async () => {
    const listener = jest.fn();
    const unsubscribe = previewPlayer.addPreviewListener(listener);
    await previewPlayer.playPreview(PREVIEW_URL, OLDER_PLAY);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    listener.mockClear();

    await quran.acquire();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ playing: false, didJustFinish: true, playId: OLDER_PLAY })
    );
    unsubscribe();
  });

  // Athkar or Quran audio takes the player through an eviction.
  it("clears the sound preview when another owner takes the player", async () => {
    const { soundPreviewManager } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("@/utils/sound") as typeof import("@/utils/sound");
    await soundPreviewManager.playSource(PREVIEW_OWNER, PREVIEW_URL);
    audioEngineFake.state(AUDIO_STATE.PLAYING);

    await quran.acquire();

    expect(soundPreviewManager.isCurrentlyPlaying()).toBe(false);
  });
});
