import { createElement, type ComponentType, type ReactElement } from "react";

import { AlarmsFirst, useHasAlarmList } from "@/components/navigation/pane-families/alarms";
import {
  UmrahPrepareFirst,
  useHasUmrahPrepareTopics,
} from "@/components/navigation/pane-families/umrahPrepare";
import { SettingsList, type SettingsListProps } from "@/components/settings/SettingsList";
import { SETTINGS_PAGES } from "@/components/settings/settingsRows";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import {
  UmrahHistoryFirst,
  UmrahHistoryList,
  useHasUmrahHistory,
} from "@/components/umrah/UmrahHistoryList";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";

type ListPairProps = { list: ReactElement };

/** A list and the pages it opens, which show beside it where two panes fit. */
export type PaneFamily = {
  list: BackDestination;
  pages: readonly BackDestination[];
} & (
  | {
      listInTabs?: false;
      /** The default list when the page does not supply one. */
      List?: ComponentType;
      /** The list while it has the route, its first prompt beside it while it holds a page. */
      ListPair: ComponentType<ListPairProps>;
      /** A page that opens the stack gets the list put under it, so back lands on the list. */
      listUnderLonePage: boolean;
    }
  /** The list has a tab host in the root stack. */
  | { listInTabs: true; List: ComponentType<SettingsListProps> }
);

// Each pair calls a statically known hook.
const UmrahHistoryPair = ({ list }: ListPairProps) => {
  const has = useHasUmrahHistory();
  return createElement(PanePair, {
    start: list,
    end: has ? createElement(UmrahHistoryFirst) : null,
    narrow: NARROW.START,
  });
};

const UmrahPreparePair = ({ list }: ListPairProps) => {
  const has = useHasUmrahPrepareTopics();
  return createElement(PanePair, {
    start: list,
    end: has ? createElement(UmrahPrepareFirst) : null,
    narrow: NARROW.START,
  });
};

const AlarmsPair = ({ list }: ListPairProps) => {
  const has = useHasAlarmList();
  return createElement(PanePair, {
    start: list,
    end: has ? createElement(AlarmsFirst) : null,
    narrow: NARROW.START,
  });
};

/** Root-stack lists whose pages share the window with them. */
export const PANE_FAMILIES: readonly PaneFamily[] = [
  {
    list: BACK_DESTINATION.UMRAH_HISTORY,
    pages: [BACK_DESTINATION.UMRAH_RECORD],
    List: UmrahHistoryList,
    ListPair: UmrahHistoryPair,
    listUnderLonePage: true,
  },
  {
    list: BACK_DESTINATION.UMRAH_PREPARE,
    pages: [
      BACK_DESTINATION.UMRAH_MIQAT,
      BACK_DESTINATION.UMRAH_IHRAM,
      BACK_DESTINATION.UMRAH_PROHIBITIONS,
      BACK_DESTINATION.UMRAH_CHECKLIST,
    ],
    ListPair: UmrahPreparePair,
    listUnderLonePage: true,
  },
  {
    list: BACK_DESTINATION.SETTINGS_ALARM,
    pages: [BACK_DESTINATION.SETTINGS_ALARM_EDITOR],
    ListPair: AlarmsPair,
    listUnderLonePage: false,
  },
];

const STACK_FAMILY_ROUTES = new Set(
  PANE_FAMILIES.flatMap(({ list, pages }) => [list, ...pages].map(({ route }) => route))
);

const TAB_PANE_FAMILIES: readonly PaneFamily[] = [
  {
    list: BACK_DESTINATION.SETTINGS,
    listInTabs: true,
    List: SettingsList,
    pages: SETTINGS_PAGES.filter(({ route }) => !STACK_FAMILY_ROUTES.has(route)),
  },
];

/** The family a route is the list or a page of. */
export const paneFamilyOf = (route: string): PaneFamily | undefined =>
  [...PANE_FAMILIES, ...TAB_PANE_FAMILIES].find(
    ({ list, pages }) => list.route === route || pages.some((page) => page.route === route)
  );
