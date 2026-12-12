/** The value of a list flag that means every valid value. */
export const ALL = "all";

/** The command `--list` stands for. */
export const LIST_COMMAND = "list";

export type Args = { command: string | undefined; flags: Record<string, string> };

const FLAG = /^--(\w[\w-]*)(?:=(.*))?$/;

/** Reads `<command> --key=value --switch`; a bare switch reads "true". */
export const parseArgs = (argv: readonly string[]): Args => {
  const [first, ...rest] = argv;
  const isList = first === `--${LIST_COMMAND}`;
  const command = isList ? LIST_COMMAND : first?.startsWith("--") ? undefined : first;
  const flags: Record<string, string> = {};
  for (const arg of command === undefined ? argv : rest) {
    const match = arg.match(FLAG);
    if (!match) throw new Error(`Cannot read the argument ${arg}. Flags look like --name=value`);
    flags[match[1]] = match[2] ?? "true";
  }
  return { command, flags };
};

/** A comma list's names in order, trimmed, without blanks or repeats. */
export const splitList = (value: string): string[] => [
  ...new Set(
    value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
  ),
];

const unknown = (name: string, values: readonly string[], valid: readonly string[]): Error =>
  new Error(`Unknown --${name}: ${values.join(", ")}. Valid: ${valid.join(", ")}`);

// A list flag: absent gives `fallback`, `all` every valid value, a comma list
// its values in order. A value outside `valid` throws, naming the valid ones.
export const pickList = <T extends string>(
  name: string,
  value: string | undefined,
  valid: readonly T[],
  fallback: readonly T[]
): T[] => {
  if (value === undefined) return [...fallback];
  if (value.trim() === ALL) return [...valid];
  const names = splitList(value);
  if (names.length === 0) throw new Error(`--${name} names nothing`);
  const isValid = (part: string): part is T => (valid as readonly string[]).includes(part);
  const bad = names.filter((part) => !isValid(part));
  if (bad.length > 0) throw unknown(name, bad, [...valid, ALL]);
  return names.filter(isValid);
};

/** A one-value flag: absent gives `fallback`; an unknown value throws. */
export const pickOne = <T extends string>(
  name: string,
  value: string | undefined,
  valid: readonly T[],
  fallback: T
): T => {
  if (value === undefined) return fallback;
  const match = valid.find((option) => option === value);
  if (match === undefined) throw unknown(name, [value], valid);
  return match;
};

/** A flag in whole seconds, returned in ms; absent gives `fallbackMs`. */
export const pickSeconds = (
  name: string,
  value: string | undefined,
  fallbackMs: number
): number => {
  if (value === undefined) return fallbackMs;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`--${name} takes a positive whole number of seconds, not "${value}"`);
  }
  const ms = Number(value) * 1000;
  if (!Number.isSafeInteger(ms)) {
    throw new Error(`--${name} is too large: "${value}" seconds`);
  }
  return ms;
};
