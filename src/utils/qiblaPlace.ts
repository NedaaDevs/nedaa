import type { CompassLocationFix } from "@/types/compass";
import {
  calculateQiblaDirection,
  getLocationReliabilityIssue,
  MANUAL_LOCATION_ACCURACY_METERS,
} from "@/utils/compass";

type Known = {
  /** The last fix the Qibla screen verified. */
  saved: CompassLocationFix | null;
  /** The place the prayer times are for; null before one is known. */
  place: { latitude: number; longitude: number; accuracy: number | null } | null;
  now: number;
};

/**
 * The Qibla bearing from what the app already knows, without asking the device.
 * Null where no place is known, or one too rough for a bearing.
 */
export const knownQiblaBearing = ({ saved, place, now }: Known): number | null => {
  const rough: CompassLocationFix | null = place && {
    latitude: place.latitude,
    longitude: place.longitude,
    // The stored point is rounded, so it is never finer than a chosen city.
    accuracyMeters: Math.max(place.accuracy ?? 0, MANUAL_LOCATION_ACCURACY_METERS),
    altitude: null,
    timestamp: now,
  };
  const fix = [saved, rough].find(
    (one) => one !== null && getLocationReliabilityIssue(one, { now, isSaved: true }) === null
  );
  return fix ? calculateQiblaDirection(fix.latitude, fix.longitude) : null;
};
