import { KM_PER_DEGREE } from "@/constants/Location";
import type { Coords } from "@/types/location";

const RAD = Math.PI / 180;

/** The point `km` due east of `from`. */
export const eastOf = (from: Coords, km: number): Coords => ({
  latitude: from.latitude,
  longitude: from.longitude + km / (KM_PER_DEGREE * Math.cos(from.latitude * RAD)),
});
