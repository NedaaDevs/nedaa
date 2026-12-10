import { dhikrTextFloor } from "@/components/athkar/session/readerRoom";
import { useTextScale } from "@/hooks/useTextScale";

/** The height a reader's dhikr text never goes under, at the app's text size. */
export const useDhikrTextFloor = (trying = false): number => dhikrTextFloor(useTextScale(), trying);
