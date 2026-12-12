import { TextSize, type TextSizeValue } from "@/enums/app";
import { DEVICE_CLASS, type DeviceClass } from "@/hooks/useDeviceClass";

/** Two columns, or one row for all on a wide window at the base size. */
export const prayerGridColumns = (
  device: DeviceClass,
  textSize: TextSizeValue,
  count: number
): number => (device === DEVICE_CLASS.EXPANDED && textSize === TextSize.DEFAULT ? count : 2);

/** Whether the last card sits alone on its row, and so spans it. */
export const spansRow = (index: number, count: number, columns: number): boolean =>
  columns > 1 && index === count - 1 && count % columns === 1;
