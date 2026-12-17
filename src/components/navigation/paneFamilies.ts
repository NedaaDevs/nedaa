import type { ComponentType } from "react";

import {
  UmrahHistoryFirst,
  UmrahHistoryList,
  useHasUmrahHistory,
} from "@/components/umrah/UmrahHistoryList";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";

/** A list and the pages it opens, which show beside it where two panes fit. */
export type PaneFamily = {
  list: BackDestination;
  pages: readonly BackDestination[];
  /** The list's whole screen, drawn beside one of its pages. */
  List: ComponentType;
  /** What fills the page pane while the list has the route. */
  First: ComponentType;
  /** Whether the list holds a page to open; without one it takes the window. */
  useHasEntries: () => boolean;
};

/** Every list whose pages share the window with it. */
export const PANE_FAMILIES: readonly PaneFamily[] = [
  {
    list: BACK_DESTINATION.UMRAH_HISTORY,
    pages: [BACK_DESTINATION.UMRAH_RECORD],
    List: UmrahHistoryList,
    First: UmrahHistoryFirst,
    useHasEntries: useHasUmrahHistory,
  },
];

/** The family a root stack route is the list or a page of. */
export const paneFamilyOf = (route: string): PaneFamily | undefined =>
  PANE_FAMILIES.find(
    ({ list, pages }) => list.route === route || pages.some((page) => page.route === route)
  );
