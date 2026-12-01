import { Dimensions } from "react-native";
import { act } from "@testing-library/react-native";

type WindowSize = { width: number; height: number };

/** A phone in portrait: the compact class. */
export const PHONE = { width: 393, height: 852 } as const;

/** A foldable's inner screen, open: the expanded class. */
export const FOLD = { width: 669, height: 951 } as const;

/**
 * Sets the window, as a fold, an unfold or a rotation would. jest's own window is
 * 750 x 1334, which reads as expanded, so a test of the compact layout sets PHONE.
 */
export const setWindow = ({ width, height }: WindowSize) =>
  act(() => {
    const size = { width, height, scale: 2, fontScale: 1 };
    Dimensions.set({ window: size, screen: size });
  });
