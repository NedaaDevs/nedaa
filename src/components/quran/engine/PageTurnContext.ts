import { createContext } from "react";
import type { SharedValue } from "react-native-reanimated";

/** The pager's place, which a page's drag moves on the UI thread. */
export type PageTurn = {
  /** The place in units: 10 rests on unit 10, 10.5 stands between 10 and 11. */
  position: SharedValue<number>;
  /** The unit the place rests on, or is on its way to. */
  target: SharedValue<number>;
  /** Where a drag took hold of the place, less its sideways move by then. */
  origin: SharedValue<number>;
  /** How far one turn slides, in points. */
  step: number;
  total: number;
  /** Rests the place on a unit, at the finger's speed in units a second. */
  settle: (unit: number, velocity: number) => void;
  /** Mounts the neighbours of the unit a drag starts from. */
  onGrab: (unit: number) => void;
  /** Opens the unit a drag let go toward; `from` is the far sheet still in sight. */
  onTurn: (unit: number, from: number) => void;
};

/** Null outside a pager: a drag then only reports its turn. */
export const PageTurnContext = createContext<PageTurn | null>(null);

/** A sheet's unit, and the place its pager slides. Null outside a pager. */
export type Sheet = { unit: number; position: SharedValue<number> };

export const SheetContext = createContext<Sheet | null>(null);
