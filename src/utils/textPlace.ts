type Box = { top: number; height: number };

/** Where the view's top sits on a page: a share of it, or a gap above it. */
export type TextPlace = { share: number; gap: number };

export const placeOf = (page: Box, view: number): TextPlace =>
  page.top >= view || page.height <= 0
    ? { share: 0, gap: page.top - view }
    : { share: (view - page.top) / page.height, gap: 0 };

/**
 * The scroll offset that puts the view's top back at the place. The page is
 * read against the content's own top, so a scroll in flight cannot skew it.
 */
export const offsetAt = ({
  place,
  page,
  content,
}: {
  place: TextPlace;
  page: Box;
  content: number;
}): number => Math.max(0, page.top - content - place.gap + place.share * page.height);
