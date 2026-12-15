import type { Href } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";

/** The screens an iOS Control opens, by the route path NedaaScreen holds. */
const CONTROL_SCREENS = [
  BACK_DESTINATION.COMPASS,
  BACK_DESTINATION.ATHKAR,
  BACK_DESTINATION.HOME,
] as const;

/** The screen for a Control's route, or null for a route no Control sends. */
export const controlScreenHref = (route: string | null): Href | null => {
  if (route == null) return null;
  return CONTROL_SCREENS.find(({ href }) => href === `/${route}`)?.href ?? null;
};
