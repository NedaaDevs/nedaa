// The design system package: the only app file reading its JSON. Plain JSON
// imports, so tamagui.config.ts can load it in Node as well as in Metro.

import dark from "@nedaa/design-system/theme/dark.json";
import light from "@nedaa/design-system/theme/light.json";

export const DESIGN_LIGHT = light;
export const DESIGN_DARK = dark;

export type DesignTheme = typeof DESIGN_LIGHT | typeof DESIGN_DARK;

type SemanticKey = keyof typeof light.semantic & keyof typeof dark.semantic;

/** A semantic colour both themes declare. */
export type ColourKey = Extract<SemanticKey, `color.${string}`>;
export type SkyKey = Extract<SemanticKey, `sky.${string}`>;

/** The sky no phase claims; the others' fallback. */
export const PLAIN_SKY = "sky.plain" satisfies SkyKey;

/** A gradient stop: colour, then offset from 0 to 1. */
export type DesignStop = readonly [color: string, offset: number];

const FIELD = { STRING: "string", NUMBER: "number", STOPS: "stops" } as const;
type Field = (typeof FIELD)[keyof typeof FIELD];

type FieldValue = { string: string; number: number; stops: readonly DesignStop[] };

/** Each layer type's fields. A disc's `right` and `top` place its centre. */
const LAYER_FIELDS = {
  fill: { color: FIELD.STRING },
  linear: { angle: FIELD.NUMBER, stops: FIELD.STOPS },
  ellipse: {
    cx: FIELD.NUMBER,
    cy: FIELD.NUMBER,
    rx: FIELD.NUMBER,
    ry: FIELD.NUMBER,
    stops: FIELD.STOPS,
  },
  wash: { stops: FIELD.STOPS },
  disc: {
    right: FIELD.NUMBER,
    top: FIELD.NUMBER,
    radius: FIELD.NUMBER,
    fade: FIELD.NUMBER,
    color: FIELD.STRING,
  },
} as const satisfies Record<string, Record<string, Field>>;

export type DesignLayerType = keyof typeof LAYER_FIELDS;

type FieldsOf<T extends DesignLayerType> = (typeof LAYER_FIELDS)[T];

type Shape<T extends DesignLayerType> = { readonly type: T } & {
  readonly [K in keyof FieldsOf<T>]: FieldValue[FieldsOf<T>[K] & Field];
};

/** One sky layer, back to front. */
export type DesignLayer = { [T in DesignLayerType]: Shape<T> }[DesignLayerType];

export type LayerOf<T extends DesignLayerType> = Extract<DesignLayer, { type: T }>;

const isStop = (value: unknown): value is DesignStop =>
  Array.isArray(value) &&
  value.length === 2 &&
  typeof value[0] === "string" &&
  typeof value[1] === "number" &&
  value[1] >= 0 &&
  value[1] <= 1;

const FIELD_CHECK: Record<Field, (value: unknown) => boolean> = {
  [FIELD.STRING]: (value) => typeof value === "string",
  [FIELD.NUMBER]: (value) => typeof value === "number",
  [FIELD.STOPS]: (value) => Array.isArray(value) && value.length > 0 && value.every(isStop),
};

const isLayerType = (type: unknown): type is DesignLayerType =>
  typeof type === "string" && Object.hasOwn(LAYER_FIELDS, type);

const isLayer = (value: unknown): value is DesignLayer => {
  if (typeof value !== "object" || value === null || !("type" in value)) return false;
  if (!isLayerType(value.type)) return false;
  const fields = new Map(Object.entries(value));
  return Object.entries(LAYER_FIELDS[value.type]).every(([name, field]) =>
    FIELD_CHECK[field](fields.get(name))
  );
};

const themeName = (theme: DesignTheme) => theme.theme.name;

export const designColour = (theme: DesignTheme, key: ColourKey): string => {
  const value: unknown = theme.semantic[key];
  if (typeof value !== "string") throw new Error(`${themeName(theme)} ${key}: not a colour`);
  return value;
};

export const skyLayers = (theme: DesignTheme, key: SkyKey): readonly DesignLayer[] => {
  const layers: unknown = theme.semantic[key]?.layers;
  if (!Array.isArray(layers)) throw new Error(`${themeName(theme)} ${key}: no layers`);
  const bad = layers.findIndex((layer) => !isLayer(layer));
  if (bad !== -1) throw new Error(`${themeName(theme)} ${key}: layer ${bad} is malformed`);
  return layers.filter(isLayer);
};

/** A sky's layers of one type, back to front; throws unless `count`. */
export const layersOf = <T extends DesignLayerType>(
  theme: DesignTheme,
  key: SkyKey,
  type: T,
  count: number
): readonly LayerOf<T>[] => {
  const found = skyLayers(theme, key).filter((layer): layer is LayerOf<T> => layer.type === type);
  if (found.length !== count) {
    throw new Error(
      `${themeName(theme)} ${key}: ${found.length} ${type} layers, expected ${count}`
    );
  }
  return found;
};

/** A sky's one layer of `type`. */
export const layerOf = <T extends DesignLayerType>(theme: DesignTheme, key: SkyKey, type: T) =>
  layersOf(theme, key, type, 1)[0];
