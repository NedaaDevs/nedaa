import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

import {
  DEFAULT_AUTO_SCROLL_SPEED,
  DEFAULT_MUSHAF_VERSION,
  DEFAULT_QURAN_THEME,
  FONT_SIZE_DEFAULT,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  QURAN_LIBRARY_TAB,
  clampAutoScrollSpeed,
} from "@/constants/Quran";
import { QURAN_STORE_KEY } from "@/constants/DB";
import {
  DownloadStatus,
  MushafVersion,
  OrnamentCategory,
  QuranTheme,
  ReadAlongGranularity,
  ReaderViewMode,
  ScrollDirection,
  ShareCardStyle,
  SpreadPreference,
} from "@/enums/quran";
import { QuranState, VersionDownloadState } from "@/types/quran";
import { isEnginePlace } from "@/utils/mushafAddress";
import { getShownMushaf } from "@/services/quran-engine/shownMushaf";
import { withPersistReadLog, reportFailedRead } from "@/utils/persistRead";
import { PAGE_ARRIVAL } from "@/enums/quranReader";

// One edition's style dropped from one category; every other record stays.
const withoutResolved = (
  resolved: QuranState["ornamentResolved"],
  category: OrnamentCategory,
  version: MushafVersion
): QuranState["ornamentResolved"] => {
  const { [version]: _gone, ...kept } = resolved[category] ?? {};
  return { ...resolved, [category]: kept };
};

// Auto-scroll needs the continuous reader, so starting it may switch the axis.
// The previous axis is stashed on that switch and put back on stop, leaving the
// user's persisted `scrollDirection` preference untouched.
const autoScrollPatch = (prev: QuranState, playing: boolean): Partial<QuranState> => {
  if (playing === prev.autoScrollPlaying) return { autoScrollPlaying: playing };
  if (playing) {
    return prev.scrollDirection === ScrollDirection.HORIZONTAL
      ? {
          autoScrollPlaying: true,
          scrollDirection: ScrollDirection.VERTICAL,
          autoScrollPrevDirection: prev.scrollDirection,
        }
      : { autoScrollPlaying: true };
  }
  return prev.autoScrollPrevDirection
    ? {
        autoScrollPlaying: false,
        scrollDirection: prev.autoScrollPrevDirection,
        autoScrollPrevDirection: null,
      }
    : { autoScrollPlaying: false };
};

// Each set saves the whole record, so one made before the saved record loads
// would put the defaults, page 1 among them, over the reader's place.
let recordLoaded = false;
const heldStorage: StateStorage = {
  getItem: (key) => Storage.getItem(key),
  setItem: (key, value) => (recordLoaded ? Storage.setItem(key, value) : undefined),
  removeItem: (key) => Storage.removeItem(key),
};

export const useQuranStore = create<QuranState>()(
  persist(
    (set, get) => ({
      currentPage: 1,
      currentVersion: DEFAULT_MUSHAF_VERSION,
      quranTheme: DEFAULT_QURAN_THEME,
      quranThemeOverride: false,
      lastReadPage: 1,
      enginePlace: null,
      turnedTo: null,
      readerMode: ReaderViewMode.MADINAH,
      fontSize: FONT_SIZE_DEFAULT,
      // AUTO: pane width decides; ON/OFF are explicit.
      spreadPreference: SpreadPreference.AUTO,
      // Page-turn by default; VERTICAL is the continuous-scroll reading mode.
      scrollDirection: ScrollDirection.HORIZONTAL,
      // Auto-scroll starts paused (no surprise motion); pace persists.
      autoScrollPlaying: false,
      autoScrollSpeed: DEFAULT_AUTO_SCROLL_SPEED,
      autoScrollPrevDirection: null,
      libraryTab: QURAN_LIBRARY_TAB.INDEX,
      shareStyle: ShareCardStyle.IMAGE,
      shareIncludeLogo: true,

      onboardingComplete: false,
      classicEditionGone: false,
      selectedVersion: null,
      versionDownloads: {},
      darkOfferDismissed: {},

      // Transient: true only while the immersive reader is the visible surface
      // (not the version-picker / download chrome). Lets the app shell paint the
      // status-bar safe area with the reader theme for the reader, app theme for
      // chrome. Not persisted.
      readerActive: false,
      enginePaper: null,
      flashAyah: null,
      jumpReturn: null,
      pendingAyah: null,
      // Opt-in audio read-along; persisted so it stays on across launches.
      readAlong: false,
      // Persisted preference: word-level highlight, degrading to verse when needed.
      readAlongGranularity: ReadAlongGranularity.WORD,
      readAlongWord: null,
      readAlongVerse: false,
      showMutashabihatMarkers: false,
      mutashabihatNotes: {},
      hasSeenQuranGuide: false,
      ornamentStyle: {},
      ornamentResolved: {},
      ornamentMeta: {},

      setReaderActive: (active) => set({ readerActive: active }),
      // A persisted set returns a value, which an effect would take as its cleanup.
      setEnginePaper: (paper) => {
        set({ enginePaper: paper });
      },
      setFlashAyah: (target) => set({ flashAyah: target }),
      clearFlashAyah: () => set({ flashAyah: null }),
      // Read-along drives the viewport itself, so switching it on stops the glide.
      setReadAlong: (on) =>
        set((prev) => ({
          ...(on ? autoScrollPatch(prev, false) : null),
          readAlong: on,
          readAlongWord: null,
          readAlongVerse: false,
        })),
      toggleReadAlong: () =>
        set((prev) => ({
          ...(prev.readAlong ? null : autoScrollPatch(prev, false)),
          readAlong: !prev.readAlong,
          readAlongWord: null,
          readAlongVerse: false,
        })),
      setReadAlongGranularity: (granularity) =>
        set({ readAlongGranularity: granularity, readAlongWord: null, readAlongVerse: false }),
      setReadAlongWord: (readAlongWord) => set({ readAlongWord }),
      setReadAlongVerse: (readAlongVerse) => set({ readAlongVerse }),
      setJumpReturn: (place) => set({ jumpReturn: place }),
      awaitEnginePage: (at) => set({ pendingAyah: at }),
      holdJumpReturn: () =>
        set((prev) => {
          const place = prev.enginePlace;
          const held = place?.stored === prev.currentPage && place.version === prev.currentVersion;
          return { jumpReturn: { page: prev.currentPage, place: held ? place : null } };
        }),
      // The place goes back whole: its page is of the print it was left in.
      returnFromJump: () =>
        set(({ jumpReturn }) =>
          jumpReturn
            ? {
                currentPage: jumpReturn.page,
                lastReadPage: jumpReturn.page,
                enginePlace: jumpReturn.place,
                turnedTo: null,
                pendingAyah: null,
                jumpReturn: null,
              }
            : {}
        ),
      setShowMutashabihatMarkers: (on) => set({ showMutashabihatMarkers: on }),
      setMutashabihatNote: (groupId, text) =>
        set((prev) => {
          const next = { ...prev.mutashabihatNotes };
          const trimmed = text.trim();
          if (trimmed) next[groupId] = trimmed;
          else delete next[groupId];
          return { mutashabihatNotes: next };
        }),
      setQuranGuideSeen: () => set({ hasSeenQuranGuide: true }),
      setOrnamentStyle: (category, styleId) =>
        set((prev) => ({ ornamentStyle: { ...prev.ornamentStyle, [category]: styleId } })),
      clearOrnamentStyle: (category) =>
        set((prev) => {
          const next = { ...prev.ornamentStyle };
          delete next[category];
          return { ornamentStyle: next };
        }),
      setOrnamentResolved: (category, version, styleId) =>
        set((prev) => ({
          ornamentResolved: {
            ...prev.ornamentResolved,
            [category]: { ...prev.ornamentResolved[category], [version]: styleId },
          },
        })),
      forgetOrnamentResolved: (category, version) =>
        set((prev) => ({
          ornamentResolved: withoutResolved(prev.ornamentResolved, category, version),
        })),
      setOrnamentMeta: (category, meta) =>
        set((prev) => ({ ornamentMeta: { ...prev.ornamentMeta, [category]: meta } })),
      setCurrentPage: (page, enginePage, arrival = PAGE_ARRIVAL.JUMP) =>
        set((prev) => ({
          currentPage: page,
          lastReadPage: page,
          enginePlace:
            enginePage === undefined
              ? null
              : {
                  page: enginePage,
                  stored: page,
                  version: prev.currentVersion,
                  mushaf: getShownMushaf(),
                },
          turnedTo: arrival === PAGE_ARRIVAL.TURN ? page : null,
          pendingAyah: null,
        })),
      setCurrentVersion: (version) => set({ currentVersion: version }),
      setQuranTheme: (theme) => set({ quranTheme: theme, quranThemeOverride: true }),
      setQuranThemeAuto: () => set({ quranThemeOverride: false }),
      setReaderMode: (mode: ReaderViewMode) => set({ readerMode: mode }),
      setFontSize: (size: number) =>
        set({ fontSize: Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, size)) }),
      setSpreadPreference: (pref: SpreadPreference) => set({ spreadPreference: pref }),
      // An explicit axis choice supersedes any stashed restore.
      setScrollDirection: (dir: ScrollDirection) =>
        set({ scrollDirection: dir, autoScrollPrevDirection: null }),
      setAutoScrollPlaying: (playing: boolean) => set((prev) => autoScrollPatch(prev, playing)),
      toggleAutoScroll: () => set((prev) => autoScrollPatch(prev, !prev.autoScrollPlaying)),
      setAutoScrollSpeed: (px: number) => set({ autoScrollSpeed: clampAutoScrollSpeed(px) }),
      setLibraryTab: (tab) => set({ libraryTab: tab }),
      setShareStyle: (style) => set({ shareStyle: style }),
      setShareIncludeLogo: (on) => set({ shareIncludeLogo: on }),

      setOnboardingComplete: () => set({ onboardingComplete: true }),
      setSelectedVersion: (version) => set({ selectedVersion: version, currentVersion: version }),
      updateDownloadState: (version, state) =>
        set((prev) => ({
          // Classic's own edition back on the phone: nothing to settle.
          classicEditionGone:
            prev.classicEditionGone &&
            !(version === prev.currentVersion && state.status === DownloadStatus.COMPLETE),
          versionDownloads: {
            ...prev.versionDownloads,
            [version]: {
              // Spread the previous entry so the independent `dark` sub-state
              // survives light-bundle status changes.
              ...prev.versionDownloads[version],
              status: state.status ?? prev.versionDownloads[version]?.status ?? DownloadStatus.IDLE,
              progress:
                state.progress !== undefined
                  ? state.progress
                  : (prev.versionDownloads[version]?.progress ?? null),
            },
          },
        })),
      updateDarkDownloadState: (version, state) =>
        set((prev) => {
          const current = prev.versionDownloads[version] ?? {
            status: DownloadStatus.IDLE,
            progress: null,
          };
          const prevDark = current.dark;
          return {
            versionDownloads: {
              ...prev.versionDownloads,
              [version]: {
                ...current,
                dark: {
                  status: state.status ?? prevDark?.status ?? DownloadStatus.IDLE,
                  progress:
                    state.progress !== undefined ? state.progress : (prevDark?.progress ?? null),
                },
              },
            },
          };
        }),
      removeDark: (version) =>
        set((prev) => {
          const current = prev.versionDownloads[version];
          if (!current?.dark) return {};
          const { dark: _dark, ...rest } = current;
          return { versionDownloads: { ...prev.versionDownloads, [version]: rest } };
        }),
      removeVersion: (version, options) =>
        set((prev) => {
          // Drop the key entirely — an IDLE entry would leave the version
          // visible in download listings as if it were still installable in
          // place, which is the bug this action fixes.
          const { [version]: _removed, ...remainingDownloads } = prev.versionDownloads;
          const remainingComplete = Object.entries(remainingDownloads).filter(
            ([, v]) => (v as VersionDownloadState | undefined)?.status === DownloadStatus.COMPLETE
          );
          const hasRemainingComplete = remainingComplete.length > 0;
          // Its page holder pack goes too, so the reader draws the bundled art.
          const ornamentResolved = withoutResolved(
            prev.ornamentResolved,
            OrnamentCategory.PAGE_HOLDER,
            version
          );
          const selectedVersion = prev.selectedVersion === version ? null : prev.selectedVersion;
          const kept = { versionDownloads: remainingDownloads, ornamentResolved, selectedVersion };
          if (options?.keepsPlace) {
            const gone = prev.classicEditionGone || prev.currentVersion === version;
            return { ...kept, classicEditionGone: gone };
          }
          // If the reader was on the deleted version, fall back to any other
          // complete one (so the reader keeps working) or to the default
          // sentinel (which the version picker will overwrite anyway).
          const currentVersion =
            prev.currentVersion === version
              ? hasRemainingComplete
                ? (remainingComplete[0][0] as MushafVersion)
                : DEFAULT_MUSHAF_VERSION
              : prev.currentVersion;
          return {
            ...kept,
            // The mark stays until Classic's edition is one on the phone.
            classicEditionGone:
              prev.classicEditionGone && !remainingComplete.some(([v]) => v === currentVersion),
            currentVersion,
            // No complete versions left → send the user back to the picker
            // on next mount of the Quran tab.
            onboardingComplete: hasRemainingComplete ? prev.onboardingComplete : false,
          };
        }),
      // Runs only after the new reader's delete; the places stay either way. The
      // reader turned no page, so a place that held goes on holding.
      settleClassicEdition: () =>
        set((prev) => {
          if (!prev.classicEditionGone) return prev;
          const complete = (version: MushafVersion) =>
            prev.versionDownloads[version]?.status === DownloadStatus.COMPLETE;
          const settled = { classicEditionGone: false };
          if (complete(prev.currentVersion)) return settled;
          const onPhone = Object.values(MushafVersion).find(complete);
          if (onPhone) {
            const place = prev.enginePlace;
            const held =
              place?.stored === prev.currentPage && place.version === prev.currentVersion;
            const enginePlace = held ? { ...place, version: onPhone } : place;
            return { ...settled, currentVersion: onPhone, enginePlace };
          }
          return { ...settled, onboardingComplete: false };
        }),
      isVersionComplete: (version) =>
        get().versionDownloads[version]?.status === DownloadStatus.COMPLETE,
      isDarkComplete: (version) =>
        get().versionDownloads[version]?.dark?.status === DownloadStatus.COMPLETE,
      dismissDarkOffer: (version) =>
        set((prev) => ({
          darkOfferDismissed: { ...prev.darkOfferDismissed, [version]: true },
        })),
    }),
    withPersistReadLog({
      name: QURAN_STORE_KEY,
      storage: createJSONStorage(() => heldStorage),
      // A failed read keeps the record for the next launch; broken text, which
      // no launch can read, is replaced.
      onRehydrateStorage: reportFailedRead((): object => useQuranStore.persist, {
        onUnreadable: (error) => {
          recordLoaded = error instanceof SyntaxError;
        },
      }),
      partialize: (state) => ({
        currentPage: state.currentPage,
        currentVersion: state.currentVersion,
        quranTheme: state.quranTheme,
        quranThemeOverride: state.quranThemeOverride,
        lastReadPage: state.lastReadPage,
        enginePlace: state.enginePlace,
        readerMode: state.readerMode,
        readAlong: state.readAlong,
        readAlongGranularity: state.readAlongGranularity,
        fontSize: state.fontSize,
        spreadPreference: state.spreadPreference,
        scrollDirection: state.scrollDirection,
        autoScrollSpeed: state.autoScrollSpeed,
        libraryTab: state.libraryTab,
        shareStyle: state.shareStyle,
        shareIncludeLogo: state.shareIncludeLogo,
        showMutashabihatMarkers: state.showMutashabihatMarkers,
        mutashabihatNotes: state.mutashabihatNotes,
        hasSeenQuranGuide: state.hasSeenQuranGuide,
        ornamentStyle: state.ornamentStyle,
        ornamentResolved: state.ornamentResolved,
        ornamentMeta: state.ornamentMeta,
        onboardingComplete: state.onboardingComplete,
        classicEditionGone: state.classicEditionGone,
        selectedVersion: state.selectedVersion,
        darkOfferDismissed: state.darkOfferDismissed,
        versionDownloads: Object.fromEntries(
          Object.entries(state.versionDownloads).map(([k, v]) => [
            k,
            {
              status: v?.status ?? DownloadStatus.IDLE,
              progress: null,
              ...(v?.dark ? { dark: { status: v.dark.status, progress: null } } : {}),
            } satisfies VersionDownloadState,
          ])
        ) as Partial<Record<MushafVersion, VersionDownloadState>>,
      }),
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as object) };
        const validThemes = Object.values(QuranTheme) as string[];
        if (!validThemes.includes(merged.quranTheme)) {
          merged.quranTheme = DEFAULT_QURAN_THEME;
        }
        const validModes = Object.values(ReaderViewMode) as string[];
        if (!validModes.includes(merged.readerMode)) {
          merged.readerMode = ReaderViewMode.MADINAH;
        }
        if (
          typeof merged.fontSize !== "number" ||
          merged.fontSize < FONT_SIZE_MIN ||
          merged.fontSize > FONT_SIZE_MAX
        ) {
          merged.fontSize = FONT_SIZE_DEFAULT;
        }
        const validSpreadPrefs = Object.values(SpreadPreference) as string[];
        if (!validSpreadPrefs.includes(merged.spreadPreference)) {
          merged.spreadPreference = SpreadPreference.AUTO;
        }
        const validScrollDirs = Object.values(ScrollDirection) as string[];
        if (!validScrollDirs.includes(merged.scrollDirection)) {
          merged.scrollDirection = ScrollDirection.HORIZONTAL;
        }
        merged.autoScrollSpeed =
          typeof merged.autoScrollSpeed === "number"
            ? clampAutoScrollSpeed(merged.autoScrollSpeed)
            : DEFAULT_AUTO_SCROLL_SPEED;
        // Never persist a "playing" state — motion must be re-armed by the user.
        merged.autoScrollPlaying = false;
        if (typeof merged.showMutashabihatMarkers !== "boolean") {
          merged.showMutashabihatMarkers = false;
        }
        // A record without the mark counts as nothing deleted.
        const stored = persisted as { classicEditionGone?: unknown } | undefined;
        merged.classicEditionGone = stored?.classicEditionGone === true;
        if (typeof merged.hasSeenQuranGuide !== "boolean") {
          merged.hasSeenQuranGuide = false;
        }
        if (!merged.mutashabihatNotes || typeof merged.mutashabihatNotes !== "object") {
          merged.mutashabihatNotes = {};
        }
        // A DOWNLOADING/PAUSED status can't survive a process restart — the
        // in-flight transfer is gone. Reset to IDLE on load so the app never
        // reopens trapped on a frozen download screen; the router then shows
        // the version picker for any non-complete version.
        if (merged.versionDownloads) {
          const resetStatus = (s: DownloadStatus | undefined) => {
            const status = s ?? DownloadStatus.IDLE;
            return status === DownloadStatus.DOWNLOADING || status === DownloadStatus.PAUSED
              ? DownloadStatus.IDLE
              : status;
          };
          merged.versionDownloads = Object.fromEntries(
            Object.entries(merged.versionDownloads).map(([k, v]) => {
              const vs = v as VersionDownloadState | undefined;
              const entry: VersionDownloadState = {
                status: resetStatus(vs?.status),
                progress: null,
              };
              if (vs?.dark) {
                entry.dark = { status: resetStatus(vs.dark.status), progress: null };
              }
              return [k, entry];
            })
          ) as Partial<Record<MushafVersion, VersionDownloadState>>;
        }
        if (!merged.ornamentStyle || typeof merged.ornamentStyle !== "object") {
          merged.ornamentStyle = {};
        }
        if (!merged.ornamentResolved || typeof merged.ornamentResolved !== "object") {
          merged.ornamentResolved = {};
        }
        if (!merged.ornamentMeta || typeof merged.ornamentMeta !== "object") {
          merged.ornamentMeta = {};
        }
        // Optional, with no version bump, so a 2.x build still reads it.
        if (!isEnginePlace(merged.enginePlace)) merged.enginePlace = null;
        // Only a good read, or no record, gets here, and before any write of
        // what it loaded; onRehydrateStorage would hear of it after those.
        recordLoaded = true;
        return merged;
      },
    })
  )
);
