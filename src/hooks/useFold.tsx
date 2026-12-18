import { createContext, use, useState, type ReactNode } from "react";
import { StyleSheet, type LayoutChangeEvent } from "react-native";

import {
  ReservedRegionsProvider,
  useReservedRegions,
  useReservedRegionsReady,
  type ReservedRegion,
} from "react-native-reserved-regions";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FOLD_AXIS, FOLD_STATE, REGION_KIND, type FoldAxis } from "@/constants/Fold";
import { useRTL } from "@/contexts/RTLContext";
import { sidePadding } from "@/utils/safeArea";

// The fold's strip in points: vertical from where reading starts, horizontal
// from the top. A seamless fold has size 0.
export type FoldBand = { axis: FoldAxis; start: number; size: number; occludesContent?: true };

/** FoldReader gives NONE or FLAT; HALF_OPEN has no producer. */
export type Fold =
  | { state: typeof FOLD_STATE.NONE }
  | { state: typeof FOLD_STATE.FLAT; band: FoldBand }
  | { state: typeof FOLD_STATE.HALF_OPEN; band: FoldBand };

type Size = { width: number; height: number };

// The app's region kinds are the package's: a kind it drops fails the build here.
REGION_KIND satisfies Record<string, ReservedRegion["kind"]>;

const NO_FOLD: Fold = { state: FOLD_STATE.NONE };

/** A fold and the window are rounded to points separately. */
const ROUNDING = 1;

const FoldContext = createContext<Fold>(NO_FOLD);
const FoldReadyContext = createContext(true);

const divides = ({ start, size }: FoldBand, along: number) => start > 0 && start + size < along;

// Null unless the division crosses this window edge to edge: one of another
// length belongs to the window before a turn.
const bandOf = (
  {
    frame: { x, y, width, height },
    occludesContent,
  }: Extract<ReservedRegion, { kind: typeof REGION_KIND.DIVISION }>,
  window: Size,
  isRTL: boolean
): FoldBand | null => {
  const isVertical = height > width;
  const [length, across] = isVertical ? [height, window.height] : [width, window.width];
  if (Math.abs(length - across) > ROUNDING) return null;

  const band: FoldBand = isVertical
    ? { axis: FOLD_AXIS.VERTICAL, start: isRTL ? window.width - x - width : x, size: width }
    : { axis: FOLD_AXIS.HORIZONTAL, start: y, size: height };
  if (!divides(band, isVertical ? window.width : window.height)) return null;
  return occludesContent ? { ...band, occludesContent: true } : band;
};

/** The fold as the app's frame sees it, inside the side insets. */
const inFrame = (
  fold: Fold,
  { paddingStart, paddingEnd }: ReturnType<typeof sidePadding>,
  windowWidth: number
): Fold => {
  if (fold.state === FOLD_STATE.NONE || fold.band.axis === FOLD_AXIS.HORIZONTAL) return fold;
  const band = { ...fold.band, start: fold.band.start - paddingStart };
  return divides(band, windowWidth - paddingStart - paddingEnd) ? { ...fold, band } : NO_FOLD;
};

const FoldReader = ({ size, children }: { size: Size; children: ReactNode }) => {
  const regions = useReservedRegions();
  const ready = useReservedRegionsReady() && size.width > 0 && size.height > 0;
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();

  // The first division that crosses the window; a second one is not used.
  const band = regions
    .filter((region) => region.kind === REGION_KIND.DIVISION)
    .map((region) => bandOf(region, size, isRTL))
    .find((candidate) => candidate !== null);

  const window: Fold = band ? { state: FOLD_STATE.FLAT, band } : NO_FOLD;
  const frame = inFrame(window, sidePadding(insets, isRTL), size.width);

  return (
    <FoldReadyContext value={ready}>
      <FoldContext value={frame}>{children}</FoldContext>
    </FoldReadyContext>
  );
};

// Only at the app's root, around the padded frame, so it fills the window. It
// measures itself: regions come in its own coordinates.
export const FoldProvider = ({ children }: { children: ReactNode }) => {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const measure = ({ nativeEvent }: LayoutChangeEvent) => setSize(nativeEvent.layout);

  return (
    <ReservedRegionsProvider style={styles.window} onLayout={measure}>
      <FoldReader size={size}>{children}</FoldReader>
    </ReservedRegionsProvider>
  );
};

// Where the fold divides a screen, from the edges of the app's frame. No fold
// outside a FoldProvider.
export const useFold = (): Fold => use(FoldContext);

/** The window and its initial region report are available. */
export const useFoldReady = (): boolean => use(FoldReadyContext);

const styles = StyleSheet.create({ window: { flex: 1 } });
