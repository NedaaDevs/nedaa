/** The tools More opens from a tile. */
export const TOOL_ID = {
  COMPASS: "compass",
  HIJRI_CALENDAR: "hijri-calendar",
  QADA: "qada",
  UMRAH_GUIDE: "umrah-guide",
} as const;
export type ToolId = (typeof TOOL_ID)[keyof typeof TOOL_ID];
