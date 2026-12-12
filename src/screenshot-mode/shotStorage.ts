import Storage from "expo-sqlite/kv-store";
import type { StateStorage } from "zustand/middleware";

import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";

const saved = new Map<string, string>();

// Held in memory only, so a shot's seeded state never reaches the next launch.
const memory: StateStorage = {
  getItem: (key) => saved.get(key) ?? null,
  setItem: (key, value) => void saved.set(key, value),
  removeItem: (key) => void saved.delete(key),
};

/** Where a store seeded by screenshot mode saves: the disk, or memory in a shot. */
export const seededStoreStorage = (): StateStorage => (IS_SCREENSHOT_MODE ? memory : Storage);
