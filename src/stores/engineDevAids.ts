import { create } from "zustand";

// Developer builds: aids drawn over the engine page, never saved.
type EngineDevAids = {
  // A line at each ayah mark's centre height, to check overlays line up.
  markLines: boolean;
  setMarkLines: (on: boolean) => void;
};

export const useEngineDevAids = create<EngineDevAids>()((set) => ({
  markLines: false,
  setMarkLines: (on) => set({ markLines: on }),
}));
