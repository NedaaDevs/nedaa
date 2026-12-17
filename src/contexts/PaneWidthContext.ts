import { createContext } from "react";

/** The width of the pane a view draws in; null outside any pane. */
export const PaneWidthContext = createContext<number | null>(null);

/** Whether a pane has another beside it; its header then keeps its top row. */
export const PanePairedContext = createContext(false);
