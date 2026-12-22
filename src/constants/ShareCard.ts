// The shared verse image: its sizes, its ready-made looks and the type that
// fills it. Every length is in pixels of the exported image.

import { BRIGHTNESS } from "@/constants/Palette";
import { PHASE } from "@/constants/Phase";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import {
  QuranTheme,
  ShareLook,
  ShareLookFamily,
  ShareSize,
  type ShareLookFamilyType,
  type ShareLookType,
  type ShareSizeType,
} from "@/enums/quran";
import { skyScene, type SceneLinear } from "@/utils/sky";

/** A rect in image pixels. */
export type ShareBox = { x: number; y: number; w: number; h: number };

/** An output image; every length is in image pixels. */
export type ShareCanvas = {
  w: number;
  h: number;
  /** Where the verse sits. */
  box: ShareBox;
  /** The mark and reference line, its baseline `bottom` above the edge. */
  foot: { bottom: number; fontSize: number; logo: number };
  /** The "1/2" counter, `top` below the edge and `inset` from the end side. */
  counter: { top: number; inset: number };
};

// Story keeps its top 250 and bottom 260 clear for the apps' own controls.
export const SHARE_CANVAS: Record<ShareSizeType, ShareCanvas> = {
  [ShareSize.SQUARE]: {
    w: 1080,
    h: 1080,
    box: { x: 96, y: 110, w: 888, h: 810 },
    foot: { bottom: 62, fontSize: 34, logo: 54 },
    counter: { top: 52, inset: 96 },
  },
  [ShareSize.STORY]: {
    w: 1080,
    h: 1920,
    box: { x: 96, y: 250, w: 888, h: 1370 },
    foot: { bottom: 150, fontSize: 40, logo: 64 },
    counter: { top: 150, inset: 96 },
  },
  [ShareSize.WIDE]: {
    w: 1920,
    h: 1080,
    box: { x: 365, y: 90, w: 1190, h: 830 },
    foot: { bottom: 62, fontSize: 34, logo: 54 },
    counter: { top: 52, inset: 110 },
  },
};

export const SHARE_SIZES = [ShareSize.SQUARE, ShareSize.STORY, ShareSize.WIDE] as const;

/** Flowing verse text: the largest size, the floor, the step between them. */
export const FLOW_TYPE = { max: 74, floor: 40, step: 2, lineHeight: 1.95 } as const;

// Hafs advance in ems, fitted to 383 shaped words; marks have no width.
// A line lands within 10% of it, so `slack` keeps a tenth spare.
export const HAFS_ADVANCE = { perLetter: 0.356, perWord: 0.016, space: 0.22, slack: 1.1 } as const;

/** Readability targets: the verse, the reference line. */
export const SHARE_CONTRAST = { verse: 7, reference: 4.5 } as const;

/** The two inks a background may take when it has no paired text colour. */
export const SHARE_INK = { light: "#FFFFFF", dark: "#101B24" } as const;

/** The heaviest scrim allowed behind the text. */
export const SCRIM_CAP = 0.85;

/** The scrim starts this far above the verse and runs to the bottom edge. */
export const SCRIM_LEAD = 90;

export type SharePaint =
  { kind: "solid"; color: string } | { kind: "linear"; angle: number; stops: SceneLinear["stops"] };

export type ShareLookSpec = {
  family: ShareLookFamilyType;
  paint: SharePaint;
  /** A text colour paired with the background; absent, it is measured. */
  ink?: string;
  /** The reference line's own colour, when it differs from the ink. */
  reference?: string;
};

const paper = (theme: (typeof QuranTheme)[keyof typeof QuranTheme]): ShareLookSpec => {
  const c = QURAN_THEME_COLORS[theme];
  return {
    family: ShareLookFamily.PAPER,
    paint: { kind: "solid", color: c.background },
    ink: c.textTint ?? c.headerColor,
    reference: c.headerColor,
  };
};

const colour = (color: string, ink: string): ShareLookSpec => ({
  family: ShareLookFamily.COLOUR,
  paint: { kind: "solid", color },
  ink,
});

const sky = (base: SceneLinear): ShareLookSpec => ({
  family: ShareLookFamily.SKY,
  paint: { kind: "linear", angle: base.angle, stops: base.stops },
});

export const SHARE_LOOKS: Record<ShareLookType, ShareLookSpec> = {
  [ShareLook.CREAM]: paper(QuranTheme.SEPIA),
  [ShareLook.WHITE]: paper(QuranTheme.LIGHT),
  [ShareLook.NIGHT_PAPER]: paper(QuranTheme.NEDAA_DARK),
  [ShareLook.TEAL]: colour("#0F4C5C", "#F4EBDD"),
  [ShareLook.OLIVE]: colour("#3D4E33", "#F3EEDC"),
  [ShareLook.INDIGO]: colour("#25305C", "#F1ECE2"),
  [ShareLook.ROSE]: colour("#EBCBC0", "#3A1F1A"),
  [ShareLook.SAGE]: colour("#D3DFCF", "#1E2B22"),
  [ShareLook.SAND]: colour("#E9D6B2", "#3B2A14"),
  [ShareLook.DAWN]: sky(skyScene(BRIGHTNESS.LIGHT, PHASE.DAWN).base),
  [ShareLook.MORNING]: sky(skyScene(BRIGHTNESS.LIGHT, PHASE.DAY).base),
  [ShareLook.AFTERNOON]: sky(skyScene(BRIGHTNESS.LIGHT, PHASE.ASR).base),
  [ShareLook.SUNSET]: sky(skyScene(BRIGHTNESS.LIGHT, PHASE.MAGHRIB).base),
  [ShareLook.NIGHT]: sky(skyScene(BRIGHTNESS.DARK, PHASE.MAGHRIB).base),
};

/** The swatch row's order: paper, colour, sky. */
export const SHARE_LOOK_ORDER = Object.values(ShareLook);

/** Names the band designs, which only debug mode shows. */
export const ORNATE_BAND_DEBUG_LABEL = "Band design (debug)";

/** The parts of the ornate card that tests and the capture find by id. */
export const ORNATE_PART = {
  BLOCK: "ornate-share-block",
  BAND: "ornate-share-band",
  PASSAGE: "ornate-share-passage",
} as const;

/** The preview's outline, which the shared image leaves out. */
export const SHARE_PREVIEW_EDGE = "share-preview-edge";
export const SHARE_LOOK_ROW = "share-look-row";
/** The spinner over a card that is slow to draw. */
export const SHARE_PREVIEW_WAIT = "share-preview-wait";
