import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
  type ReactNode,
} from "react";
import { BackHandler, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { XStack, YStack } from "tamagui";
import { Bell, Bookmark, BookOpen, Highlighter, List, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EXPANDED_WIDTH } from "@/components/ui/expanded";
import { Text } from "@/components/ui/text";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useQuranStore } from "@/stores/quran";
import { useRTL } from "@/contexts/RTLContext";
import { BrowseIndex } from "@/app/quran-browse";
import { BookmarksTab } from "@/components/quran/library/BookmarksTab";
import { HighlightsTab } from "@/components/quran/library/HighlightsTab";
import { KhatmahTab } from "@/components/quran/library/KhatmahTab";
import { GuideTab } from "@/components/quran/library/GuideTab";
import { RemindersTab } from "@/components/quran/library/RemindersTab";
import { QURAN_LIBRARY_TAB } from "@/constants/Quran";
import { SPRING } from "@/constants/Motion";
import type { QuranLibraryTab } from "@/types/quran";

export type ReaderLibraryDrawerHandle = { open: (tab?: QuranLibraryTab) => void };

type ReaderLibraryDrawerProps = {
  children: ReactNode;
  // Stands above every tab; given the drawer's way to open a stored page.
  header?: (navigate: (page: number, enginePage?: number) => void) => ReactNode;
};

// Khatmah stays in the render switch but off the visible tab bar until it ships.
const TABS: { id: QuranLibraryTab; icon: typeof List; labelKey: string }[] = [
  { id: QURAN_LIBRARY_TAB.INDEX, icon: List, labelKey: "quran.library.index" },
  { id: QURAN_LIBRARY_TAB.BOOKMARKS, icon: Bookmark, labelKey: "quran.library.bookmarks" },
  { id: QURAN_LIBRARY_TAB.HIGHLIGHTS, icon: Highlighter, labelKey: "quran.library.highlights" },
  { id: QURAN_LIBRARY_TAB.REMINDERS, icon: Bell, labelKey: "quran.library.reminders" },
  { id: QURAN_LIBRARY_TAB.GUIDE, icon: BookOpen, labelKey: "quran.library.guide" },
];

const WIDTH_FRACTION = 0.9;
// The drawer holds the tab bar's cap on a wide window.
const MAX_WIDTH = EXPANDED_WIDTH.TAB_BAR;
export const LIBRARY_DRAWER_ID = "reader-library-drawer";
const SLIDE = { ...SPRING.SETTLE, overshootClamping: true } as const;

// The reader's Library as a leading-edge side drawer over the page, opened from the
// chrome to a tab and closed via the scrim or Android back. Opening is button-only
// on purpose: a horizontal edge-swipe would fight the reader's page-turn gesture.
// Wrap the reader: <ReaderLibraryDrawer ref={…}>{reader}</ReaderLibraryDrawer>.
const ReaderLibraryDrawer = forwardRef<ReaderLibraryDrawerHandle, ReaderLibraryDrawerProps>(
  ({ children, header }, ref) => {
    const { t } = useTranslation();
    const { isRTL } = useRTL();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const chrome = useQuranChromeColors();
    const setCurrentPage = useQuranStore((s) => s.setCurrentPage);
    const libraryTab = useQuranStore((s) => s.libraryTab);
    const setLibraryTab = useQuranStore((s) => s.setLibraryTab);

    // The screen's edge pads the side insets, so the drawer shares the room between them.
    const drawerW = Math.min(
      Math.round((width - insets.left - insets.right) * WIDTH_FRACTION),
      MAX_WIDTH
    );
    // translateX is physical (RN doesn't RTL-flip transforms), so offset off-screen
    // toward whichever edge `start` anchored the panel to.
    const hiddenX = isRTL ? drawerW : -drawerW;
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<QuranLibraryTab>(libraryTab);
    const progress = useSharedValue(0); // 0 closed → 1 open

    const close = useCallback(() => {
      progress.set(withSpring(0, SLIDE));
      setOpen(false);
    }, [progress]);

    useImperativeHandle(
      ref,
      () => ({
        open: (next?: QuranLibraryTab) => {
          if (next) {
            setTab(next);
            setLibraryTab(next);
          }
          progress.set(withSpring(1, SLIDE));
          setOpen(true);
        },
      }),
      [progress, setLibraryTab]
    );

    // Android back closes the drawer instead of leaving the reader.
    useEffect(() => {
      if (!open) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [open, close]);

    const selectTab = (id: QuranLibraryTab) => {
      setTab(id);
      setLibraryTab(id);
    };
    const navigate = (page: number, enginePage?: number) => {
      setCurrentPage(page, enginePage);
      close();
    };

    const panelStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: interpolate(progress.get(), [0, 1], [hiddenX, 0], Extrapolation.CLAMP) },
      ],
    }));
    const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() * 0.4 }));

    const activeLabel = t(TABS.find((x) => x.id === tab)?.labelKey ?? "quran.library.title");

    return (
      <>
        <YStack flex={1}>{children}</YStack>

        <Animated.View
          pointerEvents={open ? "auto" : "none"}
          style={[StyleSheet.absoluteFill, { backgroundColor: "#000", zIndex: 30 }, scrimStyle]}>
          <Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" />
        </Animated.View>

        <Animated.View
          testID={LIBRARY_DRAWER_ID}
          pointerEvents={open ? "auto" : "none"}
          style={[
            {
              position: "absolute",
              top: 0,
              bottom: 0,
              start: 0,
              width: drawerW,
              zIndex: 40,
              backgroundColor: chrome.background,
            },
            panelStyle,
          ]}>
          <YStack flex={1} paddingTop={insets.top}>
            <XStack
              alignItems="center"
              gap="$3"
              paddingHorizontal="$3"
              paddingVertical="$2"
              borderBottomWidth={1}
              borderBottomColor={chrome.cardBorder}>
              <Text flex={1} fontSize={20} fontWeight="700" color={chrome.text}>
                {activeLabel}
              </Text>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
                hitSlop={8}
                style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
                <X color={chrome.accent} size={24} />
              </Pressable>
            </XStack>

            {header ? (
              <YStack paddingHorizontal="$3" paddingTop="$3">
                {header(navigate)}
              </YStack>
            ) : null}
            <YStack flex={1}>
              {tab === QURAN_LIBRARY_TAB.HIGHLIGHTS && <HighlightsTab onNavigate={navigate} />}
              {tab === QURAN_LIBRARY_TAB.BOOKMARKS && <BookmarksTab onNavigate={navigate} />}
              {tab === QURAN_LIBRARY_TAB.KHATMAH && <KhatmahTab />}
              {tab === QURAN_LIBRARY_TAB.INDEX && <BrowseIndex onNavigate={navigate} />}
              {tab === QURAN_LIBRARY_TAB.REMINDERS && <RemindersTab />}
              {tab === QURAN_LIBRARY_TAB.GUIDE && <GuideTab />}
            </YStack>

            <XStack
              borderTopWidth={1}
              borderTopColor={chrome.cardBorder}
              backgroundColor={chrome.background}
              paddingTop="$2"
              style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
              {TABS.map(({ id, icon: Icon, labelKey }) => {
                const active = id === tab;
                const color = active ? chrome.accent : chrome.subtleText;
                return (
                  <Pressable
                    key={id}
                    onPress={() => selectTab(id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={t(labelKey)}
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 3,
                      minHeight: 48,
                    }}>
                    <Icon color={color} size={22} strokeWidth={active ? 2.4 : 1.8} />
                    <Text fontSize={11} fontWeight={active ? "700" : "500"} color={color}>
                      {t(labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </XStack>
          </YStack>
        </Animated.View>
      </>
    );
  }
);

ReaderLibraryDrawer.displayName = "ReaderLibraryDrawer";

export default ReaderLibraryDrawer;
