import { useBigSkyRoom } from "@/hooks/useBigSky";
import { qiblaLarge, type QiblaLarge } from "@/utils/qiblaLarge";

/** The Qibla screen's large layout for the window it draws in, or null. */
export const useQiblaLarge = (): QiblaLarge | null => qiblaLarge(useBigSkyRoom());
