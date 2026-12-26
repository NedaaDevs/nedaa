import { getTokenValue } from "tamagui";

import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { narrowestPane, paneReach } from "@/utils/paneLayout";

/** How a sheet presents: from the bottom edge, or centred over the window. */
export const SHEET_PRESENTATION = { SHEET: "sheet", DIALOG: "dialog" } as const;

export type SheetPresentation = (typeof SHEET_PRESENTATION)[keyof typeof SHEET_PRESENTATION];

/** Half of the window, by the screen's own left and right. */
export const DIALOG_HALF = { LEFT: "left", RIGHT: "right" } as const;

export type DialogHalf = (typeof DIALOG_HALF)[keyof typeof DIALOG_HALF];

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

export type SheetMargins = ReturnType<typeof sideMargins>;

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

type HalfRooms = Record<DialogHalf, number>;

/** The width each side of a line, less its reach; the window's middle if unset. */
export const halfRooms = (width: number, line = width / 2, reach = paneReach()): HalfRooms => ({
  left: line - reach,
  right: width - line - reach,
});

/** Whether a dialog fits in a half, inside the insets and a gutter. */
export const fitsHalf = (rooms: HalfRooms, insets: SideInsets, half: DialogHalf) =>
  rooms[half] - insets[half] - getTokenValue(SCREEN_GUTTER, "space") >= narrowestPane();

/** The half a sheet can stand in: the asked one, else the other, else none. */
export const usableHalf = (
  rooms: HalfRooms,
  insets: SideInsets,
  half: DialogHalf
): DialogHalf | null => {
  const gutter = getTokenValue(SCREEN_GUTTER, "space");
  const other = half === DIALOG_HALF.LEFT ? DIALOG_HALF.RIGHT : DIALOG_HALF.LEFT;
  return [half, other].find((side) => rooms[side] - insets[side] - gutter > 0) ?? null;
};

/** A sheet's side margins in one half, held against the middle. */
export const halfMargins = (
  width: number,
  rooms: HalfRooms,
  insets: SideInsets,
  half: DialogHalf,
  isRTL: boolean
) => {
  const inner = width - rooms[half];
  const outer = Math.max(
    insets[half] + getTokenValue(SCREEN_GUTTER, "space"),
    rooms[half] - narrowestPane()
  );
  return half === DIALOG_HALF.LEFT
    ? sideMargins(outer, inner, isRTL)
    : sideMargins(inner, outer, isRTL);
};

/** How far a dialog draws above gorhom's position: the lift by `factor`. */
// It never passes the container's top.
export const dialogLift = (centring: number, factor: number, position: number) => {
  "worklet";
  return Math.max(0, Math.min(centring * factor, position));
};
