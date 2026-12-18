import { APP_ROUTE_NAMES } from "@/constants/AppRoutes";
import { LOG_FIELD, type LogEventSpec, type LogFieldSpec } from "@/constants/LogEvents";

/** Written in place of a value the field's kind refuses. */
const REFUSED = "?";
const MAX_FRAMES = 8;
const MAX_MESSAGE = 200;
// Masks backtrack, so a long message is cut before they run.
const MAX_MESSAGE_INPUT = 1000;
const MAX_ROUTE_SEGMENTS = 5;

// `(group)`, `[param]` or `[...rest]`; any other segment must be a route name.
const ROUTE_PATTERN = /^(\([a-z0-9-]+\)|\[(\.\.\.)?[A-Za-z0-9]+\])$/;
const ERROR_TYPE = /^([A-Z][A-Za-z]{0,40}(Error|Exception)|Error)$/;
const ERROR_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const IDENTIFIER = /^[A-Za-z_$][\w$.]*$/;

export type CleanedError = {
  type: string;
  code?: string | number;
  status?: number;
  message: string;
  frames: string[];
  cause?: Omit<CleanedError, "cause" | "frames">;
};

const isRoute = (value: unknown): value is readonly string[] =>
  Array.isArray(value) &&
  value.length <= MAX_ROUTE_SEGMENTS &&
  value.every((s) => typeof s === "string" && (ROUTE_PATTERN.test(s) || APP_ROUTE_NAMES.has(s)));

const formatValue = (spec: LogFieldSpec, value: unknown): string => {
  switch (spec) {
    case LOG_FIELD.NUMBER:
      return Number.isSafeInteger(value) ? String(value) : REFUSED;
    case LOG_FIELD.BOOLEAN:
      return typeof value === "boolean" ? String(value) : REFUSED;
    case LOG_FIELD.ROUTE:
      return isRoute(value) ? `/${value.join("/")}` : REFUSED;
    default:
      return Object.values(spec).includes(value as string) ? (value as string) : REFUSED;
  }
};

// Addresses and paths mask the rest of the line because filenames can contain spaces.
const MESSAGE_MASKS: [RegExp, string][] = [
  [/[a-z][a-z0-9+.-]*:\/\/.*$/i, "<url>"],
  [/(^|[\s(=:,['"`>])[~.]?\/.*$/, "$1<path>"],
  [/\p{Nd}+([.,\u066B]\p{Nd}+)*/gu, "<num>"],
];

/** Masks addresses, paths and digits; the rest stays as written. */
function cleanMessage(text: string): string {
  let out = text.slice(0, MAX_MESSAGE_INPUT).replace(/\s+/g, " ").trim();
  for (const [pattern, mask] of MESSAGE_MASKS) out = out.replace(pattern, mask);
  // The message is written inside double quotes.
  return out.replace(/"/g, "'").slice(0, MAX_MESSAGE);
}

// Hermes and V8 write `at name (file:1:2)`, JSC writes `name@file:1:2`.
const cleanFrame = (line: string): string | null => {
  const position = line.match(/:(\d+):(\d+)\)?\s*$/);
  if (!position) return null;
  const name = line.match(/^\s*at\s+([^\s(]+)\s+\(/)?.[1] ?? line.match(/^([^\s@]+)@/)?.[1];
  const shown = name && IDENTIFIER.test(name) ? name : REFUSED;
  return `${shown}:${position[1]}:${position[2]}`;
};

// A Hermes or V8 frame is indented `at`; a JSC frame is `name@file`.
const FRAME_LINE = /^\s+at\s|^[^\s@]*@/;

/** Frames below the head, which Hermes and V8 write as `Name: message`. */
const cleanStack = (stack: unknown, head: string): string[] => {
  if (typeof stack !== "string") return [];
  const lines = stack.split("\n");
  // The head holds every line of the message, and a line may look like a frame.
  const below = FRAME_LINE.test(lines[0]) ? lines : lines.slice(head.split("\n").length);
  const frames: string[] = [];
  for (const line of below) {
    if (!FRAME_LINE.test(line)) continue;
    const frame = cleanFrame(line);
    if (frame) frames.push(frame);
    if (frames.length === MAX_FRAMES) break;
  }
  return frames;
};

const pick = (from: unknown, key: string): unknown =>
  typeof from === "object" && from !== null ? (from as Record<string, unknown>)[key] : undefined;

const cleanCode = (code: unknown): string | number | undefined => {
  if (Number.isSafeInteger(code)) return code as number;
  return typeof code === "string" && ERROR_CODE.test(code) ? code : undefined;
};

const cleanStatus = (from: unknown): number | undefined => {
  const status = pick(from, "status") ?? pick(from, "statusCode");
  return Number.isInteger(status) && (status as number) >= 100 && (status as number) <= 599
    ? (status as number)
    : undefined;
};

const cleanOne = (error: unknown): Omit<CleanedError, "cause" | "frames"> => {
  const name = error instanceof Error ? error.name : null;
  const message = pick(error, "message");
  const cleaned: Omit<CleanedError, "cause" | "frames"> = {
    type: name === null ? typeof error : ERROR_TYPE.test(name) ? name : "Error",
    message: cleanMessage(typeof message === "string" ? message : String(error)),
  };
  const code = cleanCode(pick(error, "code"));
  if (code !== undefined) cleaned.code = code;
  const status = cleanStatus(error);
  if (status !== undefined) cleaned.status = status;
  return cleaned;
};

/** Type, code, HTTP status, cause, masked message and frames of an error. */
export const cleanError = (error: unknown): CleanedError => {
  const head = `${String(pick(error, "name"))}: ${String(pick(error, "message"))}`;
  const cleaned: CleanedError = {
    ...cleanOne(error),
    frames: cleanStack(pick(error, "stack"), head),
  };
  const cause = pick(error, "cause");
  if (cause !== undefined && cause !== null) cleaned.cause = cleanOne(cause);
  return cleaned;
};

const errorFields = (prefix: string, e: Omit<CleanedError, "cause" | "frames">): string[] => [
  `${prefix}.type=${e.type}`,
  ...(e.code !== undefined ? [`${prefix}.code=${e.code}`] : []),
  ...(e.status !== undefined ? [`${prefix}.status=${e.status}`] : []),
  `${prefix}.message="${e.message}"`,
];

export const formatLogError = (error: unknown): string => {
  const cleaned = cleanError(error);
  const parts = errorFields("error", cleaned);
  if (cleaned.cause) parts.push(...errorFields("cause", cleaned.cause));
  return [parts.join(" "), ...cleaned.frames.map((frame) => `  at ${frame}`)].join("\n");
};

/** The name, each declared field, then the error and its frames. */
export const formatEvent = (
  spec: LogEventSpec,
  fields: Readonly<Record<string, unknown>>,
  error?: unknown
): string => {
  const parts = [spec.name];
  for (const [key, kind] of Object.entries(spec.fields)) {
    parts.push(`${key}=${formatValue(kind, fields[key])}`);
  }
  if (error === undefined) return parts.join(" ");
  return `${parts.join(" ")} ${formatLogError(error)}`;
};
