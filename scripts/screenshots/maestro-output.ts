import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

export const findFile = (dir: string, name: string): string | undefined => {
  const hit = readdirSync(dir, { recursive: true, encoding: "utf8" }).find(
    (entry) => path.basename(entry) === name
  );
  return hit === undefined ? undefined : path.join(dir, hit);
};

// Maestro saves screenshots only under its output dir, nested per run, and
// appends `.png`. `run` captures `<stem>.png` into a scratch dir; the file
// then moves to `out`. The earlier `out` waits aside and returns on failure.
export const captureInto = (out: string, run: (scratch: string, stem: string) => void): void => {
  mkdirSync(path.dirname(out), { recursive: true });
  const stem = path.basename(out, ".png");
  const aside = `${out}.prev`;
  rmSync(aside, { force: true });
  if (existsSync(out)) renameSync(out, aside);
  const scratch = mkdtempSync(path.join(path.dirname(out), `.maestro-${stem}-`));
  try {
    run(scratch, stem);
    const shot = findFile(scratch, `${stem}.png`);
    if (!shot) throw new Error(`Maestro did not produce ${out}; check the flow output above`);
    renameSync(shot, out);
    rmSync(aside, { force: true });
  } catch (e) {
    if (existsSync(aside)) renameSync(aside, out);
    throw e;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
};
