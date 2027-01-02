import { useBigSkyRoom } from "@/hooks/useBigSky";
import { moreLarge, type MoreLarge } from "@/utils/moreLarge";

/** More's large layout for the window it draws in, or null. */
export const useMoreLarge = (): MoreLarge | null => moreLarge(useBigSkyRoom());
