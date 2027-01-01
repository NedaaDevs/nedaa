import { useBigSkyRoom } from "@/hooks/useBigSky";
import { umrahLarge, type UmrahLarge } from "@/utils/umrahLarge";

/** The Umrah home's large layout for the window it draws in, or null. */
export const useUmrahLarge = (intro: boolean): UmrahLarge | null =>
  umrahLarge(useBigSkyRoom(), intro);
