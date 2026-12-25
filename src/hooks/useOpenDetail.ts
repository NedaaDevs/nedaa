import { createContext, use } from "react";
import { type Href, useRouter } from "expo-router";
import { CommonActions, useNavigation } from "expo-router/react-navigation";

import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";

/** A page in the root stack: its route name and the params it opened with. */
export type OpenPage = { route: string; params: Readonly<Record<string, unknown>> };

type Beside = {
  /** The page showing beside the list now. */
  open: OpenPage;
  /** The root stack key of the list or its tab host, when present. */
  listKey?: string;
  /** The open page's key in the root stack. */
  pageKey: string;
};

/** Set around a list drawn beside one of its pages. */
export const OpenBesideContext = createContext<Beside | null>(null);

type PageParams = Readonly<Record<string, string>>;

const sameParams = (a: OpenPage["params"], b: PageParams) => {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => String(a[key]) === b[key]);
};

const { SETTINGS_ALARM_EDITOR } = BACK_DESTINATION;

/** The link to a page; a path with a segment takes it from the params. */
const hrefOf = (page: BackDestination, params: PageParams): Href =>
  page.href === SETTINGS_ALARM_EDITOR.href
    ? { pathname: page.href, params: { ...params, type: params.type } }
    : { pathname: page.href, params };

/** Opens a list's page; beside the list it swaps in for the open one. */
export const useOpenDetail = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const beside = use(OpenBesideContext);
  return (page: BackDestination, params: PageParams) => {
    const href = hrefOf(page, params);
    if (!beside) return router.push(href);
    if (beside.open.route === page.route && sameParams(beside.open.params, params)) return;
    const { listKey, pageKey } = beside;
    // The same page takes the new params in place, so the list stays mounted.
    if (beside.open.route === page.route) {
      navigation.dispatch({ ...CommonActions.setParams(params), source: pageKey });
      return;
    }
    if (!listKey) return router.replace(href);
    const state = navigation.getState();
    const at = state?.routes.findIndex((route) => route.key === listKey) ?? -1;
    if (!state || at < 0) return router.push(href);
    // A reset with the state's own keys keeps every screen up to the list mounted.
    navigation.dispatch(
      CommonActions.reset({
        ...state,
        routes: [...state.routes.slice(0, at + 1), { name: page.route, params }],
        index: at + 1,
      })
    );
  };
};
