import { PRAYER_CARD_LAYOUT, type PrayerCardLayout } from "@/constants/PrayerCard";
import { TextSize, type TextSizeValue } from "@/enums/app";
import { DEVICE_CLASS, type DeviceClass } from "@/hooks/useDeviceClass";

/** Only the base size leaves a card room to set more on one line. */
const atBaseSize = (textSize: TextSizeValue): boolean => textSize === TextSize.DEFAULT;

/** Where the grid draws: the window's class, and whether its pane has another beside it. */
export type PrayerGridRoom = { device: DeviceClass; paired: boolean };

/**
 * Two columns, or one row for all on a wide window at the base size. A pane
 * beside another is a phone page's width, so it keeps two columns.
 */
export const prayerGridColumns = (
  { device, paired }: PrayerGridRoom,
  textSize: TextSizeValue,
  count: number
): number => (device === DEVICE_CLASS.EXPANDED && !paired && atBaseSize(textSize) ? count : 2);

/** Whether the last card sits alone on its row, and so spans it. */
export const spansRow = (index: number, count: number, columns: number): boolean =>
  columns > 1 && index === count - 1 && count % columns === 1;

/** A card's layout; the lone last card joins two columns while its line has room. */
export const prayerCardLayout = (
  index: number,
  count: number,
  columns: number,
  textSize: TextSizeValue
): PrayerCardLayout => {
  if (columns > 2) return PRAYER_CARD_LAYOUT.STACKED;
  return spansRow(index, count, columns) && atBaseSize(textSize)
    ? PRAYER_CARD_LAYOUT.JOINED
    : PRAYER_CARD_LAYOUT.CELL;
};
