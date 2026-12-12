import { UMRAH_COUNTED_RITE } from "@/enums/umrah";
import { getPreset } from "@/screenshot-mode/presets";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { lapStepOf } from "@/utils/umrahLaps";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// The resume card names the lap under way, so the shot stands mid-Tawaf.
it("seeds Tawaf with three laps counted and the fourth under way", () => {
  const seed = getPreset("umrah", "tawaf-lap-4-of-7");
  if (seed === null) throw new Error("the Tawaf preset is missing");

  useUmrahGuideStore.getState().seedScreenshotProgress(seed);
  const progress = useUmrahGuideStore.getState().activeProgress;

  expect(progress && lapStepOf(progress)).toEqual({ rite: UMRAH_COUNTED_RITE.TAWAF, lap: 4 });
});

it("keeps the Sa'i preset at its first lap", () => {
  const seed = getPreset("umrah", "sai-2-of-4");
  if (seed === null) throw new Error("the Sa'i preset is missing");

  useUmrahGuideStore.getState().seedScreenshotProgress(seed);
  const progress = useUmrahGuideStore.getState().activeProgress;

  expect(progress && lapStepOf(progress)).toEqual({ rite: UMRAH_COUNTED_RITE.SAI, lap: 1 });
});
