import {
  LAUNCH_KIND,
  LAUNCH_READ,
  LOG_AREA,
  LOG_EVENT,
  LOG_FIELD,
  LOG_LEVEL,
  type LogEventFields,
  type LogEventSpec,
} from "@/constants/LogEvents";
import type { AppLogger } from "@/utils/appLogger";
import { formatEvent } from "@/utils/logEvent";

// The type check is the test: each `@ts-expect-error` fails `tsc` once the
// call it marks starts to compile.
declare const event: typeof AppLogger.event;

type Counted = Omit<LogEventSpec, "fields"> & { fields: { count: typeof LOG_FIELD.NUMBER } };

export const typeChecks = () => {
  event(LOG_EVENT.LAUNCH_STARTED, { kind: LAUNCH_KIND.FOREGROUND, pid: 1 });
  event(LOG_EVENT.CRASH_UNHANDLED_REJECTION, {}, new Error("x"));

  // @ts-expect-error a field the event does not declare
  event(LOG_EVENT.LAUNCH_STARTED, { kind: LAUNCH_KIND.FOREGROUND, pid: 1, city: "x" });

  const withPlace = { kind: LAUNCH_KIND.FOREGROUND, pid: 1, place: "x" };
  // @ts-expect-error the same, passed through a variable
  event(LOG_EVENT.LAUNCH_STARTED, withPlace);

  // @ts-expect-error a word outside the field's set
  event(LOG_EVENT.LAUNCH_STARTED, { kind: "sideways", pid: 1 });

  // @ts-expect-error a declared field left out
  event(LOG_EVENT.LAUNCH_SOURCE, { tap: true, alarm: false });

  // @ts-expect-error text in a yes-or-no field
  event(LOG_EVENT.LAUNCH_SOURCE, { tap: "yes", alarm: false, read: LAUNCH_READ.ANSWERED });

  event(LOG_EVENT.SCREEN_SHOWN, { route: ["settings", "alarm", "[type]"] });
  // @ts-expect-error a concrete path in place of the route's segments
  event(LOG_EVENT.SCREEN_SHOWN, { route: "/location/makkah" });

  const inline = { name: "place.riyadh", area: LOG_AREA.APP, level: LOG_LEVEL.INFO, fields: {} };
  // @ts-expect-error an event that is not in LOG_EVENT
  event(inline, {});

  const borrowed = { ...LOG_EVENT.CRASH_UNHANDLED_REJECTION, fields: { city: { R: "riyadh" } } };
  // @ts-expect-error a spec of its own that borrows an event's name
  event(borrowed, { city: "riyadh" });

  const counted: LogEventFields<Counted> = { count: 12 };
  // @ts-expect-error text in a number field
  const asText: LogEventFields<Counted> = { count: "21.4225" };
  return [counted, asText];
};

const formatTypedFields = <E extends LogEventSpec>(spec: E, fields: LogEventFields<E>): string =>
  formatEvent(spec, fields);

it("formats catalog-typed fields without a type assertion", () => {
  const spec = LOG_EVENT.LAUNCH_SOURCE;
  const fields: LogEventFields<typeof spec> = {
    tap: true,
    alarm: false,
    read: LAUNCH_READ.ANSWERED,
  };

  expect(formatTypedFields(spec, fields)).toBe(
    `${spec.name} tap=true alarm=false read=${LAUNCH_READ.ANSWERED}`
  );
});

it("is checked by the type checker", () => {
  expect(typeChecks).toBeInstanceOf(Function);
});
