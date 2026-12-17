import { create } from "zustand";

type ToastFloorState = {
  /** How far a screen's foot controls rise from the screen's bottom; 0 none. */
  floor: number;
  owner: symbol | undefined;
  setFloor: (floor: number, owner?: symbol) => void;
};

// For the toast, drawn over every screen, which cannot see a screen's controls.
export const useToastFloorStore = create<ToastFloorState>()((set) => ({
  floor: 0,
  owner: undefined,
  setFloor: (floor, owner) =>
    set((state) => {
      if (floor === 0 && state.owner !== owner) return state;
      const nextOwner = floor === 0 ? undefined : owner;
      return state.floor === floor && state.owner === nextOwner
        ? state
        : { floor, owner: nextOwner };
    }),
}));
