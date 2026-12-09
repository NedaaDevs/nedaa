// Build-only: reads a raster cell, or its neighbours where the cell is empty.

type CellReader = (row: number, col: number) => number | null;

/**
 * The value under a cell, or the commonest value within `radius` cells of it.
 * `width` wraps columns, so a point at the date line sees both sides.
 */
export const commonestNear = (
  cell: CellReader,
  row: number,
  col: number,
  radius: number,
  width?: number
): number | null => {
  const here = cell(row, width ? ((col % width) + width) % width : col);
  if (here !== null) return here;

  const counts = new Map<number, number>();
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      const c = width ? (((col + dc) % width) + width) % width : col + dc;
      const value = cell(row + dr, c);
      if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }

  let best: number | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
};
