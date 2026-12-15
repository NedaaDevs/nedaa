// The engine's zoom of a page at its own size, and the drift a settled zoom
// may carry from it.
export const UNZOOMED = 1;
const ZOOM_SLACK = 0.01;

export const isZoomedIn = (zoom: number): boolean => zoom > UNZOOMED + ZOOM_SLACK;
