import Storage from "expo-sqlite/kv-store";

import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useAthkarStore } from "@/stores/athkar";
import { useLocationStore } from "@/stores/location";
import { useQadaStore } from "@/stores/qada";
import { useUmrahGuideStore } from "@/stores/umrahGuide";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    getItemSync: jest.fn(() => null),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));

// A dev install that leaves screenshot mode must not wake on a shot's state.
type SeededStore = {
  setState: (partial: Record<string, never>) => void;
  persist: { getOptions: () => { name?: string }; rehydrate: () => Promise<void> | void };
};

const SEEDED: Record<string, SeededStore> = {
  alarm: useAlarmStore,
  alarmSettings: useAlarmSettingsStore,
  athkar: useAthkarStore,
  location: useLocationStore,
  qada: useQadaStore,
  umrahGuide: useUmrahGuideStore,
};

it.each(Object.entries(SEEDED))("keeps the %s store off the disk in a shot", async (_, store) => {
  const { name } = store.persist.getOptions();
  store.setState({});
  await store.persist.rehydrate();

  const keys = [
    ...jest.mocked(Storage.setItem).mock.calls,
    ...jest.mocked(Storage.getItem).mock.calls,
  ];
  expect(keys.map(([key]) => key)).not.toContain(name);
});
