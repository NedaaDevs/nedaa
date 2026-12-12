import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ScreenshotTheme } from "@/constants/Screenshot";
import { isFilm, shotFile, shotsByTheme, type Shot } from "./shots.ts";

/** One framed device to write: the raw it frames and its file name. */
export type FrameJob = Readonly<{ raw: string; name: string }>;

/** A frame's file name, from what it shows. */
export const frameName = (job: {
  screen: string;
  platform: string;
  locale: string;
  theme: string;
}): string => `frame-${job.screen}-${job.platform}-${job.locale}-${job.theme}.png`;

// The frame folder: `--out` if given, else `fallback`. Absolute only: the
// script runs from its own folder, so a relative one would mislead.
export const frameOutDir = (flag: string | undefined, fallback: string): string => {
  if (flag === undefined) return fallback;
  const dir = flag.trim();
  if (dir === "" || !path.isAbsolute(dir)) {
    throw new Error(`--out takes an absolute folder, not "${flag}"`);
  }
  return path.resolve(dir);
};

// Renders each job into `outDir` and nowhere else; returns the files written.
// Every name is checked before the first render.
export const writeFrames = async (
  jobs: readonly FrameJob[],
  outDir: string,
  render: (raw: string) => Promise<Buffer>
): Promise<string[]> => {
  const outs = jobs.map((job) => {
    const out = path.resolve(outDir, job.name);
    if (path.dirname(out) !== path.resolve(outDir)) {
      throw new Error(`Frame name ${job.name} leaves ${outDir}`);
    }
    return out;
  });
  const written: string[] = [];
  for (const [i, job] of jobs.entries()) {
    const buf = await render(job.raw);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outs[i], buf);
    written.push(outs[i]);
  }
  return written;
};

// Frames of named stills from shots.ts, read from where the shots command saved
// them. A pinned shot keeps its own theme, as it was captured.
export const shotFrameJobs = (
  shots: readonly Shot[],
  ids: readonly string[],
  where: Readonly<{
    platform: string;
    devices: readonly string[];
    locales: readonly string[];
    themes: readonly ScreenshotTheme[];
  }>,
  rawDir: string
): FrameJob[] => {
  const unknown = ids.filter((id) => !shots.some((shot) => shot.id === id));
  if (unknown.length > 0) throw new Error(`Unknown shot: ${unknown.join(", ")}`);
  const named = shots.filter((shot) => ids.includes(shot.id));
  const films = named.filter(isFilm).map((shot) => shot.id);
  if (films.length > 0) throw new Error(`Not a still, a film: ${films.join(", ")}`);
  const { platform } = where;
  return where.devices.flatMap((device) =>
    shotsByTheme(named, where.themes).flatMap(({ theme, shots: inTheme }) =>
      inTheme.flatMap((shot) =>
        where.locales.map((locale) => ({
          raw: path.join(rawDir, shotFile(shot, { platform, locale, theme, device })),
          name: frameName({ screen: shot.id, platform, locale, theme }),
        }))
      )
    )
  );
};
