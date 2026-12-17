import { useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { getTokenValue, XStack, YStack } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Highlighter, Bookmark, List, BookOpen } from "lucide-react-native";

import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { PANES } from "@/constants/Panes";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { Text } from "@/components/ui/text";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useRTL } from "@/contexts/RTLContext";
import { useQuranStore } from "@/stores/quran";
import { BrowseIndex } from "@/app/quran-browse";
import { BookmarksTab } from "@/components/quran/library/BookmarksTab";
import { HighlightsTab } from "@/components/quran/library/HighlightsTab";
import { KhatmahTab } from "@/components/quran/library/KhatmahTab";
import { GuideTab } from "@/components/quran/library/GuideTab";
import { QURAN_LIBRARY_TAB } from "@/constants/Quran";
import { touchBox } from "@/components/ui/pressable/touchPad";

// Tabs this screen renders; reminders live only in the reader's drawer.
type LibTab =
  | typeof QURAN_LIBRARY_TAB.INDEX
  | typeof QURAN_LIBRARY_TAB.BOOKMARKS
  | typeof QURAN_LIBRARY_TAB.HIGHLIGHTS
  | typeof QURAN_LIBRARY_TAB.KHATMAH
  | typeof QURAN_LIBRARY_TAB.GUIDE;

// Khatmah is intentionally kept in the union + render switch but omitted from the
// visible tab bar until the feature ships.
const TABS: { id: LibTab; icon: typeof List; labelKey: string }[] = [
  { id: QURAN_LIBRARY_TAB.INDEX, icon: List, labelKey: "quran.library.index" },
  { id: QURAN_LIBRARY_TAB.BOOKMARKS, icon: Bookmark, labelKey: "quran.library.bookmarks" },
  { id: QURAN_LIBRARY_TAB.HIGHLIGHTS, icon: Highlighter, labelKey: "quran.library.highlights" },
  { id: QURAN_LIBRARY_TAB.GUIDE, icon: BookOpen, labelKey: "quran.library.guide" },
];

// The Library places its sections beside the active list when both panes fit.
const QuranLibraryScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const chrome = useQuranChromeColors();
  const { isRTL } = useRTL();
  const setCurrentPage = useQuranStore((s) => s.setCurrentPage);
  const libraryTab = useQuranStore((s) => s.libraryTab);
  const setLibraryTab = useQuranStore((s) => s.setLibraryTab);
  const paired = usePaneLayout().panes === PANES.TWO;
  const params = useLocalSearchParams<{ tab?: string }>();

  // Open to the deep-linked tab if given, else the last tab the user left on;
  // the drawer stores tabs this screen does not show, which fall back to the first.
  const [tab, setTab] = useState<LibTab>(
    () =>
      (TABS.find((x) => x.id === params.tab) ?? TABS.find((x) => x.id === libraryTab) ?? TABS[0]).id
  );
  const selectTab = (id: LibTab) => {
    setTab(id);
    setLibraryTab(id);
  };
  const BackIcon = isRTL ? ArrowRight : ArrowLeft;

  const navigate = (page: number, enginePage?: number) => {
    setCurrentPage(page, enginePage);
    router.back();
  };

  const activeLabel = t(TABS.find((x) => x.id === tab)?.labelKey ?? "quran.library.title");

  const back = (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel={t("common.back")}
      style={touchBox(36)}>
      <BackIcon color={chrome.accent} size={24} />
    </Pressable>
  );

  const sections = TABS.map(({ id, icon: Icon, labelKey }) => {
    const active = id === tab;
    const color = active ? chrome.accent : chrome.subtleText;
    const label = t(labelKey);
    return (
      <Pressable
        key={id}
        onPress={() => selectTab(id)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={label}
        style={{
          flex: paired ? undefined : 1,
          flexDirection: paired ? "row" : "column",
          alignItems: "center",
          justifyContent: paired ? undefined : "center",
          gap: paired ? getTokenValue("$3", "space") : 3,
          minHeight: 48,
        }}>
        <Icon color={color} size={22} strokeWidth={active ? 2.4 : 1.8} />
        <Text
          flexShrink={paired ? 1 : undefined}
          fontSize={paired ? 16 : 11}
          fontWeight={active ? "700" : "500"}
          color={color}>
          {label}
        </Text>
      </Pressable>
    );
  });

  return (
    <YStack flex={1} backgroundColor="$background">
      <ScreenStatusBar />
      <PanePair
        narrow={NARROW.END}
        start={
          <YStack flex={1}>
            <XStack paddingHorizontal="$3" paddingVertical="$2">
              {back}
            </XStack>
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
              <YStack paddingHorizontal="$3">{sections}</YStack>
            </ScrollView>
          </YStack>
        }
        end={
          <YStack flex={1} {...centredAt(EXPANDED_WIDTH.COLUMN)}>
            <XStack
              alignItems="center"
              gap="$3"
              paddingHorizontal="$3"
              paddingVertical="$2"
              minHeight={paired ? "$target" : undefined}
              borderBottomWidth={1}
              borderBottomColor="$borderColor">
              {paired ? null : back}
              <Text flex={1} fontSize={20} fontWeight="700" color={chrome.text}>
                {activeLabel}
              </Text>
            </XStack>

            {/* The active list keeps its pane across width changes. */}
            <YStack flex={1}>
              {tab === QURAN_LIBRARY_TAB.HIGHLIGHTS && <HighlightsTab onNavigate={navigate} />}
              {tab === QURAN_LIBRARY_TAB.BOOKMARKS && <BookmarksTab onNavigate={navigate} />}
              {tab === QURAN_LIBRARY_TAB.KHATMAH && <KhatmahTab />}
              {tab === QURAN_LIBRARY_TAB.INDEX && <BrowseIndex onNavigate={navigate} />}
              {tab === QURAN_LIBRARY_TAB.GUIDE && <GuideTab />}
            </YStack>

            {paired ? null : (
              <XStack
                borderTopWidth={1}
                borderTopColor="$borderColor"
                backgroundColor="$background"
                paddingTop="$2"
                style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
                {sections}
              </XStack>
            )}
          </YStack>
        }
      />
    </YStack>
  );
};

export default QuranLibraryScreen;
