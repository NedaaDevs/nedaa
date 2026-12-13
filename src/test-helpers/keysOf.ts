// An object's own keys, typed by a guard: Object.keys gives plain strings.
export const keysOf = <T extends object>(object: T): Extract<keyof T, string>[] =>
  Object.keys(object).filter((key): key is Extract<keyof T, string> => key in object);
