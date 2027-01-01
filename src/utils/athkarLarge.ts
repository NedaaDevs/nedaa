import { ATHKAR_LARGE, ATHKAR_TIER, type AthkarTier } from "@/constants/AthkarLarge";
import { bigSkyColumn, type BigSkyRoom } from "@/utils/bigSky";

export type AthkarLarge = {
  /** Whether the count stands beside the dhikr, not under it. */
  beside: boolean;
  /** The widest of what Focus draws, its gutters included. */
  column: number;
  /** The width the dhikr pages across. */
  pager: number;
  /** The width the count has. */
  foot: number;
  /** The room under a count that stands below the dhikr. */
  under: number;
  /** The Classic ring's size. */
  ring: number;
  /** Every look's count against its size on a phone. */
  scale: number;
  tier: AthkarTier;
};

/** Focus's large layout for a window, or null where the window lacks the room. */
export const athkarLarge = (room: BigSkyRoom): AthkarLarge | null => {
  if (!bigSkyColumn(room)) return null;
  const { window, frame, textScale } = room;
  const { column: widest, words, ring: limits, under, big, phoneRing } = ATHKAR_LARGE;
  const beside = window.width > window.height;
  const column = Math.min(frame, beside ? widest.beside : widest.stacked);
  const pager = beside ? Math.round(column * words) : frame;
  const foot = beside ? column - pager : column;
  const wanted = window.height * (beside ? limits.beside : limits.stacked);
  const ring = Math.round(Math.min(Math.max(wanted, limits.least), limits.most, foot));
  const fits =
    Math.min(pager, column) >= big.leastWidth * textScale && window.height >= big.leastHeight;
  return {
    beside,
    column,
    pager,
    foot,
    under: Math.round(window.height * under),
    ring,
    scale: ring / phoneRing,
    tier: fits ? ATHKAR_TIER.BIG : ATHKAR_TIER.MID,
  };
};
