import type { ManualLocation } from "@/types/location";

/** Another place whose prayer times the user keeps beside their own. */
export type SavedPlace = {
  id: string;
  city: ManualLocation;
};
