import { UMRAH_LARGE, UMRAH_SQUAT_BELOW } from "@/constants/UmrahLarge";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { bigSkyColumn, type BigSkyRoom } from "@/utils/bigSky";

export type UmrahLarge = {
  /** The content column's widest, its gutters included. */
  column: number;
  /** Whether the words stand beside the drawing. */
  beside: boolean;
  /** The width the drawing's column has. */
  drawing: number;
  /** The tawaf ring's size. */
  ring: number;
};

/**
 * The Umrah home's large layout for a window, or null where the window lacks the room.
 * `intro` is the page before an Umrah starts, whose words are longer.
 */
export const umrahLarge = (room: BigSkyRoom, intro = false): UmrahLarge | null => {
  const wide = bigSkyColumn(room);
  if (!wide) return null;
  const { window, textScale } = room;
  const beside = window.width > window.height;
  const drawing = beside ? Math.floor((wide.inner - UMRAH_LARGE.gap) / 2) : wide.inner;
  const { rest } = UMRAH_LARGE;
  const besidesRing = beside ? rest.beside : rest.stacked + (intro ? rest.intro : 0);
  // The words in the ring grow with the text, so its least size does too.
  const least = Math.ceil(UMRAH_LARGE.ring.least * Math.max(1, textScale));
  const ring = Math.round(
    Math.min(window.height - besidesRing * textScale, drawing, UMRAH_LARGE.ring.most)
  );
  return { column: wide.column, beside, drawing, ring: Math.max(ring, least) };
};

/** Whether a small window is upright yet too short to hold the rites as a phone does. */
export const isSquat = (window: { width: number; height: number }): boolean =>
  resolveDeviceClass(window) === DEVICE_CLASS.COMPACT &&
  window.height >= window.width &&
  window.height < window.width * UMRAH_SQUAT_BELOW;
