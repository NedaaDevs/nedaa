import { createContext } from "react";

export type SideTabsRoom = { paddingStart: number; paddingEnd: number };

/** Side room a sky's content stands clear of and a bar's ground runs across. */
export const SideTabsRoomContext = createContext<SideTabsRoom | null>(null);
