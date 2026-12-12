import { CITY_ROW_TRUST_KM, ZONE_SEASON_MONTHS } from "@/constants/CityCheck";
import { CitiesDB } from "@/services/cities-db";
import type { CitySearchResult } from "@/types/cities";
import type { Coords } from "@/types/location";
import { AppLogger } from "@/utils/appLogger";
import { trustedCityNear } from "@/utils/cityCheck/cityNear";
import { readPhoneZone } from "@/utils/phoneZone";
import { zoneOffsetMinutes } from "@/utils/zoneDifference";

const log = AppLogger.create("location");

// Mid-month, clear of the days clocks change.
const SEASON_DAY = 15;

/** True when every zone has `zone`'s offset now and in each season. */
const sameOffsets = (zone: string, others: readonly string[], now: number): boolean => {
  const year = new Date(now).getUTCFullYear();
  const instants = [now, ...ZONE_SEASON_MONTHS.map((month) => Date.UTC(year, month, SEASON_DAY))];
  return instants.every((at) => {
    const offset = zoneOffsetMinutes(zone, at);
    return offset !== null && others.every((other) => zoneOffsetMinutes(other, at) === offset);
  });
};

/** The trusted row, if its country and offsets hold nearby and on the phone. */
export const cityForDevice = async (
  point: Coords,
  now = Date.now()
): Promise<CitySearchResult | null> => {
  const row = await trustedCityNear(point);
  if (!row) {
    log.i("Name", "no city row near the point");
    return null;
  }
  const phone = readPhoneZone();
  let near: CitySearchResult[];
  let phoneZoneInCountry: boolean;
  try {
    near = (await CitiesDB.citiesWithin(point.latitude, point.longitude, CITY_ROW_TRUST_KM)).map(
      ({ city }) => city
    );
    phoneZoneInCountry =
      phone !== null &&
      (phone === row.timezone || (await CitiesDB.countryUsesZone(row.countryCode, phone)));
  } catch {
    // The error's text may hold the point.
    log.w("Name", "nearby city lookup failed");
    return null;
  }
  if (near.some((city) => city.countryCode !== row.countryCode)) {
    log.i("Name", "two countries meet near the point");
    return null;
  }
  const zones = [...new Set(near.map((city) => city.timezone))];
  if (!sameOffsets(row.timezone, zones, now)) {
    log.i("Name", "two offsets meet near the point");
    return null;
  }
  const phoneOffset = phone === null ? null : zoneOffsetMinutes(phone, now);
  if (phoneOffset === null || phoneOffset !== zoneOffsetMinutes(row.timezone, now)) {
    log.i("Name", "the phone's zone disagrees with the row");
    return null;
  }
  if (!phoneZoneInCountry) {
    log.i("Name", "the phone's zone is not used in the row's country");
    return null;
  }
  return row;
};
