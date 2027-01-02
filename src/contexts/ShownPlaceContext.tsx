import { createContext, use } from "react";

import type { SavedPlace } from "@/types/places";

/** The saved place everything inside draws; null for the user's own. */
export const ShownPlaceContext = createContext<SavedPlace | null>(null);

export const useShownPlace = (): SavedPlace | null => use(ShownPlaceContext);
