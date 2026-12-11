import {
  SCREENSHOT_READY_LOG,
  SCREENSHOT_STAGE,
  SCREENSHOT_TOKEN_PATTERN,
  type ScreenshotStage,
} from "@/constants/Screenshot";

/** A shot's stage on the device log, with the status bar's clock, HH:mm. */
export type ReadyLine = { token: string; stage: ScreenshotStage; clock?: string };

const CLOCK_FIELD = "clock=";
// HH:mm on a 24-hour clock, 00:00 to 23:59.
const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const STAGES: readonly string[] = Object.values(SCREENSHOT_STAGE);

const isStage = (value: string): value is ScreenshotStage => STAGES.includes(value);

/** Whether a value is a status-bar clock as the app writes it, HH:mm. */
export const isShotClock = (value: unknown): value is string =>
  typeof value === "string" && CLOCK_PATTERN.test(value);

/** The log line: the token, a later stage's name, then the clock. */
export const formatReadyLine = ({ token, stage, clock }: ReadyLine): string =>
  [
    SCREENSHOT_READY_LOG,
    token,
    ...(stage === SCREENSHOT_STAGE.READY ? [] : [stage]),
    ...(clock === undefined ? [] : [`${CLOCK_FIELD}${clock}`]),
  ].join(" ");

/** A log line read back; null for any other line. */
export const parseReadyLine = (line: string): ReadyLine | null => {
  const [tag, token, ...rest] = line.trimEnd().split(" ");
  // The app's tokens match its pattern, so a clock field is never a token.
  if (tag !== SCREENSHOT_READY_LOG || !SCREENSHOT_TOKEN_PATTERN.test(token ?? "")) return null;
  const field = rest.at(-1)?.startsWith(CLOCK_FIELD) ? rest.pop() : undefined;
  const clock = field?.slice(CLOCK_FIELD.length);
  if (clock !== undefined && !isShotClock(clock)) return null;
  const [stage = SCREENSHOT_STAGE.READY, ...extra] = rest;
  if (extra.length > 0 || !isStage(stage)) return null;
  return clock === undefined ? { token, stage } : { token, stage, clock };
};
