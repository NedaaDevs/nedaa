import { createContext } from "react";

export type SideTabsRoom = { paddingStart: number; paddingEnd: number };

/** The sides a sky screen's content keeps clear: the insets and any side tabs. Null once padded. */
export const SideTabsRoomContext = createContext<SideTabsRoom | null>(null);
