/** How many places can be saved beside the user's own. */
export const MAX_SAVED_PLACES = 10;

/** The days read for a saved place, counted from today there. */
export const PLACE_DAYS = { before: 1, after: 4 } as const;

/** The small arc on a place's card, in points. */
export const PLACE_ARC = {
  /** Its share of the size of Today's least bowl. */
  shrink: 0.3125,
  /** Its width over its height. */
  aspect: 2.08,
  /** Under the horizon, before it shrinks: no names stand there. */
  foot: 6,
  /** The sun's core or the moon's radius. */
  body: 5,
  /** Room round the arc for the sun's bloom. */
  pad: 30,
} as const;

/** The marks for the places Today swipes through, in points. */
export const PLACE_DOT = { size: 7, arrow: 11, restOpacity: 0.45 } as const;

/** How a swipe between places moves Today. */
export const PLACE_SWIPE = {
  /** Travel before a drag counts as a swipe, either way. */
  start: 14,
  /** The share of the width, or the speed in points a second, that turns the page. */
  turnShare: 0.28,
  turnVelocity: 600,
  /** How much of a drag past the first or last place shows. */
  edgeGive: 0.2,
  /** How far off the next page starts, as a share of the width. */
  enterShare: 0.35,
} as const;

/** Test ids for the parts a test reaches. */
export const PLACES_PART = {
  ADD: "places-add",
  OWN_CARD: "places-own",
  CHANGE_OWN: "places-change-own",
  CLOCK: "places-clock",
  DOTS: "places-dots",
  PAGER: "places-pager",
  LOADING: "places-loading",
} as const;

export const placeCardId = (id: string) => `places-card-${id}`;
