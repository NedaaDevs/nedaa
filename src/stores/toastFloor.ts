import { create } from "zustand";

type ToastFloorState = {
  /** How far a screen's foot controls rise from the screen's bottom; 0 none. */
  floor: number;
  setFloor: (floor: number) => void;
};

// For the toast, drawn over every screen, which cannot see a screen's controls.
export const useToastFloorStore = create<ToastFloorState>()((set) => ({
  floor: 0,
  setFloor: (floor) => set((state) => (state.floor === floor ? state : { floor })),
}));
