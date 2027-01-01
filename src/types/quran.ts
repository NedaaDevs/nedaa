import type { QuranAudioManifest } from "@/types/quran-audio";
import type { PageArrival } from "@/enums/quranReader";
import {
  MushafVersion,
  MushafImageType,
  OrnamentCategory,
  QuranThemeType,
  LineType,
  DownloadStatus,
  DownloadPhase,
  DownloadStep,
  ReaderViewMode,
  ReadAlongGranularity,
  RevelationPlace,
  SajdaType,
  ShareCardStyle,
  ScrollDirection,
  SpreadPreference,
} from "@/enums/quran";
import type { OrnamentPackMeta, QURAN_LIBRARY_TAB } from "@/constants/Quran";
import type { AyahRef, EnginePlace } from "@/utils/mushafAddress";

export type { DownloadPhase, DownloadStep };

export type GlyphBound = {
  page: number;
  line: number;
  position: number;
  surahNumber: number;
  ayahNumber: number;
  // Canonical QPC word number within the ayah (1..N, generator-assigned). Timing
  // word indices map onto this directly — same enumeration, verified all 6236 ayahs.
  wordIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  isMarker: boolean;
};

export type AyahTextData = {
  surahNumber: number;
  ayahNumber: number;
  text: string;
};

// Surah reference data (from the `surahs` metadata table).
export type SurahMeta = {
  number: number;
  nameArabic: string;
  nameTransliterated: string;
  revelationPlace: RevelationPlace;
  revelationOrder: number;
  ayahCount: number;
  bismillahPre: boolean;
  pageStart: number;
  pageEnd: number;
};

// Full per-ayah metadata for the press-to-highlight info sheet
// (divisions resolved via the `ayah_divisions` view + surah/page facts).
export type AyahMetadata = {
  surahNumber: number;
  ayahNumber: number;
  juz: number;
  hizb: number;
  rub: number;
  manzil: number;
  ruku: number;
  sajdaType: SajdaType | null;
  page: number;
  surahNameArabic: string;
  surahNameTransliterated: string;
};

export type LineMetadata = {
  page: number;
  line: number;
  type: LineType;
  surahNumber: number | null;
  surahName: string | null;
};

export type DownloadProgress = {
  // Which of the two visible job steps this progress event belongs to.
  step: DownloadStep;
  phase: DownloadPhase;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
};

export type BundleDownloadState = {
  status: DownloadStatus;
  progress: DownloadProgress | null;
};

// `dark` tracks the optional dark-theme bundle (V4) independently of the main
// (light) bundle, so it can be downloaded later or deleted on its own.
export type VersionDownloadState = BundleDownloadState & {
  dark?: BundleDownloadState;
};

// A downloadable, checksummed artifact, addressed relative to manifest.baseUrl.
export type QuranAsset = {
  url: string;
  bytes: number;
  sha256: string;
};

// A single preview page (a concatenated full-page image) for the version picker.
export type QuranPreview = {
  page: number;
  url: string;
  width: number;
  height: number;
};

export type QuranEditionImages = {
  version: string;
  pages: number;
  light: QuranAsset;
  dark?: QuranAsset;
};

// The per-edition meta/bounds bundle (glyph geometry, line metadata). Versioned
// independently of the images; `requiresImages` is the images version it was
// built against — geometry only aligns with that exact render.
export type QuranEditionMeta = QuranAsset & {
  version: string;
  schema: number;
  requiresImages: string;
};

// One mushaf edition. (Named QuranManifestVersion for continuity with callers.)
export type QuranManifestVersion = {
  id: string;
  published: boolean;
  name: string;
  imageType: MushafImageType;
  resolution: number;
  yearHijri: number;
  yearGregorian: number;
  linesPerPage: number;
  images: QuranEditionImages;
  meta: QuranEditionMeta;
  previews: QuranPreview[];
  darkPreviews?: QuranPreview[];
};

// The shared content DB (ayah text, surah/division metadata, mutashabihat),
// downloaded once from the CDN rather than bundled.
export type QuranContent = {
  version: string;
  schema: number;
  url: string;
  bytes: number;
  sha256: string;
};

// A selectable ornament style (e.g. ayah-marker frames) as a downloadable pack.
export type QuranOrnamentOption = QuranAsset & {
  id: string;
  version: string;
  resolution?: number;
  // Editions this option applies to (the marker artwork differs per edition).
  editions?: string[];
  preview?: string;
};

export type QuranOrnamentGroup = {
  default: string;
  // Per-edition default option id, overriding `default`.
  defaultByEdition?: Record<string, string>;
  options: QuranOrnamentOption[];
};

// Selectable style packs overlaid on the reader, keyed off bounds positions.
export type QuranOrnaments = {
  ayahMarker?: QuranOrnamentGroup;
  surahFrame?: QuranOrnamentGroup;
  pageHolder?: QuranOrnamentGroup;
};

export type QuranManifest = {
  manifestSchema: number;
  baseUrl: string;
  editions: QuranManifestVersion[];
  content: QuranContent;
  // Style packs (ayah-marker frames etc.) downloaded per edition; the ayah-marker
  // default pack carries the medallion frames the reader overlays on each ayah.
  ornaments?: QuranOrnaments;
  // Recitation audio catalog; absent until at least one reciter is published.
  audio?: QuranAudioManifest;
  // The engine reader's files, keyed by format; read by parseEngineData.
  engineData?: unknown;
};

// One file inside an engine data zip, checked after unzipping.
export type QuranEngineFile = { name: string; bytes: number; sha256: string };

// The page data's zip, and the JSON that lists the files the app needs of it.
export type QuranEnginePages = QuranAsset & { version: string; fileList: QuranAsset };

export type QuranEngineOrnaments = QuranAsset & { version: string };

// What the source publishes in the formats this engine reads.
export type QuranEngineData = {
  // The 1441 print's pages.
  pages: QuranEnginePages | null;
  // The 1405 print's pages; null while the source publishes none.
  pages1405: QuranEnginePages | null;
  ornaments: QuranEngineOrnaments | null;
};

export type QuranLibraryTab = (typeof QURAN_LIBRARY_TAB)[keyof typeof QURAN_LIBRARY_TAB];

// Where a jump's return pill goes: the stored page, and the engine's place
// there, with the print it is of, when the engine wrote one.
export type JumpReturn = { page: number; place: EnginePlace | null };

export type QuranState = {
  currentPage: number;
  currentVersion: MushafVersion;
  quranTheme: QuranThemeType;
  // When true, `quranTheme` is the user's explicit choice. When false, the
  // resolved theme follows the app's color scheme onto Nedaa paper
  // (light → NEDAA_LIGHT, dark → NEDAA_DARK). Set by `setQuranTheme`; cleared by
  // `setQuranThemeAuto`. Read effective theme via the `useResolvedQuranTheme`
  // hook, not `quranTheme` directly.
  quranThemeOverride: boolean;
  lastReadPage: number;
  // The engine's own place; null until the engine turns, or once damaged.
  enginePlace: EnginePlace | null;
  // The new reader deleted Classic's edition; Classic settles on its next open.
  classicEditionGone: boolean;
  // Not persisted: the stored page the reader turned to itself; null after
  // any other write, so the reader tells its own turn from a jump.
  turnedTo: number | null;
  readerMode: ReaderViewMode;
  fontSize: number;
  // Two-page spread on large landscape: AUTO lets geometry decide; ON/OFF are explicit.
  spreadPreference: SpreadPreference;
  // Reader paging axis: HORIZONTAL page-turn, or VERTICAL continuous scroll.
  scrollDirection: ScrollDirection;
  // Auto-scroll glide (vertical continuous mode). `playing` is transient — motion
  // only starts on a deliberate tap; `speed` is a persisted points/second pace.
  autoScrollPlaying: boolean;
  autoScrollSpeed: number;
  // Transient — the paging axis to put back when auto-scroll stops, captured
  // because the glide needs the continuous reader. Null when the reader was
  // already vertical or the user has since chosen an axis. Not persisted.
  autoScrollPrevDirection: ScrollDirection | null;
  // The Library hub's last-viewed tab, so reopening lands where the user left.
  libraryTab: QuranLibraryTab;
  // Ayah image-share preferences (persisted): which card style was last used,
  // and whether to stamp the Nedaa logo on the shared image.
  shareStyle: ShareCardStyle;
  shareIncludeLogo: boolean;

  onboardingComplete: boolean;
  selectedVersion: MushafVersion | null;
  versionDownloads: Partial<Record<MushafVersion, VersionDownloadState>>;
  // Per-version: the user dismissed the "download dark pages" offer, so it is
  // not shown again for that edition (they can still add it from settings).
  darkOfferDismissed: Partial<Record<MushafVersion, boolean>>;
  // Transient — true only while the immersive reader (not chrome) is visible.
  readerActive: boolean;
  // Transient — the paper the new reader paints; null while it paints none.
  enginePaper: QuranThemeType | null;
  // Transient — an ayah to briefly pulse-highlight after a search jump, so the
  // reader can spot it on the page. Cleared automatically once the pulse ends.
  flashAyah: { surah: number; ayah: number } | null;
  // Transient — the place to return to after a mutashabihat "go to" jump.
  jumpReturn: JumpReturn | null;
  // Transient — a jump's ayah while its engine page is unknown: the engine
  // opens where it is printed once it reads its index.
  pendingAyah: (AyahRef & { page: number }) | null;
  // Audio read-along mode: tint the recited ayah (and, in vertical mode, follow
  // it). Opt-in, persisted so it stays on across launches.
  readAlong: boolean;
  // Persisted preference — read-along highlight granularity (whole verse vs current
  // word). Word falls back to verse when timings are missing or word-count diverges.
  readAlongGranularity: ReadAlongGranularity;
  // Transient — the recited word to highlight (source-image coords + its page),
  // resolved centrally from per-word timings. Null → no word (fall back to tinting
  // the whole ayah). Not persisted.
  readAlongWord: {
    surah: number;
    ayah: number;
    // 1-based ordinal of the word within the ayah (the Nth non-marker word), so
    // text mode can colour the same word the mushaf highlights by rectangle.
    wordIndex: number;
    page: number;
    line: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  // Transient — in word mode, the current ayah can't be tracked word-by-word
  // (no/divergent timings) so it falls back to a whole-ayah tint. False while still
  // loading (show nothing, no flash) and while a word is highlighting. Not persisted.
  readAlongVerse: boolean;
  // Persisted — show the at-a-glance similar-verse markers in the reader ("huffaz mode").
  showMutashabihatMarkers: boolean;
  // Persisted — personal memory note per mutashabihat group, keyed by group id.
  mutashabihatNotes: Record<string, string>;
  // Per-category ornament style chosen by the user (absent = resolve via the
  // manifest chain), the manifest-resolved style per category+edition (written
  // at install time so synchronous renderers see edition defaults), and the
  // installed pack's parsed pack.json metadata.
  ornamentStyle: Partial<Record<OrnamentCategory, string>>;
  ornamentResolved: Partial<Record<OrnamentCategory, Partial<Record<MushafVersion, string>>>>;
  ornamentMeta: Partial<Record<OrnamentCategory, OrnamentPackMeta>>;
  // Persisted — whether the first-open reader walkthrough has been seen.
  hasSeenQuranGuide: boolean;

  // Keeps an engine page given as the engine's place; without one, drops it.
  setCurrentPage: (page: number, enginePage?: number, arrival?: PageArrival) => void;
  setCurrentVersion: (version: MushafVersion) => void;
  setQuranTheme: (theme: QuranThemeType) => void;
  setQuranThemeAuto: () => void;
  setReaderMode: (mode: ReaderViewMode) => void;
  setFontSize: (size: number) => void;
  setSpreadPreference: (pref: SpreadPreference) => void;
  setScrollDirection: (dir: ScrollDirection) => void;
  setAutoScrollPlaying: (playing: boolean) => void;
  toggleAutoScroll: () => void;
  setAutoScrollSpeed: (px: number) => void;
  setLibraryTab: (tab: QuranLibraryTab) => void;
  setShareStyle: (style: ShareCardStyle) => void;
  setShareIncludeLogo: (on: boolean) => void;

  setOnboardingComplete: () => void;
  setSelectedVersion: (version: MushafVersion) => void;
  setReaderActive: (active: boolean) => void;
  setEnginePaper: (paper: QuranThemeType | null) => void;
  setFlashAyah: (target: { surah: number; ayah: number }) => void;
  clearFlashAyah: () => void;
  setReadAlong: (on: boolean) => void;
  toggleReadAlong: () => void;
  setReadAlongGranularity: (granularity: ReadAlongGranularity) => void;
  setReadAlongWord: (word: QuranState["readAlongWord"]) => void;
  setReadAlongVerse: (on: boolean) => void;
  setJumpReturn: (place: JumpReturn | null) => void;
  // Holds the page on screen, and the engine's own page there, as the return.
  holdJumpReturn: () => void;
  returnFromJump: () => void;
  awaitEnginePage: (at: AyahRef & { page: number }) => void;
  setShowMutashabihatMarkers: (on: boolean) => void;
  setMutashabihatNote: (groupId: string, text: string) => void;
  setQuranGuideSeen: () => void;
  setOrnamentStyle: (category: OrnamentCategory, styleId: string) => void;
  clearOrnamentStyle: (category: OrnamentCategory) => void;
  setOrnamentResolved: (
    category: OrnamentCategory,
    version: MushafVersion,
    styleId: string
  ) => void;
  forgetOrnamentResolved: (category: OrnamentCategory, version: MushafVersion) => void;
  setOrnamentMeta: (category: OrnamentCategory, meta: OrnamentPackMeta) => void;
  updateDownloadState: (version: MushafVersion, state: Partial<VersionDownloadState>) => void;
  updateDarkDownloadState: (version: MushafVersion, state: Partial<BundleDownloadState>) => void;
  /** `keepsPlace`: the engine reader reads on, so the saved place stays. */
  removeVersion: (version: MushafVersion, options?: { keepsPlace?: boolean }) => void;
  removeDark: (version: MushafVersion) => void;
  /** After the new reader's delete: an edition on the phone, or the picker. */
  settleClassicEdition: () => void;
  dismissDarkOffer: (version: MushafVersion) => void;
  isVersionComplete: (version: MushafVersion) => boolean;
  isDarkComplete: (version: MushafVersion) => boolean;
};

/** Ayahs `from` to `to` of a surah; `firstWord` and `lastWord`, from 1,
 *  cut the first and last ayah, and without them the ayahs are whole. */
export type QuranRef = {
  surah: number;
  from: number;
  to: number;
  firstWord?: number;
  lastWord?: number;
};

/** One ayah's page and text, as the verse table holds it. */
export type QuranVerseEntry = { page: number; text: string };
