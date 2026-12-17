import { createContext, use } from "react";
import { useRouter } from "expo-router";
import { CommonActions, useNavigation } from "expo-router/react-navigation";

import type { BackDestination } from "@/constants/BackDestinations";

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

const sameParams = (a: OpenPage["params"], b: Readonly<Record<string, string>>) => {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => String(a[key]) === b[key]);
};

/** Opens a list's page; beside the list it swaps in for the open one. */
export const useOpenDetail = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const beside = use(OpenBesideContext);
  return (page: BackDestination, params: Readonly<Record<string, string>>) => {
    const href = { pathname: page.href, params };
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
