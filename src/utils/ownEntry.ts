// Stored ids are data: `constructor` or `__proto__` must stay plain keys.

/** A record's own entry for a key; never an inherited `constructor`. */
export const ownEntry = <T>(record: Partial<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** The record without the key. */
export const withoutEntry = <T>(
  record: Partial<Record<string, T>>,
  key: string
): Partial<Record<string, T>> =>
  Object.fromEntries(Object.entries(record).filter(([own]) => own !== key));

/** The record with the key set; even `__proto__` stays an own key. */
export const withEntry = <T>(
  record: Partial<Record<string, T>>,
  key: string,
  value: T
): Partial<Record<string, T>> =>
  Object.fromEntries([...Object.entries(withoutEntry(record, key)), [key, value]]);
