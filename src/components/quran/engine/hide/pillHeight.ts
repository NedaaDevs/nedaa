import { createContext } from "react";

/** The Hide ayahs pill's drawn height, and its touch box: the box's height
 *  and how far it starts above the drawn pill. Null in the tray. */
export type HidePillBox = { drawn: number; above: number; height: number };

export const HidePillBoxContext = createContext<HidePillBox | null>(null);
