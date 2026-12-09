// Decisions for the cities-database open and download paths, kept pure so the service
// in cities-db.ts stays testable without native SQLite or the network.
import { CITIES_CDN_BASE } from "@/constants/Cities";
import { CitiesTier, type CitiesTierValue } from "@/types/cities";

export const activeTier = (fullInstalled: boolean): CitiesTierValue =>
  fullInstalled ? CitiesTier.FULL : CitiesTier.SEED;

/**
 * The download offer is a standing row rather than a reaction to an empty search, so a
 * user never has to discover it at the moment their city turns out to be missing. The
 * result count is accepted so callers can position the row without deciding visibility.
 * An installed list older than the app's is offered again, as an update.
 */
export const shouldOfferFullPack = ({
  fullInstalled,
  outdated,
}: {
  fullInstalled: boolean;
  outdated: boolean;
  resultCount: number;
}): boolean => !fullInstalled || outdated;

// A pack version is "v" and its number.
const PACK_VERSION_PATTERN = /^v(\d+)$/;

/** True only when the installed pack's version is below the app's own. */
export const isPackOlder = (installed: string | null, current: string): boolean => {
  const have = installed?.match(PACK_VERSION_PATTERN);
  const want = current.match(PACK_VERSION_PATTERN);
  // An unknown version offers nothing; the list it has keeps working.
  if (!have || !want) return false;
  return Number(have[1]) < Number(want[1]);
};

export const citiesPackUrl = (version: string): string =>
  `${CITIES_CDN_BASE}/${version}/cities.db.gz`;
