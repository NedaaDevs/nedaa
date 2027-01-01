import { createContext } from "react";

import type { AlarmLarge } from "@/utils/alarmLarge";

/** The large layout of the ringing ground a view stands on; null where it keeps a phone's. */
export const AlarmLargeContext = createContext<AlarmLarge | null>(null);
