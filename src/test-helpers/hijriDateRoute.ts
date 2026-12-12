import { HIJRI_DATE_PARAM } from "@/constants/HijriConverter";

type Part = (typeof HIJRI_DATE_PARAM)[keyof typeof HIJRI_DATE_PARAM];
type Value = string | string[];

/** Raw route values for a Hijri date; a part left out stays out. */
export type HijriDateRaw = Partial<Record<Part, string | number | string[]>>;

/** The params a route carries, malformed values included. */
export const hijriDateRaw = (parts: HijriDateRaw) => {
  const params: Partial<Record<Part, Value>> = {};
  for (const name of Object.values(HIJRI_DATE_PARAM)) {
    const value = parts[name];
    if (value !== undefined) params[name] = Array.isArray(value) ? value : String(value);
  }
  return params;
};

/** A path with the date in its query, under the real param names. */
export const hijriDateUrl = (path: string, parts: HijriDateRaw) => {
  const query = Object.entries(hijriDateRaw(parts))
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join("&");
  return `${path}?${query}`;
};

type RouteState = { name?: string; state?: RouteState; routes?: RouteState[] };

/** How many screens of a route the navigation state holds, at any depth. */
export const routesNamed = (state: RouteState | undefined, name: string): number =>
  (state?.routes ?? []).reduce(
    (sum, route) => sum + (route.name === name ? 1 : 0) + routesNamed(route.state, name),
    0
  );
