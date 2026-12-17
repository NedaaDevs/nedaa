import { act } from "@testing-library/react-native";
import { createContext, use, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useWindowDimensions, View, type ViewProps } from "react-native";
import type { ReservedRegion, ReservedRegionFrame } from "react-native-reserved-regions";

import { REGION_KIND } from "@/constants/Fold";

// Stands in for react-native-reserved-regions, through jest.mock and
// jest.requireActual("@/test-helpers/reservedRegionsMock").

type Size = { width: number; height: number };

type RegionsMock = {
  regions: readonly ReservedRegion[];
  ready: boolean;
  listeners: Set<() => void>;
  /** The provider's box: the window's unless set; null is not laid out yet. */
  box: Size | null | undefined;
  /** False draws the children with no provider view, as before the mount. */
  view: boolean;
};

/** What the package reports, and how its provider view lays out. */
export const regionsMock: RegionsMock = {
  regions: [],
  ready: true,
  listeners: new Set(),
  box: undefined,
  view: true,
};

/** A fold, as the package reports one. */
export const division = (frame: ReservedRegionFrame): ReservedRegion => ({
  kind: REGION_KIND.DIVISION,
  frame,
  occludesContent: false,
});

/** A camera or a cut-out: never a fold. */
export const occlusion = (frame: ReservedRegionFrame): ReservedRegion => ({
  kind: REGION_KIND.OCCLUSION,
  frame,
});

/** A front camera at the top of the window. */
export const CAMERA = occlusion({ x: 180, y: 0, width: 30, height: 30 });

/** Sends the package's report to everything listening. */
export const reportRegions = (regions: readonly ReservedRegion[]) =>
  act(() => {
    regionsMock.regions = regions;
    regionsMock.ready = true;
    regionsMock.listeners.forEach((listener) => listener());
  });

/** A device that reports nothing, its provider view the window's size. */
export const resetRegions = () => {
  regionsMock.regions = [];
  regionsMock.ready = true;
  regionsMock.box = undefined;
  regionsMock.view = true;
};

const Provided = createContext(false);

type Layout = { nativeEvent: { layout: Size & { x: number; y: number } } };
type ProviderProps = Omit<ViewProps, "onLayout"> & {
  children?: ReactNode;
  // Method syntax: the app's handler takes the full layout event.
  onLayout?(event: Layout): void;
};

export const ReservedRegionsProvider = ({ children, onLayout, ...props }: ProviderProps) => {
  const { width, height } = useWindowDimensions();
  const sent = useRef("");
  // Like the native view, it sends its box once for each size.
  useEffect(() => {
    if (regionsMock.box === null || sent.current === `${width}x${height}`) return;
    sent.current = `${width}x${height}`;
    const layout = { x: 0, y: 0, ...(regionsMock.box ?? { width, height }) };
    onLayout?.({ nativeEvent: { layout } });
  });
  return (
    <Provided value>{regionsMock.view ? <View {...props}>{children}</View> : children}</Provided>
  );
};

const useRegionsSnapshot = <T,>(snapshot: () => T): T => {
  if (!use(Provided)) throw new Error("outside the provider");
  return useSyncExternalStore((listener) => {
    regionsMock.listeners.add(listener);
    return () => regionsMock.listeners.delete(listener);
  }, snapshot);
};

export const useReservedRegions = () => useRegionsSnapshot(() => regionsMock.regions);
export const useReservedRegionsReady = () => useRegionsSnapshot(() => regionsMock.ready);
