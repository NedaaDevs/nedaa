import { useBigSkyRoom } from "@/hooks/useBigSky";
import { athkarLarge, type AthkarLarge } from "@/utils/athkarLarge";

/** Focus's large layout for the window it draws in, or null. */
export const useAthkarLarge = (): AthkarLarge | null => athkarLarge(useBigSkyRoom());
