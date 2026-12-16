import { getTokenValue } from "tamagui";

import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";

/** How a sheet presents: from the bottom edge, or centred over the window. */
export const SHEET_PRESENTATION = { SHEET: "sheet", DIALOG: "dialog" } as const;

export type SheetPresentation = (typeof SHEET_PRESENTATION)[keyof typeof SHEET_PRESENTATION];

type Window = { width: number; height: number };

/** A bottom sheet on compact; a dialog on expanded. */
export const sheetPresentation = (window: Window): SheetPresentation =>
  resolveDeviceClass(window) === DEVICE_CLASS.COMPACT
    ? SHEET_PRESENTATION.SHEET
    : SHEET_PRESENTATION.DIALOG;

/** A dialog's margin on each side: equal, so it centres in either direction. */
export const dialogInset = (width: number) => {
  const room = width - 2 * getTokenValue(SCREEN_GUTTER, "space");
  return (width - Math.min(room, EXPANDED_WIDTH.DIALOG)) / 2;
};

/**
 * Margins on the physical left and right, set as start and end in the direction
 * the view is laid out in: Fabric turns left and right into start and end on a
 * right-to-left phone.
 */
export const sideMargins = (left: number, right: number, isRTL: boolean) =>
  isRTL ? { marginStart: right, marginEnd: left } : { marginStart: left, marginEnd: right };

type SideInsets = { left: number; right: number };

/** A bottom sheet's side margins: at most a dialog wide, centred between the insets. */
export const sheetMargins = (width: number, { left, right }: SideInsets, isRTL: boolean) => {
  const each = Math.max(0, (width - left - right - EXPANDED_WIDTH.DIALOG) / 2);
  return sideMargins(left + each, right + each, isRTL);
};

/** A dialog's side margins: centred in the room the side insets leave. */
export const dialogMargins = (width: number, { left, right }: SideInsets, isRTL: boolean) => {
  const each = dialogInset(width - left - right);
  return sideMargins(left + each, right + each, isRTL);
};

/** How far a dialog draws above gorhom's position: the lift by `factor`. */
// It never passes the container's top.
export const dialogLift = (centring: number, factor: number, position: number) => {
  "worklet";
  return Math.max(0, Math.min(centring * factor, position));
};
