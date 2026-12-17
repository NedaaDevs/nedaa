import { createContext, use } from "react";
import { useIsFocused, useRootNavigationState, useRoute } from "expo-router";
import { useNavigationState } from "expo-router/react-navigation";

import {
  backDestination,
  backRouteKey,
  chainFor,
  type NavigatorState,
} from "@/components/ui/screen-header/backDestination";
import { useHeldTitles } from "@/components/ui/screen-header/heldTitles";

/** The route a list beside its page belongs to, for the list's own header. */
export const PaneRouteKeyContext = createContext<string | null>(null);

/** The route of the list drawn beside this page, if one is. */
export const ListBesideContext = createContext<string | null>(null);

/** The navigator chain from this screen out to the root. */
const useChain = () => {
  // Re-renders on focus, so a screen back in view reads the tree again.
  useIsFocused();
  const root = useRootNavigationState();
  const own = useNavigationState((state) => state);
  const top = useRoute().key;
  const key = use(PaneRouteKeyContext) ?? top;
  return { chain: chainFor(root, own, key), key, top };
};

/** Where back goes from this screen, read from the root navigation tree. */
export const useBackDestination = (): string | undefined => {
  const { chain, key } = useChain();
  return backDestination(chain, key);
};

/** Screens from the top down to `key`, in the stack that holds them. */
const depthBelowTop = (chain: readonly NavigatorState[], key: string, top: string) => {
  const routes = chain[0]?.routes ?? [];
  const at = routes.findIndex((route) => route.key === key);
  const topAt = routes.findIndex((route) => route.key === top);
  return at < 0 || topAt < at ? 1 : topAt - at + 1;
};

/** Where back goes, the title the screen behind holds, and how many to pop. */
export const useBackBehind = (): { path?: string; heldTitle?: string; pops: number } => {
  const { chain, key, top } = useChain();
  const behind = backRouteKey(chain, key);
  const heldTitle = useHeldTitles((s) => (behind === undefined ? undefined : s.titles[behind]));
  return { path: backDestination(chain, key), heldTitle, pops: depthBelowTop(chain, key, top) };
};
