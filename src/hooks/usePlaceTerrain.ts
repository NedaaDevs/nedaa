import { useEffect, useState } from "react";

import { TERRAIN_QUERY, type Terrain } from "@/constants/Terrain";
import { LocationMode, type LocationModeValue } from "@/enums/location";
import { CitiesDB } from "@/services/cities-db";
import type { TerrainQuery } from "@/services/citiesTerrain";
import { useCitiesPackStore } from "@/stores/citiesPack";
import { useLocationStore } from "@/stores/location";
import type { ManualLocation } from "@/types/location";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("location");

type Point = { latitude: number; longitude: number };
type TerrainPlace = {
  locationMode: LocationModeValue;
  manualLocation: ManualLocation | null;
  /** The device's point; null before any place is known. */
  coords: Point | null;
};

/** A point to about a kilometre, so most small moves ask nothing new. */
const POINT_DECIMALS = 2;
const roundPoint = (value: number) => Number(value.toFixed(POINT_DECIMALS));

/** A chosen city by its id; typed coordinates and the device by their point. */
const terrainQueryOf = ({ locationMode, manualLocation, coords }: TerrainPlace) => {
  const chosen = locationMode === LocationMode.MANUAL ? manualLocation : null;
  if (chosen !== null && chosen.cityId !== null) {
    return { kind: TERRAIN_QUERY.CITY, gid: chosen.cityId } as const;
  }
  const point = chosen ?? coords;
  if (!point) return null;
  return {
    kind: TERRAIN_QUERY.POINT,
    latitude: roundPoint(point.latitude),
    longitude: roundPoint(point.longitude),
  } as const;
};

/** The terrain of the stored times' place, or `newest` of the one just set. */
export const usePlaceTerrain = ({ newest = false } = {}): Terrain | null => {
  const stored = useLocationStore((state) => state.previousPlace);
  const previous = newest ? null : stored;
  const locationMode = useLocationStore((state) => state.locationMode);
  const manualLocation = useLocationStore((state) => state.manualLocation);
  const coords = useLocationStore((state) => state.locationDetails.coords);
  const hasPlace = useLocationStore((state) => state.lastKnownCoords !== null);
  // A newly installed or updated pack can answer what the older one could not.
  const packInstalled = useCitiesPackStore((state) => state.isInstalled);
  const packOutdated = useCitiesPackStore((state) => state.isOutdated);

  const query = terrainQueryOf(
    previous
      ? {
          locationMode: previous.locationMode,
          manualLocation: previous.manualLocation,
          coords: previous.coords,
        }
      : { locationMode, manualLocation, coords: hasPlace ? coords : null }
  );
  // Primitives, so a new object for the same place asks nothing new.
  const kind = query?.kind ?? null;
  const gid = query?.kind === TERRAIN_QUERY.CITY ? query.gid : null;
  const latitude = query?.kind === TERRAIN_QUERY.POINT ? query.latitude : null;
  const longitude = query?.kind === TERRAIN_QUERY.POINT ? query.longitude : null;
  const [found, setFound] = useState<Terrain | null>(null);

  useEffect(() => {
    const asked: TerrainQuery | null =
      kind === TERRAIN_QUERY.CITY && gid !== null
        ? { kind, gid }
        : kind === TERRAIN_QUERY.POINT && latitude !== null && longitude !== null
          ? { kind, latitude, longitude }
          : null;
    if (!asked) return;
    let current = true;
    CitiesDB.getPlaceTerrain(asked)
      .then((terrain) => {
        if (current) setFound(terrain);
      })
      .catch((error: unknown) => {
        log.w("Terrain", `lookup failed: ${error instanceof Error ? error.message : "unknown"}`);
        if (current) setFound(null);
      });
    return () => {
      current = false;
    };
  }, [kind, gid, latitude, longitude, packInstalled, packOutdated]);

  // The last answer stands while the next is asked, so the art never blinks.
  return query ? found : null;
};
