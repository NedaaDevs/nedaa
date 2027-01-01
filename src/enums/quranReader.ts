import type { DivisionKind, MaskMode, OrnamentKind } from "@quran.ws/qvp-react-native";

// Which reader the Quran tab shows.
export const ReaderSurface = {
  // Engine pages from the downloaded data.
  ENGINE: "engine",
  // Text reading while the engine data is not on the phone.
  ENGINE_TEXT: "engine-text",
  // Today's image reader.
  LEGACY: "legacy",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ReaderSurface = (typeof ReaderSurface)[keyof typeof ReaderSurface];

// The printed mushafs the engine has pages of, by their data set's name.
export const EngineMushaf = {
  MADINAH_1441: "hafs-kfgqpc-1441",
  MADINAH_1405: "hafs-kfgqpc-1405",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EngineMushaf = (typeof EngineMushaf)[keyof typeof EngineMushaf];

// Where a page sits: alone, or as the right or left leaf of a spread.
export const PageSide = {
  SINGLE: "single",
  RIGHT: "right",
  LEFT: "left",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type PageSide = (typeof PageSide)[keyof typeof PageSide];

// The running page head: two lines' height over a rule, or one line with
// no rule, inset to the page's ink.
export const PageHeadForm = {
  RULED: "ruled",
  LINE: "line",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type PageHeadForm = (typeof PageHeadForm)[keyof typeof PageHeadForm];

// The light page colours; dark mode always draws the Night page.
export const PageTone = {
  NEDAA: "nedaa",
  WHITE: "white",
  SEPIA: "sepia",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type PageTone = (typeof PageTone)[keyof typeof PageTone];

// The reader's Appearance; Auto follows the app's scheme, pinned or not.
export const ReaderAppearance = {
  AUTO: "auto",
  LIGHT: "light",
  DARK: "dark",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value and type
export type ReaderAppearance = (typeof ReaderAppearance)[keyof typeof ReaderAppearance];

export const ReadingMode = {
  PAGES: "pages",
  CONTINUOUS: "continuous",
  TEXT: "text",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value and type
export type ReadingMode = (typeof ReadingMode)[keyof typeof ReadingMode];

export const EngineScheme = {
  LIGHT: "light",
  DARK: "dark",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EngineScheme = (typeof EngineScheme)[keyof typeof EngineScheme];

// The papers an engine page is drawn on: each light page colour, and Night,
// which every page colour shares in dark mode.
export const EnginePaper = { ...PageTone, NIGHT: "night" } as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EnginePaper = (typeof EnginePaper)[keyof typeof EnginePaper];

// How much of a Mushaf page a large screen shows at once.
export const EnginePageSize = {
  // The whole page in view.
  WHOLE: "whole",
  // The page as wide as its place on the screen; the rest by scrolling down.
  LARGER: "larger",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type EnginePageSize = (typeof EnginePageSize)[keyof typeof EnginePageSize];

// The engine's names for the divisions and ornaments the reader reads.
export const EngineDivision = {
  RUBU_AL_HIZB: "rubuAlHizb",
} as const satisfies Record<string, DivisionKind>;

// The native bridges send "rubu_al_hizb" where the type says "rubuAlHizb":
// a name matches with its underscores and case set aside.
export const isEngineDivision = (name: string, kind: DivisionKind): boolean =>
  name.replaceAll("_", "").toLowerCase() === kind.toLowerCase();

export const EngineOrnamentKind = {
  AYAH_MARK: "ayah_mark",
  SURAH_HEADER: "surah_header",
} as const satisfies Record<string, OrnamentKind>;

// The reader tray's actions; the tray draws them in this order.
export const TrayItem = {
  INDEX: "index",
  LISTEN: "listen",
  HIDE: "hide",
  SETTINGS: "settings",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type TrayItem = (typeof TrayItem)[keyof typeof TrayItem];

// The reader's two views: Simple keeps its bars in place, Full floats them.
export const ReaderView = {
  SIMPLE: "simple",
  FULL: "full",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ReaderView = (typeof ReaderView)[keyof typeof ReaderView];

export const ReaderSettingsRow = {
  MUSHAF: "mushaf",
  VIEW: "view",
  PAGE: "page",
  READING: "reading",
  TWO_PAGES: "twoPages",
  TAJWEED: "tajweed",
  STATUS_BAR: "statusBar",
  ALL_SETTINGS: "allSettings",
  SIMILAR_VERSES: "similarVerses",
  LARGE_CONTROLS: "largeControls",
  CLASSIC_READER: "classicReader",
  LIBRARY: "library",
  DEVELOPER: "developer",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ReaderSettingsRow = (typeof ReaderSettingsRow)[keyof typeof ReaderSettingsRow];

// How a reader sheet takes its height.
export const ReaderSheetSize = {
  // As tall as its content.
  FIT: "fit",
  // A fixed tall sheet; the content brings its own scroll view.
  TALL: "tall",
  // As tall as its content up to below the status bar, then it scrolls.
  FIT_THEN_SCROLL: "fit-then-scroll",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ReaderSheetSize = (typeof ReaderSheetSize)[keyof typeof ReaderSheetSize];

// Where the reader's hand-off from the player to the reciter chooser stands.
export const ReciterHandoff = {
  IDLE: "idle",
  TO_CHOOSER: "toChooser",
  CHOOSER: "chooser",
  TO_PLAYER: "toPlayer",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ReciterHandoff = (typeof ReciterHandoff)[keyof typeof ReciterHandoff];

// Where the recited ayah sits against the pages in view.
export const RecitedPlace = {
  NONE: "none",
  SHOWN: "shown",
  ELSEWHERE: "elsewhere",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type RecitedPlace = (typeof RecitedPlace)[keyof typeof RecitedPlace];

// The state of the reader's surah download, as its row shows it.
export const ReaderSurahDownload = {
  NONE: "none",
  DOWNLOADING: "downloading",
  DONE: "done",
  FAILED: "failed",
  OFFLINE: "offline",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ReaderSurahDownload = (typeof ReaderSurahDownload)[keyof typeof ReaderSurahDownload];

/** What an engine page reports for the Hide ayahs row: its lowest ink, or
 *  that it scrolls under the kept strip and needs none. */
export const PAGE_INK = { INK: "ink", SCROLLS: "scrolls" } as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type PAGE_INK = (typeof PAGE_INK)[keyof typeof PAGE_INK];

/** Where the Hide ayahs row sits: in the band under the ink, in the bottom
 *  inset, or in the strip kept free under a page that scrolls. */
export const HidePillZone = { BAND: "band", INSET: "inset", STRIP: "strip" } as const;
export type HidePillZoneType = (typeof HidePillZone)[keyof typeof HidePillZone];

/** The steps Hide ayahs takes, as its reducer reads them. */
export const HIDE_ACTION = {
  START: "start",
  NEXT_WORD: "nextWord",
  NEXT_AYAH: "nextAyah",
  SHOW_ALL: "showAll",
} as const;

/** How the engine draws a hidden word: a bar over it. */
export const HIDE_MASK_MODE = "block" as const satisfies MaskMode;

export const RecitationFollowLevel = {
  OFF: "off",
  VERSE: "verse",
  WORD: "word",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type RecitationFollowLevel =
  (typeof RecitationFollowLevel)[keyof typeof RecitationFollowLevel];

// How a recited word is marked: a band behind it, or its own letters coloured.
export const RecitedWordLook = {
  BAND: "band",
  COLOURED: "coloured",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type RecitedWordLook = (typeof RecitedWordLook)[keyof typeof RecitedWordLook];

/** How the reader came to a page: by its own turn, or by any other write. */
export const PAGE_ARRIVAL = { TURN: "turn", JUMP: "jump" } as const;
export type PageArrival = (typeof PAGE_ARRIVAL)[keyof typeof PAGE_ARRIVAL];

/** Android ABIs, as the phone reports them in its supported list. */
export const ANDROID_ABI = {
  ARM64: "arm64-v8a",
  ARM32: "armeabi-v7a",
  X86_64: "x86_64",
  X86: "x86",
} as const;
export type AndroidAbi = (typeof ANDROID_ABI)[keyof typeof ANDROID_ABI];

// Where a reader panel sits: along the page's side, or in the window's middle.
export const PanelPlacement = { BESIDE: "beside", CENTRED: "centred" } as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type PanelPlacement = (typeof PanelPlacement)[keyof typeof PanelPlacement];
