import type { ComponentType } from "react";

import { AlarmsFirst, useHasAlarmList } from "@/components/navigation/pane-families/alarms";
import {
  UmrahPrepareFirst,
  useHasUmrahPrepareTopics,
} from "@/components/navigation/pane-families/umrahPrepare";
import { SettingsList, type SettingsListProps } from "@/components/settings/SettingsList";
import { SETTINGS_PAGES } from "@/components/settings/settingsRows";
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
} & (
  | {
      listInTabs?: false;
      /** The default list when the page does not supply one. */
      List?: ComponentType;
      /** What fills the page pane while the list has the route. */
      First: ComponentType;
      /** Whether the list holds a page to open. */
      useHasEntries: () => boolean;
    }
  /** The list has a tab host in the root stack. */
  | { listInTabs: true; List: ComponentType<SettingsListProps> }
);

/** Root-stack lists whose pages share the window with them. */
export const PANE_FAMILIES: readonly PaneFamily[] = [
  {
    list: BACK_DESTINATION.UMRAH_HISTORY,
    pages: [BACK_DESTINATION.UMRAH_RECORD],
    List: UmrahHistoryList,
    First: UmrahHistoryFirst,
    useHasEntries: useHasUmrahHistory,
  },
  {
    list: BACK_DESTINATION.UMRAH_PREPARE,
    pages: [
      BACK_DESTINATION.UMRAH_MIQAT,
      BACK_DESTINATION.UMRAH_IHRAM,
      BACK_DESTINATION.UMRAH_PROHIBITIONS,
      BACK_DESTINATION.UMRAH_CHECKLIST,
    ],
    First: UmrahPrepareFirst,
    useHasEntries: useHasUmrahPrepareTopics,
  },
  {
    list: BACK_DESTINATION.SETTINGS_ALARM,
    pages: [BACK_DESTINATION.SETTINGS_ALARM_EDITOR],
    First: AlarmsFirst,
    useHasEntries: useHasAlarmList,
  },
];

const TAB_PANE_FAMILIES: readonly PaneFamily[] = [
  {
    list: BACK_DESTINATION.SETTINGS,
    listInTabs: true,
    List: SettingsList,
    pages: SETTINGS_PAGES,
  },
];

/** The family a route is the list or a page of. */
export const paneFamilyOf = (route: string): PaneFamily | undefined =>
  [...PANE_FAMILIES, ...TAB_PANE_FAMILIES].find(
    ({ list, pages }) => list.route === route || pages.some((page) => page.route === route)
  );
