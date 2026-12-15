import { createContext } from "react";

const NEVER = (_at?: number) => false;

/** Whether a touch that went down stamped `at` was aimed at bars a tap had
 *  just shown, so it is not the page's. */
export const BarsArrivingContext = createContext<(at?: number) => boolean>(NEVER);
