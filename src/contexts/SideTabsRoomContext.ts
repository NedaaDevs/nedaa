import { createContext } from "react";

export type SideTabsRoom = { paddingStart: number } | { paddingEnd: number };

/** The room a tab's screen leaves for side tabs; null outside the tabs. */
export const SideTabsRoomContext = createContext<SideTabsRoom | null>(null);
