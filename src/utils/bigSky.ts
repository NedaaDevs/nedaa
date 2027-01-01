import { tokenLine } from "@/components/ui/text/sizing";
import { BIG_SKY } from "@/constants/BigSky";
import { FOCUS_LOOK, FOCUS_SIZE, type FocusSize } from "@/constants/Countdown";
import { PRAYER_IDS } from "@/constants/Prayer";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { bowlFootRoom } from "@/utils/bowl";

export type BigSkyRoom = {
  window: { width: number; height: number };
  /** The window's width inside its side insets and side tabs. */
  frame: number;
  /** The text size multiplier. */
  textScale: number;
  /** Whether a fold is bent across the window. */
  folded: boolean;
};

export type BigSky = {
  /** The content column's widest, its gutters included. */
  column: number;
  bowl: { width: number; height: number };
  focus: FocusSize;
  /** One row of prayer cards: their least height, and whether they take the large look. */
  cards: { minHeight: number; large: boolean };
  otherTimes: { open: boolean; columns: number };
  /** The header without the brand, its dates on one line. */
  briefHeader: boolean;
};

/** The screen gutter on both sides, in points. */
export const GUTTERS = 40;
/** The gaps between the five cards, in points. */
const CARD_GAPS = 40;
/** The count's flip button: a full touch target. */
const FLIP_HEIGHT = 44;

const clamp = (value: number, { least, most }: { least: number; most: number }) =>
  Math.round(Math.min(Math.max(value, least), most));

/** The bowl height a focus size needs, clear of the feet's names. */
const heightFor = (size: FocusSize, m: number): number => {
  const { top, label, name, figure, gap } = FOCUS_LOOK[size];
  const lines =
    tokenLine(m, label, "helper").lineHeight +
    tokenLine(m, name, "display").lineHeight +
    tokenLine(m, figure, "title").lineHeight;
  return top + lines + gap + FLIP_HEIGHT + BIG_SKY.bowl.clear + bowlFootRoom(m);
};

/**
 * The one wide column every large layout on the sky takes, with its width inside the
 * gutters; null where the window lacks the room.
 */
export const bigSkyColumn = ({ window, frame, textScale, folded }: BigSkyRoom) => {
  if (folded || resolveDeviceClass(window) !== DEVICE_CLASS.EXPANDED) return null;
  if (frame < BIG_SKY.leastFrame * textScale || window.height < BIG_SKY.leastHeight) return null;
  const column = Math.min(frame, BIG_SKY.column);
  return { column, inner: column - GUTTERS };
};

/** Today's large layout for a window, or null where the window lacks the room. */
export const bigSky = (room: BigSkyRoom): BigSky | null => {
  const wide = bigSkyColumn(room);
  if (!wide) return null;
  const { window, textScale } = room;
  const { column, inner } = wide;
  const wanted = Math.max(
    clamp(window.height * BIG_SKY.bowl.share, BIG_SKY.bowl),
    Math.ceil(heightFor(FOCUS_SIZE.MEDIUM, textScale))
  );
  const height = Math.min(wanted, Math.floor(inner / 2) + BIG_SKY.bowl.footRise);
  const cardWidth = (inner - CARD_GAPS) / PRAYER_IDS.length;
  const minHeight = clamp(window.height * BIG_SKY.card.share, BIG_SKY.card);
  const {
    gap,
    most: { upright, turned },
  } = BIG_SKY.other;

  return {
    column,
    bowl: { width: Math.min(inner, 2 * height), height },
    focus: height >= heightFor(FOCUS_SIZE.LARGE, textScale) ? FOCUS_SIZE.LARGE : FOCUS_SIZE.MEDIUM,
    cards: { minHeight, large: cardWidth >= BIG_SKY.card.largeFrom * textScale },
    otherTimes: {
      open: window.height - height - minHeight >= BIG_SKY.other.openFrom,
      columns: Math.max(
        1,
        Math.min(
          window.width > window.height ? turned : upright,
          Math.floor((inner + gap.points) / (BIG_SKY.other.column * textScale + gap.points))
        )
      ),
    },
    briefHeader: window.height < BIG_SKY.fullHeaderFrom,
  };
};
