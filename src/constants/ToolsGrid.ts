import { DEVICE_CLASS, type DeviceClass } from "@/hooks/useDeviceClass";

/**
 * Columns of the Tools grid per device class. A phone keeps two; a wide window sets all
 * four tools in one row.
 */
export const TOOLS_COLUMNS = { COMPACT: 2, EXPANDED: 4 } as const;

/** The Tools grid's columns for the window's class. */
export const toolsColumns = (device: DeviceClass): number =>
  device === DEVICE_CLASS.EXPANDED ? TOOLS_COLUMNS.EXPANDED : TOOLS_COLUMNS.COMPACT;
