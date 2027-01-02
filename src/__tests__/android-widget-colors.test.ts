import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import dark from "@nedaa/design-system/theme/dark.json";
import light from "@nedaa/design-system/theme/light.json";

import { REPO_ROOT } from "@/test-helpers/routeTree";

const RES_PATH = "android/app/src/main/res";

const COLORS_PATH = join(
  "android/app/src/main/java/dev/nedaa/android/widgets/common",
  "SkyParts.kt"
);

/** Each SkyColors ink and the package key it copies. */
const INK = {
  fg: "color.ink",
  mutedSky: "color.ink-muted-on-sky",
  muted: "color.ink-muted",
  accent: "color.accent",
  accentText: "color.accent-text",
} as const;

/** Each faded colour, its solid base and its alpha. */
const FADED = [
  ["pastFg", "fg", "9E"],
  ["pastMutedSky", "mutedSky", "9E"],
  ["pastMuted", "muted", "9E"],
  ["track", "fg", "2E"],
] as const;

const token = (theme: typeof light | typeof dark, key: string): string => {
  const value = (theme.semantic as Record<string, unknown>)[key];
  if (typeof value !== "string") throw new Error(`${key} is not a colour`);
  return value.replace("#", "").toUpperCase();
};

const source = readFileSync(join(REPO_ROOT, COLORS_PATH), "utf8");

/** The day and night ARGB literals of one SkyColors value. */
const pair = (name: string): { day: string; night: string } => {
  const match = new RegExp(
    `val ${name} = Ink\\(day = Color\\(0x(\\w{8})\\), night = Color\\(0x(\\w{8})\\)\\)`
  ).exec(source);
  if (!match) throw new Error(`SkyColors.${name} not found`);
  return { day: match[1], night: match[2] };
};

describe("Android widget sky colours", () => {
  it.each(Object.entries(INK))("%s copies %s in light and dark", (name, key) => {
    expect(pair(name)).toEqual({
      day: `FF${token(light, key)}`,
      night: `FF${token(dark, key)}`,
    });
  });

  it.each(FADED)("%s is %s at alpha %s", (name, base, alpha) => {
    const solid = pair(base);
    expect(pair(name)).toEqual({
      day: `${alpha}${solid.day.slice(2)}`,
      night: `${alpha}${solid.night.slice(2)}`,
    });
  });
});

/** Each colour resource of the shade card and the package key it copies. */
const RESOURCE_INK = {
  notification_prayer_lit: "color.accent-soft",
  notification_prayer_lit_text: "color.accent-text",
} as const;

/** Each corner radius in a drawable and the package key it copies. */
const RESOURCE_RADIUS = {
  notification_prayer_lit: "radius.control",
} as const;

/** The RGB of one colour resource in a values folder. */
const resourceColor = (folder: string, name: string): string => {
  const xml = readFileSync(join(REPO_ROOT, RES_PATH, folder, "colors.xml"), "utf8");
  const match = new RegExp(`<color name="${name}">#(\\w{6})</color>`).exec(xml);
  if (!match) throw new Error(`${folder}/${name} not found`);
  return match[1].toUpperCase();
};

describe("Android widget colour resources", () => {
  it.each(Object.entries(RESOURCE_INK))("%s copies %s in light and dark", (name, key) => {
    expect({
      day: resourceColor("values", name),
      night: resourceColor("values-night", name),
    }).toEqual({
      day: token(light, key),
      night: token(dark, key),
    });
  });

  it.each(Object.entries(RESOURCE_RADIUS))("%s's corners copy %s", (name, key) => {
    const xml = readFileSync(join(REPO_ROOT, RES_PATH, "drawable", `${name}.xml`), "utf8");
    const radius = /android:radius="(\d+)dp"/.exec(xml)?.[1];
    expect(`${radius}px`).toEqual((light.semantic as Record<string, unknown>)[key]);
  });
});

/** The picker previews: static layouts the launcher draws before a widget is placed. */
const LAYOUT_PATH = join(RES_PATH, "layout");

const previews = readdirSync(join(REPO_ROOT, LAYOUT_PATH)).filter((file) =>
  /^widget_\w+_picker\.xml$/.test(file)
);

const previewXml = (file: string): string =>
  readFileSync(join(REPO_ROOT, LAYOUT_PATH, file), "utf8").replace(/<!--[\s\S]*?-->/g, "");

/** Every attribute value of a preview. */
const values = (file: string): string[] =>
  [...previewXml(file).matchAll(/android:\w+="([^"]*)"|style="([^"]*)"/g)].map(
    (match) => match[1] ?? match[2]
  );

/** The resources of one type that the previews read. */
const used = (type: string): string[] => [
  ...new Set(
    previews.flatMap((file) =>
      values(file)
        .filter((value) => value.startsWith(`@${type}/`))
        .map((value) => value.slice(type.length + 2))
    )
  ),
];

/** Each preview colour: the package key it copies and its alpha. */
const PREVIEW_INK = {
  widget_ink: ["color.ink", "FF"],
  widget_ink_muted_sky: ["color.ink-muted-on-sky", "FF"],
  widget_accent: ["color.accent", "FF"],
  widget_accent_text: ["color.accent-text", "FF"],
  widget_ink_past: ["color.ink", "9E"],
  widget_ink_muted_sky_past: ["color.ink-muted-on-sky", "9E"],
  widget_track: ["color.ink", "2E"],
} as const;

/** The ARGB of one colour resource, with FF for an opaque one. */
const argb = (folder: string, name: string): string => {
  const xml = readFileSync(join(REPO_ROOT, RES_PATH, folder, "colors.xml"), "utf8");
  const match = new RegExp(`<color name="${name}">#(\\w{6}|\\w{8})</color>`).exec(xml);
  if (!match) throw new Error(`${folder}/${name} not found`);
  const value = match[1].toUpperCase();
  return value.length === 6 ? `FF${value}` : value;
};

/** A package colour as ARGB: the package writes #RRGGBB or #RRGGBBAA. */
const packageArgb = (value: string): string => {
  const hex = value.replace("#", "").toUpperCase();
  return hex.length === 6 ? `FF${hex}` : `${hex.slice(6)}${hex.slice(0, 6)}`;
};

/** The ARGB colours a drawable draws with. */
const drawableColours = (folder: string, name: string): string[] => {
  const xml = readFileSync(join(REPO_ROOT, RES_PATH, folder, `${name}.xml`), "utf8");
  return [...xml.matchAll(/="#(\w{6}|\w{8})"/g)].map(([, hex]) =>
    hex.length === 6 ? `FF${hex.toUpperCase()}` : hex.toUpperCase()
  );
};

type Layer = { type: string; color?: string; stops?: [string, number][] };

/** Each layer of a package sky as the ARGB colours it may draw; a disc fades to clear. */
const skyLayers = (theme: typeof light | typeof dark, sky: string): string[][] => {
  const layers = ((theme.semantic as Record<string, unknown>)[`sky.${sky}`] as { layers: Layer[] })
    .layers;
  return layers.map((layer) => {
    if (layer.stops) return layer.stops.map(([color]) => packageArgb(color));
    const solid = packageArgb(layer.color ?? "");
    return layer.type === "disc" ? [solid, `00${solid.slice(2)}`] : [solid];
  });
};

/** Whether [colour] lies, channel by channel, inside the range one layer's stops span. */
const within = (colour: string, stops: string[]): boolean =>
  [0, 2, 4, 6].every((at) => {
    const channel = (hex: string) => parseInt(hex.slice(at, at + 2), 16);
    const range = stops.map(channel);
    return channel(colour) >= Math.min(...range) && channel(colour) <= Math.max(...range);
  });

const SKIES = ["plain", "dawn", "asr", "maghrib"] as const;

describe("Android widget picker previews", () => {
  it("are the six the picker shows", () => {
    const shown = readdirSync(join(REPO_ROOT, RES_PATH, "xml"))
      .map((file) => readFileSync(join(REPO_ROOT, RES_PATH, "xml", file), "utf8"))
      .flatMap((xml) => /android:previewLayout="@layout\/(\w+)"/.exec(xml)?.[1] ?? []);
    expect(shown.map((name) => `${name}.xml`).sort()).toEqual([...previews].sort());
    expect(previews).toHaveLength(6);
  });

  it.each(previews)("%s reads only resources, never a literal colour or size", (file) => {
    const xml = previewXml(file);
    expect(xml).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
    expect(
      values(file).filter((value) => /^\d+(\.\d+)?(dp|sp|px)$/.test(value) && value !== "0dp")
    ).toEqual([]);
    const references = values(file).filter((value) => /^[@?]/.test(value));
    expect(
      references.filter(
        (value) =>
          !/^@(color|dimen|drawable|string)\/\w+$/.test(value) &&
          value !== "@android:id/background" &&
          value !== "?android:attr/progressBarStyleHorizontal"
      )
    ).toEqual([]);
  });

  it("use only colours that copy a package key in light and dark", () => {
    expect(used("color").filter((name) => !(name in PREVIEW_INK))).toEqual([]);
  });

  it.each(Object.entries(PREVIEW_INK))("%s copies %s at its alpha", (name, [key, alpha]) => {
    expect({ day: argb("values", name), night: argb("values-night", name) }).toEqual({
      day: `${alpha}${token(light, key)}`,
      night: `${alpha}${token(dark, key)}`,
    });
  });

  it("draw the lit row in the accent's soft fill and ring", () => {
    expect(
      used("drawable").filter((name) => !/^widget_(sky_\w+|row_lit|glyph_\w+)$/.test(name))
    ).toEqual([]);
    for (const [folder, theme] of [
      ["drawable", light],
      ["drawable-night", dark],
    ] as const) {
      expect(drawableColours(folder, "widget_row_lit")).toEqual([
        packageArgb(token(theme, "color.accent-soft")),
        packageArgb(token(theme, "color.accent-ring")),
      ]);
    }
  });

  it.each(
    SKIES.flatMap((sky) => [
      [sky, "drawable", "light"] as const,
      [sky, "drawable-night", "dark"] as const,
    ])
  )("the %s sky in %s draws the package's %s stops", (sky, folder, name) => {
    const layers = skyLayers(name === "light" ? light : dark, sky);
    const exact = new Set(layers.flat());
    const stray = drawableColours(folder, `widget_sky_${sky}`).filter(
      (colour) => !exact.has(colour) && !layers.some((stops) => within(colour, stops))
    );
    expect(stray).toEqual([]);
  });

  it.each(["plain", "maghrib"])("the dark %s sky is drawable-night's own", (sky) => {
    expect(drawableColours("drawable", `widget_sky_${sky}_dark`)).toEqual(
      drawableColours("drawable-night", `widget_sky_${sky}`)
    );
  });

  it("read strings that exist in English and Arabic", () => {
    const names = (folder: string): Set<string> =>
      new Set(
        readdirSync(join(REPO_ROOT, RES_PATH, folder))
          .filter((file) => file.endsWith(".xml"))
          .flatMap((file) => [
            ...readFileSync(join(REPO_ROOT, RES_PATH, folder, file), "utf8").matchAll(
              /<string name="(\w+)"/g
            ),
          ])
          .map((match) => match[1])
      );
    for (const folder of ["values", "values-ar"]) {
      const defined = names(folder);
      expect(used("string").filter((name) => !defined.has(name))).toEqual([]);
    }
  });
});
