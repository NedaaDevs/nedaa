import { QIBLA_LARGE } from "@/constants/QiblaLarge";
import { bigSkyColumn, GUTTERS, type BigSkyRoom } from "@/utils/bigSky";
import { QIBLA_DIAL_MAX_SIZE } from "@/utils/qiblaDialGeometry";

export type QiblaLarge = {
  /** Whether the words stand beside the dial, not under it. */
  beside: boolean;
  /** The dial's diameter. */
  dial: number;
  /** Whether a hint over the dial has room for larger type. */
  largeHint: boolean;
  /** Whether the words and the space around them take their largest size. */
  roomy: boolean;
};

/** The Qibla screen's large layout for a window, or null where the window lacks the room. */
export const qiblaLarge = (room: BigSkyRoom): QiblaLarge | null => {
  if (!bigSkyColumn(room)) return null;
  const { window, frame, textScale } = room;
  const beside = window.width > window.height;
  const { dial: widest, rest, roomyFrom } = QIBLA_LARGE;
  // Smaller text leaves the header and insets as tall as they are.
  const scale = Math.max(1, textScale);
  const tall = (besides: number) =>
    Math.max(window.height - besides * scale, QIBLA_DIAL_MAX_SIZE.EXPANDED);
  const dial = Math.floor(
    beside
      ? Math.min(tall(rest.beside), widest.beside, frame / 2 - GUTTERS)
      : Math.min(tall(rest.stacked), widest.stacked, frame - GUTTERS)
  );
  return {
    beside,
    dial,
    // The hint grows with the text, so the dial must have grown more.
    largeHint: dial > QIBLA_DIAL_MAX_SIZE.EXPANDED * scale,
    roomy: Math.min(window.width, window.height) >= roomyFrom,
  };
};
