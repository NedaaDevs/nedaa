import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  type TextInputInstance,
  type HostInstance,
  type ViewInstance,
  View as NativeView,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gesture, GestureDetector, LegacyScrollView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View, XStack, YStack } from "tamagui";
import { ArrowLeft, ArrowRight, Search, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { ReaderBesidePanel } from "@/components/quran/sheets/ReaderBottomSheet";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { useDismissOnBack } from "@/hooks/useDismissOnBack";
import { Pressable as Target } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import {
  isDarkPaper,
  QURAN_TEXT_FONT,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_ORDER,
  BOOKMARK_COLORS,
  BOOKMARK_COLOR_ORDER,
} from "@/constants/Quran";
import { QuranContentDB, type AyahSearchHit } from "@/services/quran-content-db";
import { localizedSurahName, metadataFontFamily } from "@/utils/surahName";
import { formatNumberToLocale } from "@/utils/number";
import { BRIGHTNESS } from "@/constants/Palette";
import { SPRING } from "@/constants/Motion";
import { BookmarkColor, HighlightColor, RevelationPlace, type QuranThemeType } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import { useHighlightStore } from "@/stores/quranHighlights";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useRTL } from "@/contexts/RTLContext";
import type { SurahMeta } from "@/types/quran";
import { openAtAyah } from "@/services/quran-engine/ayahJump";
import type { AyahRef } from "@/utils/mushafAddress";

type HighlightHit = {
  surah: number;
  ayah: number;
  page: number;
  color: HighlightColor;
  text: string;
};

type BookmarkHit = {
  surah: number;
  ayah: number;
  page: number;
  color: BookmarkColor;
  text: string;
};

const SNAP = 0.32; // release past this fraction → open
const FLING = 700; // px/s that forces a snap regardless of position
const TOP_ZONE = 130; // a downward drag starting within this top band opens search
// overshootClamping kills the spring bounce while keeping the velocity hand-off.
const SLIDE = { ...SPRING.SETTLE, overshootClamping: true } as const;

// Definite articles stripped before ranking so a search for "baqarah"/"بقرة" treats
// Al-Baqarah as an exact/prefix hit, not a mid-name substring. Transliterated uses
// al- and its sun-letter assimilations; Arabic always writes the article as ال.
const SURAH_ARTICLES = ["al-", "an-", "ar-", "as-", "ash-", "at-", "ath-", "ad-", "adh-", "az-"];
const stripArticle = (s: string) => {
  for (const a of SURAH_ARTICLES) if (s.startsWith(a)) return s.slice(a.length);
  return s;
};
const stripArabicArticle = (s: string) => (s.startsWith("ال") ? s.slice(2) : s);

// Pull-down-to-search: a gesture-driven overlay revealed by dragging down from
// the top of the reader (a top-down shade — search bar first), dismissed by
// swiping up (when the results fit), tapping the backdrop, or the close button.
// Matches verse text (FTS), surah names (transliterated + Arabic), and highlight
// labels/colours; a result jumps to its page and closes.
export type QuranSearchHandle = { open: () => void };

type SearchOverlayProps = {
  children: ReactNode;
  besidePaper?: QuranThemeType;
  finalFocus?: RefObject<HostInstance | null>;
  pageFocus?: RefObject<ViewInstance | null>;
};

const QuranSearchOverlay = forwardRef<QuranSearchHandle, SearchOverlayProps>(
  ({ children, besidePaper, finalFocus, pageFocus }, ref) => {
    const { t } = useTranslation();
    const { height: screenH } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const expanded = useDeviceClass() === DEVICE_CLASS.EXPANDED;
    const { isRTL } = useRTL();
    const setCurrentPage = useQuranStore((s) => s.setCurrentPage);
    const setFlashAyah = useQuranStore((s) => s.setFlashAyah);
    const selectHaptic = useHaptic(HAPTIC_FEEDBACK.LIGHT);
    const BackIcon = isRTL ? ArrowRight : ArrowLeft;

    const [query, setQuery] = useState("");
    const [surahs, setSurahs] = useState<SurahMeta[]>([]);
    const [hits, setHits] = useState<AyahSearchHit[]>([]);
    const [open, setOpen] = useState(false);
    const [beside, setBeside] = useState(false);
    const paper = beside ? besidePaper : undefined;
    const chrome = useQuranChromeColors(
      paper ? (isDarkPaper(paper) ? BRIGHTNESS.DARK : BRIGHTNESS.LIGHT) : undefined
    );

    // Only the legacy list's ref carries the handlerTag the close-pan relates to.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const scrollRef = useRef<LegacyScrollView>(null);
    const inputRef = useRef<TextInputInstance>(null);

    const progress = useSharedValue(0); // 0 closed → 1 open
    const selectFade = useSharedValue(1); // 1 visible → 0 dissolved (select close)
    const scrollY = useSharedValue(0); // current results scroll offset
    const dismissing = useSharedValue(false); // this up-drag started at the top
    const startX = useSharedValue(0); // open-drag origin, for zone + axis gating
    const startY = useSharedValue(0);

    // --- open/close state, set from gesture worklets and JS handlers alike ---
    const applyOpen = (v: boolean) => {
      setOpen(v);
      if (!v) {
        setBeside(false);
        setQuery("");
      }
    };
    const close = () => {
      progress.set(beside ? 0 : withSpring(0, SLIDE));
      applyOpen(false);
    };
    useDismissOnBack(open && !beside, close);

    // Selecting a result dissolves the overlay in place (a quick ease-out fade,
    // no height roll-up) so the reader and its freshly-highlighted ayah are
    // revealed cleanly — distinct from the gesture/backdrop spring-collapse.
    const finishSelectClose = () => {
      progress.set(0);
      selectFade.set(1);
      applyOpen(false);
    };
    const closeForSelect = () => {
      if (beside) return close();
      selectFade.set(
        withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(finishSelectClose);
        })
      );
    };

    // autoFocus is unreliable inside the height-animating panel: it runs at mount,
    // racing layout, so the keyboard may never rise (and on Android the field reads
    // as already-focused, so a later tap is no focus change either). Focus
    // explicitly once the panel has opened — a real focus change that reliably
    // raises the keyboard on both platforms.
    useEffect(() => {
      if (!open || beside) return;
      const id = setTimeout(() => inputRef.current?.focus(), 250);
      return () => clearTimeout(id);
    }, [open, beside]);

    useImperativeHandle(
      ref,
      () => ({
        open: () => {
          setBeside(expanded);
          progress.set(expanded ? 0 : withSpring(1, SLIDE));
          setOpen(true);
        },
      }),
      [expanded, progress]
    );

    useEffect(() => {
      QuranContentDB.getAllSurahs().then(setSurahs);
    }, []);

    // Debounced verse search; empty query clears (inside the timeout, not the body).
    useEffect(() => {
      const trimmed = query.trim();
      const id = setTimeout(
        () => {
          if (!trimmed) {
            setHits([]);
            return;
          }
          QuranContentDB.searchAyahs(trimmed).then(setHits);
        },
        trimmed ? 200 : 0
      );
      return () => clearTimeout(id);
    }, [query]);

    const q = query.trim().toLowerCase();
    const surahHits = useMemo(() => {
      if (!q) return [];
      const arq = query.trim();
      // 0 = exact, 1 = starts-with, 2 = contains — for transliterated or Arabic name,
      // each compared with and without its definite article.
      const rank = (s: SurahMeta) => {
        const name = s.nameTransliterated.toLowerCase();
        const bare = stripArticle(name);
        const arName = s.nameArabic;
        const arBare = stripArabicArticle(arName);
        if (name === q || bare === q || arName === arq || arBare === arq) return 0;
        if (
          name.startsWith(q) ||
          bare.startsWith(q) ||
          arName.startsWith(arq) ||
          arBare.startsWith(arq)
        )
          return 1;
        return 2;
      };
      return surahs
        .filter((s) => s.nameTransliterated.toLowerCase().includes(q) || s.nameArabic.includes(arq))
        .sort((a, b) => rank(a) - rank(b) || a.number - b.number);
    }, [q, query, surahs]);

    // FTS picks the best 50 matches; re-sort those by mushaf order so earlier surahs
    // (e.g. Al-Baqarah) lead the verse results.
    const sortedHits = useMemo(
      () => [...hits].sort((a, b) => a.surahNumber - b.surahNumber || a.ayahNumber - b.ayahNumber),
      [hits]
    );

    const highlights = useHighlightStore((s) => s.highlights);
    const labels = useHighlightStore((s) => s.labels);
    const [hlHits, setHlHits] = useState<HighlightHit[]>([]);

    const matchedColors = useMemo(() => {
      const set = new Set<HighlightColor>();
      if (!q) return set;
      for (const color of HIGHLIGHT_COLOR_ORDER) {
        const label = (labels[color] ?? t(`quran.highlight.color.${color}`)).toLowerCase();
        if (label.includes(q) || color.includes(q)) set.add(color);
      }
      return set;
    }, [q, labels, t]);

    const matchedHighlights = useMemo(
      () => highlights.filter((h) => matchedColors.has(h.color)),
      [highlights, matchedColors]
    );

    useEffect(() => {
      let active = true;
      Promise.all(
        matchedHighlights.map(async (h) => {
          const a = await QuranContentDB.getAyah(h.surah, h.ayah);
          return {
            surah: h.surah,
            ayah: h.ayah,
            page: a?.page ?? 1,
            color: h.color,
            text: a?.text ?? "",
          };
        })
      ).then((res) => {
        if (active) setHlHits(res);
      });
      return () => {
        active = false;
      };
    }, [matchedHighlights]);

    // Bookmarks: same shape as highlights — match by ribbon name or colour, then
    // resolve each placed ribbon's verse text (its page is already stored).
    const bookmarks = useBookmarkStore((s) => s.bookmarks);
    const bmLabels = useBookmarkStore((s) => s.labels);
    const [bmHits, setBmHits] = useState<BookmarkHit[]>([]);

    const matchedBmColors = useMemo(() => {
      const set = new Set<BookmarkColor>();
      if (!q) return set;
      for (const color of BOOKMARK_COLOR_ORDER) {
        const label = (bmLabels[color] ?? t(`quran.bookmark.color.${color}`)).toLowerCase();
        if (label.includes(q) || color.includes(q)) set.add(color);
      }
      return set;
    }, [q, bmLabels, t]);

    const matchedBookmarks = useMemo(
      () => bookmarks.filter((b) => matchedBmColors.has(b.color)),
      [bookmarks, matchedBmColors]
    );

    useEffect(() => {
      let active = true;
      Promise.all(
        matchedBookmarks.map(async (b) => {
          const a = await QuranContentDB.getAyah(b.surah, b.ayah);
          return {
            surah: b.surah,
            ayah: b.ayah,
            page: b.page,
            color: b.color,
            text: a?.text ?? "",
          };
        })
      ).then((res) => {
        if (active) setBmHits(res);
      });
      return () => {
        active = false;
      };
    }, [matchedBookmarks]);

    // A verse/highlight result also flags its ayah so the reader pulse-highlights
    // it on arrival.
    const jumpTo = (at: AyahRef & { page: number }) => {
      selectHaptic();
      openAtAyah(setCurrentPage, at);
      setFlashAyah({ surah: at.surah, ayah: at.ayah });
      closeForSelect();
    };
    // A surah opens at its first ayah, with no flag.
    const openSurah = (surah: number, page: number) => {
      selectHaptic();
      openAtAyah(setCurrentPage, { surah, ayah: 1, page });
      closeForSelect();
    };

    // --- gestures ---
    const drag = (changeY: number) => {
      "worklet";
      progress.set(Math.min(1, Math.max(0, progress.get() + changeY / screenH)));
    };
    const release = (toOpen: boolean, velocityY: number) => {
      "worklet";
      progress.set(withSpring(toOpen ? 1 : 0, { ...SLIDE, velocity: velocityY }));
      scheduleOnRN(applyOpen, toOpen);
    };

    // Parent gesture over the whole reader. Manual activation means it only claims
    // the touch for a downward drag that starts in the top zone; taps, long-presses,
    // horizontal page-turns and scrolls fall through to the reader/page below.
    const openPan = Gesture.Pan()
      .manualActivation(true)
      .onTouchesDown((e) => {
        const tch = e.allTouches[0];
        startX.set(tch.x);
        startY.set(tch.y);
      })
      .onTouchesMove((e, state) => {
        if (progress.get() >= 1) return;
        const tch = e.allTouches[0];
        const dx = tch.x - startX.get();
        const dy = tch.y - startY.get();
        if (startY.get() <= TOP_ZONE && dy > 10 && dy > Math.abs(dx)) {
          state.activate();
        } else if (startY.get() > TOP_ZONE || dy < -8 || Math.abs(dx) > 16) {
          state.fail();
        }
      })
      .onChange((e) => drag(e.changeY))
      .onEnd((e) => release(progress.get() > SNAP || e.velocityY > FLING, e.velocityY));

    // Up-swipe dismiss. Latches at gesture start: if the list was at the top, this
    // drag dismisses the panel (follows the finger); otherwise it's a normal scroll
    // (the close button / backdrop still dismiss). Latching avoids stutter when the
    // simultaneous scroll moves the offset mid-drag.
    const closePan = Gesture.Pan()
      .activeOffsetY([-12, 9999]) // up-only
      .failOffsetX([-24, 24])
      // eslint-disable-next-line react-hooks/refs -- gesture-handler's documented compose API
      .simultaneousWithExternalGesture(scrollRef)
      .onStart(() => dismissing.set(scrollY.get() <= 0))
      .onChange((e) => {
        if (dismissing.get()) drag(e.changeY);
      })
      .onEnd((e) => {
        if (!dismissing.get()) return;
        const stayOpen = progress.get() > 1 - SNAP && e.velocityY > -FLING;
        release(stayOpen, e.velocityY);
      });

    const panelStyle = useAnimatedStyle(() => ({
      height: interpolate(progress.get(), [0, 1], [0, screenH], Extrapolation.CLAMP),
      // Hold opaque through the drag, fade only over the last stretch so a gesture
      // close dissolves rather than hard-wiping; `selectFade` adds the in-place
      // dissolve when a result is tapped (panel stays full height, just fades).
      opacity:
        interpolate(progress.get(), [0, 0.5, 1], [0, 1, 1], Extrapolation.CLAMP) * selectFade.get(),
    }));
    const backdropStyle = useAnimatedStyle(() => ({
      opacity: progress.get() * 0.4 * selectFade.get(),
    }));

    const hasQuery = q.length > 0;
    const empty =
      hasQuery &&
      hlHits.length === 0 &&
      bmHits.length === 0 &&
      surahHits.length === 0 &&
      hits.length === 0;

    const results = (
      <YStack flex={1} paddingTop={beside ? undefined : insets.top}>
        <XStack alignItems="center" gap="$2" paddingHorizontal="$3" paddingVertical="$2">
          {!beside && (
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel={t("common.back")}
              hitSlop={8}
              style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
              <BackIcon color={chrome.accent} size={24} />
            </Pressable>
          )}

          <XStack
            flex={1}
            alignItems="center"
            gap="$2"
            backgroundColor={chrome.cardBorder}
            borderRadius={beside ? "$control" : 12}
            paddingHorizontal="$3"
            height={44}>
            <Search color={chrome.subtleText} size={18} />
            <TextInput
              // Remount on open/close so closing mounts an unfocused field
              // (dismissing the keyboard); the effect above focuses it on open.
              // Plain RN TextInput, not the styled Input: the styled wrapper's
              // text renders invisibly inside the panel's animated opacity on
              // Android.
              ref={inputRef}
              key={open ? "open" : "closed"}
              value={query}
              onChangeText={setQuery}
              placeholder={t("quran.search.placeholder")}
              placeholderTextColor={chrome.subtleText}
              style={{
                flex: 1,
                fontSize: 16,
                padding: 0,
                color: chrome.text,
                textAlign: isRTL ? "right" : "left",
                writingDirection: isRTL ? "rtl" : "ltr",
              }}
            />
            {query.length > 0 && beside && (
              <Target
                onPress={() => setQuery("")}
                accessibilityRole="button"
                accessibilityLabel={t("a11y.common.clearSearch")}
                alignItems="center"
                justifyContent="center">
                <X color={chrome.subtleText} size={18} />
              </Target>
            )}
            {query.length > 0 && !beside && (
              <Pressable
                onPress={() => setQuery("")}
                accessibilityRole="button"
                accessibilityLabel={t("a11y.common.clearSearch")}
                hitSlop={8}>
                <X color={chrome.subtleText} size={18} />
              </Pressable>
            )}
          </XStack>
        </XStack>

        {/* eslint-disable-next-line @typescript-eslint/no-deprecated */}
        <LegacyScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          scrollEventThrottle={16}
          onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingBottom: beside ? 0 : insets.bottom + 24,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          {hasQuery && (
            <>
              {bmHits.length > 0 && (
                <>
                  <SectionLabel chrome={chrome} text={t("quran.library.bookmarks")} />
                  {bmHits.map((b) => (
                    <BookmarkRow
                      key={`b-${b.surah}:${b.ayah}`}
                      chrome={chrome}
                      hit={b}
                      label={bmLabels[b.color] ?? t(`quran.bookmark.color.${b.color}`)}
                      onPress={() => jumpTo(b)}
                    />
                  ))}
                </>
              )}
              {hlHits.length > 0 && (
                <>
                  <SectionLabel chrome={chrome} text={t("quran.library.highlights")} />
                  {hlHits.map((h) => (
                    <HighlightRow
                      key={`h-${h.surah}:${h.ayah}`}
                      chrome={chrome}
                      hit={h}
                      label={labels[h.color] ?? t(`quran.highlight.color.${h.color}`)}
                      onPress={() => jumpTo(h)}
                    />
                  ))}
                </>
              )}
              {surahHits.length > 0 && (
                <>
                  <SectionLabel chrome={chrome} text={t("quran.browse.surahs")} />
                  {surahHits.map((s) => (
                    <SurahRow
                      key={`s-${s.number}`}
                      chrome={chrome}
                      surah={s}
                      onPress={() => openSurah(s.number, s.pageStart)}
                    />
                  ))}
                </>
              )}
              {hits.length > 0 && (
                <>
                  <SectionLabel chrome={chrome} text={t("quran.browse.verses")} />
                  {sortedHits.map((hit) => (
                    <VerseRow
                      key={`v-${hit.surahNumber}:${hit.ayahNumber}`}
                      chrome={chrome}
                      hit={hit}
                      onPress={() =>
                        jumpTo({
                          surah: hit.surahNumber,
                          ayah: hit.ayahNumber,
                          page: hit.page,
                        })
                      }
                    />
                  ))}
                </>
              )}
              {empty && (
                <YStack paddingVertical="$10" alignItems="center" gap="$2">
                  <Search color={chrome.subtleText} size={28} />
                  <Text fontSize={14} fontWeight="600" color={chrome.subtleText}>
                    {t("quran.browse.noResults")}
                  </Text>
                </YStack>
              )}
            </>
          )}
        </LegacyScrollView>
      </YStack>
    );

    return (
      <>
        {/* The reader lives inside the open-pan, so the pan is a *parent* gesture
          (arbitrated with the reader's tap + page long-press) rather than an
          overlay on top — taps/long-presses are never blocked. */}
        <GestureDetector gesture={openPan}>
          <NativeView style={{ flex: 1 }}>
            {expanded && pageFocus && (
              <NativeView
                ref={pageFocus}
                accessible
                accessibilityLabel={t("quran.featureCard.title")}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
            )}
            {children}
          </NativeView>
        </GestureDetector>

        {beside ? (
          <ReaderBesidePanel
            quranTheme={paper}
            ink={chrome.accent}
            finalFocus={finalFocus}
            pageFocus={pageFocus}
            onClose={close}
            onShow={() => inputRef.current?.focus()}>
            {results}
          </ReaderBesidePanel>
        ) : (
          <>
            <Animated.View
              pointerEvents={open ? "auto" : "none"}
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "#000", zIndex: 30 },
                backdropStyle,
              ]}>
              <Pressable style={{ flex: 1 }} onPress={close} />
            </Animated.View>

            <Animated.View
              pointerEvents={open ? "auto" : "none"}
              style={[
                { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden", zIndex: 40 },
                { backgroundColor: chrome.background },
                panelStyle,
              ]}>
              <GestureDetector gesture={closePan}>{results}</GestureDetector>
            </Animated.View>
          </>
        )}
      </>
    );
  }
);

QuranSearchOverlay.displayName = "QuranSearchOverlay";

const SectionLabel = ({
  chrome,
  text,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  text: string;
}) => (
  <Text
    fontSize={13}
    fontWeight="700"
    color={chrome.subtleText}
    paddingTop="$3"
    paddingBottom="$1"
    paddingHorizontal="$1">
    {text}
  </Text>
);

const HighlightRow = ({
  chrome,
  hit,
  label,
  onPress,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  hit: HighlightHit;
  label: string;
  onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${localizedSurahName(hit.surah)} ${hit.ayah}`}>
    <YStack gap="$1.5" paddingVertical="$3" borderBottomWidth={1} borderColor="$borderColor">
      <XStack alignItems="center" justifyContent="space-between">
        <XStack alignItems="center" gap="$2">
          <View
            width={10}
            height={10}
            borderRadius={5}
            backgroundColor={HIGHLIGHT_COLORS[hit.color].solid}
          />
          <Text
            fontSize={13}
            fontWeight="600"
            color={chrome.text}
            style={{ fontFamily: metadataFontFamily() }}>
            {localizedSurahName(hit.surah)} : {formatNumberToLocale(String(hit.ayah))}
          </Text>
        </XStack>
        <Text fontSize={11} color={chrome.subtleText}>
          {label}
        </Text>
      </XStack>
      <Text
        numberOfLines={2}
        style={{
          fontSize: 18,
          lineHeight: 32,
          writingDirection: "rtl",
          textAlign: "right",
          fontFamily: QURAN_TEXT_FONT,
          color: chrome.text,
        }}>
        {hit.text}
      </Text>
    </YStack>
  </Pressable>
);

const BookmarkRow = ({
  chrome,
  hit,
  label,
  onPress,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  hit: BookmarkHit;
  label: string;
  onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${localizedSurahName(hit.surah)} ${hit.ayah}`}>
    <YStack gap="$1.5" paddingVertical="$3" borderBottomWidth={1} borderColor="$borderColor">
      <XStack alignItems="center" justifyContent="space-between">
        <XStack alignItems="center" gap="$2">
          <View
            width={10}
            height={10}
            borderRadius={5}
            backgroundColor={BOOKMARK_COLORS[hit.color].solid}
          />
          <Text
            fontSize={13}
            fontWeight="600"
            color={chrome.text}
            style={{ fontFamily: metadataFontFamily() }}>
            {localizedSurahName(hit.surah)} : {formatNumberToLocale(String(hit.ayah))}
          </Text>
        </XStack>
        <Text fontSize={11} color={chrome.subtleText}>
          {label}
        </Text>
      </XStack>
      <Text
        numberOfLines={2}
        style={{
          fontSize: 18,
          lineHeight: 32,
          writingDirection: "rtl",
          textAlign: "right",
          fontFamily: QURAN_TEXT_FONT,
          color: chrome.text,
        }}>
        {hit.text}
      </Text>
    </YStack>
  </Pressable>
);

const SurahRow = ({
  chrome,
  surah,
  onPress,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  surah: SurahMeta;
  onPress: () => void;
}) => {
  const { t } = useTranslation();
  const place =
    surah.revelationPlace === RevelationPlace.MAKKAH
      ? t("quran.surah.makki")
      : t("quran.surah.madani");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={localizedSurahName(surah.number)}>
      <XStack
        alignItems="center"
        gap="$3"
        paddingVertical="$3"
        borderBottomWidth={1}
        borderColor="$borderColor">
        <YStack
          width={34}
          height={34}
          borderRadius={17}
          alignItems="center"
          justifyContent="center"
          backgroundColor={chrome.cardBorder}>
          <Text fontSize={13} fontWeight="700" color={chrome.text}>
            {formatNumberToLocale(String(surah.number))}
          </Text>
        </YStack>
        <YStack flex={1}>
          <Text
            fontSize={15}
            fontWeight="600"
            color={chrome.text}
            style={{ fontFamily: metadataFontFamily() }}>
            {localizedSurahName(surah.number)}
          </Text>
          <Text fontSize={12} color={chrome.subtleText}>
            {place} · {t("quran.surah.ayahCount", { count: surah.ayahCount })}
          </Text>
        </YStack>
      </XStack>
    </Pressable>
  );
};

const VerseRow = ({
  chrome,
  hit,
  onPress,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  hit: AyahSearchHit;
  onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${localizedSurahName(hit.surahNumber)} ${hit.ayahNumber}`}>
    <YStack gap="$1.5" paddingVertical="$3" borderBottomWidth={1} borderColor="$borderColor">
      <XStack alignItems="center" justifyContent="space-between">
        <Text
          fontSize={13}
          fontWeight="600"
          color={chrome.text}
          style={{ fontFamily: metadataFontFamily() }}>
          {localizedSurahName(hit.surahNumber)} : {formatNumberToLocale(String(hit.ayahNumber))}
        </Text>
        <Text fontSize={11} color={chrome.subtleText}>
          {formatNumberToLocale(String(hit.page))}
        </Text>
      </XStack>
      <Text
        numberOfLines={2}
        style={{
          fontSize: 18,
          lineHeight: 32,
          writingDirection: "rtl",
          textAlign: "right",
          fontFamily: QURAN_TEXT_FONT,
          color: chrome.text,
        }}>
        {hit.text}
      </Text>
    </YStack>
  </Pressable>
);

export default QuranSearchOverlay;
