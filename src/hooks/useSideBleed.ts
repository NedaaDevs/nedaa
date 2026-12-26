import { use } from "react";

import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";

/** Takes a bar's ground to the window's sides; its content stays clear. */
export const useSideBleed = () => {
  const room = use(SideTabsRoomContext);
  if (!room) return undefined;
  const { paddingStart, paddingEnd } = room;
  return { marginStart: -paddingStart, marginEnd: -paddingEnd, paddingStart, paddingEnd };
};
