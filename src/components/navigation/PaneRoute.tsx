import { useEffect, type ReactElement } from "react";
import { CommonActions, useNavigation, useNavigationState } from "expo-router/react-navigation";

import { paneFamilyOf, type PaneFamily } from "@/components/navigation/paneFamilies";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import {
  ListBesideContext,
  PaneRouteKeyContext,
} from "@/components/ui/screen-header/useBackDestination";
import { ScreenSky } from "@/components/ui/sky-background";
import { PANES } from "@/constants/Panes";
import { OpenBesideContext, type OpenPage } from "@/hooks/useOpenDetail";
import { usePaneLayout } from "@/hooks/usePaneLayout";

type Props = {
  /** The root stack's route: its name, key and params. */
  route: { name: string; key: string; params?: object };
  children: ReactElement;
};

type FamilyProps = Props & { family: PaneFamily };

/** The list with the route; its first prompt beside it where two panes fit. */
const ListRoute = ({ family: { First, useHasEntries }, children }: FamilyProps) => {
  // With nothing to open, no prompt: the list takes the whole window.
  const end = useHasEntries() ? <First /> : null;
  return (
    <ScreenSky>
      <PanePair start={children} end={end} narrow={NARROW.START} />
    </ScreenSky>
  );
};

/** A page with the route; its list beside it where two panes fit. */
const PageRoute = ({ family: { list, List }, route, children }: FamilyProps) => {
  const two = usePaneLayout().panes === PANES.TWO;
  const navigation = useNavigation();
  const behind = useNavigationState((state) => {
    const at = state.routes.findIndex(({ key }) => key === route.key);
    return at > 0 ? state.routes[at - 1] : undefined;
  });
  const listKey = behind?.name === list.route ? behind.key : undefined;
  // A page under another one waits until it is on top again.
  const focused = useNavigationState((state) => state.routes[state.index]?.key === route.key);

  // The list goes under its page, so back from the pair leaves both.
  useEffect(() => {
    if (!two || listKey || !focused) return;
    const state = navigation.getState();
    const at = state?.routes.findIndex(({ key }) => key === route.key) ?? -1;
    if (!state || at < 0) return;
    navigation.dispatch(
      CommonActions.reset({
        ...state,
        routes: [...state.routes.slice(0, at), { name: list.route }, ...state.routes.slice(at)],
        index: state.index + 1,
      })
    );
  }, [two, listKey, focused, navigation, route.key, list.route]);

  const open: OpenPage = { route: route.name, params: { ...route.params } };
  const start = listKey ? (
    <PaneRouteKeyContext value={listKey}>
      <OpenBesideContext value={{ open, listKey, pageKey: route.key }}>
        <List />
      </OpenBesideContext>
    </PaneRouteKeyContext>
  ) : null;
  return (
    <ScreenSky>
      <PanePair
        start={start}
        end={
          <ListBesideContext value={two && listKey ? list.route : null}>
            {children}
          </ListBesideContext>
        }
        narrow={NARROW.END}
      />
    </ScreenSky>
  );
};

/** A root stack route; a family's list and page share the window. */
export const PaneRoute = ({ route, children }: Props) => {
  const family = paneFamilyOf(route.name);
  if (!family) return children;
  if (family.list.route === route.name) {
    return (
      <ListRoute family={family} route={route}>
        {children}
      </ListRoute>
    );
  }
  return (
    <PageRoute family={family} route={route}>
      {children}
    </PageRoute>
  );
};
