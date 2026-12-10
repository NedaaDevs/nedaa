import { apiGet } from "@/services/api";

// Constants
import { GEOCODE } from "@/constants/ApiRoutes";

// Types
import type { RequestOptions } from "@/types/api";
import type { ReverseGeocodeParams, ReverseGeocodeResponse } from "@/types/geocode";

export const geocodeApi = {
  reverseGeocode: (params: ReverseGeocodeParams, options?: RequestOptions) =>
    apiGet<ReverseGeocodeResponse>(GEOCODE.REVERSE, params, options),
};
