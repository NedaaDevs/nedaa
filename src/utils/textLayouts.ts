export type MeasuredPage = { height: number; size: number };

// Height times width over size squared, for a full page of verses.
const PAGE_AREA = 660;

/** A page's height before it lays out: its text fills the same area. */
export const textPageHeight = ({ size, width }: { size: number; width: number }) =>
  (PAGE_AREA * size ** 2) / width;

/**
 * Where each text page sits in the list. A page not measured yet takes a fixed
 * estimate, so measuring one page never moves the pages above it.
 */
export const textLayouts = ({
  pages,
  measured,
  size,
  start,
  gap,
  estimate,
}: {
  pages: number;
  measured: ReadonlyMap<number, MeasuredPage>;
  size: number;
  start: number;
  gap: number;
  estimate: number;
}) => {
  let offset = start;
  return Array.from({ length: pages }, (_, index) => {
    const at = measured.get(index + 1);
    // Text fills an area, so its height grows with the square of its size.
    const height = at ? at.height * (size / at.size) ** 2 : estimate;
    const length = height + (index < pages - 1 ? gap : 0);
    const layout = { index, offset, length };
    offset += length;
    return layout;
  });
};
