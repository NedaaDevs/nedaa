import { useIsFocused, useRootNavigationState, useRoute } from "expo-router";
import { useNavigationState } from "expo-router/react-navigation";

import {
  backDestination,
  backRouteKey,
  chainFor,
} from "@/components/ui/screen-header/backDestination";
import { useHeldTitles } from "@/components/ui/screen-header/heldTitles";

/** The navigator chain from this screen out to the root. */
const useChain = () => {
  // Re-renders on focus, so a screen back in view reads the tree again.
  useIsFocused();
  const root = useRootNavigationState();
  const own = useNavigationState((state) => state);
  const { key } = useRoute();
  return { chain: chainFor(root, own, key), key };
};

/** Where back goes from this screen, read from the root navigation tree. */
export const useBackDestination = (): string | undefined => {
  const { chain, key } = useChain();
  return backDestination(chain, key);
};

/** Where back goes, and the title the screen behind holds for itself. */
export const useBackBehind = (): { path?: string; heldTitle?: string } => {
  const { chain, key } = useChain();
  const behind = backRouteKey(chain, key);
  const heldTitle = useHeldTitles((s) => (behind === undefined ? undefined : s.titles[behind]));
  return { path: backDestination(chain, key), heldTitle };
};
