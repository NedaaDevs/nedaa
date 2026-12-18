import {
  BOOKING_LOG_EVENT,
  type BookedAlert,
  type BookingKind,
  type BookingReason,
  type BookingRefusal,
} from "@/constants/logEvents/booking";
import { AppLogger } from "@/utils/appLogger";

type Refused = { alert: BookedAlert; code: BookingRefusal; count: number; error?: unknown };

export type RefusalTally = {
  add: (alert: BookedAlert, code: BookingRefusal, error?: unknown) => void;
  /** Refusals counted so far. */
  total: () => number;
  /** Writes one line for each alert and cause, then starts over. */
  flush: () => void;
};

/** Counts refusals by alert and cause, keeping the first error of each. */
export const createRefusalTally = (kind: BookingKind): RefusalTally => {
  const byCause = new Map<string, Refused>();
  return {
    add: (alert, code, error) => {
      const key = `${alert}:${code}`;
      const seen = byCause.get(key);
      if (seen) seen.count++;
      else byCause.set(key, { alert, code, count: 1, error });
    },
    total: () => [...byCause.values()].reduce((sum, r) => sum + r.count, 0),
    flush: () => {
      for (const { alert, code, count, error } of byCause.values()) {
        AppLogger.event(BOOKING_LOG_EVENT.ALERTS_BOOK_REFUSED, { kind, alert, code, count }, error);
      }
      byCause.clear();
    },
  };
};

type ReminderRun = { wanted: number; booked: number; refusals: RefusalTally };

/** Writes a reminder run: its slots are kept from the iOS cut. */
export const logReminderRun = (
  kind: BookingKind,
  reason: BookingReason,
  { wanted, booked, refusals }: ReminderRun
): void => {
  AppLogger.event(BOOKING_LOG_EVENT.ALERTS_BOOKED, {
    kind,
    reason,
    wanted,
    booked,
    cut: 0,
    refused: refusals.total(),
    fired: 0,
    reopen: false,
    hours: 0,
  });
  refusals.flush();
};
