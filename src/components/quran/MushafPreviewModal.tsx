import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { View, XStack, YStack } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Moon, Sun, X } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { useRTL } from "@/contexts/RTLContext";
import { sidePadding } from "@/utils/safeArea";
import { ModalStatusBar } from "@/components/ui/screen-status-bar";
import { BRIGHTNESS } from "@/constants/Palette";
import { MushafVersion, QuranTheme } from "@/enums/quran";
import { QURAN_THEME_COLORS, isColoredVersion } from "@/constants/Quran";
import { QuranManifestService, type QuranPreviewImage } from "@/services/quran-manifest";
import type { QuranManifestVersion } from "@/types/quran";
import { touchPad } from "@/components/ui/pressable/touchPad";

/** The close mark's drawn size. */
const CLOSE_ICON = 24;
/** The light and dark toggle's drawn size. */
const THEME_ICON = 22;
// The grown boxes reach past the gap into the title: they take that touch.
const ABOVE_TITLE = 1;

interface MushafPreviewModalProps {
  version: QuranManifestVersion;
  visible: boolean;
  onClose: () => void;
}

const HEADER_HEIGHT = 52;
export const PREVIEW_PAGE_ID = "mushaf-preview-page";

// Full-page preview: swipe the sample pages at full size, rendered like the
// reader (ink tinted onto paper for monochrome editions, full colour for V4).
// V4 can toggle to its dark page set.
const MushafPreviewModal = ({ version, visible, onClose }: MushafPreviewModalProps) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { direction, isRTL } = useRTL();
  const { width, height } = useWindowDimensions();
  const versionId = version.id as MushafVersion;
  const colored = isColoredVersion(versionId);
  const hasDark = !!version.darkPreviews?.length;
  const [dark, setDark] = useState(false);
  const [loadedPages, setLoadedPages] = useState<Record<string, boolean>>({});

  const [previews, setPreviews] = useState<QuranPreviewImage[]>([]);
  useEffect(() => {
    let alive = true;
    QuranManifestService.getPreviews(version, { dark }).then((p) => {
      if (alive) setPreviews(p);
    });
    return () => {
      alive = false;
    };
  }, [version, dark]);
  const paper = QURAN_THEME_COLORS[dark ? QuranTheme.DARK : QuranTheme.SEPIA];
  const headerColor = paper.headerColor as `#${string}`;

  // Toggling light/dark swaps to a different page set; clear the loaded flags in
  // the handler so each new page shows its loader until it has decoded.
  const toggleDark = () => {
    setDark((d) => !d);
    setLoadedPages({});
  };

  // The pages stop at a side inset, such as a camera column.
  const room = width - insets.left - insets.right;
  const availableHeight = height - insets.top - insets.bottom - HEADER_HEIGHT - 24;

  // Warm both the light and dark page sets the moment the viewer opens, so the
  // light/dark toggle swaps instantly instead of fetching the other set on tap.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    Promise.all([
      QuranManifestService.getPreviews(version),
      QuranManifestService.getPreviews(version, { dark: true }),
    ]).then(([light, darkSet]) => {
      if (!alive) return;
      [...light, ...darkSet].forEach((p) => void Image.prefetch(p.url));
    });
    return () => {
      alive = false;
    };
  }, [visible, version]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <ModalStatusBar style={dark ? BRIGHTNESS.LIGHT : BRIGHTNESS.DARK} />
      {/* A native modal hosts its children outside the root frame's direction and side padding. */}
      <YStack
        flex={1}
        backgroundColor={paper.background}
        paddingTop={insets.top}
        style={{ ...sidePadding(insets, isRTL), direction }}>
        <XStack height={HEADER_HEIGHT} alignItems="center" paddingHorizontal={16} gap="$2">
          <Pressable
            onPress={onClose}
            style={{ ...touchPad(CLOSE_ICON), zIndex: ABOVE_TITLE }}
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}>
            <X size={CLOSE_ICON} color={paper.headerColor} />
          </Pressable>
          <Text flex={1} fontSize={16} fontWeight="700" color={headerColor} numberOfLines={1}>
            {t(`quran.version.${versionId}`)}
          </Text>
          {hasDark && (
            <Pressable
              onPress={toggleDark}
              style={{ ...touchPad(THEME_ICON), zIndex: ABOVE_TITLE }}
              accessibilityRole="switch"
              accessibilityState={{ checked: dark }}
              accessibilityLabel={t("quran.settings.darkMode")}>
              {dark ? (
                <Sun size={THEME_ICON} color={paper.headerColor} />
              ) : (
                <Moon size={THEME_ICON} color={paper.headerColor} />
              )}
            </Pressable>
          )}
        </XStack>

        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ alignItems: "center" }}>
          {previews.map((p) => {
            const aspect = p.height / p.width;
            const pageWidth = Math.min(room - 32, availableHeight / aspect);
            const pageHeight = Math.round(pageWidth * aspect);
            const loaded = loadedPages[p.url];
            return (
              <View
                key={p.page}
                width={room}
                height={availableHeight}
                alignItems="center"
                justifyContent="center">
                <View
                  width={pageWidth}
                  height={pageHeight}
                  alignItems="center"
                  justifyContent="center">
                  <Image
                    key={p.url}
                    testID={PREVIEW_PAGE_ID}
                    source={{ uri: p.url }}
                    onLoad={() => setLoadedPages((s) => ({ ...s, [p.url]: true }))}
                    style={{
                      width: pageWidth,
                      height: pageHeight,
                      tintColor: colored ? undefined : paper.textTint,
                      opacity: loaded ? 1 : 0,
                    }}
                    resizeMode="contain"
                    fadeDuration={0}
                  />
                  {!loaded && (
                    <ActivityIndicator style={{ position: "absolute" }} color={headerColor} />
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </YStack>
    </Modal>
  );
};

export default MushafPreviewModal;
