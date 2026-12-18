import { useEffect, type ComponentType, type ReactElement } from "react";
import { CommonActions, useNavigation, useNavigationState } from "expo-router/react-navigation";

import { paneFamilyOf, type PaneFamily } from "@/components/navigation/paneFamilies";
import type { SettingsListProps } from "@/components/settings/SettingsList";
import { useSettingsListProps } from "@/components/settings/useSettingsListProps";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { RouteTabs, TabsRoom } from "@/components/ui/side-rail";
import {
  ListBesideContext,
  PaneRouteKeyContext,
} from "@/components/ui/screen-header/useBackDestination";
import { ScreenSky } from "@/components/ui/sky-background";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { OpenBesideContext, type OpenPage } from "@/hooks/useOpenDetail";
import { usePaneLayout } from "@/hooks/usePaneLayout";

type Props = {
  /** The root stack's route: its name, key and params. */
  route: { name: string; key: string; params?: object };
  children: ReactElement;
  besideList?: ReactElement;
};

type StackFamilyProps = Props & { family: Extract<PaneFamily, { listInTabs?: false }> };

/** One sky behind the tabs and the pair; RouteTabs keeps them clear of the insets. */
const PaneSky = ({ children }: { children: ReactElement }) => (
  <SideTabsRoomContext value={null}>
    <ScreenSky>
      <RouteTabs>{children}</RouteTabs>
    </ScreenSky>
  </SideTabsRoomContext>
);

/** The list with the route; its first prompt beside it where two panes fit. */
const ListRoute = ({ family: { ListPair }, children }: StackFamilyProps) => (
  <PaneSky>
    <ListPair list={children} />
  </PaneSky>
);

/** A page with the route; its list beside it where two panes fit. */
const PageRoute = ({
  family: { list, List, listUnderLonePage },
  route,
  children,
  besideList,
}: StackFamilyProps) => {
  const two = usePaneLayout().panes === PANES.TWO;
  const navigation = useNavigation();
  const behind = useNavigationState((state) => {
    const at = state.routes.findIndex(({ key }) => key === route.key);
    return at > 0 ? state.routes[at - 1] : undefined;
  });
  const listKey = behind?.name === list.route ? behind.key : undefined;
  const solePage = useNavigationState(
    ({ routes, index }) => routes.length === 1 && routes[index]?.key === route.key
  );

  // A linked page gets a back destination without displacing a caller.
  useEffect(() => {
    if (!two || !listUnderLonePage || !solePage) return;
    const state = navigation.getState();
    if (state?.routes.length !== 1 || state.routes[0]?.key !== route.key) return;
    navigation.dispatch(
      CommonActions.reset({ ...state, routes: [{ name: list.route }, ...state.routes], index: 1 })
    );
  }, [two, listUnderLonePage, solePage, navigation, list.route, route.key]);

  const open: OpenPage = { route: route.name, params: { ...route.params } };
  return (
    <PaneSky>
      <PanePair
        start={
          <PaneRouteKeyContext value={listKey ?? null}>
            <OpenBesideContext value={{ open, listKey, pageKey: route.key }}>
              {besideList ?? (List ? <List /> : null)}
            </OpenBesideContext>
          </PaneRouteKeyContext>
        }
        end={
          <ListBesideContext value={two && listKey ? list.route : null}>
            {children}
          </ListBesideContext>
        }
        narrow={NARROW.END}
      />
    </PaneSky>
  );
};

const PREVIEW_ROUTES = new Set<string>([
  BACK_DESTINATION.SETTINGS_PROVIDER.route,
  BACK_DESTINATION.SETTINGS_THEME.route,
  BACK_DESTINATION.SETTINGS_TEXT_SIZE.route,
]);

const TabPaneList = ({ List }: { List: ComponentType<SettingsListProps> }) => {
  const props = useSettingsListProps();
  return <List {...props} />;
};

/** A tab family's page keeps its own root stack entry across a fold. */
const TabPageRoute = ({
  family: { list, pages, List },
  route,
  children,
}: Props & { family: Extract<PaneFamily, { listInTabs: true }> }) => {
  const two = usePaneLayout().panes === PANES.TWO;
  const [, tabName] = list.route.split("/");
  const listKey = useNavigationState((state) => {
    const at = state.routes.findIndex(({ key }) => key === route.key);
    const below = state.routes.slice(0, Math.max(0, at));
    const host = below.findLastIndex(({ name }) => name === TAB_GROUP);
    const tabs = below[host]?.state;
    const tab = tabs?.routes[tabs.index ?? 0];
    if (tab?.name !== tabName) return undefined;
    // Preserve intervening routes that belong to a different navigation flow.
    if (!below.slice(host + 1).every(({ name }) => pages.some((page) => page.route === name)))
      return undefined;
    return below[host]?.key;
  });
  const open: OpenPage = { route: route.name, params: { ...route.params } };
  return (
    <PaneSky>
      <PanePair
        start={
          two ? (
            <OpenBesideContext value={{ open, listKey, pageKey: route.key }}>
              <TabPaneList List={List} />
            </OpenBesideContext>
          ) : null
        }
        expandEnd={PREVIEW_ROUTES.has(route.name)}
        end={<ListBesideContext value={two ? list.route : null}>{children}</ListBesideContext>}
        narrow={NARROW.END}
      />
    </PaneSky>
  );
};

/** A root stack route; a family's list and page share the window. */
export const PaneRoute = ({ route, children, besideList }: Props) => {
  const family = paneFamilyOf(route.name);
  if (!family) return children;
  // The tabs stay beside a family's list and page; the room is what they leave.
  if (family.listInTabs) {
    return (
      <TabsRoom quran={false} pushed>
        <TabPageRoute family={family} route={route}>
          {children}
        </TabPageRoute>
      </TabsRoom>
    );
  }
  if (family.list.route === route.name) {
    return (
      <TabsRoom quran={false} pushed>
        <ListRoute family={family} route={route}>
          {children}
        </ListRoute>
      </TabsRoom>
    );
  }
  if (!family.List && !besideList) return children;
  return (
    <TabsRoom quran={false} pushed>
      <PageRoute family={family} route={route} besideList={besideList}>
        {children}
      </PageRoute>
    </TabsRoom>
  );
};
