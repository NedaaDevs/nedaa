import type { RefObject } from "react";
import { type HostInstance, Pressable, ScrollView, StyleSheet } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { View, XStack, YStack } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react-native";

import { ReaderBesidePanel } from "@/components/quran/sheets/ReaderBottomSheet";
import { Text } from "@/components/ui/text";
import { useDismissOnBack } from "@/hooks/useDismissOnBack";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import QuickSettingsRow from "@/components/quran/settings/QuickSettingsRow";
import MushafSection from "@/components/quran/settings/MushafSection";
import ReaderOptionsSection from "@/components/quran/settings/ReaderOptionsSection";
import ReaderControlsSection from "@/components/quran/settings/ReaderControlsSection";
import { ClassicReaderSection } from "@/components/quran/engine/settings/ClassicReaderRow";
import EngineDevSection from "@/components/quran/engine/settings/EngineDevSection";

interface QuranSettingsSheetProps {
  onClose: () => void;
  beside?: boolean;
  finalFocus?: RefObject<HostInstance | null>;
  pageFocus?: RefObject<HostInstance | null>;
  /** Absent while the new reader is on: it brings its own pages. */
  onDownloadMore?: () => void;
}

const QuranSettingsBody = ({ onClose, onDownloadMore }: QuranSettingsSheetProps) => {
  const chrome = useQuranChromeColors();
  return (
    <>
      <QuickSettingsRow chrome={chrome} />
      <ScrollView showsVerticalScrollIndicator={false}>
        <YStack gap="$5">
          <MushafSection chrome={chrome} onDownloadMore={onDownloadMore} onClose={onClose} />
          <ReaderOptionsSection chrome={chrome} />
          <ReaderControlsSection chrome={chrome} />
          <ClassicReaderSection chrome={chrome} onClose={onClose} />
          {__DEV__ ? <EngineDevSection chrome={chrome} /> : null}
        </YStack>
      </ScrollView>
    </>
  );
};

const CompactSettingsSheet = ({ onClose, onDownloadMore }: QuranSettingsSheetProps) => {
  useDismissOnBack(true, onClose);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const chrome = useQuranChromeColors();
  const reduceMotion = useReducedMotion();

  // Dragging the header moves the sheet with the finger; past a threshold it
  // slides off and closes. Plain values (not useCallback/useMemo): the React
  // Compiler memoizes them.
  const offset = useSharedValue(0);
  const drag = Gesture.Pan()
    .activeOffsetY(10)
    .failOffsetY(-10)
    .onChange((e) => {
      "worklet";
      offset.set((v) => Math.max(0, v + e.changeY));
    })
    .onEnd((e) => {
      "worklet";
      if (offset.get() > 96 || e.velocityY > 700) {
        offset.set(
          withTiming(400, { duration: 180 }, (done) => {
            if (done) scheduleOnRN(onClose);
          })
        );
      } else {
        offset.set(withSpring(0, { damping: 22, stiffness: 220 }));
      }
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  return (
    <>
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(200)}
        exiting={reduceMotion ? undefined : FadeOut.duration(200)}
        style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
        />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        entering={reduceMotion ? undefined : SlideInDown.duration(240)}
        exiting={reduceMotion ? undefined : SlideOutDown.duration(200)}
        style={[
          styles.sheet,
          sheetStyle,
          { backgroundColor: chrome.background, paddingBottom: insets.bottom + 8 },
        ]}>
        {/* The gesture covers the header only — on the whole sheet it would
            fight the inner ScrollView for vertical drags. */}
        <GestureDetector gesture={drag}>
          <YStack>
            <View
              alignSelf="center"
              width={36}
              height={4}
              borderRadius={2}
              backgroundColor={chrome.cardBorder}
              marginBottom="$3"
            />
            <XStack justifyContent="space-between" alignItems="center" paddingBottom="$3">
              <Text fontSize={18} fontWeight="700" accessibilityRole="header">
                {t("quran.settings.title")}
              </Text>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
                hitSlop={8}>
                <YStack
                  width={32}
                  height={32}
                  borderRadius={16}
                  backgroundColor={chrome.cardBorder}
                  alignItems="center"
                  justifyContent="center">
                  <X color={chrome.subtleText} size={16} />
                </YStack>
              </Pressable>
            </XStack>
          </YStack>
        </GestureDetector>

        <QuranSettingsBody onClose={onClose} onDownloadMore={onDownloadMore} />
      </Animated.View>
    </>
  );
};

const QuranSettingsSheet = (props: QuranSettingsSheetProps) => {
  const { t } = useTranslation();
  const chrome = useQuranChromeColors();
  if (!props.beside) return <CompactSettingsSheet {...props} />;
  return (
    <ReaderBesidePanel
      background={chrome.background}
      ink={chrome.subtleText}
      onClose={props.onClose}
      finalFocus={props.finalFocus}
      pageFocus={props.pageFocus}>
      <YStack flex={1} gap="$stack" paddingHorizontal="$inline">
        <Text fontSize={18} fontWeight="700" accessibilityRole="header">
          {t("quran.settings.title")}
        </Text>
        <QuranSettingsBody {...props} />
      </YStack>
    </ReaderBesidePanel>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.4)",
    zIndex: 10,
  },
  sheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: "85%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    zIndex: 11,
  },
});

export default QuranSettingsSheet;
