import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { getTokenValue, XStack, YStack } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Search, X } from "lucide-react-native";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";

import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { Text } from "@/components/ui/text";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QURAN_BROWSE_TAB, TOTAL_PAGES, QURAN_FONT_FAMILY } from "@/constants/Quran";
import {
  QuranContentDB,
  type AyahSearchHit,
  type DivisionStart,
} from "@/services/quran-content-db";
import { openAtAyah, openPageNumber, type OpenPage } from "@/services/quran-engine/ayahJump";
import type { AyahRef } from "@/utils/mushafAddress";
import { localizedSurahName, metadataFontFamily } from "@/utils/surahName";
import { formatNumberToLocale } from "@/utils/number";
import { juzForPage, juzLabel } from "@/utils/juz";
import { useQuranStore } from "@/stores/quran";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useRTL } from "@/contexts/RTLContext";
import { RevelationPlace } from "@/enums/quran";
import { Segmented } from "@/components/quran/settings/SettingsControls";
import type { SurahMeta } from "@/types/quran";
import { touchBox, touchFloor, touchPad } from "@/components/ui/pressable/touchPad";

type BrowseTab = (typeof QURAN_BROWSE_TAB)[keyof typeof QURAN_BROWSE_TAB];
const BROWSE_TABS = Object.values(QURAN_BROWSE_TAB);

/** The search clear mark's drawn size. */
const CLEAR_ICON = 16;
/** The gap between the search field's parts. */
const FIELD_GAP = "$2";
/** The search field's side padding. */
const FIELD_PAD = "$3";
/** The index's side inset on its own screen; a sheet brings its own. */
const SIDE_INSET = "$3";
const LIST_SIDE_INSET = 12;

export const BROWSE_INDEX_PART = { LIST: "browse-index-list" } as const;

// Full-page browse + search: surah / juz / hizb / page navigation plus general
// search (surah names + verse full-text via FTS). Embeddable content (no frame)
// so it can be a standalone route and a tab inside the Library hub.
export const BrowseIndex = ({
  onNavigate,
  initialTab = QURAN_BROWSE_TAB.SURAH,
  inSheet = false,
  header,
}: {
  onNavigate: OpenPage;
  initialTab?: BrowseTab;
  /** Stands above the search, such as the way back to the saved place. */
  header?: ReactNode;
  /** Inside a bottom sheet: scroll through the sheet so its drag yields. */
  inSheet?: boolean;
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const chrome = useQuranChromeColors();
  const { isRTL } = useRTL();
  const List = inSheet ? BottomSheetScrollView : ScrollView;

  const [tab, setTab] = useState<BrowseTab>(initialTab);
  const [query, setQuery] = useState("");
  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [juz, setJuz] = useState<DivisionStart[]>([]);
  const [hizb, setHizb] = useState<DivisionStart[]>([]);
  const [pageInput, setPageInput] = useState("");
  const [verseHits, setVerseHits] = useState<AyahSearchHit[]>([]);

  useEffect(() => {
    QuranContentDB.getAllSurahs().then(setSurahs);
    QuranContentDB.getJuzStartPages().then(setJuz);
    QuranContentDB.getHizbStartPages().then(setHizb);
  }, []);

  // Debounced verse full-text search; cleared when the query empties.
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVerseHits([]);
      return;
    }
    let active = true;
    const handle = setTimeout(() => {
      QuranContentDB.searchAyahs(trimmed).then((hits) => {
        if (active) setVerseHits(hits);
      });
    }, 250);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [query]);

  // A row that starts at an ayah opens on the engine page that prints it.
  const openAt = (at: AyahRef & { page: number }) => openAtAyah(onNavigate, at);

  const submitPage = () => {
    const n = parseInt(pageInput, 10);
    if (Number.isFinite(n)) openPageNumber(onNavigate, Math.max(1, Math.min(TOTAL_PAGES, n)));
  };

  // Live destination preview for the page jump: resolve which surah + juz the
  // typed page lands on, so the jump is confirmed before it happens.
  const parsedPage = parseInt(pageInput, 10);
  const pageValid = Number.isFinite(parsedPage) && parsedPage >= 1 && parsedPage <= TOTAL_PAGES;

  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!q) return [];
    return surahs.filter(
      (s) =>
        s.nameTransliterated.toLowerCase().includes(q) ||
        s.nameArabic.includes(query.trim()) ||
        String(s.number) === q
    );
  }, [q, query, surahs]);

  // The surah a division (juz/hizb) opens into — the last surah starting at or
  // before its page — for the "Begins {surah} · page N" subtitle.
  const surahAtPage = (page: number) =>
    surahs.filter((s) => s.pageStart <= page).slice(-1)[0] ?? surahs[0];
  const divisionSubtitle = (page: number) => {
    const s = surahAtPage(page);
    return s
      ? t("quran.browse.beginsAt", {
          surah: localizedSurahName(s.number),
          page: formatNumberToLocale(String(page)),
        })
      : "";
  };

  // With the clear mark shown, the field ends where its grown box starts and
  // the card's end padding holds the box.
  const clearGrowth = touchPad(CLEAR_ICON).padding;
  const clearShown = query.length > 0;
  const clearGap = Math.max(0, clearGrowth - getTokenValue(FIELD_GAP, "space"));
  const cardEnd = Math.max(clearGrowth, getTokenValue(FIELD_PAD, "space"));

  return (
    <YStack flex={1}>
      {header ? (
        <YStack paddingHorizontal={inSheet ? "$0" : SIDE_INSET} paddingTop="$2">
          {header}
        </YStack>
      ) : null}
      {/* Search */}
      <XStack
        alignItems="center"
        gap="$2"
        paddingHorizontal={inSheet ? "$0" : SIDE_INSET}
        paddingVertical="$2">
        <Card
          flex={1}
          alignItems="center"
          gap={FIELD_GAP}
          flexDirection="row"
          borderWidth={1}
          borderColor="$borderColor"
          paddingHorizontal={FIELD_PAD}
          paddingEnd={clearShown ? cardEnd : FIELD_PAD}
          height={44}>
          <Search color={chrome.subtleText} size={18} />
          <Input
            flex={1}
            value={query}
            onChangeText={setQuery}
            placeholder={t("quran.browse.searchPlaceholder")}
            borderWidth={0}
            backgroundColor="transparent"
            paddingHorizontal="$0"
            autoCapitalize="none"
            marginEnd={clearShown ? clearGap : 0}
          />
          {clearShown && (
            <Pressable
              onPress={() => setQuery("")}
              accessibilityRole="button"
              accessibilityLabel={t("common.clear")}
              style={touchPad(CLEAR_ICON)}>
              <X color={chrome.subtleText} size={CLEAR_ICON} />
            </Pressable>
          )}
        </Card>
      </XStack>

      {!q && (
        <YStack paddingHorizontal={inSheet ? "$0" : SIDE_INSET} paddingBottom="$2" gap="$2">
          <Segmented
            chrome={chrome}
            compact
            selected={tab}
            onSelect={setTab}
            options={[
              { value: QURAN_BROWSE_TAB.SURAH, label: t("quran.goto.surah") },
              { value: QURAN_BROWSE_TAB.JUZ, label: t("quran.goto.juz") },
              { value: QURAN_BROWSE_TAB.HIZB, label: t("quran.goto.hizb") },
              { value: QURAN_BROWSE_TAB.PAGE, label: t("quran.goto.page") },
            ]}
          />
          {tab === QURAN_BROWSE_TAB.PAGE && (
            <YStack gap="$3" alignItems="center" paddingTop="$2">
              <Input
                value={pageInput}
                onChangeText={setPageInput}
                onSubmitEditing={submitPage}
                keyboardType="number-pad"
                textAlign="center"
                fontSize={32}
                fontWeight="700"
                width={150}
                height={64}
                placeholder={formatNumberToLocale("0")}
              />
              {/* Live destination: surah + juz the page lands on, or the range. */}
              <Text fontSize={13} fontWeight="600" color={chrome.subtleText} textAlign="center">
                {pageValid
                  ? [
                      surahAtPage(parsedPage)?.number != null
                        ? localizedSurahName(surahAtPage(parsedPage).number)
                        : null,
                      juzLabel(juzForPage(parsedPage)),
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : t("quran.goto.pagePrompt", {
                      from: formatNumberToLocale("1"),
                      total: formatNumberToLocale(String(TOTAL_PAGES)),
                    })}
              </Text>
              <Pressable
                onPress={submitPage}
                disabled={!pageValid}
                accessibilityRole="button"
                accessibilityState={{ disabled: !pageValid }}
                accessibilityLabel={t("quran.goto.go")}
                style={{ width: "100%", ...touchFloor() }}>
                <YStack
                  backgroundColor={pageValid ? chrome.accent : chrome.progressTrack}
                  height={48}
                  borderRadius="$3"
                  alignItems="center"
                  justifyContent="center"
                  opacity={pageValid ? 1 : 0.6}>
                  <Text
                    color={pageValid ? chrome.onAccent : chrome.subtleText}
                    fontWeight="700"
                    fontSize={15}>
                    {t("quran.goto.go")}
                  </Text>
                </YStack>
              </Pressable>
            </YStack>
          )}
        </YStack>
      )}

      <List
        testID={BROWSE_INDEX_PART.LIST}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: inSheet ? 0 : LIST_SIDE_INSET,
          paddingBottom: insets.bottom + 24,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {q ? (
          <>
            {results.length > 0 && (
              <>
                <SectionLabel
                  chrome={chrome}
                  text={t("quran.browse.surahs")}
                  count={results.length}
                />
                {results.map((s) => (
                  <SurahRow
                    key={`s-${s.number}`}
                    chrome={chrome}
                    surah={s}
                    onPress={() => openAt({ surah: s.number, ayah: 1, page: s.pageStart })}
                    t={t}
                  />
                ))}
              </>
            )}
            {verseHits.length > 0 && (
              <>
                <SectionLabel
                  chrome={chrome}
                  text={t("quran.browse.verses")}
                  count={verseHits.length}
                />
                {verseHits.map((h) => (
                  <VerseRow
                    key={`v-${h.surahNumber}:${h.ayahNumber}`}
                    chrome={chrome}
                    hit={h}
                    onPress={() =>
                      openAt({ surah: h.surahNumber, ayah: h.ayahNumber, page: h.page })
                    }
                  />
                ))}
              </>
            )}
            {results.length === 0 && verseHits.length === 0 && (
              <YStack paddingVertical="$10" alignItems="center" gap="$2">
                <Search color={chrome.subtleText} size={28} />
                <Text fontSize={14} fontWeight="600" color={chrome.subtleText}>
                  {t("quran.browse.noResults")}
                </Text>
              </YStack>
            )}
          </>
        ) : (
          <>
            {tab === QURAN_BROWSE_TAB.SURAH &&
              surahs.map((s) => (
                <SurahRow
                  key={s.number}
                  chrome={chrome}
                  surah={s}
                  onPress={() => openAt({ surah: s.number, ayah: 1, page: s.pageStart })}
                  t={t}
                />
              ))}
            {tab === QURAN_BROWSE_TAB.JUZ &&
              juz.map((j) => (
                <DivisionRow
                  key={j.division}
                  chrome={chrome}
                  isRTL={isRTL}
                  leading={j.division}
                  title={juzLabel(j.division)}
                  subtitle={divisionSubtitle(j.page)}
                  onPress={() => openAt(j)}
                />
              ))}
            {tab === QURAN_BROWSE_TAB.HIZB &&
              hizb.map((h) => (
                <DivisionRow
                  key={h.division}
                  chrome={chrome}
                  isRTL={isRTL}
                  leading={h.division}
                  title={t("quran.goto.hizbLabel", {
                    n: formatNumberToLocale(String(h.division)),
                  })}
                  subtitle={divisionSubtitle(h.page)}
                  onPress={() => openAt(h)}
                />
              ))}
          </>
        )}
      </List>
    </YStack>
  );
};

const SectionLabel = ({
  chrome,
  text,
  count,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  text: string;
  count: number;
}) => (
  <Text
    fontSize={13}
    fontWeight="700"
    color={chrome.text}
    paddingTop="$3"
    paddingBottom="$1"
    paddingHorizontal="$1">
    {text} ({formatNumberToLocale(String(count))})
  </Text>
);

const SurahRow = ({
  chrome,
  surah,
  onPress,
  t,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  surah: SurahMeta;
  onPress: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) => {
  const place =
    surah.revelationPlace === RevelationPlace.MAKKAH
      ? t("quran.surah.makki")
      : t("quran.surah.madani");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={localizedSurahName(surah.number)}
      style={touchFloor()}>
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
          // eslint-disable-next-line no-restricted-syntax -- circular number badge, not a card surface
          backgroundColor="$backgroundSecondary">
          <Text fontSize={13} fontWeight="700" color={chrome.accent}>
            {formatNumberToLocale(String(surah.number))}
          </Text>
        </YStack>
        <YStack flex={1} gap="$1">
          <Text
            fontSize={16}
            fontWeight="700"
            color={chrome.text}
            style={{ fontFamily: metadataFontFamily() }}>
            {localizedSurahName(surah.number)}
          </Text>
          <Text fontSize={12} color={chrome.subtleText}>
            {t("quran.goto.page")} {formatNumberToLocale(String(surah.pageStart))} ·{" "}
            {t("quran.surah.ayahCount", { count: surah.ayahCount })} · {place}
          </Text>
        </YStack>
      </XStack>
    </Pressable>
  );
};

const DivisionRow = ({
  chrome,
  isRTL,
  leading,
  title,
  subtitle,
  onPress,
}: {
  chrome: ReturnType<typeof useQuranChromeColors>;
  isRTL: boolean;
  leading: number;
  title: string;
  subtitle: string;
  onPress: () => void;
}) => {
  const Chevron = isRTL ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title} · ${subtitle}`}
      style={touchFloor()}>
      <Card
        alignItems="center"
        gap="$3"
        padding="$3"
        marginBottom="$2"
        borderWidth={1}
        borderColor="$borderColor"
        borderRadius={14}
        flexDirection="row">
        <YStack
          width={40}
          height={40}
          borderRadius={12}
          alignItems="center"
          justifyContent="center"
          style={{ backgroundColor: `${chrome.accent}14` }}>
          <Text fontSize={15} fontWeight="700" color={chrome.accent}>
            {formatNumberToLocale(String(leading))}
          </Text>
        </YStack>
        <YStack flex={1} gap="$1">
          <Text
            fontSize={15}
            fontWeight="600"
            color={chrome.text}
            style={{ fontFamily: metadataFontFamily() }}>
            {title}
          </Text>
          <Text fontSize={12} color={chrome.subtleText}>
            {subtitle}
          </Text>
        </YStack>
        <Chevron color={chrome.subtleText} size={18} />
      </Card>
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
    accessibilityLabel={`${localizedSurahName(hit.surahNumber)} ${hit.ayahNumber}`}
    style={touchFloor()}>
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
        fontSize={18}
        lineHeight={32}
        style={{
          writingDirection: "rtl",
          textAlign: "right",
          fontFamily: QURAN_FONT_FAMILY,
          color: chrome.text,
        }}>
        {hit.text}
      </Text>
    </YStack>
  </Pressable>
);

// Standalone route wrapper — frames BrowseIndex with a back header.
const QuranBrowseScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const chrome = useQuranChromeColors();
  const { isRTL } = useRTL();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab = BROWSE_TABS.find((tab) => tab === params.tab) ?? QURAN_BROWSE_TAB.SURAH;
  const setCurrentPage = useQuranStore((s) => s.setCurrentPage);
  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  return (
    <YStack flex={1} backgroundColor="$background">
      <ScreenStatusBar />
      <YStack flex={1} {...centredAt(EXPANDED_WIDTH.COLUMN)}>
        <XStack alignItems="center" paddingHorizontal="$3" paddingVertical="$2">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("common.back")}
            style={touchBox(36)}>
            <BackIcon color={chrome.accent} size={24} />
          </Pressable>
        </XStack>
        <BrowseIndex
          initialTab={initialTab}
          onNavigate={(page, enginePage) => {
            setCurrentPage(page, enginePage);
            router.back();
          }}
        />
      </YStack>
    </YStack>
  );
};

export default QuranBrowseScreen;
