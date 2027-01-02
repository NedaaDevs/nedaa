import { BIG_SKY } from "@/constants/BigSky";
import { MORE_LARGE } from "@/constants/MoreLarge";
import { bigSkyColumn, type BigSkyRoom } from "@/utils/bigSky";

export type MoreLarge = {
  /** The column's widest, its gutters included. */
  column: number;
  /** Tiles a row. */
  columns: number;
  /** A tile's least height, in points. */
  tile: number;
  /** The text size multiplier for the page. */
  text: number;
};

/** More's large layout for a window, or null where the room is lacking. */
export const moreLarge = (room: BigSkyRoom): MoreLarge | null => {
  const wide = bigSkyColumn(room);
  if (!wide) return null;
  const { window, textScale } = room;
  const { gap, scale, tile } = MORE_LARGE;
  const columns =
    window.width > window.height ? MORE_LARGE.columns.turned : MORE_LARGE.columns.upright;
  const width = (wide.inner - gap.points * (columns - 1)) / columns;
  // Text grows only as far as the page and its tiles still hold it.
  const fits = Math.min(
    wide.inner / (BIG_SKY.leastFrame * textScale),
    window.height / BIG_SKY.leastHeight,
    width / (tile.words * textScale)
  );
  return {
    column: wide.column,
    columns,
    tile: Math.round(Math.min(Math.min(window.width, window.height) * tile.share, tile.most)),
    text: textScale * Math.min(Math.max(fits, 1), scale),
  };
};
