import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

const ICONS = readFileSync(join(REPO_ROOT, "src/components/today/prayerIcons.tsx"), "utf8");

/** Each drawn part of a glyph: a path's data or a circle's centre and radius. */
const partsOf = (source: string) => [
  ...[...source.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]),
  ...[...source.matchAll(/cx=\{?"?([\d.]+)"?\}? cy=\{?"?([\d.]+)"?\}? r=\{?"?([\d.]+)/g)].map(
    (match) => `circle ${match[1]} ${match[2]} ${match[3]}`
  ),
];

/** The source of one glyph in prayerIcons.tsx, up to the next glyph. */
const appGlyph = (name: string) => {
  const start = ICONS.indexOf(`const ${name} = glyph(`);
  const end = ICONS.indexOf("));", start);
  return ICONS.slice(start, end);
};

describe("widget glyphs", () => {
  // The widget draws the Today glyphs; a change to one there must reach the widget.
  it.each(["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"])("%s matches the app's", (name) => {
    const asset = `ios/NedaaWidget/Assets.xcassets/glyph.${name.toLowerCase()}.imageset`;
    const svg = readFileSync(join(REPO_ROOT, asset, `glyph.${name.toLowerCase()}.svg`), "utf8");
    const app = partsOf(appGlyph(name));
    expect(app.length).toBeGreaterThan(0);
    expect(partsOf(svg).sort()).toEqual(app.sort());
  });
});
