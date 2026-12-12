import { readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const NUMBERED_SHOT = /^\d{2}-[a-z0-9.-]+\.png$/;

// Deletes the numbered store shots in `dir` that end in `suffix` and are not in
// `keep`, so a held-back or renumbered screen does not ship from an old run.
export const sweepStale = (
  dir: string,
  opts: { suffix: string; keep: readonly string[] }
): string[] => {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const keep = new Set(opts.keep);
  const stale = entries
    .filter((name) => NUMBERED_SHOT.test(name) && name.endsWith(`${opts.suffix}.png`))
    .filter((name) => !keep.has(name))
    .map((name) => path.join(dir, name))
    .filter((file) => statSync(file).isFile());
  for (const file of stale) rmSync(file);
  return stale;
};
